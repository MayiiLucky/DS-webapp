/** Local Git checkpoint and Next.js preview provider. @module @deepseek-ai/dsh-app-runtime-local */

import { createServer } from 'node:net'
import { platform } from 'node:os'
import { lstat, readFile, readdir, realpath, stat, writeFile } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { Context, Service } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { AppRuntime, AppRuntimeRevision } from '@deepseek-ai/dsh-app-runtime'
import type {
  AppRuntimeCheckpoint,
  AppRuntimeClaimId as AppRuntimeClaimIdType,
  AppRuntimeFileChange,
  AppRuntimePreview,
  AppRuntimeRevision as AppRuntimeRevisionType,
} from '@deepseek-ai/dsh-app-runtime/types'
import type { SubprocessHandle, SubprocessOutcome } from '@deepseek-ai/dsh-subprocess'

/** Local App Runtime deployment configuration. */
export interface Config {
  /** Git executable resolved in the subprocess provider's execution world. */
  gitCommand?: string
  /** Package-manager executable used to launch the fixed Next.js preset. */
  packageManagerCommand?: string
  /** First localhost port considered for preview. */
  previewStartPort?: number
  /** Number of consecutive localhost ports considered. */
  previewPortAttempts?: number
  /** Maximum time for the development server to answer HTTP. */
  previewReadyTimeoutMs?: number
  /** Termination grace for managed subprocess trees. */
  processGraceMs?: number
  /** Per-stream diagnostic tail retained for Git and preview processes. */
  commandOutputMaxBytes?: number
}

interface ResolvedConfig {
  readonly gitCommand: string
  readonly packageManagerCommand: string
  readonly previewStartPort: number
  readonly previewPortAttempts: number
  readonly previewReadyTimeoutMs: number
  readonly processGraceMs: number
  readonly commandOutputMaxBytes: number
}

interface ManagedPreview {
  readonly handle: SubprocessHandle
  readonly url: string
  stopping: boolean
}

interface CommandResult {
  readonly outcome: SubprocessOutcome
  readonly stdout: string
  readonly stderr: string
}

const MARKER = '.dsh-app-builder.json'
const EXCLUDES = ['node_modules/', '.next/', 'dist/', 'coverage/', '.env', '.env.*'].join('\n') + '\n'

/** Expected local runtime failure with an owner-facing correction. */
export class AppRuntimeLocalError extends Error {
  /**
   * @param message - correction-oriented failure detail.
   * @param code - stable local runtime category.
   * @param options - contained lower-level cause.
   */
  constructor(
    message: string,
    readonly code:
      | 'APP_RUNTIME_WORKSPACE_NOT_EMPTY'
      | 'APP_RUNTIME_WORKSPACE_CLAIMED'
      | 'APP_RUNTIME_INVALID_WORKSPACE'
      | 'APP_RUNTIME_COMMAND_FAILED'
      | 'APP_RUNTIME_PREVIEW_UNAVAILABLE',
    options?: ErrorOptions,
  ) {
    super(message, options)
    this.name = 'AppRuntimeLocalError'
  }
}

/** Git-backed local provider for generated application source and preview. */
export class LocalAppRuntime extends AppRuntime {
  static inject = ['subprocess']

  static Config: z<Config> = z.object({
    gitCommand: z.string().default('git'),
    packageManagerCommand: z.string().default('pnpm'),
    previewStartPort: z.number().min(1024).max(65535).default(4173),
    previewPortAttempts: z.number().min(1).max(100).default(20),
    previewReadyTimeoutMs: z.number().min(1000).max(300000).default(60000),
    processGraceMs: z.number().min(100).max(30000).default(2000),
    commandOutputMaxBytes: z.number().min(1024).max(16 * 1024 * 1024).default(1024 * 1024),
  })

  private readonly resolved: ResolvedConfig
  private readonly previews = new Map<AppRuntimeClaimIdType, ManagedPreview>()
  private readonly previewStates = new Map<AppRuntimeClaimIdType, AppRuntimePreview>()
  private gitExecutable?: Promise<string>
  private packageManagerExecutable?: Promise<string>
  private windowsCommandExecutable?: Promise<string>

  constructor(ctx: Context, config: Config = {}) {
    super(ctx)
    this.resolved = {
      gitCommand: config.gitCommand ?? 'git',
      packageManagerCommand: config.packageManagerCommand ?? 'pnpm',
      previewStartPort: config.previewStartPort ?? 4173,
      previewPortAttempts: config.previewPortAttempts ?? 20,
      previewReadyTimeoutMs: config.previewReadyTimeoutMs ?? 60000,
      processGraceMs: config.processGraceMs ?? 2000,
      commandOutputMaxBytes: config.commandOutputMaxBytes ?? 1024 * 1024,
    }
  }

