// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AppProjectSnapshot } from '@deepseek-ai/dsh-api-remotes/client'
import { AppBuilderWorkbench, type AppBuilderWorkbenchProps } from '../src/client/AppBuilderWorkbench.tsx'
import { en, type AppBuilderKey } from '../src/client/locales.ts'

afterEach(cleanup)

const draft: AppProjectSnapshot = {
  id: 'app-1' as AppProjectSnapshot['id'], revision: 1, title: 'Flow Studio', phase: 'draft', status: 'idle',
  builds: [], checkpoints: [], preview: { status: 'stopped', updatedAt: '2026-08-26T01:00:00.000Z' },
  environments: [
    { name: 'development', status: 'unconfigured' },
    { name: 'preview', status: 'planning' },
    { name: 'production', status: 'failed' },
  ], releases: [], incidents: [], createdAt: '2026-08-26T01:00:00.000Z', updatedAt: '2026-08-26T01:00:00.000Z',
}

const specified: AppProjectSnapshot = {
  ...draft, revision: 2, phase: 'specified', status: 'complete', updatedAt: '2026-08-26T01:00:02.000Z',
  spec: {
    schemaVersion: 1, revision: 1, preset: 'nextjs-supabase-vercel-v1', environments: ['development', 'preview', 'production'],
    family: 'operational', name: 'Flow Studio', description: 'Manage classes and reservations.', roles: [],
    entities: [{
      key: 'class' as never, name: 'Class', fields: [{ key: 'title' as never, name: 'Title', kind: 'text', required: true }],
    }], pages: [{ key: 'home' as never, path: '/', title: 'Dashboard', allowedRoles: [] }], permissions: [],
    workflows: [], integrations: [], cloudResources: [
      { key: 'database' as never, capability: 'database', environment: 'production', required: true },
      { key: 'storage' as never, capability: 'storage', environment: 'production', required: false },
    ], acceptanceScenarios: [{ key: 'first-page' as never, name: 'Open page', steps: ['Open /'], expected: 'Dashboard is visible.' }],
  },
}

const t = ((key: AppBuilderKey): string => en[key]) as AppBuilderWorkbenchProps['t']

function props(projects: readonly AppProjectSnapshot[], overrides: Partial<AppBuilderWorkbenchProps> = {}): AppBuilderWorkbenchProps {
  return {
    t,
    useProjects: selector => selector({ phase: 'ready', projects }),
    createProject: vi.fn().mockResolvedValue(draft),
    acceptSpec: vi.fn().mockResolvedValue(specified),
    pickWorkspace: vi.fn().mockResolvedValue('C:\\apps\\flow-studio'),
    startBuild: vi.fn().mockResolvedValue(specified),
    restoreCheckpoint: vi.fn().mockResolvedValue(specified),
    restartPreview: vi.fn().mockResolvedValue(specified),
    refresh: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  } as AppBuilderWorkbenchProps
}

