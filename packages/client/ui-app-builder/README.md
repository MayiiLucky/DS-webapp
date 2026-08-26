# @deepseek-ai/dsh-client-ui-app-builder

English | [中文](README.zh.md)

The browser workbench for durable App Builder projects. The optional [`dsh-app-builder`](../../bundle/app-builder/README.md) composition places this package in the layout's single `conversation` seat; the ordinary Web composition continues to load `dsh-client-ui-conversation` instead.

The plugin mounts the generated `appProjects` Remote namespace through [`api-remotes`](../../api/remotes/README.md), performs one initial list read, and subscribes to the forwarded `app-project/changed` commit event. Its private `AppProjectProjection` keeps source and snapshot identity stable between changes, rejects stale event revisions, and merges an initial-list race rather than replacing a newer event. The component receives that projection through the slot inject `hooks` compartment; project selection and form drafts remain component-local.

The workbench creates durable projects and accepts a complete minimum AppSpec: application family, business purpose, first route, one acceptance scenario, and explicit source/database/authentication/deployment requirements. The Host assigns the fixed `nextjs-supabase-vercel-v1` preset and environment set. Generate uses `ctx.workspaces` to select and register an empty folder, connects its dedicated Session, and calls the project Remote. The center pane switches from specification readiness to the managed preview iframe. The right pane shows the durable build stage, real file changes, and recorded checkpoints; restore is disabled during an active build and accepts only those checkpoint ids.

Failures are split by audience. Input and transport failures use concise retry copy. Durable `statusDetail` and preview failures show the project owner's correction-oriented message, while stack traces, credentials, and raw provider payloads remain outside the UI. This package does not copy project business data into a UI store or a second Session log.

## Model Experience

None, as this browser workbench registers no prompt, tool, Session event, or other model-facing context.

#### KV Cache effect

None; no model request is assembled or sent by this package.

## Known Limitations and Deferred Work

- **One minimum-spec form.** Roles, entities, permissions, workflows, and integrations are visible from accepted records but do not yet have visual editors.
- **No cloud account connection or deployment.** Provider credentials, plans, approvals, migration execution, release health, and incident mutations remain outside this package.
- **Local preview isolation is iframe-level.** Remote sandbox and WebContainer Providers remain deferred; V0.1 runs the generated development server on localhost.
- **The mobile breakpoint uses horizontal workbench paging.** Native desktop window chrome and a dedicated compact navigation control arrive with the Electron shell.