  /** Drain every managed preview before the provider unloads. */
  protected *[Service.init](): Generator<() => Promise<void>, void, void> {
    yield async () => {
      await Promise.all([...this.previews.keys()].map(claimId => this.stopPreview(claimId)))
    }
  }

  /** Claim an empty local directory or verify its existing project marker. */
  async claimWorkspace(claimId: AppRuntimeClaimIdType, cwd: string): Promise<string> {
    const root = await this.canonicalDirectory(cwd)
    const marker = join(root, MARKER)
    let markerStat
    try {
      markerStat = await lstat(marker)
    } catch (error: unknown) {
      if (!isMissing(error)) throw error
    }
    if (markerStat === undefined) {
      const entries = await readdir(root)
      if (entries.length !== 0) {
        throw new AppRuntimeLocalError(
          'Choose an empty directory. V0.1 never takes ownership of existing source files.',
          'APP_RUNTIME_WORKSPACE_NOT_EMPTY',
        )
      }
      await writeFile(marker, `${JSON.stringify({ version: 1, claimId }, null, 2)}\n`, {
        encoding: 'utf8', flag: 'wx', mode: 0o600,
      })
      await this.git(root, ['init'])
      await writeFile(join(root, '.git', 'info', 'exclude'), EXCLUDES, { encoding: 'utf8', flag: 'a' })
    } else {
      if (!markerStat.isFile() || markerStat.isSymbolicLink()) {
        throw new AppRuntimeLocalError('The App Builder workspace marker is not a regular file.', 'APP_RUNTIME_INVALID_WORKSPACE')
      }
      const parsed = parseMarker(await readFile(marker, 'utf8'))
      if (parsed.claimId !== claimId) {
        throw new AppRuntimeLocalError(
          'This directory belongs to another App Builder project.',
          'APP_RUNTIME_WORKSPACE_CLAIMED',
        )
      }
      try {
        await lstat(join(root, '.git'))
      } catch (error: unknown) {
        if (!isMissing(error)) throw error
        const entries = (await readdir(root)).filter(entry => entry !== MARKER)
        if (entries.length !== 0) {
          throw new AppRuntimeLocalError(
            'The claimed directory is missing its Git repository and contains unmanaged files.',
            'APP_RUNTIME_INVALID_WORKSPACE',
          )
        }
        await this.git(root, ['init'])
        await writeFile(join(root, '.git', 'info', 'exclude'), EXCLUDES, { encoding: 'utf8', flag: 'a' })
      }
    }
    const repository = await this.git(root, ['rev-parse', '--show-toplevel'])
    const repositoryRoot = await realpath(repository.stdout.trim())
    if (repositoryRoot !== root) {
      throw new AppRuntimeLocalError(
        'The selected directory is nested inside another Git repository.',
        'APP_RUNTIME_INVALID_WORKSPACE',
      )
    }
    return root
  }

  /** Commit the complete claimed workspace and derive ordered file changes. */
  async checkpoint(
    claimId: AppRuntimeClaimIdType,
    cwd: string,
    label: string,
    previousRevision?: AppRuntimeRevisionType,
  ): Promise<AppRuntimeCheckpoint> {
    const root = await this.assertClaim(claimId, cwd)
    if (previousRevision !== undefined) await this.assertRevision(root, previousRevision)
    await this.git(root, ['add', '--all', '--', '.'])
    await this.git(root, [
      '-c', 'user.name=DeepSeek App Builder',
      '-c', 'user.email=app-builder@localhost',
      'commit', '--allow-empty', '--no-gpg-sign', '-m', label,
    ])
    const revision = AppRuntimeRevision((await this.git(root, ['rev-parse', 'HEAD'])).stdout.trim())
    const changes = previousRevision === undefined
      ? []
      : parseNameStatus((await this.git(root, [
        'diff', '--name-status', '-z', '--find-renames', String(previousRevision), String(revision), '--', '.',
      ])).stdout).filter(change => change.path !== MARKER)
    return { revision, changes, createdAt: new Date().toISOString() }
  }

