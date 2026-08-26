# Agent Note: App Builder Remote 工作台

Status: implemented

[English](2026-08-26-app-builder-remote-workbench.md) | 中文

## 问题

G4.1 引入了持久 App Project aggregate，但 Host 之外还没有消费方可以调用它，也没有 App Builder 组合。只在浏览器中构造 mock 会导致项目状态在重新加载后消失，绕过 compare-and-set revision，并展示生成或部署 provider 并未产生的成功状态。

## 决策

`AppProjectRegistry` 成为 `TypertRemoteService`，在 `appProjects` 下生成九个方法：create、get、list、acceptSpec、startBuild、restoreCheckpoint、restartPreview、transition 与 setStatus。Remote 边界类型只来自包的公开类型子路径。`api-remotes` 挂载生成的 contribution 并转发提交后的 `app-project/changed` 事件；`host-apiproxy` 是 Host 订阅方，因此直接导入事件属主的类型边界。

浏览器包持有一个私有 `AppProjectProjection`。它在初始 list 之前订阅事件，按 revision 合并列表结果，忽略过期事件，并发布不可变的有序快照。Projection 通过 `inject.hooks` 跨越 slot 边界；项目选择与表单草稿保留在工作台本地。App Project 业务数据不会进入 UI store 或 Session log。

可选的 `dsh-app-builder` bundle 叠加在 Web 组合上。它增加本地 App Runtime Provider 与 Host 项目服务，并用 App Builder 工作台替换 `ui-conversation` 行。标准 Web bundle 不变。工作台从自然语言结果开始；流程示例只填入可编辑输入，不会强制应用类别。它在一条第一版流程中创建持久草稿、确认最小规格、选择 Workspace，并启动 Harness 生成。后续请求使用同一输入框和生成 Remote。技术字段采用渐进披露，中央区域从实时概念切换到受管预览，右侧先展示下一步与可恢复版本，再展示文件和环境细节。由于尚未组合部署 Provider，界面只说明发布条件而不提供发布操作。[生成闭环决策](2026-08-26-app-builder-generation-loop.zh.md)负责源码与预览执行。

## 失败边界

Remote envelope 保留技术 code 与 message。工作台把本地操作与 transport 失败转换为通用恢复文案，并显示面向修正的持久项目或预览详情，但绝不呈现 stack trace、credential 或原始 provider payload。项目 status 仍是面向所有者的五态控制信号；未来的 job、release 与 incident 负责保留技术证据和恢复操作。

## 考虑过的替代方案

**让工作台只存在于浏览器中**——不采用。Mock 或浏览器本地存储会在重新加载时丢失项目，绕过 Host 持有的 revision，也无法为桌面端和后续 provider 消费方提供统一的权威变更路径。

**全局替换标准 Web 组合**——不采用。聊天仍是独立且受支持的产品界面；App Builder 作为可选叠加层存在，使两个组合无需在一个 UI 插件内部增加模式分支即可分别演进。

**在部署 Provider 尚不存在时启用“发布”**——不采用。可点击的占位操作会暗示云资源或部署已经完成，而实际上还没有 release。

**要求所有者先填写技术 AppSpec 表单**——不采用。应用类别、路由、验收和技术栈是有用的专家控件，但不适合作为表达产品结果的前置条件；它们保留在构建设置中。

## 结果

- 未来的桌面端、浏览器、provider 与桌宠消费方共用同一条 Host 变更路径。
- 标准聊天与 App Builder 是两个独立组合，而不是一个 UI 插件内部的模式分支。
- 工作台提供本地生成与预览，但不会声称已经连接云端或完成部署。
- 非技术所有者可以用自己的语言开始和迭代；技术所有者仍能访问确定性的规格和运行证据。
- 后续 generator 必须消费已确认 AppSpec，并通过该 Remote 服务提交 lifecycle/status 变更，而不能另建一套项目记录。

## 验证

App Project Remote marker 测试、projection 列表/事件竞态测试、浏览器注册测试、响应式组件交互测试、生成的 Remote 产物、聚合类型检查、Client 包门禁、bundle 组合检查，以及真实 Web profile 启动冒烟测试共同固定本次变更。
