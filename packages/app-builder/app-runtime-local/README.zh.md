# @deepseek-ai/dsh-app-runtime-local

[English](README.md) | 中文

`ctx.appRuntime` 的本地 Git 与 subprocess Provider。它只接受空目录，或带有同一项目 `.dsh-app-builder.json` 标记的目录；绝不接管已有源码或其他项目占用的目录。新占用目录会获得私有 Git 仓库；依赖产物、构建产物、覆盖率结果与环境文件不进入检查点。

每个检查点暂存完整工作区，并使用本地服务身份创建不可变 Git commit。恢复会验证指定 commit 存在、停止预览、执行精确 hard reset、删除未跟踪和被忽略文件，最后重新校验项目标记。破坏性清理只发生在规范且已占用的仓库根目录内。

预览通过受管 subprocess 服务，在第一个可用的已配置 localhost 端口上启动生成包的 `dev` 脚本。它在收到状态码低于 500 的 HTTP 响应后返回，为失败保留有界 stdout 与 stderr，替换已有预览，并在停止或 Provider 卸载时等待完整进程树退出。Windows `.cmd` 与 `.bat` 包管理器 shim 通过解析出的 `ComSpec` 运行；其他可执行文件仍使用直接 argv 进程。

## 配置

`gitCommand` 与 `packageManagerCommand` 选择 execution-world 命令。`previewStartPort`、`previewPortAttempts` 与 `previewReadyTimeoutMs` 限制就绪等待。`processGraceMs` 限制优雅终止时间，`commandOutputMaxBytes` 限制每个流保留的诊断内容。

## 模型体验

无，因为该 Provider 在 Harness turn 结束后接收工作区操作，不提供模型上下文。

#### KV Cache 影响

无；检查点与预览状态不改变模型请求。

## 已知限制与暂缓事项

- V0.1 有意拒绝已有仓库；导入或升级用户自有源码需要另一套经过审核的所有权流程。
- Git 是唯一检查点后端，`pnpm run dev` 是唯一预览命令形式。
- 预览就绪只检查 HTTP 可用性，不执行应用验收场景。