  /** Restore tracked and untracked workspace content to one recorded revision. */
  async restore(
    claimId: AppRuntimeClaimIdType,
    cwd: string,
    revision: AppRuntimeRevisionType,
  ): Promise<void> {
    const root = await this.assertClaim(claimId, cwd)
    await this.assertRevision(root, revision)
    await this.stopPreview(claimId)
    await this.git(root, ['reset', '--hard', String(revision)])
    await this.git(root, ['clean', '-f', '-d', '-x'])
    await this.assertClaim(claimId, root)
  }

  /** Start the fixed preset's package-manager development server and await HTTP readiness. */
  async startPreview(
    claimId: AppRuntimeClaimIdType,
    cwd: string,
    signal?: AbortSignal,
  ): Promise<AppRuntimePreview> {
    const root = await this.assertClaim(claimId, cwd)
    signal?.throwIfAborted()
    await this.stopPreview(claimId)
    const manifest = parsePackageManifest(await readFile(join(root, 'package.json'), 'utf8'))
    if (typeof manifest.scripts?.dev !== 'string' || manifest.scripts.dev.trim().length === 0) {
      throw new AppRuntimeLocalError(
        'The generated package.json has no runnable dev script.',
        'APP_RUNTIME_PREVIEW_UNAVAILABLE',
      )
    }
    const port = await this.availablePort()
    const url = `http://127.0.0.1:${port}`
    const argv = await this.previewArgv(port)
    const handle = this.ctx.subprocess.spawn({
      argv,
      cwd: root,
      stdio: {
        stdin: 'ignore',
        stdout: { maxBytes: this.resolved.commandOutputMaxBytes },
        stderr: { maxBytes: this.resolved.commandOutputMaxBytes },
      },
      graceMs: this.resolved.processGraceMs,
      ...(signal === undefined ? {} : { signal }),
    })
    const managed: ManagedPreview = { handle, url, stopping: false }
    this.previews.set(claimId, managed)
    this.publish(claimId, { status: 'starting', url, updatedAt: new Date().toISOString() })
    void handle.done.then(
      (outcome) => { this.previewExited(claimId, managed, outcome) },
      (error: unknown) => { this.previewSpawnFailed(claimId, managed, error) },
    )
    try {
      await this.waitForReady(claimId, url, managed, signal)
    } catch (error: unknown) {
      const detail = this.previewFailureDetail(managed, error)
      await this.stopManaged(claimId, managed, false)
      this.publish(claimId, { status: 'failed', detail, updatedAt: new Date().toISOString() })
      throw new AppRuntimeLocalError(detail, 'APP_RUNTIME_PREVIEW_UNAVAILABLE', { cause: error })
    }
    const ready = { status: 'ready', url, updatedAt: new Date().toISOString() } as const
    this.publish(claimId, ready)
    return { ...ready }
  }

  /** Stop and drain one managed development server. */
  async stopPreview(claimId: AppRuntimeClaimIdType): Promise<void> {
    const managed = this.previews.get(claimId)
    if (managed !== undefined) await this.stopManaged(claimId, managed, true)
  }

  /** Return a detached process-local preview state. */
  getPreview(claimId: AppRuntimeClaimIdType): AppRuntimePreview | undefined {
    const preview = this.previewStates.get(claimId)
    return preview === undefined ? undefined : { ...preview }
  }

  private async canonicalDirectory(cwd: string): Promise<string> {
    if (!isAbsolute(cwd)) {
      throw new AppRuntimeLocalError('App Builder workspace paths must be absolute.', 'APP_RUNTIME_INVALID_WORKSPACE')
    }
    const root = await realpath(cwd)
    if (!(await stat(root)).isDirectory()) {
      throw new AppRuntimeLocalError('The App Builder workspace path is not a directory.', 'APP_RUNTIME_INVALID_WORKSPACE')
    }
    return root
  }

  private async assertClaim(claimId: AppRuntimeClaimIdType, cwd: string): Promise<string> {
    const root = await this.canonicalDirectory(cwd)
    const marker = await lstat(join(root, MARKER))
    if (!marker.isFile() || marker.isSymbolicLink()) {
      throw new AppRuntimeLocalError('The App Builder workspace marker is not a regular file.', 'APP_RUNTIME_INVALID_WORKSPACE')
    }
    const parsed = parseMarker(await readFile(join(root, MARKER), 'utf8'))
    if (parsed.claimId !== claimId) {
      throw new AppRuntimeLocalError('This directory belongs to another App Builder project.', 'APP_RUNTIME_WORKSPACE_CLAIMED')
    }
    return root
  }

  private async assertRevision(cwd: string, revision: AppRuntimeRevisionType): Promise<void> {
    await this.git(cwd, ['cat-file', '-e', `${String(revision)}^{commit}`])
  }

