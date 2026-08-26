/**
 * Zod schemas for the App Builder project's durable storage boundary.
 * @module @deepseek-ai/dsh-app-project/schema
 */

import { z } from 'zod'
import type { AppRuntimeRevision } from '@deepseek-ai/dsh-app-runtime/types'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { defineDomain, domainTable } from '@deepseek-ai/dsh-storage-domain'
import type {
  AppIncidentId,
  AppBuildRunId,
  AppCheckpointId,
  AppProjectId,
  AppReleaseId,
  AppSpecKey,
} from './types.ts'

const nonEmpty = z.string().trim().min(1)
const isoInstant = z.iso.datetime({ offset: true })
const key = nonEmpty.regex(/^[a-z][a-z0-9-]*$/).transform(value => value as AppSpecKey)
const releaseId = z.string().transform(value => value as AppReleaseId)
const incidentId = z.string().transform(value => value as AppIncidentId)
const buildRunId = z.string().transform(value => value as AppBuildRunId)
const checkpointId = z.string().transform(value => value as AppCheckpointId)
const sessionId = z.string().transform(value => value as SessionId)
const runtimeRevision = nonEmpty.transform(value => value as AppRuntimeRevision)
const environmentName = z.enum(['development', 'preview', 'production'])

const role = z.object({ key, name: nonEmpty }).strict()

const field = z.object({
  key,
  name: nonEmpty,
  kind: z.enum(['text', 'number', 'boolean', 'date', 'datetime', 'relation']),
  required: z.boolean(),
  relationEntity: key.optional(),
}).strict().superRefine((value, ctx) => {
  if (value.kind === 'relation' && value.relationEntity === undefined) {
    ctx.addIssue({ code: 'custom', message: 'relation fields require relationEntity' })
  }
  if (value.kind !== 'relation' && value.relationEntity !== undefined) {
    ctx.addIssue({ code: 'custom', message: 'only relation fields may set relationEntity' })
  }
})

