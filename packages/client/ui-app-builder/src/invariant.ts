/** Package ownership companion for the App Builder workbench. */
import type { Context } from '@deepseek-ai/cordis'
import type { InvariantInstaller } from '@deepseek-ai/dsh-invariants'

const PACKAGE_NAME = '@deepseek-ai/dsh-client-ui-app-builder'

export const name = 'client-ui-app-builder-invariant'
export const inject = ['invariants']

// No runtime invariant: slot and Remote dependencies are enforced by Cordis injection.
const install: InvariantInstaller = () => {}

export const apply = (ctx: Context): Promise<() => void> =>
  Promise.resolve(ctx.invariants.register(PACKAGE_NAME, install))
