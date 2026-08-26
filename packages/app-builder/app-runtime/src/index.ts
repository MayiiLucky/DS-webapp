/** Generated-application workspace runtime capability. @module @deepseek-ai/dsh-app-runtime */

import { Context, Service } from '@deepseek-ai/cordis'
import type {
  AppRuntimeCheckpoint,
  AppRuntimeClaimId,
  AppRuntimePreview,
  AppRuntimeRevision,
} from './types.ts'

export type * from './types.ts'

/**
 * Brand one persisted claim identity for the runtime boundary.
 * @param value - Raw project-derived identity.
 * @returns the branded runtime claim identity.
 */
export function AppRuntimeClaimId(value: string): AppRuntimeClaimId {
  return value as AppRuntimeClaimId
}

/**
 * Brand one provider revision returned from durable project storage.
 * @param value - Raw provider revision.
 * @returns the branded runtime revision.
 */
export function AppRuntimeRevision(value: string): AppRuntimeRevision {
  return value as AppRuntimeRevision
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    appRuntime: AppRuntime
  }
}

/**
 * Swappable runtime for one generated application's source workspace. A
 * provider owns workspace claiming, immutable checkpoints, exact restore,
 * and the development preview process in one execution world.
 */
export abstract class AppRuntime extends Service {
  constructor(ctx: Context) {
    super(ctx, 'appRuntime')
  }

  /**
   * Claim an empty workspace or verify its existing claim.
   * @param claimId - project-derived opaque claim identity.
   * @param cwd - absolute workspace root in this provider's execution world.
   * @returns the canonical workspace root.
   */
  abstract claimWorkspace(claimId: AppRuntimeClaimId, cwd: string): Promise<string>

  /**
   * Commit all source changes as one immutable checkpoint.
   * @param claimId - owning workspace claim.
   * @param cwd - previously claimed canonical workspace root.
   * @param label - concise checkpoint label for provider history.
   * @param previousRevision - prior checkpoint used to derive file changes.
   * @returns the new revision, ordered change list, and creation instant.
   */
  abstract checkpoint(
    claimId: AppRuntimeClaimId,
    cwd: string,
    label: string,
    previousRevision?: AppRuntimeRevision,
  ): Promise<AppRuntimeCheckpoint>

  /**
   * Restore a claimed workspace exactly to one provider revision.
   * @param claimId - owning workspace claim.
   * @param cwd - claimed canonical workspace root.
   * @param revision - recorded checkpoint revision.
   */
  abstract restore(
    claimId: AppRuntimeClaimId,
    cwd: string,
    revision: AppRuntimeRevision,
  ): Promise<void>

  /**
   * Replace any existing preview with one serving the current workspace.
   * @param claimId - owning workspace claim.
   * @param cwd - claimed canonical workspace root.
   * @param signal - cancellation while resolving readiness.
   * @returns the ready preview state.
   */
  abstract startPreview(
    claimId: AppRuntimeClaimId,
    cwd: string,
    signal?: AbortSignal,
  ): Promise<AppRuntimePreview>

  /**
   * Stop and drain one managed preview. Unknown claims are idempotent.
   * @param claimId - owning workspace claim.
   */
  abstract stopPreview(claimId: AppRuntimeClaimId): Promise<void>

  /**
   * Read the latest process-local preview state.
   * @param claimId - owning workspace claim.
   * @returns a detached state, or undefined before any preview attempt.
   */
  abstract getPreview(claimId: AppRuntimeClaimId): AppRuntimePreview | undefined
}

export default AppRuntime