describe('AppBuilderWorkbench', () => {
  it('renders an honest empty state and creates the first durable project', async () => {
    const createProject = vi.fn().mockResolvedValue(draft)
    const refresh = vi.fn().mockResolvedValue(undefined)
    render(<AppBuilderWorkbench {...props([], { createProject, refresh })} />)
    expect(screen.getByText(en.noProjectTitle)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: en.refresh }))
    expect(refresh).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByRole('button', { name: en.newProject }))
    const createForm = screen.getByLabelText(en.projectName).closest('form')!
    fireEvent.submit(createForm)
    expect(createProject).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText(en.projectName), { target: { value: 'Flow Studio' } })
    fireEvent.click(screen.getByRole('button', { name: en.create }))
    await waitFor(() => { expect(createProject).toHaveBeenCalledWith('Flow Studio') })
  })

  it('shows loading, cancels creation, and reports a safe creation failure', async () => {
    const createProject = vi.fn().mockRejectedValue(new Error('private transport detail'))
    const loading = props([], {
      useProjects: selector => selector({ phase: 'loading', projects: [] }),
      createProject,
    })
    const view = render(<AppBuilderWorkbench {...loading} />)
    expect(screen.getByText(en.loading)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: en.newProject }))
    fireEvent.click(screen.getByRole('button', { name: en.cancel }))
    expect(screen.queryByLabelText(en.projectName)).toBeNull()
    view.rerender(<AppBuilderWorkbench {...props([], { createProject })} />)
    fireEvent.click(screen.getByRole('button', { name: en.newProject }))
    fireEvent.change(screen.getByLabelText(en.projectName), { target: { value: 'Broken project' } })
    fireEvent.click(screen.getByRole('button', { name: en.create }))
    expect((await screen.findByRole('alert')).textContent).toBe(en.operationFailed)
    expect(screen.queryByText('private transport detail')).toBeNull()
  })

  it('accepts the explicit first-slice AppSpec and keeps generation gated on the committed spec', async () => {
    const acceptSpec = vi.fn<AppBuilderWorkbenchProps['acceptSpec']>().mockResolvedValue(specified)
    render(<AppBuilderWorkbench {...props([draft], { acceptSpec })} />)
    expect(await screen.findByText(en.noPreviewTitle)).toBeTruthy()
    fireEvent.change(screen.getByLabelText(en.purpose), { target: { value: 'Manage classes.' } })
    fireEvent.change(screen.getByLabelText(en.family), { target: { value: 'transactional' } })
    fireEvent.change(screen.getByLabelText(en.pageTitle), { target: { value: 'Schedule' } })
    fireEvent.change(screen.getByLabelText(en.pagePath), { target: { value: '/schedule' } })
    fireEvent.change(screen.getByLabelText(en.expected), { target: { value: 'A member sees available classes.' } })
    const accept = screen.getByRole('button', { name: en.acceptSpec })
    fireEvent.submit(accept.closest('form')!)
    await waitFor(() => { expect(acceptSpec).toHaveBeenCalledOnce() })
    const request = acceptSpec.mock.calls[0]?.[1]
    expect(request).toMatchObject({
      family: 'transactional', description: 'Manage classes.',
      pages: [{ title: 'Schedule', path: '/schedule' }],
      acceptanceScenarios: [{ expected: 'A member sees available classes.' }],
    })
    expect(screen.getByRole('button', { name: en.generate })).toHaveProperty('disabled', true)
    expect(screen.getByRole('button', { name: en.publish })).toHaveProperty('disabled', true)
  })

  it('renders the accepted durable projection, viewport switch, and safe operation error', async () => {
    const acceptSpec = vi.fn<AppBuilderWorkbenchProps['acceptSpec']>().mockRejectedValue(new Error('private stack'))
    render(<AppBuilderWorkbench {...props([specified], { acceptSpec })} />)
    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeTruthy()
    expect(screen.getByText('nextjs-supabase-vercel-v1')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: en.mobile }))
    expect(screen.getByRole('button', { name: en.mobile }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: en.desktop }))
    expect(screen.getByRole('button', { name: en.desktop }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: en.acceptSpec }))
    expect((await screen.findByRole('alert')).textContent).toBe(en.operationFailed)
    expect(screen.queryByText('private stack')).toBeNull()
  })

  it('selects a workspace and sends the accepted project through the real build action', async () => {
    const pickWorkspace = vi.fn().mockResolvedValue('C:\\apps\\flow-studio')
    const startBuild = vi.fn().mockResolvedValue(specified)
    render(<AppBuilderWorkbench {...props([specified], { pickWorkspace, startBuild })} />)
    fireEvent.click(await screen.findByRole('button', { name: en.chooseFolder }))
    await waitFor(() => { expect(pickWorkspace).toHaveBeenCalledOnce() })
    fireEvent.click(screen.getByRole('button', { name: en.generate }))
    await waitFor(() => { expect(startBuild).toHaveBeenCalledWith(specified, 'C:\\apps\\flow-studio') })
  })

  it('renders every durable status and switches the selected project', async () => {
    const projects: AppProjectSnapshot[] = [
      { ...specified, id: 'working' as never, title: 'Working', status: 'working' },
      { ...draft, id: 'waiting' as never, title: 'Waiting', status: 'waiting' },
      { ...draft, id: 'failed' as never, title: 'Failed', status: 'failed' },
    ]
    render(<AppBuilderWorkbench {...props(projects)} />)
    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeTruthy()
    expect(screen.getByText('Class')).toBeTruthy()
    expect(screen.getByText(en.optional)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Waiting/ }))
    expect(await screen.findByText(en.noPreviewTitle)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Failed/ }))
    expect((await screen.findAllByText(en.statusFailed)).length).toBeGreaterThan(1)
  })
})
