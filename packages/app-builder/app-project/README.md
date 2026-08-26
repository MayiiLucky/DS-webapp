# @deepseek-ai/dsh-app-project

English | [中文](README.zh.md)

Persistent App Builder project service (`ctx.appProjects`). It stores drafts, accepted application specifications, Harness build runs, source checkpoints, preview state, fixed environment records, release and incident projections, project lifecycle, and the five-state desktop status through the configured [storage domain](../../storage/storage-domain/README.md).

The [subsystem reference](../../../docs/subsystems/app-builder.md) owns the data fields and lifecycle. The [desktop foundation decision](../../../.agents/notes/proposed/feature/2026-08-15-app-builder-desktop-foundation.md) owns V0.1 scope, fixed-stack policy, and user-owned cloud resources.

## Registry

- `create({ title })` validates a non-empty title, generates an opaque project id, writes revision 1 as `draft`/`idle`, and creates `development`, `preview`, and `production` environment records in privilege order.
- `get(id)` and `list()` return detached snapshots. `list()` orders equal-time records by id after creation time; callers cannot mutate durable state through a returned object.
- `acceptSpec(ref, request)` validates the complete specification and all internal references, assigns schema version 1, the `nextjs-supabase-vercel-v1` preset, the fixed environment list, and the next AppSpec revision, then commits `specified`/`complete`.
- `startBuild(agent, ref, instruction?)` reserves one exact live Harness turn, captures a baseline through [`ctx.appRuntime`](../app-runtime/README.md), appends the approved AppSpec and optional owner-authored change as a Build Brief, records generated file changes after `turn/end`, and starts preview from the result checkpoint. The normalized instruction is stored on the durable build run.
- `restoreCheckpoint(ref, checkpointId)` accepts only a revision recorded by this project, restores its exact workspace files, and restarts preview. `restartPreview(ref)` serves the current checkpoint without another model turn.
- `transition(ref, operation)` accepts only the service-owned phase graph. Generation starts from `specified`, `preview-ready`, or `production`; preview readiness follows generation; production follows preview readiness; active generation cannot be archived.
- `setStatus(ref, status, detail?)` owns the presentation-independent `idle | working | waiting | failed | complete` value. `waiting` and `failed` require a stable code and message; other states reject detail, and archived projects remain idle.

Every mutation requires the exact current `{ id, revision }`. The storage domain evaluates revision checks at the serialized write-chain slot; stale callers reject with `APP_PROJECT_STALE_REVISION` and cannot overwrite an intervening commit. The service emits `app-project/changed` only after persistence succeeds, and observer failures do not reverse the committed record.

The same nine operations are generated under the `appProjects` Typert Remote namespace. `startBuild` resolves the wire session id to the exact live Agent. Remote signatures reference only public type boundaries; [`api-remotes`](../../api/remotes/README.md) selects the generated contribution and forwards the post-commit event to Client projections.

## Validation and failures

Durable Zod schemas reject unknown fields, empty user-facing text, malformed keys, duplicate keys or page paths, relation targets that do not exist, page and permission role references that do not exist, permission entity references that do not exist, empty workflows or acceptance scenarios, inconsistent incident resolution, and non-canonical environment order.

Expected failures use `AppProjectError`, including not-found, stale-revision, invalid-spec, invalid-transition, active-build, runtime, and unknown-checkpoint categories. A Harness cancellation or failure terminates the run and restores the source phase. Failure to capture generated files also restores the baseline; preview failure retains the generated checkpoint so the owner can retry preview without losing source. Storage backend failures propagate without being relabeled.

## Model Experience

### Build Brief Harness turn

#### What the model sees

`startBuild` appends one user message to the selected project Session. It identifies the approved AppSpec revision, includes the optional owner-authored change and a preservation rule for unrelated working behavior, requires real file implementation and validation in the current workspace, prohibits starting a persistent development server, preserves authentication and secret protections, and includes the complete accepted AppSpec JSON. The Session records the message and all Harness output through its ordinary event log.

#### Token effect

One build adds the fixed Build Brief instructions, optional owner request, and complete serialized AppSpec. Token growth is linear in the accepted specification and request length.

#### KV Cache effect

The Build Brief appends after existing Session history and does not rewrite the earlier reusable prefix. A changed AppSpec or Build Brief instruction changes the new suffix.

## Known Limitations and Deferred Work

- Generation currently targets the fixed Next.js preset and one local workspace; professional stack selection and existing-repository import remain deferred.
- Provider packages do not yet bind GitHub, Supabase, or Vercel resources; cloud requirements remain provider-neutral records.
- Release, incident, and environment observation types are durable fields, but their mutation methods wait for the deployment and diagnostics consumers that can define commit and authorization rules.
- Deployment and production release mutation remain separate from local generation and preview.
