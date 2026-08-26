import { afterEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import Storage from '@deepseek-ai/dsh-storage'
import { DomainFacility } from '@deepseek-ai/dsh-storage-domain'
import InvariantRegistry from '@deepseek-ai/dsh-invariants'
import { remoteMethods } from '@deepseek-ai/dsh-typert-protocol'
import { MemoryMediaPool, MemoryStorageBackend } from '../../../storage/storage-domain/tests/helpers/memory-backend.ts'
import * as AppProjectInvariant from '../src/invariant.ts'
import AppProjectRegistry, {
  AppIncidentId,
  AppProjectError,
  AppProjectId,
  AppReleaseId,
  AppSpecKey,
  appProjectRecordSchema,
  appSpecSchema,
} from '../src/index.ts'
import type { AcceptAppSpecRequest, AppProjectRef } from '../src/index.ts'

async function harness(
  pool = new MemoryMediaPool(),
  services: { readonly appRuntime?: object; readonly agents?: object } = {},
) {
  const ctx = new Context()
  await ctx.plugin(Storage)
  ctx.storage.backend.register('memory', new MemoryStorageBackend(pool))
  const domains = new DomainFacility(ctx, { backend: 'memory', routes: {} })
  ctx.storage.mount('domain', domains)
  ctx.provide('storageDomain', domains)
  ctx.provide('appRuntime', (services.appRuntime ?? {}) as never)
  ctx.provide('agents', (services.agents ?? { get: () => undefined }) as never)
  await ctx.plugin(AppProjectRegistry)
  return { ctx, pool, projects: ctx.appProjects }
}

function spec(overrides: Partial<AcceptAppSpecRequest> = {}): AcceptAppSpecRequest {
  return {
    family: 'transactional',
    name: 'Booking Studio',
    description: 'Members book classes and staff manage capacity.',
    roles: [
      { key: AppSpecKey('member'), name: 'Member' },
      { key: AppSpecKey('staff'), name: 'Staff' },
    ],
    entities: [{
      key: AppSpecKey('booking'),
      name: 'Booking',
      fields: [
        { key: AppSpecKey('member-name'), name: 'Member name', kind: 'text', required: true },
      ],
    }],
    pages: [{
      key: AppSpecKey('schedule'),
      path: '/schedule',
      title: 'Schedule',
      allowedRoles: [AppSpecKey('member'), AppSpecKey('staff')],
    }],
    permissions: [{
      role: AppSpecKey('member'),
      entity: AppSpecKey('booking'),
      actions: ['create', 'read', 'delete'],
    }],
    workflows: [{
      key: AppSpecKey('confirm-booking'),
      name: 'Confirm booking',
      trigger: 'A member submits an available class.',
      steps: [{
        key: AppSpecKey('save-booking'),
        kind: 'data',
        description: 'Create the booking record.',
      }],
    }],
    integrations: [],
    cloudResources: [
      {
        key: AppSpecKey('preview-database'),
        capability: 'database',
        environment: 'preview',
        required: true,
      },
      {
        key: AppSpecKey('production-deployment'),
        capability: 'deployment',
        environment: 'production',
        required: true,
      },
    ],
    acceptanceScenarios: [{
      key: AppSpecKey('member-books-class'),
      name: 'Member books an available class',
      steps: ['Sign in as a member.', 'Open the schedule.', 'Book an available class.'],
      expected: 'The booking appears in the member schedule and reduces capacity.',
    }],
    ...overrides,
  }
}

describe('App Project Remote contract', () => {
  it('publishes the complete registry method roster under one namespace', async () => {
    const { ctx, projects } = await harness()
    expect(projects.typertRemote.namespace).toBe('appProjects')
    expect(remoteMethods(projects).map(marker => marker.method)).toEqual([
      'create', 'get', 'list', 'acceptSpec', 'startBuild', 'restoreCheckpoint', 'restartPreview',
      'transition', 'setStatus',
    ])
    await ctx.fiber.dispose()
  })
})

function versionedSpec(overrides: Partial<AcceptAppSpecRequest> = {}) {
  return {
    ...spec(overrides),
    schemaVersion: 1,
    revision: 1,
    preset: 'nextjs-supabase-vercel-v1',
    environments: ['development', 'preview', 'production'],
  } as const
}

const contexts: Context[] = []

afterEach(async () => {
  vi.restoreAllMocks()
  await Promise.all(contexts.splice(0).map(ctx => ctx.fiber.dispose()))
})

describe('AppProjectRegistry persistence and acceptance', () => {
  it('creates a durable detached draft and restores it through a fresh registry', async () => {
    const first = await harness()
    contexts.push(first.ctx)
    const changed = vi.fn()
    first.ctx.on('app-project/changed', changed)

    const project = await first.projects.create({ title: 'Booking Studio' })
    expect(project).toMatchObject({
      revision: 1,
      title: 'Booking Studio',
      phase: 'draft',
      status: 'idle',
      builds: [],
      checkpoints: [],
      preview: { status: 'stopped' },
      environments: [
        { name: 'development', status: 'unconfigured' },
        { name: 'preview', status: 'unconfigured' },
        { name: 'production', status: 'unconfigured' },
      ],
    })
    expect(changed).toHaveBeenCalledWith({ operation: 'created', project })

    ;(project.environments[0] as { status: string }).status = 'ready'
    expect(first.projects.get(project.id)?.environments[0]?.status).toBe('unconfigured')

    await first.ctx.fiber.dispose()
    contexts.splice(contexts.indexOf(first.ctx), 1)
    const second = await harness(first.pool)
    contexts.push(second.ctx)
    expect(second.projects.get(project.id)).toMatchObject({
      id: project.id,
      revision: 1,
      title: 'Booking Studio',
      phase: 'draft',
    })
  })

  it('accepts a validated spec with service-owned metadata and rejects a stale writer', async () => {
    const { ctx, projects } = await harness()
    contexts.push(ctx)
    const draft = await projects.create({ title: 'Booking Studio' })
    const accepted = await projects.acceptSpec(draft, spec())

    expect(accepted).toMatchObject({ revision: 2, phase: 'specified', status: 'complete' })
    expect(accepted.spec).toMatchObject({
      schemaVersion: 1,
      revision: 1,
      preset: 'nextjs-supabase-vercel-v1',
      environments: ['development', 'preview', 'production'],
    })

    await expect(projects.acceptSpec(draft, spec())).rejects.toMatchObject({
      code: 'APP_PROJECT_STALE_REVISION',
    })
    expect(projects.get(draft.id)?.revision).toBe(2)

    const revised = await projects.acceptSpec(accepted, spec({ description: 'Revised purpose.' }))
    expect(revised).toMatchObject({ revision: 3, spec: { revision: 2 } })
  })

  it('rejects invalid references before persistence and leaves the draft unchanged', async () => {
    const { ctx, projects } = await harness()
    contexts.push(ctx)
    const draft = await projects.create({ title: 'Booking Studio' })

    await expect(projects.acceptSpec(draft, spec({
      permissions: [{
        role: AppSpecKey('missing-role'),
        entity: AppSpecKey('booking'),
        actions: ['read'],
      }],
    }))).rejects.toMatchObject({ code: 'APP_PROJECT_INVALID_SPEC' })
    expect(projects.get(draft.id)).toMatchObject({ revision: 1, phase: 'draft' })
    expect(projects.get(draft.id)?.spec).toBeUndefined()
  })

  it('returns a stable not-found error for mutations of an unknown id', async () => {
    const { ctx, projects } = await harness()
    contexts.push(ctx)
    const missing: AppProjectRef = { id: AppProjectId('app-missing'), revision: 1 }

    await expect(projects.transition(missing, 'begin-generation')).rejects.toMatchObject({
      code: 'APP_PROJECT_NOT_FOUND',
    })
    await expect(projects.setStatus(missing, 'idle')).rejects.toMatchObject({
      code: 'APP_PROJECT_NOT_FOUND',
    })
    expect(projects.get(missing.id)).toBeUndefined()
  })

  it('validates draft titles and lists detached projects in deterministic order', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-08-25T00:00:00.000Z'))
    const { ctx, projects } = await harness()
    contexts.push(ctx)

    await expect(projects.create({ title: ' ' })).rejects.toMatchObject({
      code: 'APP_PROJECT_INVALID_SPEC',
    })
    const first = await projects.create({ title: 'First' })
    const second = await projects.create({ title: 'Second' })
    vi.setSystemTime(new Date('2026-08-25T00:00:01.000Z'))
    const third = await projects.create({ title: 'Third' })

    const equalTime = [first, second].sort((left, right) => String(left.id).localeCompare(String(right.id)))
    expect(projects.list().map(project => project.id)).toEqual([...equalTime.map(project => project.id), third.id])
    expect(AppReleaseId('release-1')).toBe('release-1')
    expect(AppIncidentId('incident-1')).toBe('incident-1')
    vi.useRealTimers()
  })
})

