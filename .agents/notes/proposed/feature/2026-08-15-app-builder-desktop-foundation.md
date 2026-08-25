# Agent Note: App Builder desktop foundation

Status: proposed

English | [中文](2026-08-15-app-builder-desktop-foundation.zh.md)

## Problem

DeepSeek Harness provides the agent runtime, durable sessions, tools, approvals, jobs, and a browser client, but it does not define an App Builder product that carries a non-technical user's request through code generation, backend provisioning, preview, diagnosis, and production deployment. Allowing each generation run to choose arbitrary frameworks or cloud ownership would make failures difficult to reproduce, support, and recover.

The product also needs one desktop interaction model for local projects and one cloud responsibility model for deployed applications. These choices affect process ownership, credential storage, generated project formats, database safety, release recovery, and the later desktop companion, so they must be fixed before implementation starts.

## Proposal

V0.1 is a Windows-first Electron App Builder that generates deployable full-stack Web applications. macOS support follows after the Windows packaging and update path is reliable. The product UI defaults to English and keeps all visible strings ready for a later Simplified Chinese locale.

V0.1 supports four application families without treating any example as the product definition:

- operational applications such as CRM, inventory, staff management, and internal administration;
- transactional applications such as booking, membership, ticketing, and commerce;
- content applications such as blogs, knowledge bases, portfolios, and small communities;
- data applications such as dashboards, forms, reports, and AI-assisted workflows.

Native mobile applications, generated desktop applications, games, and specialized 3D software are outside V0.1. The first release proves one production-quality Web path before adding output platforms.

## Generated application defaults

The default generated stack is Next.js, TypeScript, and Tailwind CSS. Supabase is the first backend provider for PostgreSQL data, authentication, storage, and realtime features. GitHub owns source delivery and Vercel is the first deployment provider.

V0.1 does not accept arbitrary framework combinations. A later expert mode may expose versioned, tested presets whose frontend, backend, deployment, migration, and observability integrations pass the same release checks. Provider-specific choices remain behind product-owned provider interfaces so the workbench and application specification do not depend on one vendor's API fields.

Every project has a versioned application specification committed beside its source. The specification records pages, user roles, data entities, permissions, workflows, integrations, environments, required cloud resources, and acceptance scenarios. Its exact file format is decided with the first implementation package; this proposal fixes its ownership and required information, not an untested schema.

The agent proposes specification changes before generating code. Accepted changes produce source edits, immutable database migrations, and a Git checkpoint. Restoring a code checkpoint never silently reverses a production database migration; data recovery uses an explicit forward migration or an approved backup restore.

## Project domain foundation

`@deepseek-ai/dsh-app-project` owns one durable project aggregate through `ctx.appProjects`. It stores schema-versioned AppSpecs, fixed environment records, provider-neutral cloud requirements, release and incident projections, project lifecycle, and the five-state desktop status. Keeping these records under one revisioned service gives generation, deployment, diagnostics, and UI consumers one authoritative snapshot while their execution plugins remain separate.

Project revision and AppSpec revision are independent. Every project mutation requires the exact current project revision and checks it inside the serialized storage write; accepting a specification increments both revisions, while lifecycle and status changes increment only the project revision. Stale Agent, desktop, or cloud callbacks fail instead of overwriting a later accepted decision.

The first AppSpec schema fixes `nextjs-supabase-vercel-v1` and the development, preview, and production environments. It validates roles, entities, fields, pages, permissions, workflows, integrations, provider-neutral cloud capabilities, and business acceptance scenarios before persistence. Provider credentials, account ids, deployment ids, and vendor API fields do not enter AppSpec; later provider packages own those bindings and their approval rules.

Project phase records durable product progress (`draft`, `specified`, `generating`, `preview-ready`, `production`, `archived`). Transient work and failure are not phases: the generic jobs service retains execution state, releases and incidents retain evidence, and the separate `idle`, `working`, `waiting`, `failed`, or `complete` status feeds the workbench and optional companion without granting authority.

## Desktop and Harness topology

The desktop application reuses the existing Host and Client division instead of creating a second agent runtime. Electron owns the desktop process lifecycle, starts the Harness Host, loads the built React client through `file://`, and carries Host requests through the IPC bridge anticipated by the [Web server design](../../../../packages/host/webserver/README.md). The renderer has no direct Node.js, credential, shell, or unrestricted filesystem access.

App Builder behavior is added through Harness plugins and documented extension points from the [architecture](../../../../docs/architecture.md). Project generation, preview lifecycle, cloud planning, deployment, and incident projection do not patch the agent loop. Long operations run as observable jobs with cancellation, retry, logs, and an owning project environment.

Each generated project runs in an isolated workspace. The workbench may show conversation, live preview, project files, tasks, releases, and incidents together, but those views consume durable Session events or explicit project services rather than maintaining independent hidden state.

