# App Builder projects

English | [中文](app-builder.zh.md)

The App Builder project subsystem is the durable control record shared by generation, preview, deployment, diagnostics, and desktop presentation. [`@deepseek-ai/dsh-app-project`](../../packages/app-builder/app-project) registers `ctx.appProjects` over the [storage domain form](storage.md); it does not patch the agent loop and contributes no model context. The [desktop foundation decision](../../.agents/notes/proposed/feature/2026-08-15-app-builder-desktop-foundation.md) owns product scope and cloud responsibility.

## Project and specification identity

`AppProjectId`, `AppReleaseId`, and `AppIncidentId` are opaque branded strings. `AppProjectRef` combines a project id with a positive project revision used for compare-and-set mutations. AppSpec revision is separate: accepting a changed specification increments both the project revision and the specification revision, while lifecycle or status changes increment only the project revision.

An accepted `AppSpec` has schema version 1 and the `nextjs-supabase-vercel-v1` technology preset. It records the application family, business description, roles, data entities and fields, pages, permissions, workflows, integrations, the fixed development/preview/production environments, provider-neutral cloud requirements, and business-level acceptance scenarios. Its cross-references are checked before persistence; provider credentials and provider API fields are not AppSpec data.

## Durable project lifecycle

Projects start as `draft`. Accepting the first valid AppSpec produces `specified`; `begin-generation` moves `specified`, `preview-ready`, or `production` to `generating`; `mark-preview-ready` moves generation to `preview-ready`; `promote-production` moves preview readiness to `production`. `archive` accepts idle phases but rejects active generation. Failures do not become a project phase: jobs and incidents retain failure evidence while the project carries a separate five-state status.

The status interface is `idle | working | waiting | failed | complete`. Waiting and failed states require a machine-routable code and owner-facing message. The workbench and optional desktop companion consume this value instead of inferring activity from UI text; the status grants no execution or credential authority.

Every project mutation is one serialized storage-domain update. Revision comparison happens inside that update, persistence completes before the project event is emitted, and stale callers cannot overwrite a later mutation. Reads return detached snapshots. The `app-project/changed` event is a post-commit notification rather than a transaction participant, so a failing observer cannot turn a durable success into a reported write failure.

## Remote and workbench projection

The registry's six methods are generated as the `appProjects` Typert Remote namespace. [`api-remotes`](../../packages/api/remotes/README.md) mounts that contribution explicitly and forwards `app-project/changed`; the Host proxy imports the event owner's public `./types` boundary before subscribing. The browser therefore calls the same revision-checked service used by Host plugins and receives post-commit snapshots rather than maintaining a second project model.

[`dsh-client-ui-app-builder`](../../packages/client/ui-app-builder/README.md) owns a private observable projection over the initial list and commit stream. Its optional [`dsh-app-builder`](../../packages/bundle/app-builder/README.md) overlay adds the Host service and replaces only the Web layout's center occupant. The ordinary Web profile remains a conversation surface. G4.2 creates projects and accepts the minimum complete AppSpec; generation, preview, provider planning, deployment, and incident mutation stay disabled until their owning plugins exist.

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
async create(request: CreateAppProjectRequest): Promise<AppProjectSnapshot>

/**
 * Return one project without changing it.
 * @param id - Project identity.
 * @returns a detached snapshot, or `undefined` when unknown.
 */
get(id: AppProjectId): AppProjectSnapshot | undefined

/**
 * List detached projects by creation instant, then id.
 * @returns a fresh ordered array.
 */
list(): AppProjectSnapshot[]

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
async acceptSpec(ref: AppProjectRef, request: AcceptAppSpecRequest): Promise<AppProjectSnapshot>

/**
 * Apply one service-owned lifecycle transition and its corresponding status.
 * @param ref - Exact current project revision.
 * @param operation - Generation, preview, production, or archive transition.
 * @returns the committed detached snapshot.
 * @throws {@link AppProjectError} for unknown/stale projects or a disallowed phase.
 */
async transition(ref: AppProjectRef, operation: AppProjectOperation): Promise<AppProjectSnapshot>

/**
 * Commit the presentation-independent status. `waiting` and `failed`
 * require detail; other states reject detail. Archived projects remain idle.
 * @param ref - Exact current project revision.
 * @param status - New five-state status.
 * @param detail - Stable category and owner-facing explanation when required.
 * @returns the committed detached snapshot.
 * @throws {@link AppProjectError} for unknown/stale projects or invalid status/detail combinations.
 */
async setStatus( ref: AppProjectRef, status: AppBuilderStatus, detail?: AppStatusDetail, ): Promise<AppProjectSnapshot>
```

Source: [`packages/app-builder/app-project/src/index.ts`](../../packages/app-builder/app-project/src/index.ts)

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
<!-- END GENERATED cordis-surface -->