describe('AppProjectRegistry generation loop', () => {
  function generationHarness(options: { failResultCheckpoint?: boolean } = {}) {
    const followup = vi.fn<(message: unknown) => void>()
    const session = {
      id: 'session-build-1',
      header: { cwd: 'C:\\apps\\booking-studio' },
      events: [],
    }
    const agent = { id: session.id, status: 'idle', session, followup }
    let checkpointCall = 0
    const readyPreview = {
      status: 'ready', url: 'http://127.0.0.1:4173', updatedAt: '2026-08-26T02:02:00.000Z',
    } as const
    const appRuntime = {
      stopPreview: vi.fn().mockResolvedValue(undefined),
      claimWorkspace: vi.fn().mockResolvedValue(session.header.cwd),
      checkpoint: vi.fn(async () => {
        checkpointCall += 1
        if (checkpointCall === 2 && options.failResultCheckpoint === true) throw new Error('git result failed')
        return checkpointCall === 1
          ? { revision: 'revision-baseline', changes: [], createdAt: '2026-08-26T02:00:00.000Z' }
          : {
            revision: 'revision-result',
            changes: [{ path: 'app/page.tsx', operation: 'added' }],
            createdAt: '2026-08-26T02:01:00.000Z',
          }
      }),
      restore: vi.fn().mockResolvedValue(undefined),
      startPreview: vi.fn().mockResolvedValue(readyPreview),
      getPreview: vi.fn().mockReturnValue(readyPreview),
    }
    return { agent, appRuntime, followup, session }
  }

  it('turns the accepted AppSpec into one Harness turn, file checkpoint, and ready preview', async () => {
    const generation = generationHarness()
    const result = await harness(new MemoryMediaPool(), {
      appRuntime: generation.appRuntime,
      agents: { get: () => generation.agent },
    })
    contexts.push(result.ctx)
    const draft = await result.projects.create({ title: 'Booking Studio' })
    const specified = await result.projects.acceptSpec(draft, spec())
    const running = await result.projects.startBuild(
      generation.agent as never, specified, 'Make booking mobile-first and keep the current data flow.',
    )

    expect(running).toMatchObject({ phase: 'generating', status: 'working' })
    expect(running.builds.at(-1)).toMatchObject({
      status: 'running', stage: 'harness', instruction: 'Make booking mobile-first and keep the current data flow.',
    })
    const prompt = generation.followup.mock.calls[0]?.[0]
    expect(JSON.stringify(prompt)).toContain('Approved AppSpec revision 1')
    expect(JSON.stringify(prompt)).toContain('Do not start a persistent development server')
    expect(JSON.stringify(prompt)).toContain('Owner-requested change for this run')
    expect(JSON.stringify(prompt)).toContain('Make booking mobile-first and keep the current data flow.')
    expect(JSON.stringify(prompt)).toContain('Preserve working behavior')

    result.ctx.emit('session/event', generation.session as never, {
      type: 'turn/end', seq: running.builds.at(-1)!.startSeq, time: Date.now(), data: { turn: 1, reason: { kind: 'completed' } },
    })
    await vi.waitFor(() => {
      expect(result.projects.get(draft.id)).toMatchObject({
        phase: 'preview-ready', status: 'complete', preview: { status: 'ready', url: 'http://127.0.0.1:4173' },
      })
    })
    const complete = result.projects.get(draft.id)!
    expect(complete.builds.at(-1)).toMatchObject({
      status: 'succeeded', stage: 'complete', changes: [{ path: 'app/page.tsx', operation: 'added' }],
    })
    expect(complete.checkpoints).toHaveLength(2)
  })

  it('restores the exact baseline when generated files cannot be checkpointed', async () => {
    const generation = generationHarness({ failResultCheckpoint: true })
    const result = await harness(new MemoryMediaPool(), {
      appRuntime: generation.appRuntime,
      agents: { get: () => generation.agent },
    })
    contexts.push(result.ctx)
    const draft = await result.projects.create({ title: 'Booking Studio' })
    const specified = await result.projects.acceptSpec(draft, spec())
    const running = await result.projects.startBuild(generation.agent as never, specified)
    result.ctx.emit('session/event', generation.session as never, {
      type: 'turn/end', seq: running.builds.at(-1)!.startSeq, time: Date.now(), data: { turn: 1, reason: { kind: 'completed' } },
    })
    await vi.waitFor(() => { expect(result.projects.get(draft.id)?.status).toBe('failed') })
    expect(generation.appRuntime.restore).toHaveBeenCalledWith(
      String(draft.id), generation.session.header.cwd, 'revision-baseline',
    )
    expect(result.projects.get(draft.id)).toMatchObject({
      phase: 'specified', statusDetail: { code: 'checkpoint-failed' }, preview: { status: 'stopped' },
    })
  })

  it('restores partial files when the Harness turn ends without completion', async () => {
    const generation = generationHarness()
    const result = await harness(new MemoryMediaPool(), {
      appRuntime: generation.appRuntime,
      agents: { get: () => generation.agent },
    })
    contexts.push(result.ctx)
    const draft = await result.projects.create({ title: 'Booking Studio' })
    const specified = await result.projects.acceptSpec(draft, spec())
    const running = await result.projects.startBuild(generation.agent as never, specified)
    result.ctx.emit('session/event', generation.session as never, {
      type: 'turn/end',
      seq: running.builds.at(-1)!.startSeq,
      time: Date.now(),
      data: { turn: 1, reason: { kind: 'error', error: { code: 'SERVER', message: 'provider unavailable' } } },
    })
    await vi.waitFor(() => { expect(result.projects.get(draft.id)?.status).toBe('failed') })
    expect(generation.appRuntime.restore).toHaveBeenCalledWith(
      String(draft.id), generation.session.header.cwd, 'revision-baseline',
    )
    expect(generation.appRuntime.checkpoint).toHaveBeenCalledTimes(1)
    expect(result.projects.get(draft.id)).toMatchObject({
      phase: 'specified', statusDetail: { code: 'harness-failed' }, preview: { status: 'stopped' },
    })
  })

  it('does not retain preview-ready when the managed process already exited', async () => {
    const generation = generationHarness()
    generation.appRuntime.getPreview.mockReturnValue({
      status: 'failed', detail: 'Preview process exited with code 1.', updatedAt: '2026-08-26T02:02:01.000Z',
    })
    const result = await harness(new MemoryMediaPool(), {
      appRuntime: generation.appRuntime,
      agents: { get: () => generation.agent },
    })
    contexts.push(result.ctx)
    const draft = await result.projects.create({ title: 'Booking Studio' })
    const specified = await result.projects.acceptSpec(draft, spec())
    const running = await result.projects.startBuild(generation.agent as never, specified)
    result.ctx.emit('session/event', generation.session as never, {
      type: 'turn/end', seq: running.builds.at(-1)!.startSeq, time: Date.now(), data: { turn: 1, reason: { kind: 'completed' } },
    })
    await vi.waitFor(() => {
      expect(result.projects.get(draft.id)).toMatchObject({
        phase: 'preview-ready',
        status: 'failed',
        statusDetail: { code: 'preview-exited' },
        preview: { status: 'failed' },
      })
    })
  })
})

