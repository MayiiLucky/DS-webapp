# Agent Note: App Builder Remote 工作台

Status: implemented

[English](2026-08-26-app-builder-remote-workbench.md) | 中文

## 问题

G4.1 引入了持久 App Project aggregate，但 Host 之外还没有消费方可以调用它，也没有 App Builder 组合。只在浏览器中构造 mock 会导致项目状态在重新加载后消失，绕过 compare-and-set revision，并展示生成或部署 provider 并未产生的成功状态。

## 决策

`AppProjectRegistry` 成为 `TypertRemoteService`，在 `appProjects` 下生成六个方法：create、get、list、acceptSpec、transition 与 setStatus。Remote 边界类型只来自包的公开 `./types` 子路径。`api-remotes` 挂载生成的 contribution 并转发提交后的 `app-project/changed` 事件；`host-apiproxy` 是 Host 订阅方，因此直接导入事件属主的类型边界。

浏览器包持有一个私有 `AppProjectProjection`。它在初始 list 之前订阅事件，按 revision 合并列表结果，忽略过期事件，并发布不可变的有序快照。Projection 通过 `inject.hooks` 跨越 slot 边界；项目选择与表单草稿保留在工作台本地。App Project 业务数据不会进入 UI store 或 Session log。

可选的 `dsh-app-builder` bundle 叠加在 Web 组合上。它增加 Host 项目服务，并用 App Builder 工作台替换 `ui-conversation` 行。标准 Web bundle 不变。工作台可创建持久草稿并确认完整的最小规格。预览明确由规格支撑；因为没有组合执行 provider，“生成”和“发布”保持禁用。

## 失败边界

Remote envelope 保留技术 code 与 message。工作台将操作失败转换成可重试的通用文案，绝不呈现 stack trace、credential、provider payload 或 transport 细节。项目 status 仍是面向所有者的五态控制信号；未来的 job、release 与 incident 负责保留技术证据和恢复操作。

## 考虑过的替代方案

**让工作台只存在于浏览器中**——不采用。Mock 或浏览器本地存储会在重新加载时丢失项目，绕过 Host 持有的 revision，也无法为桌面端和后续 provider 消费方提供统一的权威变更路径。

**全局替换标准 Web 组合**——不采用。聊天仍是独立且受支持的产品界面；App Builder 作为可选叠加层存在，使两个组合无需在一个 UI 插件内部增加模式分支即可分别演进。

**在 provider 尚不存在时启用“生成”和“发布”**——不采用。可点击的占位操作会暗示源码、预览、云资源或部署已经完成，而目前唯一提交的产物只是 AppSpec。

## 结果

- 未来的桌面端、浏览器、provider 与桌宠消费方共用同一条 Host 变更路径。
- 标准聊天与 App Builder 是两个独立组合，而不是一个 UI 插件内部的模式分支。
- G4.2 已可真实使用，但不会声称已经具备代码生成、预览、云连接或部署。
- 后续 generator 必须消费已确认 AppSpec，并通过该 Remote 服务提交 lifecycle/status 变更，而不能另建一套项目记录。

## 验证

App Project Remote marker 测试、projection 列表/事件竞态测试、浏览器注册测试、响应式组件交互测试、生成的 Remote 产物、聚合类型检查、Client 包门禁、bundle 组合检查，以及真实 Web profile 启动冒烟测试共同固定本次变更。
