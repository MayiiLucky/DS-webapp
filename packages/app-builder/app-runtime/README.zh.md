# @deepseek-ai/dsh-app-runtime

[English](README.md) | 中文

生成式应用工作区的 Service Definition（`ctx.appRuntime`）。Provider 负责占用项目目录、创建不可变源码检查点、精确恢复已记录 revision，并为每个项目管理一个开发预览进程。[`dsh-app-project`](../app-project/README.zh.md) 是当前 Consumer；[`dsh-app-runtime-local`](../app-runtime-local/README.zh.md) 是本地 Provider。

`claimWorkspace` 在 Provider 建立或验证项目的独占所有权后返回规范根目录。`checkpoint` 持久化全部源码变更，并返回 Provider revision 以及相对于可选上一 revision 的变更。`restore` 必须先停止预览，并在返回前让已跟踪和未跟踪的工作区内容精确等于指定 revision。`startPreview` 会替换旧进程，且只在 HTTP 就绪后返回；`stopPreview` 可重复调用，并会等待受管进程树完全退出。

Provider 通过 `app-runtime/preview-changed` 发布每次预览转换。通知发生时，事件值必须等于 `getPreview(claimId)`。就绪预览必须包含 URL，失败预览必须包含面向项目所有者的详情。

## 模型体验

无，因为 Service Definition 不注册 prompt、tool 或 Session event。

#### KV Cache 影响

无；App Runtime 操作不组装模型请求。

## 已知限制与暂缓事项

- 当前 API 为每个项目建模一个源码工作区与一个开发预览；远程 sandbox 后续可以实现相同的 execution-world 语义。
- 部署、云资源、数据库迁移与 release 健康属于独立能力。
