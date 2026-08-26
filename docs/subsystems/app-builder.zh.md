# App Builder 项目

[English](app-builder.md) | 中文

App Builder 项目子系统是生成、预览、部署、诊断和桌面展示共享的持久控制记录。[`@deepseek-ai/dsh-app-project`](../../packages/app-builder/app-project) 在[存储领域数据形式](storage.zh.md)之上注册 `ctx.appProjects`；它不修改 agent loop（智能体循环），也不提供模型上下文。[桌面端基础决策](../../.agents/notes/proposed/feature/2026-08-15-app-builder-desktop-foundation.zh.md)负责产品范围与云端责任。

## 项目与规格标识

`AppProjectId`、`AppReleaseId` 和 `AppIncidentId` 是不透明的品牌化字符串。`AppProjectRef` 将项目 id 与正整数项目 revision 组合，用于 compare-and-set（比较并设置）变更。AppSpec revision 与其分离：接受规格变更时同时增加项目 revision 与规格 revision，而生命周期或状态变更只增加项目 revision。

已接受的 `AppSpec` 使用 schema version 1 和 `nextjs-supabase-vercel-v1` 技术预设。它记录应用类别、业务说明、角色、数据实体与字段、页面、权限、工作流、集成、固定的 development/preview/production 环境、与提供方无关的云资源需求，以及业务级验收场景。内部引用在持久化前校验；提供方凭据和提供方 API 字段不属于 AppSpec 数据。

## 持久项目生命周期

项目从 `draft` 开始。接受第一份有效 AppSpec 后进入 `specified`；`begin-generation` 将 `specified`、`preview-ready` 或 `production` 移到 `generating`；`mark-preview-ready` 将生成阶段移到 `preview-ready`；`promote-production` 将预览就绪移到 `production`。`archive` 接受空闲阶段，但拒绝正在进行的生成。失败不会成为项目阶段：任务与故障保留失败证据，项目则携带独立的五态状态。

状态接口为 `idle | working | waiting | failed | complete`。等待与失败状态必须带可供机器路由的代码和面向所有者的消息。工作台与可选桌宠消费该值，而不是从 UI 文本推断活动；状态不授予执行或凭据权限。

每个项目变更都是一次串行的存储领域更新。revision 比较在该更新内部执行，项目事件在持久化完成后发出，过期调用方不能覆盖较新的变更。读取返回分离快照。`app-project/changed` 是提交后通知而不是事务参与者，因此观察方失败不能把持久成功转换成报告的写入失败。

## Remote 与工作台 projection

Registry 的六个方法生成为 `appProjects` Typert Remote namespace。[`api-remotes`](../../packages/api/remotes/README.zh.md) 显式挂载该 contribution 并转发 `app-project/changed`；Host proxy 在订阅前导入事件属主的公开 `./types` 边界。因此浏览器调用的是 Host 插件使用的同一套 revision 校验服务，并接收提交后快照，而不是维护第二套项目模型。

[`dsh-client-ui-app-builder`](../../packages/client/ui-app-builder/README.zh.md) 在初始列表与提交事件流之上持有私有 observable projection。可选的 [`dsh-app-builder`](../../packages/bundle/app-builder/README.zh.md) overlay 增加 Host 服务，并只替换 Web layout 的中央 occupant。普通 Web profile 仍是对话表层。G4.2 能创建项目并确认最小完整 AppSpec；生成、预览、provider 规划、部署与 incident 变更在其属主插件存在之前保持禁用。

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
