# Agent Note: App Builder generation loop

Status: implemented

English | [中文](2026-08-26-app-builder-generation-loop.zh.md)

## Problem

An accepted AppSpec did not produce source files or a runnable application. Joining model execution, source ownership, recovery, and preview inside the workbench would have made UI lifetime authoritative, while letting an Agent write into an arbitrary existing repository would have exposed user source to unreviewed destructive recovery.

## Decision

`ctx.appRuntime` is the generated-application workspace capability. `dsh-app-runtime-local` claims only an empty directory or the same project's marked directory, creates private Git checkpoints, restores an exact recorded commit, and manages one localhost preview process. `AppProjectRegistry` remains the durable orchestrator: it records the Workspace and Session, build interval, baseline and result checkpoint ids, ordered file changes, and preview state.

`startBuild` reserves the project before external work, captures the baseline, and appends the complete accepted AppSpec to the exact live Agent as a Build Brief. An optional owner-authored change request is normalized, stored on the durable build run, and appended with an instruction to preserve working behavior outside that request. The run observes its own `turn/end` sequence rather than Agent idle. A completed turn becomes a result checkpoint and then a ready preview. A failed, blocked, truncated, or cancelled turn restores the exact baseline files and prior project phase. Failure to capture generated files also restores the baseline; preview failure retains the result checkpoint so preview can be retried without another model turn. The orchestrator re-reads the Runtime preview after its durable ready commit so an immediately exited process cannot leave a false-ready project.

Checkpoint restore accepts only revisions already recorded in the project. The local Provider verifies the project marker and repository root before `reset --hard` and `clean -fdx`; cleanup cannot target an unclaimed directory or a parent repository. Preview starts through the managed subprocess capability, resolves after HTTP readiness, and reaches full process-tree quiescence on replacement, restore, stop, or Provider disposal.

## Alternatives considered

**Let the Agent manage Git and the development server** — rejected. Model instructions do not provide enforceable directory ownership, checkpoint identity, process-tree cleanup, or a stable preview state for nontechnical owners.

**Store complete file contents in the project record** — rejected. Git already provides immutable local revisions and exact restore; duplicating source in the storage domain would increase record size and create two authorities for workspace bytes.

**Adopt existing repositories in V0.1** — rejected. Import needs explicit conflict, branch, secret, dependency, and rollback policy. The empty-directory rule provides a narrow ownership proof for destructive restore.

**Mark a build complete when the Agent becomes idle** — rejected. Idle is not an operation completion boundary and can race queued input. The durable `turn/end` event identifies the exact admitted run.

## Consequences

- The workbench exposes a real Build Brief → Harness → files → preview → restore loop while durable state remains Host-owned.
- Every refinement has one durable owner request that can be shown in progress, audited, and retried without reconstructing it from UI state.
- Local restore may delete every untracked and ignored file inside the claimed project root; the marker and root checks are mandatory preconditions.
- Generated source survives preview failure as a restorable result checkpoint.
- V0.1 supports the fixed Next.js preset in an empty local directory. Existing-source import, remote sandbox execution, cloud resource apply, and deployment remain separate decisions.

## Validation

Generation-loop tests pin the exact Harness turn interval, persisted owner request, Build Brief preservation requirements, result checkpoint, ready preview, and baseline recovery. Local Provider tests execute real Git checkpoint and restore operations and a real localhost development process, including Windows package-manager shim handling and complete process shutdown. Client tests pin directory selection, Remote invocation, live preview state, file changes, and checkpoint actions.