## Cloud ownership and production safety

Cloud resources belong to the user's connected GitHub, Supabase, and Vercel accounts. V0.1 does not provision applications inside an App Builder-owned multi-tenant cloud. Desktop credentials use references backed by operating-system-protected storage; secrets never enter prompts, Session logs, generated source, or Git commits.

The product separates development, preview, and production environments. Production deployment, destructive schema changes, paid resource creation, credential replacement, and resource deletion require explicit approval. The cloud planner presents the intended resource and migration changes before execution and checks observed provider state again before applying them.

Deployment records preserve source revision, application-specification revision, migration set, provider target, health result, and rollback options. The incident view leads with affected product behavior and user impact, then exposes provider logs, traces, migrations, and retry controls to technical users. A successful HTTP response alone is not application readiness; health checks must exercise the generated application's declared acceptance path.

## Desktop companion

The desktop companion is implemented after the main workbench completes the local generation and preview loop. The first desktop milestone still defines a read-only status interface with `idle`, `working`, `waiting`, `failed`, and `complete` states so later companion work does not infer state from UI text.

The companion is an optional Electron window. It may display status and open the main workbench, but it receives no credentials, tool execution authority, project file access, or cloud mutation methods. Closing the companion does not interrupt an agent turn or deployment job.

## Delivery stages

1. Define the application specification, project lifecycle, status interface, provider interfaces, and Electron security rules; scaffold the Windows desktop shell over the existing Harness Host and Client.
2. Complete one local vertical path from a user request through specification approval, fixed-stack generation, dependency installation, live preview, acceptance checks, Git checkpoint, and recovery.
3. Connect user-owned GitHub, Supabase, and Vercel accounts; add plan/apply deployment, migrations, environment separation, health checks, release history, rollback guidance, and incident presentation.
4. Add the optional desktop companion over the established status interface, then evaluate macOS packaging and expert-mode technology presets independently.

## Alternatives considered

**Generate arbitrary technology stacks in V0.1.** Rejected because the builder could not promise repeatable previews, migrations, deployment, diagnosis, or upgrades across unbounded combinations. Tested presets retain choice without making every prompt a new platform integration.

**Operate a product-owned cloud by default.** Rejected because it would make the App Builder responsible for tenant isolation, billing, production credentials, data residency, abuse handling, and incident response before the generation workflow is proven. User-owned cloud accounts keep resource control and billing visible to the owner.

**Generate native mobile or desktop applications first.** Rejected because signing, distribution, device APIs, store review, and platform-specific testing would multiply the release paths before the application specification and backend lifecycle are stable.

**Use a browser-only workbench.** Rejected because local project directories, subprocess trees, terminals, credentials, native dialogs, and packaged offline startup are primary product requirements. The browser client remains reusable, while Electron supplies the trusted desktop process.

**Use Tauri for the first desktop shell.** Rejected because the repository already defines a Node Host, a React Client, and an Electron `file://` plus IPC transport model. Introducing a Rust command layer would add a second process integration before it removes a measured constraint.

**Build the desktop companion before the workbench loop.** Rejected because the companion depends on truthful task and failure states. Defining the status interface early preserves the extension point without placing a decorative window on the critical path.

## Acceptance criteria

- A packaged Windows application starts and stops one Harness Host, renders the existing Client through the Electron transport, and exposes no Node.js authority to the renderer.
- At least one operational application and one transactional application complete the same request, specification, generation, preview, acceptance, checkpoint, and recovery path.
- Generated projects use the fixed V0.1 stack and commit a versioned application specification, source files, and immutable database migrations without committing credentials.
- Connected GitHub, Supabase, and Vercel resources remain in the user's accounts, and every privileged production change follows plan, approval, apply, verification, and recorded-result phases.
- Development, preview, and production are distinguishable in the workbench; a failed build, migration, health check, or deployment produces an actionable retry or recovery path without discarding diagnostic evidence.
- Non-technical incident summaries identify the affected application behavior, while technical details retain provider logs, traces, revisions, migrations, and environment identity.
- The status interface reports the five defined states independently of presentation; the optional companion can consume it without gaining project or cloud authority.

## Risks

Electron increases package size and expands the desktop security review. Context isolation, a narrow IPC allowlist, renderer sandboxing, navigation restrictions, and signed update artifacts are release requirements rather than later hardening.

User-owned cloud reduces platform liability but adds onboarding and provider drift. Provider connection diagnostics, permission checks, versioned adapters, and reproducible test projects are required before production deployment is presented as ready.

A fixed stack may exclude valid applications. Expert mode is justified only when a second preset can pass the complete generation, migration, deployment, diagnosis, and recovery path; adding a frontend template alone does not qualify.

Database rollback remains less reversible than source rollback. The workbench must distinguish code restoration from data recovery and must not present a checkpoint as a complete production rollback when migrations or external side effects remain.
