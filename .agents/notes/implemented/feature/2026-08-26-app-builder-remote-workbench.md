# Agent Note: App Builder Remote workbench

Status: implemented

English | [中文](2026-08-26-app-builder-remote-workbench.zh.md)

## Problem

G4.1 introduced the durable App Project aggregate, but no consumer outside the Host could call it and no App Builder composition existed. A browser-only mock would make project state disappear on reload, bypass compare-and-set revisions, and display success that generation or deployment providers had not produced.

## Decision

`AppProjectRegistry` is a `TypertRemoteService` with nine generated methods under `appProjects`: create, get, list, acceptSpec, startBuild, restoreCheckpoint, restartPreview, transition, and setStatus. Remote boundary types come only from public type subpaths. `api-remotes` mounts the generated contribution and forwards the post-commit `app-project/changed` event; `host-apiproxy` directly imports the event owner's type boundary because it is the Host subscriber.

The browser package owns one private `AppProjectProjection`. It subscribes before its initial list, merges list results by revision, ignores stale events, and publishes immutable ordered snapshots. The projection crosses the slot boundary through `inject.hooks`; project selection and form drafts stay local to the workbench. No App Project business data enters a UI store or Session log.

The optional `dsh-app-builder` bundle overlays the Web composition. It adds the local App Runtime Provider and Host project service, then replaces the `ui-conversation` row with the App Builder workbench. The standard Web bundle is unchanged. The workbench begins with a natural-language outcome; workflow examples populate editable input instead of imposing an app category. It creates the durable draft, accepts the minimum specification, selects a Workspace, and starts Harness generation in one first-version flow. Later requests use the same composer and the generation Remote. Technical fields are progressively disclosed, the center moves from a live concept to the managed preview, and the right pane prioritizes next steps and recoverable versions before files and environment detail. Publish is described but not offered because no deployment Provider is composed. The [generation-loop decision](2026-08-26-app-builder-generation-loop.md) owns source and preview execution.

## Failure boundary

Remote envelopes preserve technical codes and messages. The workbench converts local operation and transport failures to generic recovery copy, and renders correction-oriented durable project or preview details without stack traces, credentials, or raw provider payloads. Project status remains the owner-facing five-state control signal; future jobs, releases, and incidents retain technical evidence and recovery actions.

## Alternatives considered

**Keep the workbench browser-only** — rejected. A mock or local browser store would lose projects on reload, bypass Host-owned revisions, and leave desktop and future provider consumers without one authoritative mutation path.

**Replace the standard Web composition globally** — rejected. Chat remains a distinct supported product surface; App Builder is an optional overlay so both compositions can evolve without mode branches inside one UI plugin.

**Enable Publish before a deployment Provider exists** — rejected. A clickable placeholder would imply cloud or deployment work had completed when no release exists.

**Require the owner to complete a technical AppSpec form first** — rejected. Family, route, acceptance, and stack choices are useful expert controls but poor prerequisites for expressing a product outcome. They remain available under build settings.

## Consequences

- The same Host mutation path serves future desktop, browser, provider, and companion consumers.
- Standard chat and App Builder remain separate compositions rather than mode branches inside one UI plugin.
- The workbench exposes local generation and preview without claiming cloud connection or deployment.
- Nontechnical owners can begin and refine in their own words; technical owners retain access to the deterministic specification and run evidence.
- A later generator must consume the accepted AppSpec and commit lifecycle/status changes through this Remote service rather than inventing another project record.

## Validation

The change is pinned by App Project Remote marker tests, projection list/event race tests, browser registration tests, responsive component interaction tests, generated Remote output, aggregate type checks, client-package gates, bundle composition checks, and a real Web-profile startup smoke.
