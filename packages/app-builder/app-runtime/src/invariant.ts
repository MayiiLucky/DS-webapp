/** Package invariant companion for App Runtime. @module @deepseek-ai/dsh-app-runtime/invariant */

import type { Context } from '@deepseek-ai/cordis'
import type { InvariantInstaller } from '@deepseek-ai/dsh-invariants'

const PACKAGE_NAME = '@deepseek-ai/dsh-app-runtime'

/** Cordis companion plugin name. */
export const name = 'app-runtime-invariant'
/** Services required before the companion can reserve package ownership. */
export const inject = ['invariants']

/** Preview notifications must equal the provider's authoritative latest state. */
const install: InvariantInstaller = Object.assign(
  (ctx: Context, fail: (message: string) => never) => {
    ctx.on('app-runtime/preview-changed', (change) => {
      const current = ctx.appRuntime.getPreview(change.claimId)
      if (current === undefined || JSON.stringify(current) !== JSON.stringify(change.preview)) {
        fail(`app runtime preview '${change.claimId}' event does not match ctx.appRuntime`)
      }
      if (change.preview.status === 'ready' && change.preview.url === undefined) {
        fail(`app runtime preview '${change.claimId}' is ready without a URL`)
      }
      if ((change.preview.status === 'failed') !== (change.preview.detail !== undefined)) {
        fail(`app runtime preview '${change.claimId}' failure detail is inconsistent`)
      }
    })
  },
  { inject: ['appRuntime'] },
)

/**
 * Register this package's invariant companion.
 * @param ctx - root context carrying the invariant registry.
 * @returns the package reservation disposer.
 */
export const apply = (ctx: Context): Promise<() => void> =>
  Promise.resolve(ctx.invariants.register(PACKAGE_NAME, install))
