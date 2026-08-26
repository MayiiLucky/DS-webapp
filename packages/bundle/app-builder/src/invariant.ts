/** Package ownership companion for the App Builder bundle. */
import type { Context } from '@deepseek-ai/cordis'
import type { InvariantInstaller } from '@deepseek-ai/dsh-invariants'

const PACKAGE_NAME = '@deepseek-ai/dsh-app-builder'

export const name = 'app-builder-bundle-invariant'
export const inject = ['invariants']

// No runtime invariant: the bundle is a declarative patch-list carrier.
const install: InvariantInstaller = () => {}

export const apply = (ctx: Context): Promise<() => void> =>
  Promise.resolve(ctx.invariants.register(PACKAGE_NAME, install))
