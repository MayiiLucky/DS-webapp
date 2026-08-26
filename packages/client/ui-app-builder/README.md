# @deepseek-ai/dsh-client-ui-app-builder

English | [中文](README.zh.md)

The browser workbench for durable App Builder projects. The optional [`dsh-app-builder`](../../bundle/app-builder/README.md) composition places this package in the layout's single `conversation` seat; the ordinary Web composition continues to load `dsh-client-ui-conversation` instead.

The plugin mounts the generated `appProjects` Remote namespace through [`api-remotes`](../../api/remotes/README.md), performs one initial list read, and subscribes to the forwarded `app-project/changed` commit event. Its private `AppProjectProjection` keeps source and snapshot identity stable between changes, rejects stale event revisions, and merges an initial-list race rather than replacing a newer event. The component receives that projection through the slot inject `hooks` compartment; project selection and form drafts remain component-local.

The first vertical slice creates durable projects and accepts a complete minimum AppSpec: application family, business purpose, first route, one acceptance scenario, and explicit source/database/authentication/deployment requirements. The Host assigns the fixed `nextjs-supabase-vercel-v1` preset and environment set. The center pane renders only the accepted durable specification; the right pane renders the same project's structure, environments, lifecycle, and five-state status. Generate and Publish remain disabled until execution providers exist.

Failures are split by audience. The workbench shows a generic retryable operation error and never prints transport, stack, credential, or provider detail. The Remote envelope and Host logs retain the technical category and message for operators. This package does not copy project business data into a UI store or Session log.

## Model Experience

None, as this browser workbench registers no prompt, tool, Session event, or other model-facing context.

#### KV Cache effect

None; no model request is assembled or sent by this package.

## Known Limitations and Deferred Work

- **No code generation or sandbox preview.** The center pane is a specification-backed readiness view, not generated application output.
- **One minimum-spec form.** Roles, entities, permissions, workflows, and integrations are visible from accepted records but do not yet have visual editors.
- **No cloud account connection or deployment.** Provider credentials, plans, approvals, migration execution, release health, and incident mutations remain outside this package.
- **The mobile breakpoint uses horizontal workbench paging.** Native desktop window chrome and a dedicated compact navigation control arrive with the Electron shell.
