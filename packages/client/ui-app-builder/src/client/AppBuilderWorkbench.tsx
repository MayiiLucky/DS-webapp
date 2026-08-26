import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import type {
  AcceptAppSpecRequest, AppBuilderStatus, AppEnvironmentName, AppEnvironmentSnapshot,
  AppFamily, AppProjectPhase, AppProjectSnapshot, AppSpecKey,
} from '@deepseek-ai/dsh-api-remotes/client'
import {
  IconCheckOutline14, IconCodeOutline16, IconDataOutline16, IconFolderOpenOutline16,
  IconPlusOutline16, IconRefreshOutline16, StateDot, Tooltip,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { AppBuilderKey } from './locales.ts'
import type { AppProjectProjectionSnapshot } from './projection.ts'
import css from './AppBuilderWorkbench.module.css'

export interface AppBuilderWorkbenchInjected {
  hooks: { projects: HostObservable<AppProjectProjectionSnapshot> }
  createProject: (title: string) => Promise<AppProjectSnapshot>
  acceptSpec: (project: AppProjectSnapshot, request: AcceptAppSpecRequest) => Promise<AppProjectSnapshot>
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

/** Durable App Builder workbench replacing the ordinary conversation surface in the optional composition. */
export function AppBuilderWorkbench({
  useProjects, createProject, acceptSpec, refresh, t,
}: AppBuilderWorkbenchProps): ReactNode {
  const projection = useProjects(snapshot => snapshot)
  const [selectedId, setSelectedId] = useState<string>()
  const [showCreate, setShowCreate] = useState(false)
  const [projectName, setProjectName] = useState('')
  const [creating, setCreating] = useState(false)
  const [family, setFamily] = useState<AppFamily>('operational')
  const [purpose, setPurpose] = useState('')
  const [pageTitle, setPageTitle] = useState('Dashboard')
  const [pagePath, setPagePath] = useState('/')
  const [expected, setExpected] = useState('A user can open the page and understand the primary action.')
  const [accepting, setAccepting] = useState(false)
  const [error, setError] = useState<string>()
  const [viewport, setViewport] = useState<'desktop' | 'mobile'>('desktop')

  const selected = useMemo(() => projection.projects.find(project => String(project.id) === selectedId), [projection.projects, selectedId])

  useEffect(() => {
    if (selected !== undefined) return
    setSelectedId(projection.projects[0] === undefined ? undefined : String(projection.projects[0].id))
  }, [projection.projects, selected])

  useEffect(() => {
    if (selected === undefined) return
    setFamily(selected.spec?.family ?? 'operational')
    setPurpose(selected.spec?.description ?? '')
    setPageTitle(selected.spec?.pages[0]?.title ?? 'Dashboard')
    setPagePath(selected.spec?.pages[0]?.path ?? '/')
    setExpected(selected.spec?.acceptanceScenarios[0]?.expected ?? 'A user can open the page and understand the primary action.')
    setError(undefined)
  }, [selected?.id, selected?.revision])

  const submitCreate = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    if (projectName.trim().length === 0) return
    setCreating(true)
    setError(undefined)
    try {
      const project = await createProject(projectName.trim())
      setSelectedId(String(project.id))
      setProjectName('')
      setShowCreate(false)
    } catch {
      setError(t('operationFailed'))
    } finally {
      setCreating(false)
    }
  }

  const submitSpec = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    /* v8 ignore next -- The specification form only exists while a project is selected. */
    if (selected === undefined) return
    setAccepting(true)
    setError(undefined)
    try {
      await acceptSpec(selected, buildRequest(selected, family, purpose, pageTitle, pagePath, expected))
    } catch {
      setError(t('operationFailed'))
    } finally {
      setAccepting(false)
    }
  }

  return (
    <main className={css.workbench} aria-label={t('product')}>
      <div className={css.statusTrack} aria-hidden="true" />
      <aside className={css.briefPanel}>
        <header className={css.panelHeader}>
          <div>
            <p className={css.eyebrow}>{t('product')}</p>
            <h1>{t('projects')}</h1>
          </div>
          <div className={css.headerActions}>
            <Tooltip label={t('refresh')} side="bottom">
              <button className={css.iconButton} type="button" aria-label={t('refresh')} onClick={() => { void refresh() }}>
                <IconRefreshOutline16 />
              </button>
            </Tooltip>
            <Tooltip label={t('newProject')} side="bottom">
              <button className={css.iconButton} type="button" aria-label={t('newProject')} onClick={() => { setShowCreate(true) }}>
                <IconPlusOutline16 />
              </button>
            </Tooltip>
          </div>
        </header>

        {showCreate && (
          <form className={css.createForm} onSubmit={(event) => { void submitCreate(event) }}>
            <label htmlFor="app-project-name">{t('projectName')}</label>
            <input id="app-project-name" autoFocus value={projectName} onChange={(event) => { setProjectName(event.target.value) }} />
            {error !== undefined && <p className={css.error} role="alert">{error}</p>}
            <div className={css.formActions}>
              <button type="button" onClick={() => { setShowCreate(false) }}>{t('cancel')}</button>
              <button className={css.primaryButton} type="submit" disabled={creating || projectName.trim().length === 0}>
                {creating ? t('creating') : t('create')}
              </button>
            </div>
          </form>
        )}

        <nav className={css.projectList} aria-label={t('selectProject')}>
          {projection.phase === 'loading' && <p className={css.quietState}>{t('loading')}</p>}
          {projection.projects.length === 0 && projection.phase !== 'loading' && <p className={css.quietState}>{t('emptyProjects')}</p>}
          {projection.projects.map(project => (
            <button
              type="button"
              key={String(project.id)}
              className={String(project.id) === selectedId ? css.projectActive : css.projectButton}
              onClick={() => { setSelectedId(String(project.id)) }}
            >
              <span className={css.projectRow}><StateDot state={stateDot(project.status)} /><strong>{project.title}</strong></span>
              <span>{t(PHASE_KEY[project.phase])} · r{project.revision}</span>
            </button>
          ))}
        </nav>

        {selected !== undefined && (
          <form className={css.briefForm} onSubmit={(event) => { void submitSpec(event) }}>
            <div className={css.sectionHeading}>
              <span>{t('buildBrief')}</span>
              {selected.spec !== undefined && <span className={css.committed}><IconCheckOutline14 />{t('accepted')}</span>}
            </div>
            <p className={css.hint}>{t('briefHint')}</p>
            <label htmlFor="app-family">{t('family')}</label>
            <select id="app-family" value={family} onChange={(event) => { setFamily(event.target.value as AppFamily) }}>
              <option value="operational">{t('operational')}</option>
              <option value="transactional">{t('transactional')}</option>
              <option value="content">{t('content')}</option>
              <option value="data">{t('data')}</option>
            </select>
            <label htmlFor="app-purpose">{t('purpose')}</label>
            <textarea id="app-purpose" rows={3} required value={purpose} placeholder={t('purposePlaceholder')} onChange={(event) => { setPurpose(event.target.value) }} />
            <div className={css.twoFields}>
              <label>{t('pageTitle')}<input required value={pageTitle} placeholder={t('pageTitlePlaceholder')} onChange={(event) => { setPageTitle(event.target.value) }} /></label>
              <label>{t('pagePath')}<input required pattern="/[^\\s?#]*" value={pagePath} onChange={(event) => { setPagePath(event.target.value) }} /></label>
            </div>
            <label htmlFor="app-expected">{t('expected')}</label>
            <textarea id="app-expected" rows={3} required value={expected} placeholder={t('expectedPlaceholder')} onChange={(event) => { setExpected(event.target.value) }} />
            <div className={css.stackNote}><IconCodeOutline16 /><span><small>{t('fixedStack')}</small>{t('fixedStackValue')}</span></div>
            {error !== undefined && <p className={css.error} role="alert">{error}</p>}
            <button className={css.primaryButton} type="submit" disabled={accepting}>
              {accepting ? t('accepting') : t('acceptSpec')}
            </button>
          </form>
        )}
      </aside>

      <section className={css.previewPanel}>
        <header className={css.previewHeader}>
          <div><span>{t('preview')}</span><small><StateDot state={selected?.status === 'working' ? 'ongoing' : 'done'} />{t('durable')}</small></div>
          <div className={css.segmented} aria-label={t('preview')}>
            <button type="button" aria-pressed={viewport === 'desktop'} onClick={() => { setViewport('desktop') }}>{t('desktop')}</button>
            <button type="button" aria-pressed={viewport === 'mobile'} onClick={() => { setViewport('mobile') }}>{t('mobile')}</button>
          </div>
        </header>
        <div className={css.previewCanvas}>
          <div className={viewport === 'mobile' ? css.browserMobile : css.browser}>
            <div className={css.browserBar}><i /><i /><i /><span>{selected?.spec?.pages[0]?.path ?? '/'}</span></div>
            {selected === undefined ? (
              <EmptyPreview icon={<IconPlusOutline16 />} title={t('noProjectTitle')} body={t('noProjectBody')} />
            ) : selected.spec === undefined ? (
              <EmptyPreview icon={<IconCodeOutline16 />} title={t('noPreviewTitle')} body={t('noPreviewBody')} />
            ) : (
              <article className={css.specPreview}>
                <nav><strong>{selected.spec.name}</strong><span>{selected.spec.pages.map(page => page.title).join(' · ')}</span></nav>
                <div className={css.previewHero}>
                  <p>{t(PHASE_KEY[selected.phase])} · {t(STATUS_KEY[selected.status])}</p>
                  <h2>{selected.spec.pages[0]?.title}</h2>
                  <span>{selected.spec.description}</span>
                  <button type="button" disabled title={t('unavailable')}>{t('previewPending')}</button>
                </div>
                <div className={css.previewRows}>
                  <div><IconCodeOutline16 /><span><small>{t('specification')}</small>{selected.spec.preset}</span></div>
                  <div><IconDataOutline16 /><span><small>{t('environments')}</small>{selected.spec.environments.join(' · ')}</span></div>
                </div>
                <footer><StateDot state="warning" />{t('previewPendingBody')}</footer>
              </article>
            )}
          </div>
        </div>
      </section>

      <aside className={css.structurePanel}>
        <header className={css.panelHeader}>
          <div><p className={css.eyebrow}>PROJECT</p><h2>{t('appStructure')}</h2></div>
          {selected !== undefined && <span className={css.revision}>r{selected.revision}</span>}
        </header>
        {selected === undefined ? <p className={css.quietState}>{t('noProjectBody')}</p> : (
          <div className={css.structureScroll}>
            <section className={css.summaryStrip}>
              <div><StateDot state={stateDot(selected.status)} /><strong>{t(STATUS_KEY[selected.status])}</strong></div>
              <span>{t(PHASE_KEY[selected.phase])}</span>
              <small>{t('updated')} {formatUpdated(selected.updatedAt)}</small>
            </section>
            <StructureGroup icon={<IconFolderOpenOutline16 />} label={t('pages')} count={selected.spec?.pages.length ?? 0}>
              {selected.spec?.pages.map(page => <ResourceRow key={String(page.key)} primary={page.title} secondary={page.path} />)}
            </StructureGroup>
            <StructureGroup icon={<IconDataOutline16 />} label={t('entities')} count={selected.spec?.entities.length ?? 0}>
              {selected.spec?.entities.map(entity => <ResourceRow key={String(entity.key)} primary={entity.name} secondary={`${entity.fields.length}`} />)}
            </StructureGroup>
            <StructureGroup icon={<IconCodeOutline16 />} label={t('cloudPlan')} count={selected.spec?.cloudResources.length ?? 0}>
              {selected.spec?.cloudResources.map(resource => <ResourceRow key={String(resource.key)} primary={resource.capability} secondary={resource.required ? t('required') : t('optional')} />)}
            </StructureGroup>
            <section className={css.environments}>
              <h3>{t('environments')}</h3>
              {selected.environments.map(environment => (
                <div key={environment.name}>
                  <span>{t(ENVIRONMENT_KEY[environment.name])}</span>
                  <strong data-status={environment.status}>{t(ENVIRONMENT_STATUS_KEY[environment.status])}</strong>
                </div>
              ))}
            </section>
            <div className={css.releaseActions}>
              <button type="button" disabled title={t('unavailable')}>{t('generate')}</button>
              <button type="button" disabled title={t('unavailable')}>{t('publish')}</button>
              <small>{t('unavailable')}</small>
            </div>
          </div>
        )}
      </aside>
    </main>
  )
}

function EmptyPreview({ icon, title, body }: { icon: ReactNode; title: string; body: string }): ReactNode {
  return <div className={css.emptyPreview}><span>{icon}</span><h2>{title}</h2><p>{body}</p></div>
}

function StructureGroup({ icon, label, count, children }: {
  icon: ReactNode
  label: string
  count: number
  children: ReactNode
}): ReactNode {
  return <section className={css.structureGroup}><h3>{icon}<span>{label}</span><small>{count}</small></h3>{children}</section>
}

function ResourceRow({ primary, secondary }: { primary: string; secondary: string }): ReactNode {
  return <div className={css.resourceRow}><span>{primary}</span><small>{secondary}</small></div>
}
