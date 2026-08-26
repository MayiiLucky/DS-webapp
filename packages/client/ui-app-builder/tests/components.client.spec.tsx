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
    { name: 'production', status: 'unconfigured' },
  ], releases: [], incidents: [], createdAt: '2026-08-26T01:00:00.000Z', updatedAt: '2026-08-26T01:00:00.000Z',
}

const specified: AppProjectSnapshot = {
  ...draft, revision: 2, phase: 'specified', status: 'complete',
  workspace: { path: 'C:\\apps\\flow-studio', sessionId: 'session-1' as never },
  updatedAt: '2026-08-26T01:00:02.000Z',
  spec: {
    schemaVersion: 1, revision: 1, preset: 'nextjs-supabase-vercel-v1', environments: ['development', 'preview', 'production'],
    family: 'operational', name: 'Flow Studio', description: 'Manage classes and reservations.', roles: [],
    entities: [{ key: 'class' as never, name: 'Class', fields: [{ key: 'title' as never, name: 'Title', kind: 'text', required: true }] }],
    pages: [{ key: 'home' as never, path: '/', title: 'Dashboard', allowedRoles: [] }], permissions: [], workflows: [], integrations: [],
    cloudResources: [{ key: 'database' as never, capability: 'database', environment: 'production', required: true }],
    acceptanceScenarios: [{ key: 'first-page' as never, name: 'Open page', steps: ['Open /'], expected: 'Dashboard is visible.' }],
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

function primary(name: string): HTMLButtonElement {
  return screen.getAllByRole('button', { name }).at(-1) as HTMLButtonElement
}

describe('AppBuilderWorkbench', () => {
  it('starts with the user outcome and creates the first real build in one flow', async () => {
    const createProject = vi.fn().mockResolvedValue(draft)
    const acceptSpec = vi.fn().mockResolvedValue(specified)
    const pickWorkspace = vi.fn().mockResolvedValue('C:\\apps\\fresh')
    const startBuild = vi.fn().mockResolvedValue(specified)
    render(<AppBuilderWorkbench {...props([], { createProject, acceptSpec, pickWorkspace, startBuild })} />)

    expect(screen.getByRole('heading', { name: en.welcomeTitle })).toBeTruthy()
    fireEvent.change(screen.getByLabelText(en.ideaPrompt), { target: { value: 'Build a booking app for a small studio.' } })
    fireEvent.change(screen.getByLabelText(en.projectName), { target: { value: 'Studio Booking' } })
    fireEvent.click(primary(en.createFirstVersion))

    await waitFor(() => { expect(startBuild).toHaveBeenCalledOnce() })
    expect(createProject).toHaveBeenCalledWith('Studio Booking')
    expect(pickWorkspace).toHaveBeenCalledOnce()
    expect(acceptSpec.mock.calls[0]?.[1]).toMatchObject({ description: 'Build a booking app for a small studio.' })
    expect(startBuild).toHaveBeenCalledWith(specified, 'C:\\apps\\fresh')
  })

  it('uses a workflow example as editable input rather than a restrictive app type', () => {
    render(<AppBuilderWorkbench {...props([])} />)
    fireEvent.click(screen.getByRole('button', { name: new RegExp(en.templateBooking) }))
    expect(screen.getByLabelText(en.ideaPrompt)).toHaveProperty('value', en.templateBookingPrompt)
  })

  it('turns an existing draft into a specification and Harness build', async () => {
    const acceptSpec = vi.fn().mockResolvedValue(specified)
    const startBuild = vi.fn().mockResolvedValue(specified)
    render(<AppBuilderWorkbench {...props([draft], { acceptSpec, startBuild })} />)

    fireEvent.change(await screen.findByLabelText(en.ideaPrompt), { target: { value: 'Manage classes and reservations.' } })
    fireEvent.change(screen.getByLabelText(en.family), { target: { value: 'transactional' } })
    fireEvent.change(screen.getByLabelText(en.pageTitle), { target: { value: 'Schedule' } })
    fireEvent.change(screen.getByLabelText(en.pagePath), { target: { value: '/schedule' } })
    fireEvent.click(primary(en.createFirstVersion))

    await waitFor(() => { expect(startBuild).toHaveBeenCalledOnce() })
    expect(acceptSpec.mock.calls[0]?.[1]).toMatchObject({
      family: 'transactional', description: 'Manage classes and reservations.', pages: [{ title: 'Schedule', path: '/schedule' }],
    })
  })

  it('passes a plain-language refinement into the real Harness build contract', async () => {
    const startBuild = vi.fn().mockResolvedValue(specified)
    render(<AppBuilderWorkbench {...props([specified], { startBuild })} />)

    fireEvent.change(await screen.findByLabelText(en.changePrompt), { target: { value: 'Show the next available class first on mobile.' } })
    fireEvent.click(primary(en.applyChange))

    await waitFor(() => {
      expect(startBuild).toHaveBeenCalledWith(specified, 'C:\\apps\\flow-studio', 'Show the next available class first on mobile.')
    })
    expect(screen.queryByRole('button', { name: /publish/i })).toBeNull()
  })

  it('switches the preview viewport and keeps technical controls progressively disclosed', async () => {
    render(<AppBuilderWorkbench {...props([specified])} />)
    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: en.mobile }))
    expect(screen.getByRole('button', { name: en.mobile }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByText(en.technicalDetails).closest('details')?.hasAttribute('open')).toBe(false)
    const buildSettings = screen.getByText(en.buildSettings).closest('details')
    expect(buildSettings?.hasAttribute('open')).toBe(false)
    fireEvent.click(screen.getByText(en.buildSettings))
    expect(buildSettings?.hasAttribute('open')).toBe(true)
  })

  it('shows a safe recoverable error without exposing transport details', async () => {
    const startBuild = vi.fn().mockRejectedValue(new Error('private stack and API secret'))
    render(<AppBuilderWorkbench {...props([specified], { startBuild })} />)
    fireEvent.change(await screen.findByLabelText(en.changePrompt), { target: { value: 'Shorten the mobile flow.' } })
    fireEvent.click(primary(en.applyChange))
    expect((await screen.findByRole('alert')).textContent).toContain(en.operationFailed)
    expect(screen.queryByText(/private stack/)).toBeNull()
    expect(screen.getByRole('button', { name: en.retry })).toBeTruthy()
  })
})
