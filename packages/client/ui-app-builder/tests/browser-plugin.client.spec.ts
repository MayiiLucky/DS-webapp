import { Context, Service } from '@deepseek-ai/cordis'
import { describe, expect, it, vi } from 'vitest'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import { SlotRegistry } from '@deepseek-ai/dsh-client-runtime/client'
import { apply, inject } from '../src/client/index.ts'
import { AppBuilderWorkbench } from '../src/client/AppBuilderWorkbench.tsx'
import { apply as applyHost } from '../src/index.ts'

const project = {
  id: 'app-1', revision: 1, title: 'Studio', phase: 'draft', status: 'idle',
  builds: [], checkpoints: [], preview: { status: 'stopped', updatedAt: '2026-08-26T01:00:00.000Z' },
  environments: [], releases: [], incidents: [],
  createdAt: '2026-08-26T01:00:00.000Z', updatedAt: '2026-08-26T01:00:00.000Z',
}

class RemoteService extends Service {
  readonly appProjects = {
    list: vi.fn().mockResolvedValue({ ok: true, value: [] }),
    create: vi.fn().mockResolvedValue({ ok: true, value: project }), get: vi.fn(),
    acceptSpec: vi.fn().mockResolvedValue({ ok: true, value: { ...project, revision: 2 } }),
    startBuild: vi.fn().mockResolvedValue({ ok: true, value: { ...project, revision: 2 } }),
    restoreCheckpoint: vi.fn().mockResolvedValue({ ok: true, value: { ...project, revision: 2 } }),
    restartPreview: vi.fn().mockResolvedValue({ ok: true, value: { ...project, revision: 2 } }),
    transition: vi.fn(), setStatus: vi.fn(),
  }
  readonly onProjectChanged = vi.fn((_listener: (...args: never[]) => void): (() => void) => () => {})

  constructor(ctx: Context) {
    super(ctx, 'remote')
  }

  $on(event: string, listener: (...args: never[]) => void): () => void {
    expect(event).toBe('app-project/changed')
    return this.onProjectChanged(listener)
  }
}

async function bench() {
  const ctx = new Context()
  await ctx.plugin(SlotRegistry).await()
  const locale = new LocaleRuntime(ctx)
  ctx.provide('locale', locale)
  const remote = new RemoteService(ctx)
  ctx.provide('remote.appProjects', remote.appProjects)
  const workspaces = {
    pickDirectory: vi.fn().mockResolvedValue('C:\\apps\\studio'),
    create: vi.fn().mockResolvedValue({ workspaceId: 'workspace-1' }),
    connectWorkspace: vi.fn().mockResolvedValue('session-1'),
  }
  ctx.provide('workspaces', workspaces as never)
  const slots = ctx.get('slots') as SlotRegistry
  slots.register({
    name: 'root',
    children: { conversation: { kind: 'single', scope: 'session-maybe' } },
  } as never, () => null)
  return { ctx, locale, remote, slots, workspaces }
}

describe('ui-app-builder browser plugin', () => {
  it('declares its exact services and registers the workbench lazily', async () => {
    applyHost()
    expect(inject).toEqual(['slots', 'locale', 'remote', 'remote.appProjects', 'workspaces'])
    const b = await bench()
    const fiber = b.ctx.plugin({ inject: [...inject], apply })
    await fiber.await()
    const entry = b.slots.entries('conversation')[0]!
    expect(entry.component).toBe(AppBuilderWorkbench)
    expect(entry.locale).toBe('appBuilder')
    const face = (entry.inject as () => {
      createProject: (title: string) => Promise<unknown>
      acceptSpec: (current: typeof project, request: object) => Promise<unknown>
      startBuild: (current: typeof project, path: string) => Promise<unknown>
      refresh: () => Promise<void>
    })()
    await face.createProject('Studio')
    await face.acceptSpec(project, {})
    await face.startBuild(project, 'C:\\apps\\studio')
    await face.refresh()
    expect(b.remote.appProjects.create).toHaveBeenCalledWith({ title: 'Studio' })
    expect(b.remote.appProjects.acceptSpec).toHaveBeenCalledWith({ id: 'app-1', revision: 1 }, {})
    expect(b.remote.appProjects.startBuild).toHaveBeenCalledWith('session-1', { id: 'app-1', revision: 1 })
    expect(b.remote.appProjects.list).toHaveBeenCalled()
    expect(b.remote.onProjectChanged).toHaveBeenCalledOnce()
    await fiber.dispose()
    expect(b.slots.entries('conversation')).toHaveLength(0)
    await b.ctx.fiber.dispose()
  })
})
