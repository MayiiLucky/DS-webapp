/** Types shared by App Runtime providers and consumers. @module @deepseek-ai/dsh-app-runtime/types */

import type { Branded } from '@deepseek-ai/dsh-brand'

/** Opaque identity used to fence one claimed generated-application workspace. */
export type AppRuntimeClaimId = Branded<'AppRuntimeClaimId'>

/** Opaque source revision created by an App Runtime checkpoint provider. */
export type AppRuntimeRevision = Branded<'AppRuntimeRevision'>

/** One file changed between two App Runtime checkpoints. */
export interface AppRuntimeFileChange {
  /** Workspace-relative path using forward slashes. */
  readonly path: string
  /** Change kind relative to the previous checkpoint. */
  readonly operation: 'added' | 'modified' | 'deleted' | 'renamed'
  /** Prior path for a rename. */
  readonly previousPath?: string | undefined
}

/** Immutable checkpoint result produced after source changes are committed. */
export interface AppRuntimeCheckpoint {
  /** Provider-owned source revision used for restore. */
  readonly revision: AppRuntimeRevision
  /** Ordered file changes relative to the preceding checkpoint. */
  readonly changes: readonly AppRuntimeFileChange[]
  /** ISO-8601 creation instant. */
  readonly createdAt: string
}

/** Provider-neutral state of one local development preview. */
export interface AppRuntimePreview {
  /** Preview lifecycle state. */
  readonly status: 'starting' | 'ready' | 'stopped' | 'failed'
  /** Browser URL present while starting or ready. */
  readonly url?: string | undefined
  /** Owner-facing failure detail present exactly for failed state. */
  readonly detail?: string | undefined
  /** ISO-8601 instant of the latest state transition. */
  readonly updatedAt: string
}

/** Post-commit preview notification from the active App Runtime provider. */
export interface AppRuntimePreviewChanged {
  /** Workspace claim whose preview changed. */
  readonly claimId: AppRuntimeClaimId
  /** Detached authoritative preview state after the change. */
  readonly preview: AppRuntimePreview
}

declare module '@deepseek-ai/cordis' {
  interface Events {
    /**
     * A managed App Runtime preview changed state.
     * @param change - claim identity and authoritative preview state.
     * @mode emit
     */
    'app-runtime/preview-changed'(change: AppRuntimePreviewChanged): void
  }
}
