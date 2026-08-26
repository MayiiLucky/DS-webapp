import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import type {
  AcceptAppSpecRequest, AppBuilderStatus, AppCheckpointId, AppEnvironmentName, AppEnvironmentSnapshot,
  AppFamily, AppProjectPhase, AppProjectSnapshot, AppSpecKey,
} from '@deepseek-ai/dsh-api-remotes/client'
import {
  IconChevronDownOutline14, IconCodeOutline16, IconDataOutline16, IconFolderOpenOutline16,
  IconPlusOutline16, IconRefreshOutline16, IconSendOutline16, IconSparkle16, StateDot, Tooltip,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { AppBuilderKey } from './locales.ts'
import type { AppProjectProjectionSnapshot } from './projection.ts'
import css from './AppBuilderWorkbench.module.css'

export interface AppBuilderWorkbenchInjected {
  hooks: { projects: HostObservable<AppProjectProjectionSnapshot> }
  createProject: (title: string) => Promise<AppProjectSnapshot>
  acceptSpec: (project: AppProjectSnapshot, request: AcceptAppSpecRequest) => Promise<AppProjectSnapshot>
  pickWorkspace: () => Promise<string | null>
  startBuild: (project: AppProjectSnapshot, path: string, instruction?: string) => Promise<AppProjectSnapshot>
  restoreCheckpoint: (project: AppProjectSnapshot, checkpointId: AppCheckpointId) => Promise<AppProjectSnapshot>
  restartPreview: (project: AppProjectSnapshot) => Promise<AppProjectSnapshot>
  refresh: () => Promise<void>
}

export type AppBuilderWorkbenchProps = PropsRuntime<'conversation'>
  & PropsLocale<'appBuilder'>
  & InjectFace<AppBuilderWorkbenchInjected>

const PHASE_KEY = {
  draft: 'phaseDraft', specified: 'phaseSpecified', generating: 'phaseGenerating',
  'preview-ready': 'phasePreviewReady', production: 'phaseProduction', archived: 'phaseArchived',
} satisfies Record<AppProjectPhase, AppBuilderKey>

const STATUS_KEY = {
  idle: 'statusIdle', working: 'statusWorking', waiting: 'statusWaiting',
  failed: 'statusFailed', complete: 'statusComplete',
} satisfies Record<AppBuilderStatus, AppBuilderKey>

const ENVIRONMENT_KEY = {
  development: 'development', preview: 'previewEnv', production: 'production',
} satisfies Record<AppEnvironmentName, AppBuilderKey>

const ENVIRONMENT_STATUS_KEY = {
  unconfigured: 'unconfigured', planning: 'planning', ready: 'ready', degraded: 'degraded', failed: 'failed',
} satisfies Record<AppEnvironmentSnapshot['status'], AppBuilderKey>

const BUILD_STAGES = [
  ['checkpoint', 'stageCheckpoint'], ['harness', 'stageHarness'], ['files', 'stageFiles'],
  ['preview', 'stagePreview'], ['complete', 'stageComplete'],
] as const

function specKey(value: string): AppSpecKey {
  return value as AppSpecKey
}

function stateDot(status: AppBuilderStatus): 'done' | 'warning' | 'ongoing' | 'error' {
  if (status === 'working') return 'ongoing'
  if (status === 'waiting') return 'warning'
  if (status === 'failed') return 'error'
  return 'done'
}

function buildRequest(
  project: AppProjectSnapshot,
  family: AppFamily,
  purpose: string,
  pageTitle: string,
  path: string,
  expected: string,
): AcceptAppSpecRequest {
  return {
    family,
    name: project.title,
    description: purpose.trim(),
    roles: [],
    entities: [],
    pages: [{ key: specKey('home'), path: path.trim(), title: pageTitle.trim(), allowedRoles: [] }],
    permissions: [],
    workflows: [],
    integrations: [],
    cloudResources: [
      { key: specKey('source'), capability: 'source', environment: 'development', required: true },
      { key: specKey('database'), capability: 'database', environment: 'production', required: true },
      { key: specKey('authentication'), capability: 'authentication', environment: 'production', required: true },
      { key: specKey('deployment'), capability: 'deployment', environment: 'production', required: true },
    ],
    acceptanceScenarios: [{
      key: specKey('first-page'),
      name: `Open ${pageTitle.trim()}`,
      steps: [`Navigate to ${path.trim()}`],
      expected: expected.trim(),
    }],
  }
}

function formatUpdated(value: string): string {
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
    .format(new Date(value))
}

function errorMessage(_error: unknown, fallback: string): string {
  return fallback
}

function titleFromIdea(idea: string, fallback: string): string {
  const firstLine = idea.trim().split(/[\r\n.!?。！？]/u, 1)[0]?.trim() ?? ''
  if (firstLine.length === 0) return fallback
  return firstLine.length > 42 ? `${firstLine.slice(0, 39)}...` : firstLine
}

/** Durable App Builder workbench replacing the ordinary conversation surface in the optional composition. */
export function AppBuilderWorkbench({
  useProjects, createProject, acceptSpec, pickWorkspace, startBuild, restoreCheckpoint, restartPreview, refresh, t,
}: AppBuilderWorkbenchProps): ReactNode {
  const projection = useProjects(snapshot => snapshot)
  const [selectedId, setSelectedId] = useState<string>()
  const [showCreate, setShowCreate] = useState(false)
  const [projectName, setProjectName] = useState('')
  const [starterIdea, setStarterIdea] = useState('')
  const [creating, setCreating] = useState(false)
  const [family, setFamily] = useState<AppFamily>('operational')
  const [purpose, setPurpose] = useState('')
  const [pageTitle, setPageTitle] = useState('Workspace')
  const [pagePath, setPagePath] = useState('/')
  const [expected, setExpected] = useState('A user can understand and complete the primary action.')
  const [error, setError] = useState<string>()
  const [viewport, setViewport] = useState<'desktop' | 'mobile'>('desktop')
  const [workspacePath, setWorkspacePath] = useState('')
  const [building, setBuilding] = useState(false)
  const [restoringId, setRestoringId] = useState<string>()
  const [restarting, setRestarting] = useState(false)
  const pendingIdea = useRef<{ readonly projectId: string; readonly idea: string } | undefined>(undefined)

  const selected = useMemo(
    () => projection.projects.find(project => String(project.id) === selectedId),
    [projection.projects, selectedId],
  )
  const startingNew = selected === undefined || showCreate
  const latestBuild = selected?.builds.at(-1)
  const buildRunning = selected?.builds.some(build => build.status === 'running') ?? false

  useEffect(() => {
    if (selected !== undefined || showCreate) return
    setSelectedId(projection.projects[0] === undefined ? undefined : String(projection.projects[0].id))
  }, [projection.projects, selected, showCreate])

  useEffect(() => {
    if (selected === undefined) return
    const queued = pendingIdea.current?.projectId === String(selected.id) ? pendingIdea.current.idea : undefined
    if (queued !== undefined) pendingIdea.current = undefined
    setFamily(selected.spec?.family ?? 'operational')
    setPurpose(selected.spec === undefined ? queued ?? '' : '')
    setPageTitle(selected.spec?.pages[0]?.title ?? t('defaultPageTitle'))
    setPagePath(selected.spec?.pages[0]?.path ?? '/')
    setExpected(selected.spec?.acceptanceScenarios[0]?.expected ?? t('defaultExpected'))
    setWorkspacePath(selected.workspace?.path ?? '')
    setError(undefined)
  }, [selected?.id, selected?.revision, t])

  const templates = useMemo(() => [
    { title: t('templateOperations'), body: t('templateOperationsBody'), idea: t('templateOperationsPrompt'), family: 'operational' as const, page: t('templateOperationsPage') },
    { title: t('templateBooking'), body: t('templateBookingBody'), idea: t('templateBookingPrompt'), family: 'transactional' as const, page: t('templateBookingPage') },
    { title: t('templateMembership'), body: t('templateMembershipBody'), idea: t('templateMembershipPrompt'), family: 'content' as const, page: t('templateMembershipPage') },
    { title: t('templateDashboard'), body: t('templateDashboardBody'), idea: t('templateDashboardPrompt'), family: 'data' as const, page: t('templateDashboardPage') },
  ], [t])

  const chooseWorkspace = async (): Promise<string | null> => {
    try {
      const path = await pickWorkspace()
      if (path !== null) setWorkspacePath(path)
      return path
    } catch (cause: unknown) {
      setError(errorMessage(cause, t('operationFailed')))
      return null
    }
  }

  const resolveWorkspace = async (): Promise<string | null> => {
    if (workspacePath.length > 0) return workspacePath
    return chooseWorkspace()
  }

  const submitCreate = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    const idea = starterIdea.trim()
    if (idea.length === 0) return
    setCreating(true)
    setBuilding(true)
    setError(undefined)
    try {
      const title = projectName.trim() || titleFromIdea(idea, t('untitledProject'))
      const project = await createProject(title)
      pendingIdea.current = { projectId: String(project.id), idea }
      setSelectedId(String(project.id))
      setShowCreate(false)
      setPurpose(idea)
      const path = await chooseWorkspace()
      if (path === null) return
      const specified = await acceptSpec(project, buildRequest(
        project, family, idea, pageTitle || t('defaultPageTitle'), pagePath, expected || t('defaultExpected'),
      ))
      await startBuild(specified, path)
      setStarterIdea('')
      setProjectName('')
    } catch (cause: unknown) {
      setError(errorMessage(cause, t('operationFailed')))
    } finally {
      setCreating(false)
      setBuilding(false)
    }
  }

  const runBuild = async (instruction?: string): Promise<void> => {
    if (selected === undefined) return
    const requestedChange = instruction?.trim() || purpose.trim()
    if (selected.spec === undefined && requestedChange.length === 0) return
    const path = await resolveWorkspace()
    if (path === null) return
    setBuilding(true)
    setError(undefined)
    try {
      if (selected.spec === undefined) {
        const specified = await acceptSpec(selected, buildRequest(selected, family, requestedChange, pageTitle, pagePath, expected))
        await startBuild(specified, path)
      } else {
        await startBuild(selected, path, requestedChange.length === 0 ? undefined : requestedChange)
      }
      setPurpose('')
    } catch (cause: unknown) {
      setError(errorMessage(cause, t('operationFailed')))
    } finally {
      setBuilding(false)
    }
  }

  const restore = async (checkpointId: AppCheckpointId): Promise<void> => {
    if (selected === undefined) return
    setRestoringId(String(checkpointId))
    setError(undefined)
    try {
      await restoreCheckpoint(selected, checkpointId)
    } catch (cause: unknown) {
      setError(errorMessage(cause, t('operationFailed')))
    } finally {
      setRestoringId(undefined)
    }
  }

  const restart = async (): Promise<void> => {
    if (selected === undefined) return
    setRestarting(true)
    setError(undefined)
    try {
      await restartPreview(selected)
    } catch (cause: unknown) {
      setError(errorMessage(cause, t('operationFailed')))
    } finally {
      setRestarting(false)
    }
  }

  const selectTemplate = (template: TemplateOption, target: 'starter' | 'project'): void => {
    setFamily(template.family)
    setPageTitle(template.page)
    setExpected(t('defaultExpected'))
    if (target === 'starter') setStarterIdea(template.idea)
    else setPurpose(template.idea)
  }

  return (
    <main className={css.workbench} aria-label={t('product')}>
      <div className={css.statusTrack} data-working={buildRunning || building} aria-hidden="true" />
      <aside className={css.collaborationPanel}>
        <header className={css.panelHeader}>
          <div><p className={css.eyebrow}>{t('product')}</p><h1>{startingNew ? t('newApp') : selected.title}</h1></div>
          <div className={css.headerActions}>
            <Tooltip label={t('refresh')} side="bottom">
              <button className={css.iconButton} type="button" aria-label={t('refresh')} onClick={() => { void refresh() }}><IconRefreshOutline16 /></button>
            </Tooltip>
            <Tooltip label={t('newProject')} side="bottom">
              <button className={css.iconButton} type="button" aria-label={t('newProject')} onClick={() => { setShowCreate(true) }}><IconPlusOutline16 /></button>
            </Tooltip>
          </div>
        </header>

        <nav className={css.projectList} aria-label={t('selectProject')}>
          {projection.phase === 'loading' && <p className={css.quietState}>{t('loading')}</p>}
          {projection.projects.length === 0 && projection.phase !== 'loading' && <p className={css.quietState}>{t('emptyProjects')}</p>}
          {projection.projects.map(project => (
            <button type="button" key={String(project.id)} className={String(project.id) === selectedId && !showCreate ? css.projectActive : css.projectButton} onClick={() => { setShowCreate(false); setSelectedId(String(project.id)) }}>
              <span className={css.projectRow}><StateDot state={stateDot(project.status)} /><strong>{project.title}</strong></span>
              <span>{t(PHASE_KEY[project.phase])} · r{project.revision}</span>
            </button>
          ))}
        </nav>

        {startingNew ? (
          <section className={css.startingNote}>
            <IconSparkle16 />
            <div><strong>{t('startWithIdea')}</strong><span>{t('startWithIdeaHint')}</span></div>
            {selected !== undefined && <button type="button" onClick={() => { setShowCreate(false) }}>{t('backToProject')}</button>}
          </section>
        ) : (
          <section className={css.creatorPanel}>
            <div className={css.agentMessage}>
              <span><IconSparkle16 /></span>
              <div><strong>{selected.spec === undefined ? t('agentDraftTitle') : t('agentChangeTitle')}</strong><p>{selected.spec === undefined ? t('agentDraftBody') : t('agentChangeBody')}</p></div>
            </div>
            <label className={css.promptLabel} htmlFor="app-intent">{selected.spec === undefined ? t('ideaPrompt') : t('changePrompt')}</label>
            <div className={css.promptComposer}>
              <textarea id="app-intent" rows={5} value={purpose} placeholder={selected.spec === undefined ? t('ideaPlaceholder') : t('changePlaceholder')} onChange={(event) => { setPurpose(event.target.value) }} />
              <div className={css.composerFooter}>
                <span>{selected.spec === undefined ? t('planUpdatesLive') : t('changeCheckpointHint')}</span>
                <button type="button" aria-label={selected.spec === undefined ? t('createFirstVersion') : t('applyChange')} disabled={purpose.trim().length === 0 || building || buildRunning} onClick={() => { void runBuild() }}><IconSendOutline16 /></button>
              </div>
            </div>
            {purpose.trim().length === 0 && selected.spec === undefined && <div className={css.suggestionRow}>
              {templates.slice(0, 3).map(template => <button key={template.title} type="button" onClick={() => { selectTemplate(template, 'project') }}>{template.title}</button>)}
            </div>}
            {error !== undefined && <OperationError message={error} retryLabel={t('retry')} onRetry={() => { void runBuild(latestBuild?.instruction) }} />}
            {selected.statusDetail !== undefined && <OperationError message={selected.statusDetail.message} retryLabel={t('retryBuild')} onRetry={() => { void runBuild(latestBuild?.instruction) }} />}
            <button className={css.primaryButton} type="button" disabled={purpose.trim().length === 0 || building || buildRunning} onClick={() => { void runBuild() }}>
              {building || buildRunning ? t('generating') : selected.spec === undefined ? t('createFirstVersion') : t('applyChange')}
            </button>
            <small className={css.actionHint}>{purpose.trim().length === 0 ? selected.spec === undefined ? t('describeToContinue') : t('changeToContinue') : selected.spec === undefined ? t('folderOnCreate') : t('checkpointOnChange')}</small>
            <details className={css.buildSettings}>
              <summary><IconCodeOutline16 />{t('buildSettings')}<IconChevronDownOutline14 /></summary>
              <div className={css.settingsBody}>
                {selected.spec === undefined ? <>
                  <label htmlFor="app-family">{t('family')}</label>
                  <select id="app-family" value={family} onChange={(event) => { setFamily(event.target.value as AppFamily) }}>
                    <option value="operational">{t('operational')}</option><option value="transactional">{t('transactional')}</option><option value="content">{t('content')}</option><option value="data">{t('data')}</option>
                  </select>
                  <div className={css.twoFields}>
                    <label>{t('pageTitle')}<input required value={pageTitle} onChange={(event) => { setPageTitle(event.target.value) }} /></label>
                    <label>{t('pagePath')}<input required pattern="/[^\\s?#]*" value={pagePath} onChange={(event) => { setPagePath(event.target.value) }} /></label>
                  </div>
                  <label htmlFor="app-expected">{t('expected')}</label>
                  <textarea id="app-expected" rows={2} required value={expected} onChange={(event) => { setExpected(event.target.value) }} />
                </> : <div className={css.acceptedPlan}>
                  <span><small>{t('family')}</small>{t(selected.spec.family)}</span><span><small>{t('pageTitle')}</small>{selected.spec.pages[0]?.title}</span>
                </div>}
                <div className={css.stackNote}><IconCodeOutline16 /><span><small>{t('technology')}</small>{t('fixedStackValue')}</span></div>
                <div className={css.workspaceField}>
                  <label htmlFor="app-workspace">{t('workspace')}</label>
                  <div><input id="app-workspace" readOnly value={workspacePath} placeholder={t('managedFolderHint')} /><button type="button" onClick={() => { void chooseWorkspace() }}>{t('chooseFolder')}</button></div>
                </div>
              </div>
            </details>
          </section>
        )}
      </aside>

      <section className={css.previewPanel}>
        <header className={css.previewHeader}>
          <div><span>{startingNew ? t('startNewApp') : t('preview')}</span><small><StateDot state={buildRunning ? 'ongoing' : 'done'} />{buildRunning ? t('buildingNow') : t('saved')}</small></div>
          {!startingNew && <div className={css.segmented} aria-label={t('preview')}>
            <button type="button" aria-pressed={viewport === 'desktop'} onClick={() => { setViewport('desktop') }}>{t('desktop')}</button>
            <button type="button" aria-pressed={viewport === 'mobile'} onClick={() => { setViewport('mobile') }}>{t('mobile')}</button>
          </div>}
        </header>
        {startingNew ? <WelcomeStage projectName={projectName} idea={starterIdea} templates={templates} creating={creating} error={error} t={t} onProjectName={setProjectName} onIdea={setStarterIdea} onTemplate={(template) => { selectTemplate(template, 'starter') }} onSubmit={submitCreate} /> : (
          <div className={css.previewCanvas}>
            <div className={viewport === 'mobile' ? css.browserMobile : css.browser}>
              <div className={css.browserBar}>
                <i /><i /><i /><span>{selected.preview.url ?? selected.spec?.pages[0]?.path ?? pagePath}</span>
              </div>
              {selected.preview.status === 'ready' && selected.preview.url !== undefined ? <iframe className={css.previewFrame} title={`${selected.title} ${t('preview')}`} src={selected.preview.url} sandbox="allow-forms allow-modals allow-popups allow-same-origin allow-scripts" /> : selected.preview.status === 'starting' || buildRunning ? <BuildWaiting project={selected} latestBuild={latestBuild} t={t} /> : <ConceptPreview project={selected} liveIdea={purpose} pageTitle={pageTitle} t={t} onRestart={selected.currentCheckpointId === undefined ? undefined : () => { void restart() }} restarting={restarting} />}
            </div>
          </div>
        )}
      </section>

      <aside className={css.memoryPanel}>
        <header className={css.panelHeader}>
          <div><p className={css.eyebrow}>{t('projectMemoryEyebrow')}</p><h2>{t('projectMemory')}</h2></div>
          {selected !== undefined && !showCreate && <span className={css.revision}>r{selected.revision}</span>}
        </header>
        {startingNew ? <OnboardingMemory t={t} /> : <div className={css.memoryScroll}>
          <section className={css.summaryStrip}><div><StateDot state={stateDot(selected.status)} /><strong>{t(STATUS_KEY[selected.status])}</strong></div><span>{t(PHASE_KEY[selected.phase])}</span><small>{t('updated')} {formatUpdated(selected.updatedAt)}</small></section>
          <section className={css.nextStep} data-status={selected.status}><small>{t('nextStep')}</small><strong>{nextStepTitle(selected, latestBuild, t)}</strong><p>{nextStepBody(selected, latestBuild, t)}</p></section>
          {latestBuild !== undefined && <BuildProgress build={latestBuild} t={t} />}
          <details className={css.memoryGroup} open={selected.checkpoints.length > 0}>
            <summary><span>{t('versions')}</span><small>{selected.checkpoints.length}</small><IconChevronDownOutline14 /></summary>
            <div className={css.groupBody}>
              {selected.checkpoints.length === 0 && <p className={css.groupEmpty}>{t('noVersions')}</p>}
              {[...selected.checkpoints].reverse().map(checkpoint => <div className={css.checkpointRow} key={String(checkpoint.id)}>
                <span><strong>{checkpoint.label}</strong><small>{formatUpdated(checkpoint.createdAt)}</small></span>
                {selected.currentCheckpointId === checkpoint.id ? <em>{t('current')}</em> : <button type="button" disabled={restoringId !== undefined || buildRunning} onClick={() => { void restore(checkpoint.id) }}>{restoringId === String(checkpoint.id) ? t('restoring') : t('restore')}</button>}
              </div>)}
            </div>
          </details>
          <details className={css.memoryGroup}>
            <summary><span>{t('changedFiles')}</span><small>{latestBuild?.changes.length ?? 0}</small><IconChevronDownOutline14 /></summary>
            <div className={css.groupBody}>{latestBuild?.changes.map(change => <ResourceRow key={`${change.operation}:${change.path}`} primary={change.path} secondary={change.operation} />)}{(latestBuild?.changes.length ?? 0) === 0 && <p className={css.groupEmpty}>{t('noChanges')}</p>}</div>
          </details>
          <details className={css.memoryGroup}>
            <summary><span>{t('technicalDetails')}</span><small>{t('optional')}</small><IconChevronDownOutline14 /></summary>
            <div className={css.groupBody}>
              <StructureGroup icon={<IconFolderOpenOutline16 />} label={t('pages')}>{selected.spec?.pages.map(page => <ResourceRow key={String(page.key)} primary={page.title} secondary={page.path} />)}</StructureGroup>
              <StructureGroup icon={<IconDataOutline16 />} label={t('entities')}>{selected.spec?.entities.map(entity => <ResourceRow key={String(entity.key)} primary={entity.name} secondary={`${entity.fields.length}`} />)}</StructureGroup>
              <StructureGroup icon={<IconCodeOutline16 />} label={t('environments')}>{selected.environments.map(environment => <ResourceRow key={environment.name} primary={t(ENVIRONMENT_KEY[environment.name])} secondary={t(ENVIRONMENT_STATUS_KEY[environment.status])} />)}</StructureGroup>
            </div>
          </details>
          <p className={css.publishNote}>{t('publishAfterPreview')}</p>
        </div>}
      </aside>
    </main>
  )
}

