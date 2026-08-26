/**
 * Durable App Builder project registry (`ctx.appProjects`). It owns accepted
 * specifications, compare-and-set project mutations, lifecycle transitions,
 * and the presentation-independent status consumed by desktop surfaces.
 * @module @deepseek-ai/dsh-app-project
 */

import { randomUUID } from 'node:crypto'
import { Context, Service } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import {
  AppRuntimeClaimId,
  AppRuntimeRevision,
} from '@deepseek-ai/dsh-app-runtime'
import type {
  AppRuntimeCheckpoint,
  AppRuntimePreviewChanged,
} from '@deepseek-ai/dsh-app-runtime'
import type { AppRuntimeClaimId as AppRuntimeClaimIdentity } from '@deepseek-ai/dsh-app-runtime/types'
import { boundContextSummary, createUserMessage } from '@deepseek-ai/dsh-llm'
import type { Session, SessionEvent, TurnEndReason } from '@deepseek-ai/dsh-session'
import type { KvTable } from '@deepseek-ai/dsh-storage-domain'
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import { ZodError } from 'zod'
import { appProjectDomainSpec, appProjectRecordSchema, appSpecSchema } from './schema.ts'
import type { AppProjectRecord } from './schema.ts'
import type {
  AcceptAppSpecRequest,
  AppBuildRunId,
  AppCheckpointId,
  AppBuilderStatus,
  AppIncidentId,
  AppProjectChangeOperation,
  AppProjectId,
  AppProjectOperation,
  AppProjectPhase,
  AppProjectRef,
  AppProjectSnapshot,
  AppReleaseId,
  AppSpec,
  AppSpecKey,
  AppStatusDetail,
  CreateAppProjectRequest,
} from './types.ts'

export { appProjectDomainSpec, appProjectRecordSchema, appSpecSchema } from './schema.ts'
export type { AppProjectRecord } from './schema.ts'
export type * from './types.ts'

/**
 * Brand a raw string as an {@link AppProjectId}; durable parsing validates records separately.
 * @param id - Raw project identity.
 * @returns the branded project identity.
 */
export function AppProjectId(id: string): AppProjectId {
  return id as AppProjectId
}

/**
 * Brand a raw string as an {@link AppReleaseId}.
 * @param id - Raw release identity.
 * @returns the branded release identity.
 */
export function AppReleaseId(id: string): AppReleaseId {
  return id as AppReleaseId
}

/**
 * Brand a raw string as an {@link AppIncidentId}.
 * @param id - Raw incident identity.
 * @returns the branded incident identity.
 */
export function AppIncidentId(id: string): AppIncidentId {
  return id as AppIncidentId
}

/**
 * Brand a raw string as an {@link AppSpecKey}; AppSpec acceptance validates key syntax.
 * @param id - Raw specification-local identity.
 * @returns the branded specification key.
 */
export function AppSpecKey(id: string): AppSpecKey {
  return id as AppSpecKey
}

/**
 * Brand a raw string as an App Builder run identity.
 * @param id - Raw build run identity.
 * @returns the branded build run identity.
 */
export function AppBuildRunId(id: string): AppBuildRunId {
  return id as AppBuildRunId
}

/**
 * Brand a raw string as a project-local checkpoint identity.
 * @param id - Raw checkpoint identity.
 * @returns the branded checkpoint identity.
 */
export function AppCheckpointId(id: string): AppCheckpointId {
  return id as AppCheckpointId
}

/** Stable failure categories returned by registry operations. */
export type AppProjectErrorCode =
  | 'APP_PROJECT_NOT_FOUND'
  | 'APP_PROJECT_STALE_REVISION'
  | 'APP_PROJECT_INVALID_SPEC'
  | 'APP_PROJECT_INVALID_TRANSITION'
  | 'APP_PROJECT_INVALID_STATUS'
  | 'APP_PROJECT_BUILD_ACTIVE'
  | 'APP_PROJECT_RUNTIME_FAILED'
  | 'APP_PROJECT_CHECKPOINT_NOT_FOUND'

/** Expected App Builder project mutation failure. */
export class AppProjectError extends Error {
  /**
   * @param message - Human-readable failure explanation.
   * @param code - Stable machine-routable category.
   * @param cause - Lower-level schema or storage cause when present.
   */
  constructor(
    message: string,
    readonly code: AppProjectErrorCode,
    options?: { readonly cause?: unknown },
  ) {
    super(message, options)
    this.name = 'AppProjectError'
  }
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    appProjects: AppProjectRegistry
  }
}

const ENVIRONMENTS = [
  { name: 'development', status: 'unconfigured' },
  { name: 'preview', status: 'unconfigured' },
  { name: 'production', status: 'unconfigured' },
] as const

const OPERATION_PHASES: Readonly<Record<AppProjectOperation, {
  readonly from: readonly AppProjectPhase[]
  readonly to: AppProjectPhase
  readonly status: AppBuilderStatus
}>> = {
  'begin-generation': {
    from: ['specified', 'preview-ready', 'production'],
    to: 'generating',
    status: 'working',
  },
  'mark-preview-ready': { from: ['generating'], to: 'preview-ready', status: 'complete' },
  'promote-production': { from: ['preview-ready'], to: 'production', status: 'complete' },
  archive: { from: ['draft', 'specified', 'preview-ready', 'production'], to: 'archived', status: 'idle' },
}

