import type {
  AcceptAppSpecRequest, AppCheckpointId, AppProjectChanged, AppProjectSnapshot, ClientRemote, SessionId,
} from '@deepseek-ai/dsh-api-remotes/client'

/** Immutable browser read model merged from list results and committed project events. */
export interface AppProjectProjectionSnapshot {
  readonly phase: 'loading' | 'ready' | 'error'
  readonly projects: readonly AppProjectSnapshot[]
  readonly error?: string | undefined
}

type Listener = () => void
type AppProjectsRemote = ClientRemote['appProjects']

const INITIAL: AppProjectProjectionSnapshot = Object.freeze({ phase: 'loading', projects: Object.freeze([]) })

function ordered(projects: readonly AppProjectSnapshot[]): readonly AppProjectSnapshot[] {
  return Object.freeze([...projects].sort((left, right) =>
    right.updatedAt.localeCompare(left.updatedAt) || String(left.id).localeCompare(String(right.id))))
}

/** Browser projection over the authoritative App Project Remote namespace and commit event. */
export class AppProjectProjection {
  private snapshot: AppProjectProjectionSnapshot = INITIAL
  private readonly listeners = new Set<Listener>()
  private stopEvent: (() => void) | undefined

  constructor(
    private readonly remote: AppProjectsRemote,
    private readonly listen: (listener: (change: AppProjectChanged) => void) => () => void,
  ) {}

  /** Return the current immutable projection snapshot. */
  getSnapshot = (): AppProjectProjectionSnapshot => this.snapshot
  /** Subscribe to projection changes. */
  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  /**
   * Subscribe before the initial list.
   * @returns the projection disposer.
   */
  start(): () => void {
    this.stopEvent = this.listen((change) => { this.adopt(change.project) })
    void this.refresh()
    return () => {
      this.stopEvent?.()
      this.stopEvent = undefined
    }
  }

  /** Reconcile the authoritative project list without regressing event revisions. */
  async refresh(): Promise<void> {
    if (this.snapshot.projects.length === 0) this.publish({ phase: 'loading', projects: this.snapshot.projects })
    const result = await this.remote.list()
    if (!result.ok) {
      this.publish({ phase: 'error', projects: this.snapshot.projects, error: result.error.message })
      return
    }
    const merged = new Map(this.snapshot.projects.map(project => [project.id, project]))
    for (const project of result.value) {
      const current = merged.get(project.id)
      if (current === undefined || project.revision >= current.revision) merged.set(project.id, project)
    }
    this.publish({ phase: 'ready', projects: ordered([...merged.values()]) })
  }

  /**
   * Create and adopt one durable project draft.
   * @param title - owner-facing project title.
   * @returns the committed project snapshot.
   */
  async create(title: string): Promise<AppProjectSnapshot> {
    const result = await this.remote.create({ title })
    if (!result.ok) throw new Error(result.error.message)
    this.adopt(result.value)
    return result.value
  }

  /**
   * Accept and adopt a complete specification against the exact project revision.
   * @param project - current authoritative project snapshot.
   * @param request - complete minimum AppSpec request.
   * @returns the committed specified project snapshot.
   */
  async acceptSpec(project: AppProjectSnapshot, request: AcceptAppSpecRequest): Promise<AppProjectSnapshot> {
    const result = await this.remote.acceptSpec(
      { id: project.id, revision: project.revision },
      request,
    )
    if (!result.ok) throw new Error(result.error.message)
    this.adopt(result.value)
    return result.value
  }

  /**
   * Start Harness generation through the Workspace-bound Session.
   * @param project - current authoritative project snapshot.
   * @param sessionId - live Session bound to the selected Workspace.
   * @param instruction - optional owner-authored change request for this run.
   * @returns the committed running build snapshot.
   */
  async startBuild(project: AppProjectSnapshot, sessionId: SessionId, instruction?: string): Promise<AppProjectSnapshot> {
    const ref = { id: project.id, revision: project.revision }
    const result = instruction === undefined
      ? await this.remote.startBuild(sessionId, ref)
      : await this.remote.startBuild(sessionId, ref, instruction)
    if (!result.ok) throw new Error(result.error.message)
    this.adopt(result.value)
    return result.value
  }

  /**
   * Restore one project-recorded source checkpoint and its preview.
   * @param project - current authoritative project snapshot.
   * @param checkpointId - checkpoint identity already recorded by this project.
   * @returns the committed restored project snapshot.
   */
  async restoreCheckpoint(project: AppProjectSnapshot, checkpointId: AppCheckpointId): Promise<AppProjectSnapshot> {
    const result = await this.remote.restoreCheckpoint(
      { id: project.id, revision: project.revision },
      checkpointId,
    )
    if (!result.ok) throw new Error(result.error.message)
    this.adopt(result.value)
    return result.value
  }

  /**
   * Restart preview for the project's current generated checkpoint.
   * @param project - current authoritative project snapshot.
   * @returns the committed preview-ready project snapshot.
   */
  async restartPreview(project: AppProjectSnapshot): Promise<AppProjectSnapshot> {
    const result = await this.remote.restartPreview({ id: project.id, revision: project.revision })
    if (!result.ok) throw new Error(result.error.message)
    this.adopt(result.value)
    return result.value
  }

  private adopt(project: AppProjectSnapshot): void {
    const projects = new Map(this.snapshot.projects.map(current => [current.id, current]))
    const current = projects.get(project.id)
    if (current !== undefined && current.revision > project.revision) return
    projects.set(project.id, project)
    this.publish({ phase: 'ready', projects: ordered([...projects.values()]) })
  }

  private publish(snapshot: AppProjectProjectionSnapshot): void {
    this.snapshot = Object.freeze(snapshot)
    for (const listener of this.listeners) listener()
  }
}
