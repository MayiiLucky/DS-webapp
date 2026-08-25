/**
 * Persistent App Builder project types shared by the registry, providers, and
 * future Host and Client projections. This module contains types only.
 * @module @deepseek-ai/dsh-app-project/types
 */

import type { Branded } from '@deepseek-ai/dsh-brand'

/** Stable identity of one generated-application project. */
export type AppProjectId = Branded<'AppProjectId'>

/** Stable identity of one recorded release. */
export type AppReleaseId = Branded<'AppReleaseId'>

/** Stable identity of one recorded incident. */
export type AppIncidentId = Branded<'AppIncidentId'>

/** Stable key inside one application specification. */
export type AppSpecKey = Branded<'AppSpecKey'>

/** Application families supported by the V0.1 generation path. */
export type AppFamily = 'operational' | 'transactional' | 'content' | 'data'

/** The only tested V0.1 technology preset. */
export type AppTechnologyPreset = 'nextjs-supabase-vercel-v1'

/** Fixed project environments, ordered from least to most privileged. */
export type AppEnvironmentName = 'development' | 'preview' | 'production'

/** Provider-neutral readiness of one project environment. */
export type AppEnvironmentStatus = 'unconfigured' | 'planning' | 'ready' | 'degraded' | 'failed'

/** Product lifecycle phase; transient work and failures stay in status and jobs. */
export type AppProjectPhase = 'draft' | 'specified' | 'generating' | 'preview-ready' | 'production' | 'archived'

/** Presentation-independent status consumed by the workbench and desktop companion. */
export type AppBuilderStatus = 'idle' | 'working' | 'waiting' | 'failed' | 'complete'

/** Mutations allowed after an application specification has been accepted. */
export type AppProjectOperation = 'begin-generation' | 'mark-preview-ready' | 'promote-production' | 'archive'

/** Compare-and-set identity for one exact project revision. */
export interface AppProjectRef {
  /** Stable project identity. */
  readonly id: AppProjectId
  /** Positive revision incremented by every durable project mutation. */
  readonly revision: number
}

/** Human-readable reason attached to a waiting or failed status. */
export interface AppStatusDetail {
  /** Stable lower-kebab-case category used for routing and filtering. */
  readonly code: string
  /** Explanation shown to project owners. */
  readonly message: string
}

/** One application role referenced by pages and permissions. */
export interface AppRoleSpec {
  /** Stable role key. */
  readonly key: AppSpecKey
  /** User-facing role name. */
  readonly name: string
}

/** Supported generated data-field kinds. */
export type AppFieldKind = 'text' | 'number' | 'boolean' | 'date' | 'datetime' | 'relation'

/** One field in a generated data entity. */
export interface AppFieldSpec {
  /** Stable field key within its entity. */
  readonly key: AppSpecKey
  /** User-facing field name. */
  readonly name: string
  /** Generated storage and form control kind. */
  readonly kind: AppFieldKind
  /** Whether application input must provide a value. */
  readonly required: boolean
  /** Target entity key, present exactly for relation fields. */
  readonly relationEntity?: AppSpecKey | undefined
}

/** One generated data entity. */
export interface AppEntitySpec {
  /** Stable entity key. */
  readonly key: AppSpecKey
  /** User-facing singular entity name. */
  readonly name: string
  /** Ordered fields rendered and migrated for this entity. */
  readonly fields: readonly AppFieldSpec[]
}

/** One generated route and its allowed roles. */
export interface AppPageSpec {
  /** Stable page key. */
  readonly key: AppSpecKey
  /** Next.js route path beginning with `/`. */
  readonly path: string
  /** User-facing page title. */
  readonly title: string
  /** Empty for a public route; otherwise every referenced role may enter. */
  readonly allowedRoles: readonly AppSpecKey[]
}

/** Data operations granted to one role for one entity. */
export interface AppPermissionSpec {
  /** Existing role key. */
  readonly role: AppSpecKey
  /** Existing entity key. */
  readonly entity: AppSpecKey
  /** Non-empty set of allowed operations. */
  readonly actions: readonly ('create' | 'read' | 'update' | 'delete')[]
}

/** One step in a business workflow. */
export interface AppWorkflowStepSpec {
  /** Stable step key within its workflow. */
  readonly key: AppSpecKey
  /** Provider-neutral work category. */
  readonly kind: 'data' | 'notification' | 'integration'
  /** User-facing intended result. */
  readonly description: string
}

/** One application workflow. */
export interface AppWorkflowSpec {
  /** Stable workflow key. */
  readonly key: AppSpecKey
  /** User-facing workflow name. */
  readonly name: string
  /** Event or condition that starts the workflow. */
  readonly trigger: string
  /** Ordered workflow steps. */
  readonly steps: readonly AppWorkflowStepSpec[]
}

/** One external integration required by generated behavior. */
export interface AppIntegrationSpec {
  /** Stable integration key. */
  readonly key: AppSpecKey
  /** Provider-neutral integration category. */
  readonly capability: 'email' | 'payments' | 'ai' | 'external-api'
  /** User-facing purpose. */
  readonly description: string
  /** Whether acceptance requires a connected provider. */
  readonly required: boolean
}

/** Cloud capabilities planned independently of provider API fields. */
export type AppCloudCapability =
  | 'source'
  | 'database'
  | 'authentication'
  | 'storage'
  | 'realtime'
  | 'deployment'

/** One provider-neutral cloud-resource requirement. */
export interface AppCloudResourceRequirement {
  /** Stable requirement key. */
  readonly key: AppSpecKey
  /** Capability the selected provider must supply. */
  readonly capability: AppCloudCapability
  /** Environment that owns the eventual resource binding. */
  readonly environment: AppEnvironmentName
  /** Whether the acceptance path is blocked until the resource is connected. */
  readonly required: boolean
}