/**
 * Persistent project registry backed by `ctx.storageDomain`. Reads return
 * detached snapshots. Every mutation is serialized by the storage domain,
 * checks the supplied revision at its write-chain slot, persists first, and
 * only then emits `app-project/changed`. Listener failures cannot reverse a
 * committed write.
 */
export class AppProjectRegistry extends TypertRemoteService {
  static inject = ['storageDomain', 'appRuntime', 'agents']

  private table?: KvTable<AppProjectId, AppProjectRecord>
  private readonly activeSessions = new Map<string, { projectId: AppProjectId; runId: AppBuildRunId; startSeq: number }>()
  private readonly tasks = new Set<Promise<void>>()
  private readonly operations = new Set<AppProjectId>()

  constructor(ctx: Context) {
    super(ctx, 'appProjects')
    ctx.on('session/event', (session, event) => { this.observeSessionEvent(session, event) })
    ctx.on('app-runtime/preview-changed', (change) => { this.observePreviewChange(change) })
  }

  /** Open the App Builder project domain and bind its lifetime to this service. */
  protected async [Service.init](): Promise<void> {
    const domain = await this.ctx.storageDomain.open(appProjectDomainSpec)
    this.ctx.effect(() => () => domain.close(), 'appProject.domainClose')
    this.table = domain.table('projects')
    await this.recoverInterruptedProjects()
    this.ctx.effect(() => async () => {
      await Promise.allSettled([...this.tasks])
    }, 'appProject.taskDrain')
  }

  /**
   * Create one durable draft with the fixed environment set.
   * @param request - Non-empty project title.
   * @returns the committed detached snapshot.
   * @throws {@link AppProjectError} with `APP_PROJECT_INVALID_SPEC` for invalid input.
   */
  @Remote
  async create(request: CreateAppProjectRequest): Promise<AppProjectSnapshot> {
    const id = AppProjectId(`app-${randomUUID()}`)
    const now = new Date().toISOString()
    let record: AppProjectRecord
    try {
      record = appProjectRecordSchema.parse({
        revision: 1,
        title: request.title,
        phase: 'draft',
        status: 'idle',
        builds: [],
        checkpoints: [],
        preview: { status: 'stopped', updatedAt: now },
        environments: ENVIRONMENTS,
        releases: [],
        incidents: [],
        createdAt: now,
        updatedAt: now,
      })
    } catch (error) {
      throw this.invalidInput('cannot create app project', error)
    }
    await this.requireTable().put(id, record)
    return this.publish('created', id, record)
  }

  /**
   * Return one project without changing it.
   * @param id - Project identity.
   * @returns a detached snapshot, or `undefined` when unknown.
   */
  @Remote
  get(id: AppProjectId): AppProjectSnapshot | undefined {
    const record = this.requireTable().get(id)
    return record === undefined ? undefined : this.snapshot(id, record)
  }

  /**
   * List detached projects by creation instant, then id.
   * @returns a fresh ordered array.
   */
  @Remote
  list(): AppProjectSnapshot[] {
    return [...this.requireTable().entries()]
      .sort(([leftId, left], [rightId, right]) => (
        left.createdAt.localeCompare(right.createdAt) || String(leftId).localeCompare(String(rightId))
      ))
      .map(([id, record]) => this.snapshot(id, record))
  }

  /**
   * Validate and durably accept a complete AppSpec. The service assigns the
   * fixed preset, environment list, and next spec revision. Acceptance moves
   * a draft or previously specified project to `specified`; generated or
   * deployed projects must begin a new generation cycle before replacing the
   * accepted source specification.
   * @param ref - Exact current project revision.
   * @param request - User-approved specification content.
   * @returns the committed detached snapshot.
   * @throws {@link AppProjectError} for unknown/stale projects, invalid input, or a disallowed phase.
   */
  @Remote
  async acceptSpec(ref: AppProjectRef, request: AcceptAppSpecRequest): Promise<AppProjectSnapshot> {
    let committed: AppProjectRecord
    try {
      committed = await this.requireTable().update(ref.id, (current) => {
        this.assertRevision(ref, current)
        if (current.phase !== 'draft' && current.phase !== 'specified') {
          throw this.transitionError(ref.id, current.phase, 'accept-spec', ['draft', 'specified'])
        }
        const spec: AppSpec = appSpecSchema.parse({
          ...request,
          schemaVersion: 1,
          revision: (current.spec?.revision ?? 0) + 1,
          preset: 'nextjs-supabase-vercel-v1',
          environments: ['development', 'preview', 'production'],
        })
        return appProjectRecordSchema.parse({
          ...current,
          revision: current.revision + 1,
          phase: 'specified',
          status: 'complete',
          statusDetail: undefined,
          spec,
          updatedAt: this.nextInstant(current.updatedAt),
        })
      })
    } catch (error) {
      if (error instanceof AppProjectError) throw error
      if (error instanceof ZodError) throw this.invalidInput('cannot accept app specification', error)
      throw this.translateMissing(ref.id, error)
    }
    return this.publish('spec-accepted', ref.id, committed)
  }

