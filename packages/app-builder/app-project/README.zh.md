# @deepseek-ai/dsh-app-project

[English](README.md) | 中文

持久 App Builder 项目服务（`ctx.appProjects`）。它通过配置的[存储领域](../../storage/storage-domain/README.zh.md)存储草稿、已接受的应用规格、Harness 构建运行、源码检查点、预览状态、固定环境记录、发布与故障投影、项目生命周期，以及桌面端使用的五态状态。

[子系统参考](../../../docs/subsystems/app-builder.zh.md)负责数据字段与生命周期。[桌面端基础决策](../../../.agents/notes/proposed/feature/2026-08-15-app-builder-desktop-foundation.zh.md)负责 V0.1 范围、固定技术栈策略和用户自有云资源。

## 注册表

- `create({ title })` 校验非空标题，生成不透明项目 id，以 `draft`/`idle` 写入 revision 1，并按权限顺序创建 `development`、`preview` 和 `production` 环境记录。
- `get(id)` 与 `list()` 返回分离的快照。`list()` 先按创建时间排序，同一时间再按 id 排序；调用方不能通过返回对象修改持久状态。
- `acceptSpec(ref, request)` 校验完整规格及其所有内部引用，分配 schema version 1、`nextjs-supabase-vercel-v1` 预设、固定环境列表和下一 AppSpec revision，然后提交 `specified`/`complete`。
- `startBuild(agent, ref, instruction?)` 预留一个精确的实时 Harness turn，通过 [`ctx.appRuntime`](../app-runtime/README.zh.md) 捕获 baseline，将已确认 AppSpec 与可选的所有者修改要求作为 Build Brief 追加，并在 `turn/end` 后记录生成文件变更，再从结果检查点启动预览。规范化后的修改要求会保存在持久构建运行中。
- `restoreCheckpoint(ref, checkpointId)` 只接受本项目记录的 revision，精确恢复工作区文件并重启预览。`restartPreview(ref)` 无需另一轮模型调用即可提供当前检查点。
- `transition(ref, operation)` 只接受服务拥有的阶段图。生成可从 `specified`、`preview-ready` 或 `production` 开始；预览就绪必须紧随生成；生产必须紧随预览就绪；正在生成的项目不能归档。
- `setStatus(ref, status, detail?)` 负责与展示无关的 `idle | working | waiting | failed | complete` 值。`waiting` 与 `failed` 必须带稳定代码和消息；其他状态拒绝详情，已归档项目保持 idle。

每次变更都需要精确的当前 `{ id, revision }`。存储领域在串行写入链的对应位置检查 revision；过期调用方以 `APP_PROJECT_STALE_REVISION` 被拒绝，不能覆盖期间发生的提交。服务只在持久化成功后发出 `app-project/changed`，观察方失败不会撤销已提交记录。

同样的九个操作会生成在 `appProjects` Typert Remote namespace 下。`startBuild` 把 wire session id 解析为精确的实时 Agent。Remote 签名只引用公开类型边界；[`api-remotes`](../../api/remotes/README.zh.md) 选择生成的 contribution，并把提交后事件转发给 Client projection。

## 校验与失败

持久 Zod schema 会拒绝未知字段、空的用户可见文本、不合法 key、重复 key 或页面路径、不存在的关联目标、不存在的页面与权限角色引用、不存在的权限实体引用、空工作流或验收场景、不一致的故障解决状态，以及非规范环境顺序。

预期失败使用 `AppProjectError`，包括项目不存在、revision 过期、规格无效、转换无效、构建已占用、runtime 失败与检查点不存在等分类。Harness 取消或失败会结束运行并恢复源码阶段。无法捕获生成文件时还会恢复 baseline；预览失败则保留生成检查点，让所有者无需丢失源码即可重试预览。存储后端失败保持原样传播。

## 模型体验

### Build Brief Harness turn

#### 模型看到的内容

`startBuild` 向选定项目 Session 追加一条用户消息。消息标识已确认 AppSpec revision，包含可选的所有者修改要求和保留无关既有行为的规则，要求在当前工作区真实实现并校验文件，禁止启动持久开发服务器，保留认证与 secret 保护，并包含完整已接受 AppSpec JSON。Session 通过普通事件日志记录该消息与全部 Harness 输出。

#### Token 影响

一次构建会加入固定 Build Brief 指令、可选的所有者请求和完整序列化 AppSpec；token 增长与已接受规格和请求长度呈线性关系。

#### KV Cache 影响

Build Brief 追加在现有 Session 历史之后，不重写之前可复用的前缀。AppSpec 或 Build Brief 指令变化会改变新的后缀。

## 已知限制与暂缓事项

- 生成当前面向固定 Next.js 预设与一个本地工作区；专业技术栈选择和已有仓库导入仍暂缓。
- 提供方包尚未绑定 GitHub、Supabase 或 Vercel 资源；云端需求仍是与提供方无关的记录。
- 发布、故障和环境观测类型已经是持久字段，但其变更方法要等待部署与诊断消费方确定提交和授权规则。
- 部署与生产 release 变更仍与本地生成和预览分离。
