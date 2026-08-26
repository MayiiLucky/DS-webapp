# App Builder 项目

[English](app-builder.md) | 中文

App Builder 项目子系统是生成、预览、部署、诊断和桌面展示共享的持久控制记录。[`@deepseek-ai/dsh-app-project`](../../packages/app-builder/app-project) 在[存储领域数据形式](storage.zh.md)之上注册 `ctx.appProjects`，并为每次已记录运行通过普通 Harness Agent 边界接纳一条 Build Brief。[`@deepseek-ai/dsh-app-runtime`](../../packages/app-builder/app-runtime) 是可替换的源码检查点与预览能力；本地 Provider 持有 Git 与进程执行。[桌面端基础决策](../../.agents/notes/proposed/feature/2026-08-15-app-builder-desktop-foundation.zh.md)负责产品范围与云端责任。

## 项目与规格标识

`AppProjectId`、`AppBuildRunId`、`AppCheckpointId`、`AppReleaseId` 和 `AppIncidentId` 是不透明的品牌化字符串。`AppProjectRef` 将项目 id 与正整数项目 revision 组合，用于 compare-and-set（比较并设置）变更。AppSpec revision 与其分离：接受规格变更时同时增加项目 revision 与规格 revision，而生命周期、构建、检查点、预览或状态变更只增加项目 revision。Runtime 源码 revision 仍是 Provider 持有的值，只有项目将它记录到检查点 id 后才可用于恢复。

已接受的 `AppSpec` 使用 schema version 1 和 `nextjs-supabase-vercel-v1` 技术预设。它记录应用类别、业务说明、角色、数据实体与字段、页面、权限、工作流、集成、固定的 development/preview/production 环境、与提供方无关的云资源需求，以及业务级验收场景。内部引用在持久化前校验；提供方凭据和提供方 API 字段不属于 AppSpec 数据。

## 持久项目生命周期

项目从 `draft` 开始。接受第一份有效 AppSpec 后进入 `specified`。`startBuild` 在生成前记录来源阶段、Workspace、Session、baseline 检查点与精确 Harness 事件区间；成功的结果检查点与健康 Runtime 预览会产生 `preview-ready`。底层 `begin-generation` 与 `mark-preview-ready` transition 仍供未来编排方使用，`promote-production` 与 `archive` 保留现有生命周期规则。失败不会成为项目阶段：每次构建保留自己的阶段与详情，项目则携带独立的五态状态。

状态接口为 `idle | working | waiting | failed | complete`。等待与失败状态必须带可供机器路由的代码和面向所有者的消息。工作台与可选桌宠消费该值，而不是从 UI 文本推断活动；状态不授予执行或凭据权限。

每个项目变更都是一次串行的存储领域更新。revision 比较在该更新内部执行，项目事件在持久化完成后发出，过期调用方不能覆盖较新的变更。读取返回分离快照。`app-project/changed` 是提交后通知而不是事务参与者，因此观察方失败不能把持久成功转换成报告的写入失败。

## 生成、检查点与预览

Build Brief 包含完整已接受 AppSpec、固定 Next.js 全栈 preset、工作区边界、校验义务与明确安全约束。它作为一条已记录且模型可见的用户消息，追加给绑定所选 Workspace Session 的精确空闲 Agent。完成边界是已接纳运行自己的 `turn/end`，绝不是 UI 计时器或 Agent idle 观察。

本地 Runtime Provider 只占用空目录或同一项目的 marker，初始化私有 Git 仓库，并为完整工作区建立检查点。完成的 Harness turn 会在预览启动前提交。失败、阻塞、截断或取消的 turn 会恢复精确 baseline，包括移除部分生成的未跟踪与被忽略文件。预览失败保留生成结果检查点，因此所有者无需另一轮模型调用即可重启预览或恢复另一个已记录检查点。

预览就绪需要成功的本地 HTTP 探测与提交后的 Runtime 权威重读。Provider 对每个 claim 最多替换一个预览，并在替换、恢复、停止或卸载时排空完整进程树。持久项目状态存储面向所有者的 URL 与失败详情；有界进程日志留在 Provider 错误边界内，绝不会作为原始输出进入模型上下文或浏览器 payload。

## Remote 与工作台 projection

Registry 的九个方法生成为 `appProjects` Typert Remote namespace：`create`、`get`、`list`、`acceptSpec`、`startBuild`、`restoreCheckpoint`、`restartPreview`、`transition` 与 `setStatus`。[`api-remotes`](../../packages/api/remotes/README.zh.md) 显式挂载该 contribution 并转发 `app-project/changed`；Host proxy 在订阅前导入事件属主的公开 `./types` 边界。因此浏览器调用的是 Host 插件使用的同一套 revision 校验服务，并接收提交后快照，而不是维护第二套项目模型。

[`dsh-client-ui-app-builder`](../../packages/client/ui-app-builder/README.zh.md) 在初始列表与提交事件流之上持有私有 observable projection。可选的 [`dsh-app-builder`](../../packages/bundle/app-builder/README.zh.md) overlay 增加本地 Runtime Provider 与 Host 服务，并只替换 Web layout 的中央 occupant。普通 Web profile 仍是对话表层。工作台选择或创建 Workspace，启动真实 Harness 生成，渲染稳定的受管预览，列出文件变更，并恢复已记录检查点。云端规划、部署与 incident 变更在其属主 Provider 存在之前保持禁用。

## 云端、发布与故障

云资源需求声明能力与所属环境，而不声明厂商。后续提供方包会把这些需求解析为用户自有的 GitHub、Supabase 与 Vercel 资源，并负责规划、审批、应用和观测状态对账。

发布记录保留环境、源码 revision、AppSpec revision、不可变迁移 id 及与提供方无关的健康状态。故障记录首先说明受影响行为和当前影响，再关联环境与可选发布。它们的存储类型已经存在于项目记录中；变更方法要等待部署与诊断消费方确定授权和提交语义。

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->

<a id="cordis-surface"></a>

## Cordis API

Generated from source by `scripts/gen-cordis-catalog.ts` (verified fresh by `pnpm run verify-cordis-catalog` in doc-sync; regenerate with `pnpm run gen-cordis-catalog`) — the language sides differ only in locale-specific paired document paths. Signature blocks use a `ts cordis-catalog` fence and keep the original source JSDoc; dispatch modes are defined in the [primer](../cordis-primer.zh.md#dispatch-modes), and the framework-inherited `ctx` API lives in [cordis-api/inherited.md](../cordis-api/inherited.md).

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

Types: [Agent](core.zh.md)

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