interface TemplateOption {
  readonly title: string
  readonly body: string
  readonly idea: string
  readonly family: AppFamily
  readonly page: string
}

function WelcomeStage({ projectName, idea, templates, creating, error, t, onProjectName, onIdea, onTemplate, onSubmit }: {
  projectName: string
  idea: string
  templates: readonly TemplateOption[]
  creating: boolean
  error: string | undefined
  t: AppBuilderWorkbenchProps['t']
  onProjectName: (value: string) => void
  onIdea: (value: string) => void
  onTemplate: (template: TemplateOption) => void
  onSubmit: (event: FormEvent) => Promise<void>
}): ReactNode {
  return <div className={css.welcomeStage}>
    <div className={css.welcomeIntro}><span className={css.welcomeMark}><IconSparkle16 /></span><p>{t('welcomeEyebrow')}</p><h2>{t('welcomeTitle')}</h2><span>{t('welcomeBody')}</span></div>
    <form className={css.ideaForm} onSubmit={(event) => { void onSubmit(event) }}>
      <label htmlFor="starter-idea">{t('ideaPrompt')}</label>
      <textarea id="starter-idea" autoFocus rows={5} value={idea} placeholder={t('welcomePlaceholder')} onChange={(event) => { onIdea(event.target.value) }} />
      <div className={css.ideaFooter}><span>{t('firstVersionHint')}</span><button type="submit" disabled={creating || idea.trim().length === 0}>{creating ? t('creatingFirstVersion') : t('createFirstVersion')}<IconSendOutline16 /></button></div>
      {error !== undefined && <p className={css.error} role="alert">{error}</p>}
      <details className={css.namingDetails}><summary>{t('nameItYourself')}<IconChevronDownOutline14 /></summary><label htmlFor="starter-name">{t('projectName')}</label><input id="starter-name" value={projectName} placeholder={t('nameGeneratedHint')} onChange={(event) => { onProjectName(event.target.value) }} /></details>
    </form>
    <div className={css.templateSection}><div><strong>{t('startFromExample')}</strong><span>{t('startFromExampleHint')}</span></div><div className={css.templateGrid}>{templates.map(template => <button type="button" key={template.title} onClick={() => { onTemplate(template) }}><strong>{template.title}</strong><span>{template.body}</span></button>)}</div></div>
  </div>
}