/** One business-level acceptance scenario. */
export interface AppAcceptanceScenario {
  /** Stable scenario key. */
  readonly key: AppSpecKey
  /** User-visible behavior being verified. */
  readonly name: string
  /** Ordered actions performed by the acceptance runner. */
  readonly steps: readonly string[]
  /** Observable successful outcome. */
  readonly expected: string
}

/** User-approved specification content before service-owned metadata is added. */
export interface AcceptAppSpecRequest {
  /** Application family selecting product-level generation guidance. */
  readonly family: AppFamily
  /** User-facing application name. */
  readonly name: string
  /** Concise business purpose. */
  readonly description: string
  /** Roles referenced by pages and permissions. */
  readonly roles: readonly AppRoleSpec[]
  /** Data entities and fields. */
  readonly entities: readonly AppEntitySpec[]
  /** Generated routes. */
  readonly pages: readonly AppPageSpec[]
  /** Role-to-entity grants. */
  readonly permissions: readonly AppPermissionSpec[]
  /** Business workflows. */
  readonly workflows: readonly AppWorkflowSpec[]
  /** External integrations. */
  readonly integrations: readonly AppIntegrationSpec[]
  /** Provider-neutral cloud resources. */
  readonly cloudResources: readonly AppCloudResourceRequirement[]
  /** Business-level release checks; at least one is required. */
  readonly acceptanceScenarios: readonly AppAcceptanceScenario[]
}

/** Versioned application specification committed beside generated source. */
export interface AppSpec extends AcceptAppSpecRequest {
  /** Durable file-format version. */
  readonly schemaVersion: 1
  /** Positive accepted-spec revision, independent of project revision. */
  readonly revision: number
  /** Tested generator, backend, source, and deployment preset. */
  readonly preset: AppTechnologyPreset
  /** Fixed environment identities recorded explicitly for generators and planners. */
  readonly environments: readonly ['development', 'preview', 'production']
}

/** Current provider-neutral state of one fixed project environment. */
export interface AppEnvironmentSnapshot {
  /** Fixed environment identity. */
  readonly name: AppEnvironmentName
  /** Latest observed readiness. */
  readonly status: AppEnvironmentStatus
}

/** Result of one recorded deployment. */
export interface AppReleaseSnapshot {
  /** Stable release identity. */
  readonly id: AppReleaseId
  /** Preview or production target. */
  readonly environment: 'preview' | 'production'
  /** Git commit deployed by the provider. */
  readonly sourceRevision: string
  /** Accepted AppSpec revision used for generation. */
  readonly specRevision: number
  /** Ordered immutable migration identifiers included in this release. */
  readonly migrations: readonly string[]
  /** Provider-neutral health result. */
  readonly health: 'pending' | 'healthy' | 'unhealthy'
  /** ISO-8601 creation instant. */
  readonly createdAt: string
}

/** Business-first incident with optional technical correlation. */
export interface AppIncidentSnapshot {
  /** Stable incident identity. */
  readonly id: AppIncidentId
  /** Affected environment. */
  readonly environment: AppEnvironmentName
  /** Whether recovery has been confirmed. */
  readonly status: 'open' | 'resolved'
  /** Product-owner severity classification. */
  readonly severity: 'degraded' | 'outage'
  /** Affected user-visible behavior. */
  readonly affectedBehavior: string
  /** Human-readable current impact. */
  readonly summary: string
  /** Release correlated by diagnostics when known. */
  readonly releaseId?: AppReleaseId | undefined
  /** ISO-8601 creation instant. */
  readonly createdAt: string
  /** ISO-8601 resolution instant, present exactly when resolved. */
  readonly resolvedAt?: string | undefined
}

/** Complete durable project projection returned by the registry. */
export interface AppProjectSnapshot extends AppProjectRef {
  /** Display title used before and after a specification is accepted. */
  readonly title: string
  /** Product lifecycle phase. */
  readonly phase: AppProjectPhase
  /** Presentation-independent current activity status. */
  readonly status: AppBuilderStatus
  /** Present only while waiting or failed. */
  readonly statusDetail?: AppStatusDetail | undefined
  /** Accepted application specification; absent while draft. */
  readonly spec?: AppSpec | undefined
  /** Fixed environment records in privilege order. */
  readonly environments: readonly AppEnvironmentSnapshot[]
  /** Recorded deployments, oldest first. */
  readonly releases: readonly AppReleaseSnapshot[]
  /** Recorded incidents, oldest first. */
  readonly incidents: readonly AppIncidentSnapshot[]
  /** ISO-8601 creation instant. */
  readonly createdAt: string
  /** ISO-8601 instant of the latest durable mutation. */
  readonly updatedAt: string
}

/** Input for a new draft project. */
export interface CreateAppProjectRequest {
  /** Non-empty display title. */
  readonly title: string
}

/** Operations emitted after a durable project commit. */
export type AppProjectChangeOperation = 'created' | 'spec-accepted' | 'phase-changed' | 'status-changed'

/** Post-commit project notification. */
export interface AppProjectChanged {
  /** Mutation that committed. */
  readonly operation: AppProjectChangeOperation
  /** Detached authoritative project snapshot after the mutation. */
  readonly project: AppProjectSnapshot
}

declare module '@deepseek-ai/cordis' {
  interface Events {
    /**
     * A project mutation committed to the configured storage backend.
     * @param change - operation and authoritative post-commit snapshot.
     * @mode emit
     */
    'app-project/changed'(change: AppProjectChanged): void
  }
}