describe('AppProjectRegistry lifecycle and status', () => {
  it('enforces the generation, preview, production, and archive path', async () => {
    const { ctx, projects } = await harness()
    contexts.push(ctx)
    const draft = await projects.create({ title: 'Booking Studio' })
    const specified = await projects.acceptSpec(draft, spec())

    await expect(projects.transition(specified, 'mark-preview-ready')).rejects.toMatchObject({
      code: 'APP_PROJECT_INVALID_TRANSITION',
    })
    const generating = await projects.transition(specified, 'begin-generation')
    expect(generating).toMatchObject({ phase: 'generating', status: 'working', revision: 3 })
    await expect(projects.acceptSpec(generating, spec())).rejects.toMatchObject({
      code: 'APP_PROJECT_INVALID_TRANSITION',
    })
    const preview = await projects.transition(generating, 'mark-preview-ready')
    expect(preview).toMatchObject({ phase: 'preview-ready', status: 'complete', revision: 4 })
    const production = await projects.transition(preview, 'promote-production')
    expect(production).toMatchObject({ phase: 'production', status: 'complete', revision: 5 })
    const archived = await projects.transition(production, 'archive')
    expect(archived).toMatchObject({ phase: 'archived', status: 'idle', revision: 6 })

    await expect(projects.transition(archived, 'begin-generation')).rejects.toMatchObject({
      code: 'APP_PROJECT_INVALID_TRANSITION',
    })
  })

  it('requires details only for waiting and failed and keeps archived projects idle', async () => {
    const { ctx, projects } = await harness()
    contexts.push(ctx)
    const draft = await projects.create({ title: 'Booking Studio' })

    await expect(projects.setStatus(draft, 'failed')).rejects.toMatchObject({
      code: 'APP_PROJECT_INVALID_STATUS',
    })
    const failed = await projects.setStatus(draft, 'failed', {
      code: 'dependency-install',
      message: 'Dependency installation failed.',
    })
    expect(failed).toMatchObject({
      revision: 2,
      status: 'failed',
      statusDetail: { code: 'dependency-install' },
    })
    await expect(projects.setStatus(failed, 'idle', {
      code: 'unexpected-detail',
      message: 'This detail must be rejected.',
    })).rejects.toMatchObject({ code: 'APP_PROJECT_INVALID_STATUS' })

    const recovered = await projects.setStatus(failed, 'idle')
    const archived = await projects.transition(recovered, 'archive')
    await expect(projects.setStatus(archived, 'working')).rejects.toMatchObject({
      code: 'APP_PROJECT_INVALID_STATUS',
    })
  })

  it('contains post-commit listener failures and retains the durable mutation', async () => {
    const { ctx, projects } = await harness()
    contexts.push(ctx)
    ctx.on('app-project/changed', () => { throw new Error('observer failed') })

    const project = await projects.create({ title: 'Booking Studio' })
    expect(projects.get(project.id)).toMatchObject({ id: project.id, revision: 1 })
  })
})