function ConceptPreview({ project, liveIdea, pageTitle, t, onRestart, restarting }: {
  project: AppProjectSnapshot
  liveIdea: string
  pageTitle: string
  t: AppBuilderWorkbenchProps['t']
  onRestart: (() => void) | undefined
  restarting: boolean
}): ReactNode {
  const description = liveIdea.trim() || project.spec?.description || t('conceptFallback')
  const title = project.spec?.pages[0]?.title ?? pageTitle
  return <article className={css.conceptPreview}>
    <nav><strong>{project.title}</strong><span>{t('conceptNavigation')}</span></nav>
    <div className={css.conceptBody}><aside><span className={css.conceptLogo}>{project.title.slice(0, 1).toUpperCase()}</span><i /><i /><i /></aside><main><p>{t('livingPlan')}</p><h2>{title}</h2><span>{description}</span><button type="button" disabled>{t('primaryAction')}</button><div className={css.conceptList}><div><b /><span><strong>{t('conceptItemOne')}</strong><small>{t('conceptItemOneBody')}</small></span></div><div><b /><span><strong>{t('conceptItemTwo')}</strong><small>{t('conceptItemTwoBody')}</small></span></div><div><b /><span><strong>{t('conceptItemThree')}</strong><small>{t('conceptItemThreeBody')}</small></span></div></div></main></div>
    <footer><span><StateDot state="warning" />{project.spec === undefined ? t('conceptDraft') : t('conceptCommitted')}</span>{onRestart !== undefined && <button type="button" disabled={restarting} onClick={onRestart}>{restarting ? t('restarting') : t('restartPreview')}</button>}</footer>
  </article>
}

