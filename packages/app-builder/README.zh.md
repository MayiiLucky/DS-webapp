# app-builder/：生成式应用项目家族

[English](README.md) | 中文

本家族负责持久化的生成式应用项目，以及生成、预览、部署、故障和桌面端消费方共享的提供方无关信息。

| 包 | 职责 | ctx 键 |
|---|---|---|
| [`app-project/`](app-project/README.zh.md) | 存储已接受的 AppSpec，并控制项目生命周期与状态 | `ctx.appProjects` |

[App Builder 子系统参考](../../docs/subsystems/app-builder.zh.md)负责数据模型与生命周期；[桌面端基础决策](../../.agents/notes/proposed/feature/2026-08-15-app-builder-desktop-foundation.zh.md)负责产品范围与云端责任。
