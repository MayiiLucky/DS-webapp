# Agent Note: App Builder 生成闭环

Status: implemented

[English](2026-08-26-app-builder-generation-loop.md) | 中文

## 问题

已接受的 AppSpec 不能产出源码文件或可运行应用。若把模型执行、源码所有权、恢复与预览放进工作台，UI 生命周期就会成为事实来源；若允许 Agent 写入任意已有仓库，则未经审核的破坏性恢复可能影响用户源码。

## 决策

`ctx.appRuntime` 是生成式应用工作区能力。`dsh-app-runtime-local` 只占用空目录或同一项目已标记的目录，创建私有 Git 检查点，精确恢复已记录 commit，并管理一个 localhost 预览进程。`AppProjectRegistry` 仍是持久编排方：记录 Workspace 与 Session、构建区间、baseline 与结果检查点 id、有序文件变更，以及预览状态。

`startBuild` 在外部工作开始前预留项目、捕获 baseline，并把完整已接受 AppSpec 作为 Build Brief 追加给精确的实时 Agent。可选的所有者修改请求会被规范化、保存在持久构建运行中，并与保留请求范围之外既有行为的指令一起追加。运行观察自己的 `turn/end` sequence，而不是 Agent idle。完成的 turn 会变成结果检查点，然后启动就绪预览。失败、阻塞、截断或取消的 turn 会恢复精确的 baseline 文件和之前的项目阶段。无法捕获生成文件时也会恢复 baseline；预览失败则保留结果检查点，因此无需另一轮模型调用即可重试预览。编排方会在持久就绪提交后重新读取 Runtime 预览，因此立即退出的进程不能留下假就绪项目。

检查点恢复只接受项目已经记录的 revision。本地 Provider 在执行 `reset --hard` 与 `clean -fdx` 前验证项目标记和仓库根；清理不能指向未占用目录或父仓库。预览通过受管 subprocess 能力启动，在 HTTP 就绪后返回，并在替换、恢复、停止或 Provider 卸载时等待完整进程树静止。

## 考虑过的替代方案

**让 Agent 管理 Git 与开发服务器**——拒绝。模型指令无法强制目录所有权、检查点 identity、进程树清理，也无法为非技术所有者提供稳定预览状态。

**在项目记录中存储完整文件内容**——拒绝。Git 已提供不可变本地 revision 与精确恢复；在存储领域复制源码会增加记录大小，并为工作区字节建立两个事实来源。

**在 V0.1 接管已有仓库**——拒绝。导入需要明确的冲突、分支、secret、依赖与回滚策略。空目录规则为破坏性恢复提供了狭窄的所有权证明。

**在 Agent 变为空闲时标记构建完成**——拒绝。Idle 不是操作完成边界，还会与排队输入竞态。持久 `turn/end` 事件标识精确的已接纳运行。

## 后果

- 工作台提供真实的 Build Brief → Harness → 文件 → 预览 → 恢复闭环，同时持久状态仍由 Host 持有。
- 每次迭代都有一项持久的所有者请求，可以展示进度、审计和重试，无需从 UI 状态重新拼接。
- 本地恢复可能删除已占用项目根目录内的全部未跟踪和被忽略文件；标记与根目录检查是必要前置条件。
- 预览失败后，生成源码仍以可恢复的结果检查点保存。
- V0.1 在空本地目录中支持固定 Next.js preset。已有源码导入、远程 sandbox 执行、云资源 apply 与部署仍属于独立决策。

## 校验

生成闭环测试固定精确 Harness turn 区间、持久所有者请求、Build Brief 保留要求、结果检查点、就绪预览与 baseline 恢复。本地 Provider 测试执行真实 Git 检查点与恢复操作，并运行真实 localhost 开发进程，覆盖 Windows 包管理器 shim 处理与完整进程关闭。Client 测试固定目录选择、Remote 调用、实时预览状态、文件变更与检查点操作。