function BuildWaiting({ project, latestBuild, t }: { project: AppProjectSnapshot; latestBuild: AppProjectSnapshot['builds'][number] | undefined; t: AppBuilderWorkbenchProps['t'] }): ReactNode {
  const currentIndex = BUILD_STAGES.findIndex(([candidate]) => candidate === latestBuild?.stage)
  return <div className={css.buildWaiting}><span className={css.buildSpinner}><IconSparkle16 /></span><p>{t('buildingEyebrow')}</p><h2>{t('buildingTitle')}</h2><span>{latestBuild?.instruction ?? project.spec?.description}</span><div className={css.buildSteps}>{BUILD_STAGES.map(([stage, label], index) => <div key={stage} data-active={index === currentIndex} data-complete={index < currentIndex}><StateDot state={index < currentIndex ? 'done' : index === currentIndex ? 'ongoing' : 'warning'} /><span>{t(label)}</span></div>)}</div></div>
}

function OnboardingMemory({ t }: { t: AppBuilderWorkbenchProps['t'] }): ReactNode {
  return <div className={css.onboardingMemory}><p>{t('memoryIntro')}</p><ol><li data-active="true"><span>1</span><div><strong>{t('memoryStepIdea')}</strong><small>{t('memoryStepIdeaBody')}</small></div></li><li><span>2</span><div><strong>{t('memoryStepBuild')}</strong><small>{t('memoryStepBuildBody')}</small></div></li><li><span>3</span><div><strong>{t('memoryStepRefine')}</strong><small>{t('memoryStepRefineBody')}</small></div></li><li><span>4</span><div><strong>{t('memoryStepPublish')}</strong><small>{t('memoryStepPublishBody')}</small></div></li></ol></div>
}

