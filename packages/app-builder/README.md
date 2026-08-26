# app-builder/ — generated application project family

English | [中文](README.zh.md)

This family owns durable generated-application projects and the provider-neutral information shared by generation, preview, deployment, incident, and desktop consumers.

| Package | Role | ctx key |
|---|---|---|
| [`app-runtime/`](app-runtime/README.md) | Defines workspace checkpoints, exact restore, and managed preview | `ctx.appRuntime` |
| [`app-runtime-local/`](app-runtime-local/README.md) | Provides local Git checkpoints and localhost preview | Provider for `ctx.appRuntime` |
| [`app-project/`](app-project/README.md) | Stores accepted AppSpecs and drives durable Harness build runs | `ctx.appProjects` |

The [App Builder subsystem reference](../../docs/subsystems/app-builder.md) owns the data model and lifecycle; the [desktop foundation decision](../../.agents/notes/proposed/feature/2026-08-15-app-builder-desktop-foundation.md) owns product scope and cloud responsibility.
