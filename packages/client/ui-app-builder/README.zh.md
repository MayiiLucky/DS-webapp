# @deepseek-ai/dsh-client-ui-app-builder

[English](README.md) | 中文

持久 App Builder 项目的浏览器工作台。可选的 [`dsh-app-builder`](../../bundle/app-builder/README.zh.md) 组合将本包放入 layout 的单一 `conversation` 席位；普通 Web 组合仍然加载 `dsh-client-ui-conversation`。

插件通过 [`api-remotes`](../../api/remotes/README.zh.md) 挂载生成的 `appProjects` Remote namespace，进行一次初始列表读取，并订阅转发的 `app-project/changed` 提交事件。私有 `AppProjectProjection` 在变更之间保持数据源与快照 identity 稳定，拒绝过期事件 revision，并合并初始列表竞态，而不会覆盖更新的事件。组件通过 slot inject 的 `hooks` compartment 接收 projection；项目选择与表单草稿保留在组件本地。

工作台先接收项目所有者对用户和目标的一段自然语言描述，而不是要求先填写技术表单。流程示例只会填入可继续编辑的描述，不会限制应用类别。第一个操作会在一条用户流程中创建持久项目、请求空文件夹、确认最小 AppSpec，并启动 Harness 生成。路由、验收标准、preset 与工作区控件仍保留在渐进披露的构建设置中。

第一版之后，同一个输入框接收自然语言修改。每项请求都会传给项目 Remote 并保存在对应构建运行中，同时当前检查点保持可恢复。中央区域依次展示会响应意图的概念预览、构建进度与受管预览 iframe。右侧优先呈现面向所有者的下一步和版本历史；构建阶段、真实文件变更、环境状态与结构保持可查，但不成为开始创作的前置条件。

失败按受众分层。输入与 transport 失败使用简洁重试文案。持久 `statusDetail` 与预览失败显示面向项目所有者、说明修正方式的消息；stack trace、credential 与原始 provider payload 不进入 UI。本包不会把项目业务数据复制进 UI store 或第二份 Session log。

## 模型体验

无；该浏览器工作台不注册 prompt、tool、Session event 或其他模型可见上下文。

#### KV Cache 影响

无；本包不组装或发送模型请求。

## 已知限制与暂缓事项

- **没有高级结构化编辑器。**角色、实体、权限、工作流和集成可从已确认记录中展示，但还没有可视化编辑器。
- **没有云账号连接或部署。**Provider 凭据、plan、审批、migration 执行、release 健康与 incident 变更均不属于本包。
- **本地预览仅由 iframe 隔离。**远程 sandbox 与 WebContainer Provider 仍暂缓；V0.1 在 localhost 运行生成的开发服务器。
- **紧凑布局会纵向排列工作台区域。**原生桌面窗口 chrome 与专用紧凑导航会随 Electron shell 接入。
