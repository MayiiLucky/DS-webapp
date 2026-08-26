# App Builder projects

English | [中文](app-builder.zh.md)

The App Builder project subsystem is the durable control record shared by generation, preview, deployment, diagnostics, and desktop presentation. [`@deepseek-ai/dsh-app-project`](../../packages/app-builder/app-project) registers `ctx.appProjects` over the [storage domain form](storage.md) and admits one Build Brief through the ordinary Harness Agent boundary for each recorded run. [`@deepseek-ai/dsh-app-runtime`](../../packages/app-builder/app-runtime) is the swappable source-checkpoint and preview capability; the local Provider owns Git and process execution. The [desktop foundation decision](../../.agents/notes/proposed/feature/2026-08-15-app-builder-desktop-foundation.md) owns product scope and cloud responsibility.

## Project and specification identity

`AppProjectId`, `AppBuildRunId`, `AppCheckpointId`, `AppReleaseId`, and `AppIncidentId` are opaque branded strings. `AppProjectRef` combines a project id with a positive project revision used for compare-and-set mutations. AppSpec revision is separate: accepting a changed specification increments both the project revision and the specification revision, while lifecycle, build, checkpoint, preview, or status changes increment only the project revision. Runtime source revisions remain Provider-owned values and are accepted for restore only after the project records them under a checkpoint id.

An accepted `AppSpec` has schema version 1 and the `nextjs-supabase-vercel-v1` technology preset. It records the application family, business description, roles, data entities and fields, pages, permissions, workflows, integrations, the fixed development/preview/production environments, provider-neutral cloud requirements, and business-level acceptance scenarios. Its cross-references are checked before persistence; provider credentials and provider API fields are not AppSpec data.

## Durable project lifecycle

Projects start as `draft`. Accepting the first valid AppSpec produces `specified`. `startBuild` records the source phase, Workspace, Session, baseline checkpoint, and exact Harness event interval before generation; a successful result checkpoint and healthy Runtime preview produce `preview-ready`. The low-level `begin-generation` and `mark-preview-ready` transitions remain available for future orchestrators, while `promote-production` and `archive` retain their existing lifecycle rules. Failures do not become a project phase: each build retains its stage and detail while the project carries a separate five-state status.

The status interface is `idle | working | waiting | failed | complete`. Waiting and failed states require a machine-routable code and owner-facing message. The workbench and optional desktop companion consume this value instead of inferring activity from UI text; the status grants no execution or credential authority.

Every project mutation is one serialized storage-domain update. Revision comparison happens inside that update, persistence completes before the project event is emitted, and stale callers cannot overwrite a later mutation. Reads return detached snapshots. The `app-project/changed` event is a post-commit notification rather than a transaction participant, so a failing observer cannot turn a durable success into a reported write failure.

## Generation, checkpoints, and preview

The Build Brief contains the complete accepted AppSpec, fixed Next.js full-stack preset, workspace boundary, validation obligations, and explicit safety constraints. It is appended as one logged model-visible user message to the exact idle Agent bound to the selected Workspace Session. Completion is the admitted run's `turn/end`, never a UI timer or Agent idle observation.

The local Runtime Provider claims only an empty directory or the same project's marker, initializes a private Git repository, and checkpoints the complete workspace. A completed Harness turn is committed before preview starts. A failed, blocked, truncated, or cancelled turn restores the exact baseline, including removal of partial untracked and ignored files. A preview failure keeps the generated result checkpoint so the owner can restart preview or restore another recorded checkpoint without another model turn.

Preview readiness requires a successful local HTTP probe and an authoritative post-commit Runtime re-read. The Provider replaces at most one preview per claim and drains the complete process tree on replacement, restore, stop, or disposal. Durable project state stores the owner-facing URL and failure detail; bounded process logs stay inside the Provider error boundary and never enter model context or the browser payload as raw output.

## Remote and workbench projection

The registry's nine methods are generated as the `appProjects` Typert Remote namespace: `create`, `get`, `list`, `acceptSpec`, `startBuild`, `restoreCheckpoint`, `restartPreview`, `transition`, and `setStatus`. [`api-remotes`](../../packages/api/remotes/README.md) mounts that contribution explicitly and forwards `app-project/changed`; the Host proxy imports the event owner's public `./types` boundary before subscribing. The browser therefore calls the same revision-checked service used by Host plugins and receives post-commit snapshots rather than maintaining a second project model.