describe('app project durable schema', () => {
  it('rejects inconsistent incident resolution and environment ordering', () => {
    const base = {
      revision: 1,
      title: 'Booking Studio',
      phase: 'draft',
      status: 'idle',
      builds: [],
      checkpoints: [],
      preview: { status: 'stopped', updatedAt: '2026-08-25T00:00:00.000Z' },
      environments: [
        { name: 'preview', status: 'ready' },
        { name: 'development', status: 'ready' },
        { name: 'production', status: 'unconfigured' },
      ],
      releases: [],
      incidents: [{
        id: 'incident-1',
        environment: 'production',
        status: 'resolved',
        severity: 'outage',
        affectedBehavior: 'Members cannot book.',
        summary: 'Booking requests fail.',
        createdAt: '2026-08-25T00:00:00.000Z',
      }],
      createdAt: '2026-08-25T00:00:00.000Z',
      updatedAt: '2026-08-25T00:00:00.000Z',
    }
    expect(appProjectRecordSchema.safeParse(base).success).toBe(false)
  })

  it('uses AppProjectError for expected domain failures', () => {
    const error = new AppProjectError('expected', 'APP_PROJECT_INVALID_SPEC')
    expect(error).toMatchObject({ name: 'AppProjectError', code: 'APP_PROJECT_INVALID_SPEC' })
  })

  it('fails closed before initialization and preserves unrelated storage failures', async () => {
    const projects = new AppProjectRegistry(new Context())
    expect(() => projects.get(AppProjectId('app-before-init'))).toThrow(/not initialized/)

    const internals = projects as unknown as {
      table?: { update: () => Promise<never> }
      translateMissing(id: ReturnType<typeof AppProjectId>, error: unknown): Error
    }
    const storageFailure = new Error('storage backend unavailable')
    internals.table = { update: async () => { throw storageFailure } }
    await expect(projects.acceptSpec(
      { id: AppProjectId('app-1'), revision: 1 },
      spec(),
    )).rejects.toBe(storageFailure)
    expect(internals.translateMissing(AppProjectId('app-1'), 'storage backend unavailable')).toEqual(
      new Error('storage backend unavailable'),
    )
  })

  it.each([
    ['relation without a target', {
      entities: [{
        key: AppSpecKey('booking'),
        name: 'Booking',
        fields: [{ key: AppSpecKey('member'), name: 'Member', kind: 'relation', required: true }],
      }],
    }],
    ['non-relation with a target', {
      entities: [{
        key: AppSpecKey('booking'),
        name: 'Booking',
        fields: [{
          key: AppSpecKey('member'),
          name: 'Member',
          kind: 'text',
          required: true,
          relationEntity: AppSpecKey('booking'),
        }],
      }],
    }],
    ['duplicate page key and path', {
      pages: [
        { key: AppSpecKey('schedule'), path: '/schedule', title: 'One', allowedRoles: [] },
        { key: AppSpecKey('schedule'), path: '/schedule', title: 'Two', allowedRoles: [] },
      ],
    }],
    ['unknown page role', {
      pages: [{
        key: AppSpecKey('schedule'),
        path: '/schedule',
        title: 'Schedule',
        allowedRoles: [AppSpecKey('missing')],
      }],
    }],
    ['unknown permission references', {
      permissions: [{
        role: AppSpecKey('missing-role'),
        entity: AppSpecKey('missing-entity'),
        actions: ['read'],
      }],
    }],
    ['unknown relation target and duplicate field key', {
      entities: [{
        key: AppSpecKey('booking'),
        name: 'Booking',
        fields: [
          {
            key: AppSpecKey('member'),
            name: 'Member',
            kind: 'relation',
            required: true,
            relationEntity: AppSpecKey('missing'),
          },
          { key: AppSpecKey('member'), name: 'Member copy', kind: 'text', required: false },
        ],
      }],
    }],
  ])('rejects %s', (_label, overrides) => {
    expect(appSpecSchema.safeParse(versionedSpec(overrides as Partial<AcceptAppSpecRequest>)).success).toBe(false)
  })

  it.each([
    { status: 'waiting', statusDetail: undefined },
    { status: 'idle', statusDetail: { code: 'unexpected', message: 'Not allowed.' } },
    { phase: 'specified', spec: undefined },
  ])('rejects inconsistent project fields %#', (overrides) => {
    expect(appProjectRecordSchema.safeParse({
      revision: 1,
      title: 'Booking Studio',
      phase: 'draft',
      status: 'idle',
      builds: [],
      checkpoints: [],
      preview: { status: 'stopped', updatedAt: '2026-08-25T00:00:00.000Z' },
      environments: [
        { name: 'development', status: 'ready' },
        { name: 'preview', status: 'ready' },
        { name: 'production', status: 'unconfigured' },
      ],
      releases: [],
      incidents: [],
      createdAt: '2026-08-25T00:00:00.000Z',
      updatedAt: '2026-08-25T00:00:00.000Z',
      ...overrides,
    }).success).toBe(false)
  })

  it('accepts release and resolved-incident identities and rejects an open incident with resolvedAt', () => {
    const base = {
      revision: 1,
      title: 'Booking Studio',
      phase: 'draft',
      status: 'idle',
      builds: [],
      checkpoints: [],
      preview: { status: 'stopped', updatedAt: '2026-08-25T00:00:00.000Z' },
      environments: [
        { name: 'development', status: 'ready' },
        { name: 'preview', status: 'ready' },
        { name: 'production', status: 'unconfigured' },
      ],
      releases: [{
        id: 'release-1',
        environment: 'preview',
        sourceRevision: 'abc123',
        specRevision: 1,
        migrations: [],
        health: 'healthy',
        createdAt: '2026-08-25T00:00:00.000Z',
      }],
      incidents: [{
        id: 'incident-1',
        environment: 'preview',
        status: 'resolved',
        severity: 'degraded',
        affectedBehavior: 'Schedule is slow.',
        summary: 'Queries exceeded the target latency.',
        createdAt: '2026-08-25T00:00:00.000Z',
        resolvedAt: '2026-08-25T00:01:00.000Z',
      }],
      createdAt: '2026-08-25T00:00:00.000Z',
      updatedAt: '2026-08-25T00:00:00.000Z',
    }
    expect(appProjectRecordSchema.safeParse(base).success).toBe(true)
    expect(appProjectRecordSchema.safeParse({
      ...base,
      incidents: [{ ...base.incidents[0], status: 'open' }],
    }).success).toBe(false)
  })
})