function BuildProgress({ build, t }: { build: AppProjectSnapshot['builds'][number]; t: AppBuilderWorkbenchProps['t'] }): ReactNode {
  const currentIndex = BUILD_STAGES.findIndex(([candidate]) => candidate === build.stage)
  return <section className={css.buildProgress}><h3>{t('buildProgress')}</h3>{build.instruction !== undefined && <p>{t('requestedChange')}: {build.instruction}</p>}{BUILD_STAGES.map(([stage, label], index) => {
    const state = index < currentIndex || build.status === 'succeeded' ? 'done' : index === currentIndex && build.status === 'failed' ? 'error' : index === currentIndex ? 'ongoing' : 'warning'
    return <div key={stage}><StateDot state={state} /><span>{t(label)}</span></div>
  })}</section>
}

function OperationError({ message, retryLabel, onRetry }: { message: string; retryLabel: string; onRetry: () => void }): ReactNode {
  return <div className={css.operationError} role="alert"><strong>{message}</strong><button type="button" onClick={onRetry}>{retryLabel}</button></div>
}

function nextStepTitle(project: AppProjectSnapshot, build: AppProjectSnapshot['builds'][number] | undefined, t: AppBuilderWorkbenchProps['t']): string {
  if (build?.status === 'running') return t('nextBuildingTitle')
  if (project.status === 'failed' || project.status === 'waiting') return t('nextRecoverTitle')
  if (project.preview.status === 'ready') return t('nextRefineTitle')
  if (project.spec === undefined) return t('nextDescribeTitle')
  return t('nextGenerateTitle')
}

function nextStepBody(project: AppProjectSnapshot, build: AppProjectSnapshot['builds'][number] | undefined, t: AppBuilderWorkbenchProps['t']): string {
  if (build?.status === 'running') return t('nextBuildingBody')
  if (project.status === 'failed' || project.status === 'waiting') return t('nextRecoverBody')
  if (project.preview.status === 'ready') return t('nextRefineBody')
  if (project.spec === undefined) return t('nextDescribeBody')
  return t('nextGenerateBody')
}

function StructureGroup({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }): ReactNode {
  return <section className={css.structureGroup}><h3>{icon}<span>{label}</span></h3>{children}</section>
}

function ResourceRow({ primary, secondary }: { primary: string; secondary: string }): ReactNode {
  return <div className={css.resourceRow}><span>{primary}</span><small>{secondary}</small></div>
}