[`dsh-client-ui-app-builder`](../../packages/client/ui-app-builder/README.md) owns a private observable projection over the initial list and commit stream. Its optional [`dsh-app-builder`](../../packages/bundle/app-builder/README.md) overlay adds the local Runtime Provider and Host service, then replaces only the Web layout's center occupant. The ordinary Web profile remains a conversation surface. The workbench selects or creates a Workspace, starts real Harness generation, renders the stable managed preview, lists changed files, and restores recorded checkpoints. Cloud planning, deployment, and incident mutation stay disabled until their owning Providers exist.

## Cloud, releases, and incidents

Cloud resource requirements name capabilities and owning environments, not vendors. Provider packages later resolve them to user-owned GitHub, Supabase, and Vercel resources and own plan, approval, apply, and observed-state reconciliation.

Release records preserve environment, source revision, AppSpec revision, immutable migration ids, and provider-neutral health. Incident records lead with affected behavior and current impact, then correlate an environment and optional release. Their storage types exist in the project record; mutation methods remain absent until deployment and diagnostics consumers define authorization and commit semantics.

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->

<a id="cordis-surface"></a>

## Cordis API

Generated from source by `scripts/gen-cordis-catalog.ts` (verified fresh by `pnpm run verify-cordis-catalog` in doc-sync; regenerate with `pnpm run gen-cordis-catalog`) — the language sides differ only in locale-specific paired document paths. Signature blocks use a `ts cordis-catalog` fence and keep the original source JSDoc; dispatch modes are defined in the [primer](../cordis-primer.md#dispatch-modes), and the framework-inherited `ctx` API lives in [cordis-api/inherited.md](../cordis-api/inherited.md).

<a id="ctxappprojects--appprojectregistry"></a>

### `ctx.appProjects` — `AppProjectRegistry`

Persistent project registry backed by `ctx.storageDomain`. Reads return detached snapshots. Every mutation is serialized by the storage domain, checks the supplied revision at its write-chain slot, persists first, and only then emits `app-project/changed`. Listener failures cannot reverse a committed write.

```ts cordis-catalog
/**
 * Create one durable draft with the fixed environment set.
 * @param request - Non-empty project title.
 * @returns the committed detached snapshot.
 * @throws {@link AppProjectError} with `APP_PROJECT_INVALID_SPEC` for invalid input.
 */
@Remote async create(request: CreateAppProjectRequest): Promise<AppProjectSnapshot>

/**
 * Return one project without changing it.
 * @param id - Project identity.
 * @returns a detached snapshot, or `undefined` when unknown.
 */
@Remote get(id: AppProjectId): AppProjectSnapshot | undefined

/**
 * List detached projects by creation instant, then id.
 * @returns a fresh ordered array.
 */
@Remote list(): AppProjectSnapshot[]

/**
 * Validate and durably accept a complete AppSpec. The service assigns the
 * fixed preset, environment list, and next spec revision. Acceptance moves
 * a draft or previously specified project to `specified`; generated or
 * deployed projects must begin a new generation cycle before replacing the
 * accepted source specification.
 * @param ref - Exact current project revision.
 * @param request - User-approved specification content.
 * @returns the committed detached snapshot.
 * @throws {@link AppProjectError} for unknown/stale projects, invalid input, or a disallowed phase.
 */
@Remote async acceptSpec(ref: AppProjectRef, request: AcceptAppSpecRequest): Promise<AppProjectSnapshot>

/**
 * Capture a pre-run checkpoint, send the accepted AppSpec to one exact live
 * Harness Agent, and persist the run interval before the Agent can append.
 * @param agent - dedicated live Agent resolved from the wire session id.
 * @param ref - exact current project revision.
 * @param instruction - optional owner-authored change request for an existing application.
 * @returns the latest committed project after the Build Brief is admitted.
 */
@Remote async startBuild(agent: Agent, ref: AppProjectRef, instruction?: string): Promise<AppProjectSnapshot>

/**
 * Restore one recorded checkpoint, then restart preview from those exact files.
 * @param ref - exact current project revision.
 * @param checkpointId - project-local recorded checkpoint identity.
 * @returns the committed preview-ready project.
 */
@Remote async restoreCheckpoint( ref: AppProjectRef, checkpointId: AppCheckpointId, ): Promise<AppProjectSnapshot>

/**
 * Restart preview for the current generated checkpoint without another model turn.
 * @param ref - exact current project revision.
 * @returns the committed project with a ready preview.
 */
@Remote async restartPreview(ref: AppProjectRef): Promise<AppProjectSnapshot>

/**
 * Apply one service-owned lifecycle transition and its corresponding status.
 * @param ref - Exact current project revision.
 * @param operation - Generation, preview, production, or archive transition.
 * @returns the committed detached snapshot.
 * @throws {@link AppProjectError} for unknown/stale projects or a disallowed phase.
 */
@Remote async transition(ref: AppProjectRef, operation: AppProjectOperation): Promise<AppProjectSnapshot>

/**
 * Commit the presentation-independent status. `waiting` and `failed`
 * require detail; other states reject detail. Archived projects remain idle.
 * @param ref - Exact current project revision.
 * @param status - New five-state status.
 * @param detail - Stable category and owner-facing explanation when required.
 * @returns the committed detached snapshot.
 * @throws {@link AppProjectError} for unknown/stale projects or invalid status/detail combinations.
 */
@Remote async setStatus( ref: AppProjectRef, status: AppBuilderStatus, detail?: AppStatusDetail, ): Promise<AppProjectSnapshot>
```

Types: [Agent](core.md)

Source: [`packages/app-builder/app-project/src/index.ts`](../../packages/app-builder/app-project/src/index.ts)

<a id="ctxappruntime--appruntime-abstract-seam"></a>

### `ctx.appRuntime` — `AppRuntime` (abstract seam)

Swappable runtime for one generated application's source workspace. A provider owns workspace claiming, immutable checkpoints, exact restore, and the development preview process in one execution world.

```ts cordis-catalog
/**
 * Claim an empty workspace or verify its existing claim.
 * @param claimId - project-derived opaque claim identity.
 * @param cwd - absolute workspace root in this provider's execution world.
 * @returns the canonical workspace root.
 */
abstract claimWorkspace(claimId: AppRuntimeClaimId, cwd: string): Promise<string>

/**
 * Commit all source changes as one immutable checkpoint.
 * @param claimId - owning workspace claim.
 * @param cwd - previously claimed canonical workspace root.
 * @param label - concise checkpoint label for provider history.
 * @param previousRevision - prior checkpoint used to derive file changes.
 * @returns the new revision, ordered change list, and creation instant.
 */
abstract checkpoint( claimId: AppRuntimeClaimId, cwd: string, label: string, previousRevision?: AppRuntimeRevision, ): Promise<AppRuntimeCheckpoint>

/**
 * Restore a claimed workspace exactly to one provider revision.
 * @param claimId - owning workspace claim.
 * @param cwd - claimed canonical workspace root.
 * @param revision - recorded checkpoint revision.
 */
abstract restore( claimId: AppRuntimeClaimId, cwd: string, revision: AppRuntimeRevision, ): Promise<void>

/**
 * Replace any existing preview with one serving the current workspace.
 * @param claimId - owning workspace claim.
 * @param cwd - claimed canonical workspace root.
 * @param signal - cancellation while resolving readiness.
 * @returns the ready preview state.
 */
abstract startPreview( claimId: AppRuntimeClaimId, cwd: string, signal?: AbortSignal, ): Promise<AppRuntimePreview>

/**
 * Stop and drain one managed preview. Unknown claims are idempotent.
 * @param claimId - owning workspace claim.
 */
abstract stopPreview(claimId: AppRuntimeClaimId): Promise<void>

/**
 * Read the latest process-local preview state.
 * @param claimId - owning workspace claim.
 * @returns a detached state, or undefined before any preview attempt.
 */
abstract getPreview(claimId: AppRuntimeClaimId): AppRuntimePreview | undefined
```

Source: [`packages/app-builder/app-runtime/src/index.ts`](../../packages/app-builder/app-runtime/src/index.ts)

<a id="app-project-events"></a>

### `app-project/*` events

<a id="app-projectchanged--emit"></a>

#### `app-project/changed` — emit

A project mutation committed to the configured storage backend.

```ts cordis-catalog
/**
 * A project mutation committed to the configured storage backend.
 * @param change - operation and authoritative post-commit snapshot.
 * @mode emit
 */
'app-project/changed'(change: AppProjectChanged): void
```

Source: [`packages/app-builder/app-project/src/types.ts`](../../packages/app-builder/app-project/src/types.ts)

<a id="app-runtime-events"></a>

### `app-runtime/*` events

<a id="app-runtimepreview-changed--emit"></a>

#### `app-runtime/preview-changed` — emit

A managed App Runtime preview changed state.

```ts cordis-catalog
/**
 * A managed App Runtime preview changed state.
 * @param change - claim identity and authoritative preview state.
 * @mode emit
 */
'app-runtime/preview-changed'(change: AppRuntimePreviewChanged): void
```

Source: [`packages/app-builder/app-runtime/src/types.ts`](../../packages/app-builder/app-runtime/src/types.ts)
<!-- END GENERATED cordis-surface -->
