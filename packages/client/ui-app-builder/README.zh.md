# @deepseek-ai/dsh-client-ui-app-builder

[English](README.md) | 中文

持久 App Builder 项目的浏览器工作台。可选的 [`dsh-app-builder`](../../bundle/app-builder/README.zh.md) 组合将本包放入 layout 的单一 `conversation` 席位；普通 Web 组合仍然加载 `dsh-client-ui-conversation`。

插件通过 [`api-remotes`](../../api/remotes/README.zh.md) 挂载生成的 `appProjects` Remote namespace，进行一次初始列表读取，并订阅转发的 `app-project/changed` 提交事件。私有 `AppProjectProjection` 在变更之间保持数据源与快照 identity 稳定，拒绝过期事件 revision，并合并初始列表竞态，而不会覆盖更新的事件。组件通过 slot inject 的 `hooks` compartment 接收 projection；项目选择与表单草稿保留在组件本地。

首个垂直切片可创建持久项目，并确认一份完整的最小 AppSpec：应用类别、业务目标、首个路由、一个验收场景，以及明确的源码、数据库、认证和部署需求。Host 分配固定的 `nextjs-supabase-vercel-v1` preset 与环境集合。中央区域只呈现已确认的持久规格；右侧从同一个项目快照呈现结构、环境、生命周期和五态状态。执行 provider 尚未存在，因此“生成”和“发布”保持禁用。

失败按受众分层。工作台只显示可重试的通用操作错误，绝不打印 transport、stack、credential 或 provider 细节。Remote envelope 与 Host 日志为运维人员保留技术分类和消息。本包不会把项目业务数据复制进 UI store 或 Session log。

## 模型体验

无；该浏览器工作台不注册 prompt、tool、Session event 或其他模型可见上下文。

#### KV Cache 影响

无；本包不组装或发送模型请求。

## 已知限制与暂缓事项

- **没有代码生成或沙箱预览。**中央区域是由规格支撑的就绪视图，不是生成后的应用输出。
- **只有最小规格表单。**角色、实体、权限、工作流和集成可从已确认记录中展示，但还没有可视化编辑器。
- **没有云账号连接或部署。**Provider 凭据、plan、审批、migration 执行、release 健康与 incident 变更均不属于本包。
- **移动端断点采用横向工作台分页。**原生桌面窗口 chrome 与专用紧凑导航会随 Electron shell 接入。
