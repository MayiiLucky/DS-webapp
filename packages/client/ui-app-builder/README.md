# @deepseek-ai/dsh-client-ui-app-builder

English | [中文](README.zh.md)

The browser workbench for durable App Builder projects. The optional [`dsh-app-builder`](../../bundle/app-builder/README.md) composition places this package in the layout's single `conversation` seat; the ordinary Web composition continues to load `dsh-client-ui-conversation` instead.

The plugin mounts the generated `appProjects` Remote namespace through [`api-remotes`](../../api/remotes/README.md), performs one initial list read, and subscribes to the forwarded `app-project/changed` commit event. Its private `AppProjectProjection` keeps source and snapshot identity stable between changes, rejects stale event revisions, and merges an initial-list race rather than replacing a newer event. The component receives that projection through the slot inject `hooks` compartment; project selection and form drafts remain component-local.

The workbench starts with one owner-authored description of the people and outcome, not a required technical form. Workflow examples populate that editable description rather than constraining the application category. The first action creates the durable project, asks for an empty folder, accepts the minimum AppSpec, and starts Harness generation as one user flow. Route, acceptance, preset, and workspace controls remain available under progressively disclosed build settings.

After the first version, the same composer accepts plain-language refinements. Each request is passed to the project Remote and saved on its build run, while the current checkpoint stays recoverable. The center pane moves from an intent-responsive concept preview to build progress and then the managed preview iframe. The right pane presents owner-facing next steps and version history first; build stages, real file changes, environment state, and structure remain available without becoming prerequisites.

Failures are split by audience. Input and transport failures use concise retry copy. Durable `statusDetail` and preview failures show the project owner's correction-oriented message, while stack traces, credentials, and raw provider payloads remain outside the UI. This package does not copy project business data into a UI store or a second Session log.

## Model Experience

None, as this browser workbench registers no prompt, tool, Session event, or other model-facing context.

#### KV Cache effect

None; no model request is assembled or sent by this package.

## Known Limitations and Deferred Work

- **No advanced structured editors.** Roles, entities, permissions, workflows, and integrations are visible from accepted records but do not yet have visual editors.
- **No cloud account connection or deployment.** Provider credentials, plans, approvals, migration execution, release health, and incident mutations remain outside this package.
- **Local preview isolation is iframe-level.** Remote sandbox and WebContainer Providers remain deferred; V0.1 runs the generated development server on localhost.
- **Compact layouts stack the workbench regions.** Native desktop window chrome and a dedicated compact navigation control arrive with the Electron shell.
