import { describe, expect, it, vi } from 'vitest'
import type {
  AcceptAppSpecRequest, AppProjectChanged, AppProjectSnapshot, ClientRemote,
} from '@deepseek-ai/dsh-api-remotes/client'
import { AppProjectProjection } from '../src/client/projection.ts'

const project = (revision: number, title = 'Studio'): AppProjectSnapshot => ({
  id: 'app-1' as AppProjectSnapshot['id'], revision, title, phase: revision === 1 ? 'draft' : 'specified',
  status: revision === 1 ? 'idle' : 'complete', builds: [], checkpoints: [],
  preview: { status: 'stopped', updatedAt: `2026-08-26T01:00:0${revision}.000Z` }, environments: [
    { name: 'development', status: 'unconfigured' },
    { name: 'preview', status: 'unconfigured' },
    { name: 'production', status: 'unconfigured' },
  ], releases: [], incidents: [], createdAt: '2026-08-26T01:00:00.000Z',
  updatedAt: `2026-08-26T01:00:0${revision}.000Z`,
})

const request = {} as AcceptAppSpecRequest

function remote(overrides: Partial<ClientRemote['appProjects']> = {}): ClientRemote['appProjects'] {
  return {
    list: vi.fn().mockResolvedValue({ ok: true, value: [] }),
    create: vi.fn().mockResolvedValue({ ok: true, value: project(1) }),
    acceptSpec: vi.fn().mockResolvedValue({ ok: true, value: project(2) }),
    startBuild: vi.fn().mockResolvedValue({ ok: true, value: project(2) }),
    restoreCheckpoint: vi.fn().mockResolvedValue({ ok: true, value: project(2) }),
    restartPreview: vi.fn().mockResolvedValue({ ok: true, value: project(2) }),
    get: vi.fn(), transition: vi.fn(), setStatus: vi.fn(),
    ...overrides,
  }
}

describe('AppProjectProjection', () => {
  it('loads, subscribes once, publishes committed events, and disposes', async () => {
    let listener: ((change: AppProjectChanged) => void) | undefined
    const stop = vi.fn()
    const list = vi.fn().mockResolvedValue({ ok: true, value: [project(1)] })
    const projection = new AppProjectProjection(remote({ list }), (next) => { listener = next; return stop })
    const changed = vi.fn()
    const unsubscribe = projection.subscribe(changed)
    const dispose = projection.start()
    await vi.waitFor(() => { expect(projection.getSnapshot().phase).toBe('ready') })
    expect(projection.getSnapshot().projects[0]?.revision).toBe(1)
    listener?.({ operation: 'spec-accepted', project: project(2) })
    expect(projection.getSnapshot().projects[0]?.revision).toBe(2)
    listener?.({ operation: 'created', project: project(1, 'stale') })
    expect(projection.getSnapshot().projects[0]?.title).toBe('Studio')
    unsubscribe()
    dispose()
    expect(stop).toHaveBeenCalledOnce()
    expect(changed).toHaveBeenCalled()
  })

  it('merges list races, refreshes an error, and exposes successful mutations', async () => {
    const pending = Promise.withResolvers<{ ok: true; value: AppProjectSnapshot[] }>()
    const api = remote({
      list: vi.fn()
        .mockReturnValueOnce(pending.promise)
        .mockResolvedValue({ ok: true, value: [project(2)] }),
    })
    let listener: ((change: AppProjectChanged) => void) | undefined
    const projection = new AppProjectProjection(api, (next) => { listener = next; return () => {} })
    projection.start()
    listener?.({ operation: 'spec-accepted', project: project(2) })
    pending.resolve({ ok: true, value: [project(1)] })
    await vi.waitFor(() => { expect(projection.getSnapshot().phase).toBe('ready') })
    expect(projection.getSnapshot().projects[0]?.revision).toBe(2)
    await expect(projection.create('Studio')).resolves.toMatchObject({ revision: 1 })
    await expect(projection.acceptSpec(project(1), request)).resolves.toMatchObject({ revision: 2 })
    await expect(projection.startBuild(project(1), 'session-1' as never, 'Make the mobile flow shorter.')).resolves.toMatchObject({ revision: 2 })
    expect(api.startBuild).toHaveBeenCalledWith(
      'session-1', { id: project(1).id, revision: 1 }, 'Make the mobile flow shorter.',
    )
    await expect(projection.restoreCheckpoint(project(1), 'checkpoint-1' as never)).resolves.toMatchObject({ revision: 2 })
    await expect(projection.restartPreview(project(1))).resolves.toMatchObject({ revision: 2 })
    await projection.refresh()

    const failed = new AppProjectProjection(remote({
      list: vi.fn().mockResolvedValue({ ok: false, error: { code: 'offline', message: 'offline' } }),
    }), () => () => {})
    await failed.refresh()
    expect(failed.getSnapshot()).toMatchObject({ phase: 'error', error: 'offline' })
  })

  it('orders equal timestamps by durable identifier', async () => {
    const second = { ...project(1), id: 'app-2' as AppProjectSnapshot['id'] }
    const projection = new AppProjectProjection(remote({
      list: vi.fn().mockResolvedValue({ ok: true, value: [second, project(1)] }),
    }), () => () => {})
    await projection.refresh()
    expect(projection.getSnapshot().projects.map(item => item.id)).toEqual(['app-1', 'app-2'])
  })

  it('throws mutation transport envelopes without adopting them', async () => {
    const failure = { ok: false as const, error: { code: 'failure', message: 'not available' } }
    const projection = new AppProjectProjection(remote({
      create: vi.fn().mockResolvedValue(failure),
      acceptSpec: vi.fn().mockResolvedValue(failure),
    }), () => () => {})
    await expect(projection.create('Studio')).rejects.toThrow('not available')
    await expect(projection.acceptSpec(project(1), request)).rejects.toThrow('not available')
  })
})
