# @deepseek-ai/dsh-client-ui-app-builder

[English](README.md) | 中文

持久 App Builder 项目的浏览器工作台。可选的 [`dsh-app-builder`](../../bundle/app-builder/README.zh.md) 组合将本包放入 layout 的单一 `conversation` 席位；普通 Web 组合仍然加载 `dsh-client-ui-conversation`。

插件通过 [`api-remotes`](../../api/remotes/README.zh.md) 挂载生成的 `appProjects` Remote namespace，进行一次初始列表读取，并订阅转发的 `app-project/changed` 提交事件。私有 `AppProjectProjection` 在变更之间保持数据源与快照 identity 稳定，拒绝过期事件 revision，并合并初始列表竞态，而不会覆盖更新的事件。组件通过 slot inject 的 `hooks` compartment 接收 projection；项目选择与表单草稿保留在组件本地。

工作台可创建持久项目，并确认一份完整的最小 AppSpec：应用类别、业务目标、首个路由、一个验收场景，以及明确的源码、数据库、认证和部署需求。Host 分配固定的 `nextjs-supabase-vercel-v1` preset 与环境集合。“生成”通过 `ctx.workspaces` 选择并登记空文件夹，连接其专属 Session，再调用项目 Remote。中央区域会从规格就绪视图切换到受管预览 iframe。右侧显示持久构建阶段、真实文件变更与已记录检查点；活跃构建期间恢复不可用，且只接受这些检查点 id。

失败按受众分层。输入与 transport 失败使用简洁重试文案。持久 `statusDetail` 与预览失败显示面向项目所有者、说明修正方式的消息；stack trace、credential 与原始 provider payload 不进入 UI。本包不会把项目业务数据复制进 UI store 或第二份 Session log。

## 模型体验

无；该浏览器工作台不注册 prompt、tool、Session event 或其他模型可见上下文。

#### KV Cache 影响

无；本包不组装或发送模型请求。

## 已知限制与暂缓事项

- **只有最小规格表单。**角色、实体、权限、工作流和集成可从已确认记录中展示，但还没有可视化编辑器。
- **没有云账号连接或部署。**Provider 凭据、plan、审批、migration 执行、release 健康与 incident 变更均不属于本包。
- **本地预览仅由 iframe 隔离。**远程 sandbox 与 WebContainer Provider 仍暂缓；V0.1 在 localhost 运行生成的开发服务器。
- **移动端断点采用横向工作台分页。**原生桌面窗口 chrome 与专用紧凑导航会随 Electron shell 接入。
