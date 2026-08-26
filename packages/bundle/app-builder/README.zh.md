# @deepseek-ai/dsh-app-builder

[English](README.md) | 中文

面向已组合 Web profile 的可选 App Builder overlay。它的 [`cordis.patch.yml`](cordis.patch.yml) 增加本地 [`dsh-app-runtime-local`](../../app-builder/app-runtime-local/README.zh.md) Provider 与持久 [`dsh-app-project`](../../app-builder/app-project/README.zh.md) Host 服务，再用 [`dsh-client-ui-app-builder`](../../client/ui-app-builder/README.zh.md) 替换 `ui-conversation` 行。它假设 base 与 Web bundle 已经提供 subprocess、storage-domain、Agent、API Remotes、Workspace、layout、locale 和 renderer 基础设施。

该 overlay 有意与 [`dsh-web-app`](../web-app/README.zh.md) 分离：标准 `web` profile 仍是通用对话产品，叠加本 bundle 的 profile 才成为 App Builder 工作台。移除该层会同时移除项目服务及其展示，不需要修改 agent loop。

## 模型体验

间接产生；本 overlay 选择的 Host 与浏览器插件各自负责其模型可见行为。

#### KV Cache 影响

无；overlay 不增加 prompt section 或 tool schema。

## 已知限制与暂缓事项

- **依赖 Web 层。**这是一层 overlay，不是独立的表层 bundle。
- **仅本地执行。**云端规划、部署与故障 Provider 均有意暂不加入。
- **尚未成为内置 profile 模板。**开发启动时显式应用 patch；Electron shell 完成后再提供专用打包桌面 profile。