  /**
   * Capture a pre-run checkpoint, send the accepted AppSpec to one exact live
   * Harness Agent, and persist the run interval before the Agent can append.
   * @param agent - dedicated live Agent resolved from the wire session id.
   * @param ref - exact current project revision.
   * @param instruction - optional owner-authored change request for an existing application.
   * @returns the latest committed project after the Build Brief is admitted.
   */
  @Remote
  async startBuild(agent: Agent, ref: AppProjectRef, instruction?: string): Promise<AppProjectSnapshot> {
    const release = this.reserveOperation(ref.id)
    let runId: AppBuildRunId | undefined
    try {
      const requestedChange = instruction?.trim() || undefined
      const liveAgent = this.ctx.agents.get(agent.id)
      if (liveAgent !== agent || liveAgent.status !== 'idle') {
        throw new AppProjectError(
          'The project Harness session must be live and idle before generation starts.',
          'APP_PROJECT_BUILD_ACTIVE',
        )
      }
      const cwd = agent.session.header.cwd
      if (cwd === undefined) {
        throw new AppProjectError(
          'The project Harness session has no workspace directory.',
          'APP_PROJECT_RUNTIME_FAILED',
        )
      }
      const startedAt = new Date().toISOString()
      const activeRunId = AppBuildRunId(`build-${randomUUID()}`)
      runId = activeRunId
      const startSeq = (agent.session.events.at(-1)?.seq ?? -1) + 1
      const reserved = await this.updateProject(ref.id, (current) => {
        this.assertRevision(ref, current)
        if (current.spec === undefined) {
          throw new AppProjectError('Accept the Build Brief before generating.', 'APP_PROJECT_INVALID_TRANSITION')
        }
        const sourcePhase = current.phase
        if (sourcePhase !== 'specified' && sourcePhase !== 'preview-ready' && sourcePhase !== 'production') {
          throw this.transitionError(ref.id, current.phase, 'begin-generation', ['specified', 'preview-ready', 'production'])
        }
        if (current.builds.some(build => build.status === 'running')) {
          throw new AppProjectError('A build is already running for this project.', 'APP_PROJECT_BUILD_ACTIVE')
        }
        return appProjectRecordSchema.parse({
          ...current,
          revision: current.revision + 1,
          phase: 'generating',
          status: 'working',
          statusDetail: undefined,
          builds: [...current.builds, {
            id: activeRunId,
            sessionId: agent.id,
            specRevision: current.spec.revision,
            instruction: requestedChange,
            sourcePhase,
            startSeq,
            status: 'running',
            stage: 'checkpoint',
            changes: [],
            startedAt,
          }],
          preview: { status: 'stopped', updatedAt: startedAt },
          updatedAt: this.nextInstant(current.updatedAt),
        })
      })
      this.publish('build-started', ref.id, reserved)

      const claimId = AppRuntimeClaimId(String(ref.id))
      await this.ctx.appRuntime.stopPreview(claimId)
      const root = await this.ctx.appRuntime.claimWorkspace(claimId, cwd)
      const prior = this.currentCheckpoint(reserved)
      const baseline = await this.ctx.appRuntime.checkpoint(
        claimId,
        root,
        `Build ${activeRunId} baseline`,
        prior === undefined ? undefined : AppRuntimeRevision(String(prior.sourceRevision)),
      )
      const baselineId = AppCheckpointId(`checkpoint-${randomUUID()}`)
      const prepared = await this.updateRun(ref.id, activeRunId, (current, build) => appProjectRecordSchema.parse({
        ...current,
        revision: current.revision + 1,
        workspace: { path: root, sessionId: agent.id },
        checkpoints: [...current.checkpoints, {
          id: baselineId,
          sourceRevision: baseline.revision,
          label: 'Before generation',
          changes: baseline.changes,
          createdAt: baseline.createdAt,
        }],
        currentCheckpointId: baselineId,
        builds: replaceRun(current, activeRunId, {
          ...build,
          baselineCheckpointId: baselineId,
          stage: 'harness',
        }),
        updatedAt: this.nextInstant(current.updatedAt),
      }))
      this.publish('build-changed', ref.id, prepared)
      if (this.ctx.agents.get(agent.id) !== agent || agent.status !== 'idle') {
        throw new AppProjectError(
          'The project Harness session changed while the baseline checkpoint was being captured.',
          'APP_PROJECT_BUILD_ACTIVE',
        )
      }
      this.activeSessions.set(String(agent.id), { projectId: ref.id, runId: activeRunId, startSeq })
      try {
        agent.followup(createUserMessage({
          content: [{ type: 'text', text: buildBrief(prepared, requestedChange) }],
          source: {
            kind: 'plugin',
            plugin: '@deepseek-ai/dsh-app-project',
            form: 'notice',
            summary: boundContextSummary(`Generate ${prepared.title} from accepted AppSpec revision ${prepared.spec?.revision ?? 0}`),
          },
        }))
      } catch (error: unknown) {
        this.activeSessions.delete(String(agent.id))
        throw error
      }
      return this.snapshot(ref.id, prepared)
    } catch (error: unknown) {
      if (runId !== undefined) {
        await this.failRun(ref.id, runId, 'harness-admission-failed', ownerMessage(error), true)
      }
      if (error instanceof AppProjectError) throw error
      throw new AppProjectError('App generation could not start.', 'APP_PROJECT_RUNTIME_FAILED', { cause: error })
    } finally {
      release()
    }
  }

