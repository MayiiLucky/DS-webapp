/**
 * Durable App Builder project registry (`ctx.appProjects`). It owns accepted
 * specifications, compare-and-set project mutations, lifecycle transitions,
 * and the presentation-independent status consumed by desktop surfaces.
 * @module @deepseek-ai/dsh-app-project
 */

import { randomUUID } from 'node:crypto'
import { Context, Service } from '@deepseek-ai/cordis'
import type { KvTable } from '@deepseek-ai/dsh-storage-domain'
import { ZodError } from 'zod'
import { appProjectDomainSpec, appProjectRecordSchema, appSpecSchema } from './schema.ts'
import type { AppProjectRecord } from './schema.ts'
import type {
  AcceptAppSpecRequest,
  AppBuilderStatus,
  AppIncidentId as AppIncidentIdBrand,
  AppProjectChangeOperation,
  AppProjectId as AppProjectIdBrand,
  AppProjectOperation,
  AppProjectPhase,
  AppProjectRef,
  AppProjectSnapshot,
  AppReleaseId as AppReleaseIdBrand,
  AppSpec,
  AppSpecKey as AppSpecKeyBrand,
  AppStatusDetail,
  CreateAppProjectRequest,
} from './types.ts'

export { appProjectDomainSpec, appProjectRecordSchema, appSpecSchema } from './schema.ts'
export type { AppProjectRecord } from './schema.ts'
export type {
  AcceptAppSpecRequest,
  AppAcceptanceScenario,
  AppBuilderStatus,
  AppCloudCapability,
  AppCloudResourceRequirement,
  AppEnvironmentName,
  AppEnvironmentSnapshot,
  AppEnvironmentStatus,
  AppEntitySpec,
  AppFamily,
  AppFieldKind,
  AppFieldSpec,
  AppIncidentSnapshot,
  AppIntegrationSpec,
  AppPageSpec,
  AppPermissionSpec,
  AppProjectChanged,
  AppProjectChangeOperation,
  AppProjectOperation,
  AppProjectPhase,
  AppProjectRef,
  AppProjectSnapshot,
  AppReleaseSnapshot,
  AppRoleSpec,
  AppSpec,
  AppStatusDetail,
  AppTechnologyPreset,
  AppWorkflowSpec,
  AppWorkflowStepSpec,
  CreateAppProjectRequest,
} from './types.ts'

/** Identifies one App Builder project. */
export type AppProjectId = AppProjectIdBrand

/**
 * Brand a raw string as an {@link AppProjectId}; durable parsing validates records separately.
 * @param id - Raw project identity.
 * @returns the branded project identity.
 */
export function AppProjectId(id: string): AppProjectId {
  return id as AppProjectId
}

/** Identifies one App Builder release. */
export type AppReleaseId = AppReleaseIdBrand

/**
 * Brand a raw string as an {@link AppReleaseId}.
 * @param id - Raw release identity.
 * @returns the branded release identity.
 */
export function AppReleaseId(id: string): AppReleaseId {
  return id as AppReleaseId
}

/** Identifies one App Builder incident. */
export type AppIncidentId = AppIncidentIdBrand

/**
 * Brand a raw string as an {@link AppIncidentId}.
 * @param id - Raw incident identity.
 * @returns the branded incident identity.
 */
export function AppIncidentId(id: string): AppIncidentId {
  return id as AppIncidentId
}

/** Identifies an item within one accepted AppSpec. */
export type AppSpecKey = AppSpecKeyBrand

/**
 * Brand a raw string as an {@link AppSpecKey}; AppSpec acceptance validates key syntax.
 * @param id - Raw specification-local identity.
 * @returns the branded specification key.
 */
export function AppSpecKey(id: string): AppSpecKey {
  return id as AppSpecKey
}

/** Stable failure categories returned by registry operations. */
export type AppProjectErrorCode =
  | 'APP_PROJECT_NOT_FOUND'
  | 'APP_PROJECT_STALE_REVISION'
  | 'APP_PROJECT_INVALID_SPEC'
  | 'APP_PROJECT_INVALID_TRANSITION'
  | 'APP_PROJECT_INVALID_STATUS'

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
export class AppProjectRegistry extends Service {
  static inject = ['storageDomain']

  private table?: KvTable<AppProjectId, AppProjectRecord>

  constructor(ctx: Context) {
    super(ctx, 'appProjects')
  }

  /** Open the App Builder project domain and bind its lifetime to this service. */
  protected async [Service.init](): Promise<void> {
    const domain = await this.ctx.storageDomain.open(appProjectDomainSpec)
    this.ctx.effect(() => () => domain.close(), 'appProject.domainClose')
    this.table = domain.table('projects')
  }

  /**
   * Create one durable draft with the fixed environment set.
   * @param request - Non-empty project title.
   * @returns the committed detached snapshot.
   * @throws {@link AppProjectError} with `APP_PROJECT_INVALID_SPEC` for invalid input.
   */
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
  get(id: AppProjectId): AppProjectSnapshot | undefined {
    const record = this.requireTable().get(id)
    return record === undefined ? undefined : this.snapshot(id, record)
  }

  /**
   * List detached projects by creation instant, then id.
   * @returns a fresh ordered array.
   */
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
   * Apply one service-owned lifecycle transition and its corresponding status.
   * @param ref - Exact current project revision.
   * @param operation - Generation, preview, production, or archive transition.
   * @returns the committed detached snapshot.
   * @throws {@link AppProjectError} for unknown/stale projects or a disallowed phase.
   */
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