describe('app project invariant', () => {
  async function invariantHarness(revision?: number) {
    const ctx = new Context()
    await ctx.plugin(InvariantRegistry)
    ctx.provide('appProjects', {
      get: () => revision === undefined ? undefined : { revision },
    })
    await ctx.plugin(AppProjectInvariant)
    return ctx
  }

  it('accepts matching puts and ignores foreign domain locations', async () => {
    const ctx = await invariantHarness(2)
    expect(() => {
      ctx.emit('domain/changed', {
        domain: 'app_project', table: 'projects', key: 'app-1', operation: 'put', value: { revision: 2 },
      })
    }).not.toThrow()
    expect(() => {
      ctx.emit('domain/changed', {
        domain: 'other', table: 'projects', key: 'app-1', operation: 'deleted',
      })
    }).not.toThrow()
    expect(() => {
      ctx.emit('domain/changed', {
        domain: 'app_project', table: 'other', key: 'app-1', operation: 'deleted',
      })
    }).not.toThrow()
  })

  it('rejects deletion and unpublished or malformed durable revisions', async () => {
    const current = await invariantHarness(2)
    expect(() => {
      current.emit('domain/changed', {
        domain: 'app_project', table: 'projects', key: 'app-1', operation: 'deleted',
      })
    }).toThrow(/deleted outside/)
    expect(() => {
      current.emit('domain/changed', {
        domain: 'app_project', table: 'projects', key: 'app-1', operation: 'put', value: 'invalid',
      })
    }).toThrow(/not published/)

    const missing = await invariantHarness()
    expect(() => {
      missing.emit('domain/changed', {
        domain: 'app_project', table: 'projects', key: 'app-1', operation: 'put', value: { revision: 2 },
      })
    }).toThrow(/not published/)
  })
})