  /**
   * Restore one recorded checkpoint, then restart preview from those exact files.
   * @param ref - exact current project revision.
   * @param checkpointId - project-local recorded checkpoint identity.
   * @returns the committed preview-ready project.
   */
  @Remote
  async restoreCheckpoint(
    ref: AppProjectRef,
    checkpointId: AppCheckpointId,
  ): Promise<AppProjectSnapshot> {
    const release = this.reserveOperation(ref.id)
    let admitted = false
    try {
      const current = this.requireProject(ref)
      const checkpoint = current.checkpoints.find(candidate => candidate.id === checkpointId)
      if (checkpoint === undefined) {
        throw new AppProjectError(
          `Unknown checkpoint '${checkpointId}' for app project '${ref.id}'.`,
          'APP_PROJECT_CHECKPOINT_NOT_FOUND',
        )
      }
      if (current.workspace === undefined) {
        throw new AppProjectError('The project has no claimed workspace.', 'APP_PROJECT_RUNTIME_FAILED')
      }
      this.assertNoRunningBuild(current)
      const working = await this.updateProject(ref.id, record => appProjectRecordSchema.parse({
        ...record,
        revision: record.revision + 1,
        status: 'working',
        statusDetail: undefined,
        preview: { status: 'stopped', updatedAt: this.nextInstant(record.updatedAt) },
        updatedAt: this.nextInstant(record.updatedAt),
      }))
      admitted = true
      this.publish('status-changed', ref.id, working)
      const claimId = AppRuntimeClaimId(String(ref.id))
      await this.ctx.appRuntime.restore(claimId, current.workspace.path, checkpoint.sourceRevision)
      const preview = await this.ctx.appRuntime.startPreview(claimId, current.workspace.path)
      const committed = await this.updateProject(ref.id, record => appProjectRecordSchema.parse({
        ...record,
        revision: record.revision + 1,
        phase: 'preview-ready',
        status: 'complete',
        statusDetail: undefined,
        currentCheckpointId: checkpointId,
        preview: {
          status: 'ready',
          url: preview.url,
          checkpointId,
          updatedAt: preview.updatedAt,
        },
        updatedAt: this.nextInstant(record.updatedAt),
      }))
      this.publish('checkpoint-restored', ref.id, committed)
      await this.reconcilePreview(ref.id, claimId)
      return this.snapshot(ref.id, this.requireTable().get(ref.id) ?? committed)
    } catch (error: unknown) {
      if (admitted) await this.failProjectOperation(ref.id, 'restore-failed', ownerMessage(error))
      if (error instanceof AppProjectError) throw error
      throw new AppProjectError('Checkpoint restore failed.', 'APP_PROJECT_RUNTIME_FAILED', { cause: error })
    } finally {
      release()
    }
  }

  /**
   * Restart preview for the current generated checkpoint without another model turn.
   * @param ref - exact current project revision.
   * @returns the committed project with a ready preview.
   */
  @Remote
  async restartPreview(ref: AppProjectRef): Promise<AppProjectSnapshot> {
    const release = this.reserveOperation(ref.id)
    let admitted = false
    try {
      const current = this.requireProject(ref)
      this.assertNoRunningBuild(current)
      const checkpoint = this.currentCheckpoint(current)
      if (current.workspace === undefined || checkpoint === undefined) {
        throw new AppProjectError('Generate a source checkpoint before starting preview.', 'APP_PROJECT_CHECKPOINT_NOT_FOUND')
      }
      admitted = true
      const preview = await this.ctx.appRuntime.startPreview(
        AppRuntimeClaimId(String(ref.id)),
        current.workspace.path,
      )
      const committed = await this.updateProject(ref.id, record => appProjectRecordSchema.parse({
        ...record,
        revision: record.revision + 1,
        phase: 'preview-ready',
        status: 'complete',
        statusDetail: undefined,
        preview: {
          status: 'ready',
          url: preview.url,
          checkpointId: checkpoint.id,
          updatedAt: preview.updatedAt,
        },
        updatedAt: this.nextInstant(record.updatedAt),
      }))
      this.publish('preview-changed', ref.id, committed)
      await this.reconcilePreview(ref.id, AppRuntimeClaimId(String(ref.id)))
      return this.snapshot(ref.id, this.requireTable().get(ref.id) ?? committed)
    } catch (error: unknown) {
      if (admitted) await this.failProjectOperation(ref.id, 'preview-failed', ownerMessage(error))
      if (error instanceof AppProjectError) throw error
      throw new AppProjectError('Preview restart failed.', 'APP_PROJECT_RUNTIME_FAILED', { cause: error })
    } finally {
      release()
    }
  }

