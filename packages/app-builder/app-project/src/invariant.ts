/**
 * Package-owned invariant companion for `@deepseek-ai/dsh-app-project`.
 * @module @deepseek-ai/dsh-app-project/invariant
 */

import type { Context } from '@deepseek-ai/cordis'
import type { InvariantInstaller } from '@deepseek-ai/dsh-invariants'
import type { DomainChanged } from '@deepseek-ai/dsh-storage-domain'
import type { AppProjectId } from './types.ts'

const PACKAGE_NAME = '@deepseek-ai/dsh-app-project'

/** Cordis companion plugin name. */
export const name = 'app-project-invariant'
/** Service required before the companion can reserve package ownership. */
export const inject = ['invariants']

/**
 * Owned relationship: every durable app-project table write remains readable
 * through the registry at the same revision. The service exposes no deletion
 * operation, so a tombstone proves a write path bypassed the registry.
 */
const install: InvariantInstaller = Object.assign(
  (ctx: Context, fail: (message: string) => never) => {
    ctx.on('domain/changed', (change: DomainChanged) => {
      if (change.domain !== 'app_project' || change.table !== 'projects') return
      if (change.operation === 'deleted') {
        fail(`app project '${change.key}' was deleted outside ctx.appProjects`)
      }
      const current = ctx.appProjects.get(change.key as AppProjectId)
      let durableRevision: unknown
      if (typeof change.value === 'object' && change.value !== null && 'revision' in change.value) {
        durableRevision = change.value.revision
      }
      if (current === undefined || current.revision !== durableRevision) {
        fail(`app project '${change.key}' durable revision is not published by ctx.appProjects`)
      }
    })
  },
  { inject: ['appProjects'] },
)

/**
 * Register this package's invariant companion.
 * @param ctx - Cordis context carrying the invariant service.
 * @returns the installed registration's disposer after setup succeeds.
 */
export const apply = (ctx: Context): Promise<() => void> =>
  Promise.resolve(ctx.invariants.register(PACKAGE_NAME, install))
