# Agent Note: App Builder Remote workbench

Status: implemented

English | [中文](2026-08-26-app-builder-remote-workbench.zh.md)

## Problem

G4.1 introduced the durable App Project aggregate, but no consumer outside the Host could call it and no App Builder composition existed. A browser-only mock would make project state disappear on reload, bypass compare-and-set revisions, and display success that generation or deployment providers had not produced.

## Decision

`AppProjectRegistry` is a `TypertRemoteService` with six generated methods under `appProjects`: create, get, list, acceptSpec, transition, and setStatus. Remote boundary types come only from the package's public `./types` subpath. `api-remotes` mounts the generated contribution and forwards the post-commit `app-project/changed` event; `host-apiproxy` directly imports the event owner's type boundary because it is the Host subscriber.

The browser package owns one private `AppProjectProjection`. It subscribes before its initial list, merges list results by revision, ignores stale events, and publishes immutable ordered snapshots. The projection crosses the slot boundary through `inject.hooks`; project selection and form drafts stay local to the workbench. No App Project business data enters a UI store or Session log.

The optional `dsh-app-builder` bundle overlays the Web composition. It adds the Host project service and replaces the `ui-conversation` row with the App Builder workbench. The standard Web bundle is unchanged. The workbench creates durable drafts and accepts a complete minimum specification. Its preview is explicitly specification-backed; Generate and Publish are disabled because no execution provider is composed.

## Failure boundary

Remote envelopes preserve technical codes and messages. The workbench converts operation failures to generic retryable copy and never renders stack traces, credentials, provider payloads, or transport detail. Project status remains the owner-facing five-state control signal; future jobs, releases, and incidents retain technical evidence and recovery actions.

## Alternatives considered

**Keep the workbench browser-only** — rejected. A mock or local browser store would lose projects on reload, bypass Host-owned revisions, and leave desktop and future provider consumers without one authoritative mutation path.

**Replace the standard Web composition globally** — rejected. Chat remains a distinct supported product surface; App Builder is an optional overlay so both compositions can evolve without mode branches inside one UI plugin.

**Enable Generate and Publish before providers exist** — rejected. A clickable placeholder would imply source, preview, cloud, or deployment work had completed when the only committed artifact is the AppSpec.

## Consequences

- The same Host mutation path serves future desktop, browser, provider, and companion consumers.
- Standard chat and App Builder remain separate compositions rather than mode branches inside one UI plugin.
- G4.2 is useful without claiming code generation, preview, cloud connection, or deployment.
- A later generator must consume the accepted AppSpec and commit lifecycle/status changes through this Remote service rather than inventing another project record.

## Validation

The change is pinned by App Project Remote marker tests, projection list/event race tests, browser registration tests, responsive component interaction tests, generated Remote output, aggregate type checks, client-package gates, bundle composition checks, and a real Web-profile startup smoke.