  private async git(cwd: string, args: readonly string[]): Promise<CommandResult> {
    const executable = await this.resolveGit()
    const result = await this.run(executable, args, cwd)
    if (result.outcome.exitCode !== 0) {
      throw new AppRuntimeLocalError(
        commandFailure('Git', result),
        'APP_RUNTIME_COMMAND_FAILED',
      )
    }
    return result
  }

  private async run(executable: string, args: readonly string[], cwd: string): Promise<CommandResult> {
    const handle = this.ctx.subprocess.spawn({
      argv: [executable, ...args],
      cwd,
      stdio: {
        stdin: 'ignore',
        stdout: { maxBytes: this.resolved.commandOutputMaxBytes },
        stderr: { maxBytes: this.resolved.commandOutputMaxBytes },
      },
      graceMs: this.resolved.processGraceMs,
    })
    const outcome = await handle.done
    return {
      outcome,
      stdout: handle.collected.stdout?.readFrom(0).text ?? '',
      stderr: handle.collected.stderr?.readFrom(0).text ?? '',
    }
  }

  private resolveGit(): Promise<string> {
    return this.gitExecutable ??= this.ctx.subprocess.resolveExecutable(this.resolved.gitCommand)
  }

  private resolvePackageManager(): Promise<string> {
    return this.packageManagerExecutable ??=
      this.ctx.subprocess.resolveExecutable(this.resolved.packageManagerCommand)
  }

  private async previewArgv(port: number): Promise<string[]> {
    const executable = await this.resolvePackageManager()
    const args = ['run', 'dev', '--', '--hostname', '127.0.0.1', '--port', String(port)]
    if (platform() !== 'win32' || !/\.(?:cmd|bat)$/i.test(executable)) return [executable, ...args]
    const command = await (this.windowsCommandExecutable ??=
      this.ctx.subprocess.resolveExecutable(process.env.ComSpec ?? 'cmd.exe'))
    return [command, '/d', '/s', '/c', executable, ...args]
  }

  private async availablePort(): Promise<number> {
    for (let offset = 0; offset < this.resolved.previewPortAttempts; offset += 1) {
      const port = this.resolved.previewStartPort + offset
      if (port > 65535) break
      if (await portAvailable(port)) return port
    }
    throw new AppRuntimeLocalError(
      'No configured localhost preview port is available.',
      'APP_RUNTIME_PREVIEW_UNAVAILABLE',
    )
  }

  private async waitForReady(
    claimId: AppRuntimeClaimIdType,
    url: string,
    managed: ManagedPreview,
    signal?: AbortSignal,
  ): Promise<void> {
    const deadline = Date.now() + this.resolved.previewReadyTimeoutMs
    while (Date.now() < deadline) {
      signal?.throwIfAborted()
      if (this.previews.get(claimId) !== managed) {
        throw new Error('preview process was replaced before readiness')
      }
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(1000) })
        if (response.status < 500) return
      } catch {
        // Connection refusal and startup resets are expected until the deadline.
      }
      await new Promise(resolveDelay => setTimeout(resolveDelay, 250))
    }
    throw new Error(`preview did not answer within ${this.resolved.previewReadyTimeoutMs}ms`)
  }

  private async stopManaged(
    claimId: AppRuntimeClaimIdType,
    managed: ManagedPreview,
    publishStopped: boolean,
  ): Promise<void> {
    if (this.previews.get(claimId) !== managed) return
    managed.stopping = true
    managed.handle.terminate()
    await managed.handle.done.catch(() => undefined)
    await managed.handle.waitForExit()
    if (this.previews.get(claimId) === managed) this.previews.delete(claimId)
    if (publishStopped) {
      this.publish(claimId, { status: 'stopped', updatedAt: new Date().toISOString() })
    }
  }

  private previewExited(
    claimId: AppRuntimeClaimIdType,
    managed: ManagedPreview,
    outcome: SubprocessOutcome,
  ): void {
    if (managed.stopping || this.previews.get(claimId) !== managed) return
    this.previews.delete(claimId)
    const result: CommandResult = {
      outcome,
      stdout: managed.handle.collected.stdout?.readFrom(0).text ?? '',
      stderr: managed.handle.collected.stderr?.readFrom(0).text ?? '',
    }
    this.publish(claimId, {
      status: 'failed',
      detail: commandFailure('Preview server', result),
      updatedAt: new Date().toISOString(),
    })
  }

  private previewSpawnFailed(claimId: AppRuntimeClaimIdType, managed: ManagedPreview, error: unknown): void {
    if (managed.stopping || this.previews.get(claimId) !== managed) return
    this.previews.delete(claimId)
    this.publish(claimId, {
      status: 'failed',
      detail: `Preview server could not start: ${error instanceof Error ? error.message : String(error)}`,
      updatedAt: new Date().toISOString(),
    })
  }

  private previewFailureDetail(managed: ManagedPreview, error: unknown): string {
    const stderr = managed.handle.collected.stderr?.readFrom(0).text.trim()
    if (stderr !== undefined && stderr.length > 0) return `Preview failed: ${tail(stderr)}`
    return `Preview failed: ${error instanceof Error ? error.message : String(error)}`
  }

  private publish(claimId: AppRuntimeClaimIdType, preview: AppRuntimePreview): void {
    const detached = { ...preview }
    this.previewStates.set(claimId, detached)
    try {
      this.ctx.emit('app-runtime/preview-changed', { claimId, preview: { ...detached } })
    } catch (error: unknown) {
      this.ctx.logger.warn(`app-runtime/preview-changed listener failed: ${String(error)}`)
    }
  }
}