  /**
   * Apply one service-owned lifecycle transition and its corresponding status.
   * @param ref - Exact current project revision.
   * @param operation - Generation, preview, production, or archive transition.
   * @returns the committed detached snapshot.
   * @throws {@link AppProjectError} for unknown/stale projects or a disallowed phase.
   */
  @Remote
  async transition(ref: AppProjectRef, operation: AppProjectOperation): Promise<AppProjectSnapshot> {
    let committed: AppProjectRecord
    try {
      committed = await this.requireTable().update(ref.id, (current) => {
        this.assertRevision(ref, current)
        const transition = OPERATION_PHASES[operation]
        if (!transition.from.includes(current.phase)) {
          throw this.transitionError(ref.id, current.phase, operation, transition.from)
        }
        return {
          ...current,
          revision: current.revision + 1,
          phase: transition.to,
          status: transition.status,
          statusDetail: undefined,
          updatedAt: this.nextInstant(current.updatedAt),
        }
      })
    } catch (error) {
      if (error instanceof AppProjectError) throw error
      throw this.translateMissing(ref.id, error)
    }
    return this.publish('phase-changed', ref.id, committed)
  }

  /**
   * Commit the presentation-independent status. `waiting` and `failed`
   * require detail; other states reject detail. Archived projects remain idle.
   * @param ref - Exact current project revision.
   * @param status - New five-state status.
   * @param detail - Stable category and owner-facing explanation when required.
   * @returns the committed detached snapshot.
   * @throws {@link AppProjectError} for unknown/stale projects or invalid status/detail combinations.
   */
  @Remote
  async setStatus(
    ref: AppProjectRef,
    status: AppBuilderStatus,
    detail?: AppStatusDetail,
  ): Promise<AppProjectSnapshot> {
    let committed: AppProjectRecord
    try {
      committed = await this.requireTable().update(ref.id, (current) => {
        this.assertRevision(ref, current)
        if (current.phase === 'archived' && status !== 'idle') {
          throw new AppProjectError(
            `cannot set archived app project '${ref.id}' to status '${status}'; expected idle`,
            'APP_PROJECT_INVALID_STATUS',
          )
        }
        try {
          return appProjectRecordSchema.parse({
            ...current,
            revision: current.revision + 1,
            status,
            statusDetail: detail,
            updatedAt: this.nextInstant(current.updatedAt),
          })
        } catch (error) {
          throw new AppProjectError(
            `invalid status '${status}' for app project '${ref.id}'`,
            'APP_PROJECT_INVALID_STATUS',
            { cause: error },
          )
        }
      })
    } catch (error) {
      if (error instanceof AppProjectError) throw error
      throw this.translateMissing(ref.id, error)
    }
    return this.publish('status-changed', ref.id, committed)
  }

  private observeSessionEvent(session: Session, event: SessionEvent): void {
    const active = this.activeSessions.get(String(session.id))
    if (active === undefined || event.type !== 'turn/end' || event.seq < active.startSeq) return
    this.activeSessions.delete(String(session.id))
    this.track(this.finalizeRun(active.projectId, active.runId, event.data.reason))
  }

  private observePreviewChange(change: AppRuntimePreviewChanged): void {
    if (change.preview.status !== 'failed') return
    const projectId = AppProjectId(String(change.claimId))
    const record = this.requireTable().get(projectId)
    if (record === undefined || record.builds.some(build => build.status === 'running')) return
    if (record.preview.status !== 'ready' && record.preview.status !== 'starting') return
    this.track((async () => {
      const committed = await this.updateProject(projectId, (current) => {
        if (current.preview.status !== 'ready' && current.preview.status !== 'starting') return current
        return appProjectRecordSchema.parse({
          ...current,
          revision: current.revision + 1,
          status: 'failed',
          statusDetail: { code: 'preview-exited', message: change.preview.detail ?? 'Preview stopped unexpectedly.' },
          preview: {
            status: 'failed',
            detail: change.preview.detail ?? 'Preview stopped unexpectedly.',
            ...current.preview.checkpointId === undefined ? {} : { checkpointId: current.preview.checkpointId },
            updatedAt: change.preview.updatedAt,
          },
          updatedAt: this.nextInstant(current.updatedAt),
        })
      })
      if (committed !== record) this.publish('preview-changed', projectId, committed)
    })())
  }