const entity = z.object({ key, name: nonEmpty, fields: z.array(field) }).strict()
const page = z.object({
  key,
  path: z.string().regex(/^\/(?:[^\s?#]*)$/),
  title: nonEmpty,
  allowedRoles: z.array(key),
}).strict()
const permission = z.object({
  role: key,
  entity: key,
  actions: z.array(z.enum(['create', 'read', 'update', 'delete'])).min(1),
}).strict()
const workflowStep = z.object({
  key,
  kind: z.enum(['data', 'notification', 'integration']),
  description: nonEmpty,
}).strict()
const workflow = z.object({
  key,
  name: nonEmpty,
  trigger: nonEmpty,
  steps: z.array(workflowStep).min(1),
}).strict()
const integration = z.object({
  key,
  capability: z.enum(['email', 'payments', 'ai', 'external-api']),
  description: nonEmpty,
  required: z.boolean(),
}).strict()
const cloudResource = z.object({
  key,
  capability: z.enum(['source', 'database', 'authentication', 'storage', 'realtime', 'deployment']),
  environment: environmentName,
  required: z.boolean(),
}).strict()
const acceptanceScenario = z.object({
  key,
  name: nonEmpty,
  steps: z.array(nonEmpty).min(1),
  expected: nonEmpty,
}).strict()

const uniqueKeys = (
  values: readonly { readonly key: AppSpecKey }[],
  path: string,
  ctx: z.core.$RefinementCtx,
): void => {
  const seen = new Set<AppSpecKey>()
  for (const [index, value] of values.entries()) {
    if (seen.has(value.key)) {
      ctx.addIssue({ code: 'custom', path: [path, index, 'key'], message: `duplicate key '${value.key}'` })
    }
    seen.add(value.key)
  }
}

/** Validates one complete, versioned AppSpec before persistence. */
export const appSpecSchema = z.object({
  schemaVersion: z.literal(1),
  revision: z.number().int().positive(),
  preset: z.literal('nextjs-supabase-vercel-v1'),
  environments: z.tuple([
    z.literal('development'),
    z.literal('preview'),
    z.literal('production'),
  ]),
  family: z.enum(['operational', 'transactional', 'content', 'data']),
  name: nonEmpty,
  description: nonEmpty,
  roles: z.array(role),
  entities: z.array(entity),
  pages: z.array(page).min(1),
  permissions: z.array(permission),
  workflows: z.array(workflow),
  integrations: z.array(integration),
  cloudResources: z.array(cloudResource),
  acceptanceScenarios: z.array(acceptanceScenario).min(1),
}).strict().superRefine((spec, ctx) => {
  uniqueKeys(spec.roles, 'roles', ctx)
  uniqueKeys(spec.entities, 'entities', ctx)
  uniqueKeys(spec.pages, 'pages', ctx)
  uniqueKeys(spec.workflows, 'workflows', ctx)
  uniqueKeys(spec.integrations, 'integrations', ctx)
  uniqueKeys(spec.cloudResources, 'cloudResources', ctx)
  uniqueKeys(spec.acceptanceScenarios, 'acceptanceScenarios', ctx)

  const roles = new Set(spec.roles.map(value => value.key))
  const entities = new Set(spec.entities.map(value => value.key))
  const pagePaths = new Set<string>()
  for (const [index, value] of spec.pages.entries()) {
    if (pagePaths.has(value.path)) {
      ctx.addIssue({ code: 'custom', path: ['pages', index, 'path'], message: `duplicate path '${value.path}'` })
    }
    pagePaths.add(value.path)
    for (const roleKey of value.allowedRoles) {
      if (!roles.has(roleKey)) {
        ctx.addIssue({ code: 'custom', path: ['pages', index, 'allowedRoles'], message: `unknown role '${roleKey}'` })
      }
    }
  }
  for (const [index, value] of spec.permissions.entries()) {
    if (!roles.has(value.role)) {
      ctx.addIssue({ code: 'custom', path: ['permissions', index, 'role'], message: `unknown role '${value.role}'` })
    }
    if (!entities.has(value.entity)) {
      ctx.addIssue({ code: 'custom', path: ['permissions', index, 'entity'], message: `unknown entity '${value.entity}'` })
    }
  }
  for (const [entityIndex, value] of spec.entities.entries()) {
    uniqueKeys(value.fields, `entities.${entityIndex}.fields`, ctx)
    for (const [fieldIndex, fieldValue] of value.fields.entries()) {
      if (fieldValue.relationEntity !== undefined && !entities.has(fieldValue.relationEntity)) {
        ctx.addIssue({
          code: 'custom',
          path: ['entities', entityIndex, 'fields', fieldIndex, 'relationEntity'],
          message: `unknown entity '${fieldValue.relationEntity}'`,
        })
      }
    }
  }
})

const environment = z.object({ name: environmentName, status: z.enum([
  'unconfigured', 'planning', 'ready', 'degraded', 'failed',
]) }).strict()
const statusDetail = z.object({
  code: nonEmpty.regex(/^[a-z][a-z0-9-]*$/),
  message: nonEmpty,
}).strict()
const release = z.object({
  id: releaseId,
  environment: z.enum(['preview', 'production']),
  sourceRevision: nonEmpty,
  specRevision: z.number().int().positive(),
  migrations: z.array(nonEmpty),
  health: z.enum(['pending', 'healthy', 'unhealthy']),
  createdAt: isoInstant,
}).strict()
const incident = z.object({
  id: incidentId,
  environment: environmentName,
  status: z.enum(['open', 'resolved']),
  severity: z.enum(['degraded', 'outage']),
  affectedBehavior: nonEmpty,
  summary: nonEmpty,
  releaseId: releaseId.optional(),
  createdAt: isoInstant,
  resolvedAt: isoInstant.optional(),
}).strict().superRefine((value, ctx) => {
  if (value.status === 'resolved' && value.resolvedAt === undefined) {
    ctx.addIssue({ code: 'custom', message: 'resolved incidents require resolvedAt' })
  }
  if (value.status === 'open' && value.resolvedAt !== undefined) {
    ctx.addIssue({ code: 'custom', message: 'open incidents may not set resolvedAt' })
  }
})

const runtimeFileChange = z.object({
  path: nonEmpty,
  operation: z.enum(['added', 'modified', 'deleted', 'renamed']),
  previousPath: nonEmpty.optional(),
}).strict().superRefine((value, ctx) => {
  if ((value.operation === 'renamed') !== (value.previousPath !== undefined)) {
    ctx.addIssue({ code: 'custom', message: 'previousPath is present exactly for renamed files' })
  }
})

const workspace = z.object({ path: nonEmpty, sessionId }).strict()
const checkpoint = z.object({
  id: checkpointId,
  runId: buildRunId.optional(),
  sourceRevision: runtimeRevision,
  label: nonEmpty,
  changes: z.array(runtimeFileChange),
  createdAt: isoInstant,
}).strict()
const build = z.object({
  id: buildRunId,
  sessionId,
  specRevision: z.number().int().positive(),
  instruction: nonEmpty.optional(),
  sourcePhase: z.enum(['specified', 'preview-ready', 'production']),
  startSeq: z.number().int().nonnegative(),
  status: z.enum(['running', 'waiting', 'failed', 'succeeded']),
  stage: z.enum(['checkpoint', 'harness', 'files', 'preview', 'complete']),
  baselineCheckpointId: checkpointId.optional(),
  resultCheckpointId: checkpointId.optional(),
  changes: z.array(runtimeFileChange),
  detail: statusDetail.optional(),
  startedAt: isoInstant,
  finishedAt: isoInstant.optional(),
}).strict().superRefine((value, ctx) => {
  if ((value.status === 'waiting' || value.status === 'failed') !== (value.detail !== undefined)) {
    ctx.addIssue({ code: 'custom', message: 'build detail is present exactly for waiting or failed status' })
  }
  if ((value.status === 'running') === (value.finishedAt !== undefined)) {
    ctx.addIssue({ code: 'custom', message: 'finishedAt is absent exactly while a build is running' })
  }
  if (value.status === 'succeeded' && value.stage !== 'complete') {
    ctx.addIssue({ code: 'custom', message: 'succeeded builds require complete stage' })
  }
})
const preview = z.object({
  status: z.enum(['stopped', 'starting', 'ready', 'failed']),
  url: nonEmpty.optional(),
  checkpointId: checkpointId.optional(),
  detail: nonEmpty.optional(),
  updatedAt: isoInstant,
}).strict().superRefine((value, ctx) => {
  if ((value.status === 'starting' || value.status === 'ready') !== (value.url !== undefined)) {
    ctx.addIssue({ code: 'custom', message: 'preview URL is present exactly while starting or ready' })
  }
  if ((value.status === 'failed') !== (value.detail !== undefined)) {
    ctx.addIssue({ code: 'custom', message: 'preview detail is present exactly for failed status' })
  }
})

/** Validates one complete durable project record. */
export const appProjectRecordSchema = z.object({
  revision: z.number().int().positive(),
  title: nonEmpty,
  phase: z.enum(['draft', 'specified', 'generating', 'preview-ready', 'production', 'archived']),
  status: z.enum(['idle', 'working', 'waiting', 'failed', 'complete']),
  statusDetail: statusDetail.optional(),
  spec: appSpecSchema.optional(),
  workspace: workspace.optional(),
  builds: z.array(build),
  checkpoints: z.array(checkpoint),
  currentCheckpointId: checkpointId.optional(),
  preview,
  environments: z.array(environment).length(3),
  releases: z.array(release),
  incidents: z.array(incident),
  createdAt: isoInstant,
  updatedAt: isoInstant,
}).strict().superRefine((value, ctx) => {
  if ((value.status === 'waiting' || value.status === 'failed') !== (value.statusDetail !== undefined)) {
    ctx.addIssue({ code: 'custom', message: 'statusDetail is present exactly for waiting or failed status' })
  }
  if (value.phase !== 'draft' && value.spec === undefined) {
    ctx.addIssue({ code: 'custom', message: 'non-draft projects require an accepted spec' })
  }
  const checkpointIds = new Set(value.checkpoints.map(candidate => candidate.id))
  if (checkpointIds.size !== value.checkpoints.length) {
    ctx.addIssue({ code: 'custom', path: ['checkpoints'], message: 'checkpoint ids must be unique' })
  }
  const buildIds = new Set(value.builds.map(candidate => candidate.id))
  if (buildIds.size !== value.builds.length) {
    ctx.addIssue({ code: 'custom', path: ['builds'], message: 'build ids must be unique' })
  }
  if (value.currentCheckpointId !== undefined && !checkpointIds.has(value.currentCheckpointId)) {
    ctx.addIssue({ code: 'custom', path: ['currentCheckpointId'], message: 'current checkpoint must exist' })
  }
  if (value.preview.checkpointId !== undefined && !checkpointIds.has(value.preview.checkpointId)) {
    ctx.addIssue({ code: 'custom', path: ['preview', 'checkpointId'], message: 'preview checkpoint must exist' })
  }
  for (const [index, candidate] of value.builds.entries()) {
    if (candidate.baselineCheckpointId !== undefined && !checkpointIds.has(candidate.baselineCheckpointId)) {
      ctx.addIssue({ code: 'custom', path: ['builds', index, 'baselineCheckpointId'], message: 'baseline checkpoint must exist' })
    }
    if (candidate.resultCheckpointId !== undefined && !checkpointIds.has(candidate.resultCheckpointId)) {
      ctx.addIssue({ code: 'custom', path: ['builds', index, 'resultCheckpointId'], message: 'result checkpoint must exist' })
    }
  }
  if (value.builds.filter(candidate => candidate.status === 'running').length > 1) {
    ctx.addIssue({ code: 'custom', path: ['builds'], message: 'at most one build may be running' })
  }
  const names = value.environments.map(environmentValue => environmentValue.name)
  if (names.join(',') !== 'development,preview,production') {
    ctx.addIssue({ code: 'custom', path: ['environments'], message: 'environments must use the fixed privilege order' })
  }
})

/** Durable record type inferred from {@link appProjectRecordSchema}. */
export type AppProjectRecord = z.infer<typeof appProjectRecordSchema>

/** Storage-domain declaration for App Builder projects. */
export const appProjectDomainSpec = defineDomain({
  name: 'app_project',
  version: 2,
  tables: { projects: domainTable<AppProjectId, AppProjectRecord>(appProjectRecordSchema) },
})
