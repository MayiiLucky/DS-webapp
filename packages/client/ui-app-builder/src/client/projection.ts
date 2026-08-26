import type {
  AcceptAppSpecRequest, AppProjectChanged, AppProjectSnapshot, ClientRemote,
} from '@deepseek-ai/dsh-api-remotes/client'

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

  getSnapshot = (): AppProjectProjectionSnapshot => this.snapshot
  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  start(): () => void {
    this.stopEvent = this.listen((change) => { this.adopt(change.project) })
    void this.refresh()
    return () => {
      this.stopEvent?.()
      this.stopEvent = undefined
    }
  }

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

  async create(title: string): Promise<AppProjectSnapshot> {
    const result = await this.remote.create({ title })
    if (!result.ok) throw new Error(result.error.message)
    this.adopt(result.value)
    return result.value
  }

  async acceptSpec(project: AppProjectSnapshot, request: AcceptAppSpecRequest): Promise<AppProjectSnapshot> {
    const result = await this.remote.acceptSpec(
      { id: project.id, revision: project.revision },
      request,
    )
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