  private async finalizeRun(
    projectId: AppProjectId,
    runId: AppBuildRunId,
    reason: TurnEndReason,
  ): Promise<void> {
    if (reason.kind !== 'completed') {
      const waiting = reason.kind === 'blocked' || reason.kind === 'max-tokens'
      const code = reason.kind === 'blocked'
        ? 'harness-blocked'
        : reason.kind === 'max-tokens' ? 'harness-max-tokens' : 'harness-failed'
      let message = turnEndMessage(reason)
      const recoveryFailure = await this.restoreRunBaseline(projectId, runId)
      if (recoveryFailure !== undefined) message = `${message} Baseline recovery also failed: ${recoveryFailure}`
      await this.failRun(projectId, runId, code, message, true, waiting)
      return
    }
    let project = await this.updateRun(projectId, runId, (current, build) => appProjectRecordSchema.parse({
      ...current,
      revision: current.revision + 1,
      builds: replaceRun(current, runId, { ...build, stage: 'files' }),
      updatedAt: this.nextInstant(current.updatedAt),
    }))
    this.publish('build-changed', projectId, project)
    const build = findRun(project, runId)
    const baseline = build.baselineCheckpointId === undefined
      ? undefined
      : project.checkpoints.find(candidate => candidate.id === build.baselineCheckpointId)
    if (project.workspace === undefined || baseline === undefined) {
      await this.failRun(projectId, runId, 'checkpoint-missing', 'The build baseline checkpoint is unavailable.', true)
      return
    }
    const workspacePath = project.workspace.path
    let result: AppRuntimeCheckpoint
    try {
      result = await this.ctx.appRuntime.checkpoint(
        AppRuntimeClaimId(String(projectId)),
        workspacePath,
        `Build ${runId} result`,
        baseline.sourceRevision,
      )
    } catch (error: unknown) {
      let message = ownerMessage(error)
      try {
        await this.ctx.appRuntime.restore(
          AppRuntimeClaimId(String(projectId)),
          workspacePath,
          baseline.sourceRevision,
        )
      } catch (restoreError: unknown) {
        message = `${message} Baseline recovery also failed: ${ownerMessage(restoreError)}`
      }
      await this.failRun(projectId, runId, 'checkpoint-failed', message, true)
      return
    }
    const resultCheckpointId = AppCheckpointId(`checkpoint-${randomUUID()}`)
    project = await this.updateRun(projectId, runId, (current, currentBuild) => appProjectRecordSchema.parse({
      ...current,
      revision: current.revision + 1,
      checkpoints: [...current.checkpoints, {
        id: resultCheckpointId,
        runId,
        sourceRevision: result.revision,
        label: `Generated ${current.title}`,
        changes: [...result.changes],
        createdAt: result.createdAt,
      }],
      currentCheckpointId: resultCheckpointId,
      builds: replaceRun(current, runId, {
        ...currentBuild,
        resultCheckpointId,
        changes: [...result.changes],
        stage: 'preview',
      }),
      updatedAt: this.nextInstant(current.updatedAt),
    }))
    this.publish('build-changed', projectId, project)
    try {
      const preview = await this.ctx.appRuntime.startPreview(
        AppRuntimeClaimId(String(projectId)),
        workspacePath,
      )
      const committed = await this.updateRun(projectId, runId, (current, currentBuild) => appProjectRecordSchema.parse({
        ...current,
        revision: current.revision + 1,
        phase: 'preview-ready',
        status: 'complete',
        statusDetail: undefined,
        builds: replaceRun(current, runId, {
          ...currentBuild,
          status: 'succeeded',
          stage: 'complete',
          detail: undefined,
          finishedAt: new Date().toISOString(),
        }),
        preview: {
          status: 'ready',
          url: preview.url,
          checkpointId: resultCheckpointId,
          updatedAt: preview.updatedAt,
        },
        updatedAt: this.nextInstant(current.updatedAt),
      }))
      this.publish('build-changed', projectId, committed)
      await this.reconcilePreview(projectId, AppRuntimeClaimId(String(projectId)))
    } catch (error: unknown) {
      await this.failRun(projectId, runId, 'preview-failed', ownerMessage(error), false)
    }
  }

  private async restoreRunBaseline(
    projectId: AppProjectId,
    runId: AppBuildRunId,
  ): Promise<string | undefined> {
    const project = this.requireTable().get(projectId)
    const build = project?.builds.find(candidate => candidate.id === runId)
    const baseline = build?.baselineCheckpointId === undefined
      ? undefined
      : project?.checkpoints.find(candidate => candidate.id === build.baselineCheckpointId)
    if (project?.workspace === undefined || baseline === undefined) return 'The build baseline checkpoint is unavailable.'
    try {
      await this.ctx.appRuntime.restore(
        AppRuntimeClaimId(String(projectId)),
        project.workspace.path,
        baseline.sourceRevision,
      )
      return undefined
    } catch (error: unknown) {
      return ownerMessage(error)
    }
  }

  private async reconcilePreview(projectId: AppProjectId, claimId: AppRuntimeClaimIdentity): Promise<void> {
    const preview = this.ctx.appRuntime.getPreview(claimId)
    if (preview?.status === 'ready') return
    const detail = preview?.detail ?? 'Preview stopped before readiness could be confirmed.'
    await this.failProjectOperation(projectId, 'preview-exited', detail)
  }