function parseMarker(content: string): { version: 1; claimId: AppRuntimeClaimIdType } {
  let value: unknown
  try {
    value = JSON.parse(content)
  } catch (cause: unknown) {
    throw new AppRuntimeLocalError('The App Builder workspace marker is invalid JSON.', 'APP_RUNTIME_INVALID_WORKSPACE', { cause })
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)
    || Reflect.get(value, 'version') !== 1 || typeof Reflect.get(value, 'claimId') !== 'string') {
    throw new AppRuntimeLocalError('The App Builder workspace marker has unsupported fields.', 'APP_RUNTIME_INVALID_WORKSPACE')
  }
  return value as { version: 1; claimId: AppRuntimeClaimIdType }
}

function parsePackageManifest(content: string): { scripts?: { dev?: unknown } } {
  let value: unknown
  try {
    value = JSON.parse(content)
  } catch (cause: unknown) {
    throw new AppRuntimeLocalError('The generated package.json is invalid JSON.', 'APP_RUNTIME_PREVIEW_UNAVAILABLE', { cause })
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new AppRuntimeLocalError('The generated package.json must contain an object.', 'APP_RUNTIME_PREVIEW_UNAVAILABLE')
  }
  return value
}

function parseNameStatus(value: string): AppRuntimeFileChange[] {
  const fields = value.split('\0')
  if (fields.at(-1) === '') fields.pop()
  const changes: AppRuntimeFileChange[] = []
  for (let index = 0; index < fields.length;) {
    const status = fields[index++] as string
    const code = status[0]
    if (code === 'R' || code === 'C') {
      const previousPath = fields[index++]
      const path = fields[index++]
      if (previousPath === undefined || path === undefined) throw new Error('Git returned an incomplete rename record')
      changes.push({ path: normalizedPath(path), operation: 'renamed', previousPath: normalizedPath(previousPath) })
      continue
    }
    const path = fields[index++]
    if (path === undefined) throw new Error('Git returned an incomplete change record')
    const operation = code === 'A' ? 'added' : code === 'D' ? 'deleted' : 'modified'
    changes.push({ path: normalizedPath(path), operation })
  }
  return changes.sort((left, right) => left.path.localeCompare(right.path))
}

function normalizedPath(value: string): string {
  return value.replaceAll('\\', '/')
}

function commandFailure(label: string, result: CommandResult): string {
  const diagnostic = result.stderr.trim() || result.stdout.trim()
  const exit = result.outcome.exitCode === null
    ? `signal ${result.outcome.signal ?? 'unknown'}`
    : `exit ${result.outcome.exitCode}`
  return diagnostic.length === 0 ? `${label} failed with ${exit}.` : `${label} failed with ${exit}: ${tail(diagnostic)}`
}

function tail(value: string): string {
  const compact = value.replaceAll(/\s+/gu, ' ').trim()
  return compact.length <= 500 ? compact : `...${compact.slice(-497)}`
}

function isMissing(error: unknown): boolean {
  return typeof error === 'object' && error !== null && Reflect.get(error, 'code') === 'ENOENT'
}

function portAvailable(port: number): Promise<boolean> {
  return new Promise((resolveAvailable) => {
    const server = createServer()
    server.unref()
    server.once('error', () => { resolveAvailable(false) })
    server.listen({ host: '127.0.0.1', port, exclusive: true }, () => {
      server.close(() => { resolveAvailable(true) })
    })
  })
}

export default LocalAppRuntime
