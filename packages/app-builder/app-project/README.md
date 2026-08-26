# @deepseek-ai/dsh-app-project

English | [中文](README.zh.md)

Persistent App Builder project service (`ctx.appProjects`). It stores drafts, accepted application specifications, fixed environment records, release and incident projections, project lifecycle, and the five-state desktop status through the configured [storage domain](../../storage/storage-domain/README.md).

The [subsystem reference](../../../docs/subsystems/app-builder.md) owns the data fields and lifecycle. The [desktop foundation decision](../../../.agents/notes/proposed/feature/2026-08-15-app-builder-desktop-foundation.md) owns V0.1 scope, fixed-stack policy, and user-owned cloud resources.

## Registry

- `create({ title })` validates a non-empty title, generates an opaque project id, writes revision 1 as `draft`/`idle`, and creates `development`, `preview`, and `production` environment records in privilege order.
- `get(id)` and `list()` return detached snapshots. `list()` orders equal-time records by id after creation time; callers cannot mutate durable state through a returned object.
- `acceptSpec(ref, request)` validates the complete specification and all internal references, assigns schema version 1, the `nextjs-supabase-vercel-v1` preset, the fixed environment list, and the next AppSpec revision, then commits `specified`/`complete`.
- `transition(ref, operation)` accepts only the service-owned phase graph. Generation starts from `specified`, `preview-ready`, or `production`; preview readiness follows generation; production follows preview readiness; active generation cannot be archived.
- `setStatus(ref, status, detail?)` owns the presentation-independent `idle | working | waiting | failed | complete` value. `waiting` and `failed` require a stable code and message; other states reject detail, and archived projects remain idle.

Every mutation requires the exact current `{ id, revision }`. The storage domain evaluates revision checks at the serialized write-chain slot; stale callers reject with `APP_PROJECT_STALE_REVISION` and cannot overwrite an intervening commit. The service emits `app-project/changed` only after persistence succeeds, and observer failures do not reverse the committed record.

The same six operations are generated under the `appProjects` Typert Remote namespace. Remote signatures reference only the public [`./types`](src/types.ts) boundary; [`api-remotes`](../../api/remotes/README.md) selects the generated contribution and forwards the post-commit event to Client projections.

## Validation and failures

Durable Zod schemas reject unknown fields, empty user-facing text, malformed keys, duplicate keys or page paths, relation targets that do not exist, page and permission role references that do not exist, permission entity references that do not exist, empty workflows or acceptance scenarios, inconsistent incident resolution, and non-canonical environment order.

Expected failures use `AppProjectError`: `APP_PROJECT_NOT_FOUND`, `APP_PROJECT_STALE_REVISION`, `APP_PROJECT_INVALID_SPEC`, `APP_PROJECT_INVALID_TRANSITION`, or `APP_PROJECT_INVALID_STATUS`. Storage backend failures propagate without being relabeled.

## Model Experience

### Project records and accepted specifications

#### What the model sees

Nothing directly from `ctx.appProjects`. This package registers no tool, prompt section, or Session event. A later App Builder consumer may present an accepted AppSpec or mutation result and owns the exact model-visible text and durable Session event.

#### Token effect

Zero direct tokens on every request.

#### KV Cache effect

Independent of model requests: project storage and status mutations never alter a request prefix.

## Known Limitations and Deferred Work

- Provider packages do not yet bind GitHub, Supabase, or Vercel resources; cloud requirements remain provider-neutral records.
- Release, incident, and environment observation types are durable fields, but their mutation methods wait for the deployment and diagnostics consumers that can define commit and authorization rules.
- The service does not generate source, provision cloud resources, or deploy releases; those operations require separate provider plugins that commit lifecycle and status through this registry.