  private async failRun(
    projectId: AppProjectId,
    runId: AppBuildRunId,
    code: string,
    message: string,
    restoreSourcePhase: boolean,
    waiting = false,
  ): Promise<void> {
    const record = this.requireTable().get(projectId)
    if (record === undefined || !record.builds.some(build => build.id === runId && build.status === 'running')) return
    const committed = await this.updateRun(projectId, runId, (current, build) => appProjectRecordSchema.parse({
      ...current,
      revision: current.revision + 1,
      phase: restoreSourcePhase ? build.sourcePhase : 'generating',
      status: waiting ? 'waiting' : 'failed',
      statusDetail: { code, message },
      builds: replaceRun(current, runId, {
        ...build,
        status: waiting ? 'waiting' : 'failed',
        detail: { code, message },
        finishedAt: new Date().toISOString(),
      }),
      preview: restoreSourcePhase
        ? { status: 'stopped', updatedAt: new Date().toISOString() }
        : {
          status: 'failed',
          detail: message,
          ...current.currentCheckpointId === undefined ? {} : { checkpointId: current.currentCheckpointId },
          updatedAt: new Date().toISOString(),
        },
      updatedAt: this.nextInstant(current.updatedAt),
    }))
    this.publish('build-changed', projectId, committed)
  }

  private async failProjectOperation(projectId: AppProjectId, code: string, message: string): Promise<void> {
    const record = this.requireTable().get(projectId)
    if (record === undefined) return
    const committed = await this.updateProject(projectId, current => appProjectRecordSchema.parse({
      ...current,
      revision: current.revision + 1,
      status: 'failed',
      statusDetail: { code, message },
      preview: {
        status: 'failed',
        detail: message,
        ...current.currentCheckpointId === undefined ? {} : { checkpointId: current.currentCheckpointId },
        updatedAt: new Date().toISOString(),
      },
      updatedAt: this.nextInstant(current.updatedAt),
    }))
    this.publish('status-changed', projectId, committed)
  }

  private async recoverInterruptedProjects(): Promise<void> {
    for (const [id, record] of this.requireTable().entries()) {
      const running = record.builds.findLast(build => build.status === 'running')
      const stalePreview = record.preview.status === 'ready' || record.preview.status === 'starting'
      if (running === undefined && !stalePreview) continue
      const now = new Date().toISOString()
      const detail = running === undefined
        ? undefined
        : { code: 'harness-interrupted', message: 'The Harness process stopped before this build completed. Start generation again.' }
      const recovered = appProjectRecordSchema.parse({
        ...record,
        revision: record.revision + 1,
        ...running === undefined ? {} : {
          phase: running.sourcePhase,
          status: 'failed',
          statusDetail: detail,
          builds: replaceRun(record, running.id, {
            ...running,
            status: 'failed',
            detail,
            finishedAt: now,
          }),
        },
        preview: {
          status: 'stopped',
          ...record.preview.checkpointId === undefined ? {} : { checkpointId: record.preview.checkpointId },
          updatedAt: now,
        },
        updatedAt: this.nextInstant(record.updatedAt),
      })
      await this.requireTable().put(id, recovered)
    }
  }

  private updateProject(
    id: AppProjectId,
    update: (current: AppProjectRecord) => AppProjectRecord,
  ): Promise<AppProjectRecord> {
    return this.requireTable().update(id, update).catch((error: unknown) => {
      throw this.translateMissing(id, error)
    })
  }

  private updateRun(
    projectId: AppProjectId,
    runId: AppBuildRunId,
    update: (current: AppProjectRecord, build: AppProjectRecord['builds'][number]) => AppProjectRecord,
  ): Promise<AppProjectRecord> {
    return this.updateProject(projectId, current => update(current, findRun(current, runId)))
  }

  private requireProject(ref: AppProjectRef): AppProjectRecord {
    const current = this.requireTable().get(ref.id)
    if (current === undefined) throw new AppProjectError(`unknown app project '${ref.id}'`, 'APP_PROJECT_NOT_FOUND')
    this.assertRevision(ref, current)
    return current
  }

  private currentCheckpoint(project: AppProjectRecord): AppProjectRecord['checkpoints'][number] | undefined {
    return project.currentCheckpointId === undefined
      ? undefined
      : project.checkpoints.find(candidate => candidate.id === project.currentCheckpointId)
  }

  private assertNoRunningBuild(project: AppProjectRecord): void {
    if (project.builds.some(build => build.status === 'running')) {
      throw new AppProjectError('Wait for the active build before changing source state.', 'APP_PROJECT_BUILD_ACTIVE')
    }
  }

  private reserveOperation(projectId: AppProjectId): () => void {
    if (this.operations.has(projectId)) {
      throw new AppProjectError('Another project operation is already running.', 'APP_PROJECT_BUILD_ACTIVE')
    }
    this.operations.add(projectId)
    return () => { this.operations.delete(projectId) }
  }

  private track(task: Promise<void>): void {
    this.tasks.add(task)
    void task.catch((error: unknown) => {
      this.ctx.logger.error(`app project background operation failed: ${String(error)}`)
    }).finally(() => { this.tasks.delete(task) })
  }

  private requireTable(): KvTable<AppProjectId, AppProjectRecord> {
    if (this.table === undefined) throw new Error('app project registry is not initialized')
    return this.table
  }

  private assertRevision(ref: AppProjectRef, current: AppProjectRecord): void {
    if (ref.revision !== current.revision) {
      throw new AppProjectError(
        `stale app project '${ref.id}' revision ${ref.revision}; current revision is ${current.revision}`,
        'APP_PROJECT_STALE_REVISION',
      )
    }
  }

  private transitionError(
    id: AppProjectId,
    phase: AppProjectPhase,
    operation: AppProjectOperation | 'accept-spec',
    allowed: readonly AppProjectPhase[],
  ): AppProjectError {
    return new AppProjectError(
      `cannot ${operation} app project '${id}' from phase '${phase}'; expected ${allowed.join(' or ')}`,
      'APP_PROJECT_INVALID_TRANSITION',
    )
  }

  private translateMissing(id: AppProjectId, error: unknown): Error {
    if (error instanceof Error && error.message.includes('has no record')) {
      return new AppProjectError(`unknown app project '${id}'`, 'APP_PROJECT_NOT_FOUND', { cause: error })
    }
    return error instanceof Error ? error : new Error(String(error))
  }

  private invalidInput(message: string, cause: unknown): AppProjectError {
    return new AppProjectError(message, 'APP_PROJECT_INVALID_SPEC', { cause })
  }

  private nextInstant(previous: string): string {
    return new Date(Math.max(Date.now(), Date.parse(previous))).toISOString()
  }

  private snapshot(id: AppProjectId, record: AppProjectRecord): AppProjectSnapshot {
    return { id, ...structuredClone(record) }
  }

  private publish(
    operation: AppProjectChangeOperation,
    id: AppProjectId,
    record: AppProjectRecord,
  ): AppProjectSnapshot {
    const project = this.snapshot(id, record)
    try {
      this.ctx.emit('app-project/changed', { operation, project })
    } catch (error) {
      this.ctx.logger.warn(`app-project/changed listener failed: ${String(error)}`)
    }
    return project
  }
}

export default AppProjectRegistry

function replaceRun(
  project: AppProjectRecord,
  runId: AppBuildRunId,
  replacement: AppProjectRecord['builds'][number],
): AppProjectRecord['builds'] {
  return project.builds.map(build => build.id === runId ? replacement : build)
}

function findRun(project: AppProjectRecord, runId: AppBuildRunId): AppProjectRecord['builds'][number] {
  const build = project.builds.find(candidate => candidate.id === runId)
  if (build === undefined) throw new AppProjectError(`Unknown app build '${runId}'.`, 'APP_PROJECT_RUNTIME_FAILED')
  return build
}

function buildBrief(project: AppProjectRecord, instruction?: string): string {
  if (project.spec === undefined) {
    throw new AppProjectError('Accept the Build Brief before generating.', 'APP_PROJECT_INVALID_TRANSITION')
  }
  return [
    `Build Brief: ${project.spec.name}`,
    'Execute this approved specification as a real application build in the current workspace.',
    instruction === undefined ? undefined : [
      'Owner-requested change for this run:',
      instruction,
      'Preserve working behavior that this request does not explicitly replace.',
    ].join('\n'),
    [
      'Required execution contract:',
      '- Work only inside the current workspace.',
      '- Create a runnable full-stack Next.js TypeScript application using the fixed nextjs-supabase-vercel-v1 preset.',
      '- Treat the AppSpec JSON below as the source of truth for product behavior, roles, entities, workflows, integrations, and acceptance criteria.',
      '- Implement files and run appropriate validation. Do not merely describe code or return a mockup.',
      '- Do not start a persistent development server; App Runtime owns preview lifecycle after the turn ends.',
      '- Never weaken authentication, authorization, row-level security, or secret handling to make a check pass.',
      '- When an external credential is unavailable, keep the integration boundary explicit and provide a safe local development path.',
    ].join('\n'),
    `Approved AppSpec revision ${project.spec.revision}:\n${JSON.stringify(project.spec, null, 2)}`,
  ].filter((section): section is string => section !== undefined).join('\n\n')
}

function turnEndMessage(reason: Exclude<TurnEndReason, { kind: 'completed' }>): string {
  switch (reason.kind) {
    case 'aborted': return `Generation was cancelled (${reason.reason.kind}). Start generation again when ready.`
    case 'blocked': return 'Generation needs your input or approval before it can continue.'
    case 'error': return `Harness failed: ${ownerMessage(reason.error)}`
    case 'max-tokens': return 'Generation reached its configured model limit. Review the run and continue with a smaller change.'
    case 'interrupted': return 'Generation was interrupted before the Harness completed. Start generation again.'
  }
}

function ownerMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim().length > 0) return error.message
  if (typeof error === 'string' && error.trim().length > 0) return error
  try {
    const detail = JSON.stringify(error)
    if (detail !== '{}') return detail
  } catch {
    // Fall through to the stable owner-facing default.
  }
  return 'The operation failed without a diagnostic message.'
}
