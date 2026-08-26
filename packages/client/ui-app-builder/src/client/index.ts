/** App Builder browser workbench registration and durable Remote projection. */
import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type { AcceptAppSpecRequest, AppProjectSnapshot } from '@deepseek-ai/dsh-api-remotes/client'
import { AppBuilderWorkbench, type AppBuilderWorkbenchInjected } from './AppBuilderWorkbench.tsx'
import { AppProjectProjection } from './projection.ts'
import { en, zh, type AppBuilderKey } from './locales.ts'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    'appBuilder': AppBuilderKey
  }
}

export type { AppBuilderWorkbenchInjected, AppBuilderWorkbenchProps } from './AppBuilderWorkbench.tsx'
export type { AppProjectProjectionSnapshot } from './projection.ts'

const NS = 'appBuilder'
export const inject = ['slots', 'locale', 'remote', 'remote.appProjects']

export function apply(ctx: ClientContext): void {
  const projection = new AppProjectProjection(
    ctx.remote.appProjects,
    listener => ctx.remote.$on('app-project/changed', listener),
  )
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'ui-app-builder: dictionaries')
  ctx.effect(() => projection.start(), 'ui-app-builder: project projection')

  const injected: AppBuilderWorkbenchInjected = {
    hooks: { projects: projection },
    createProject: (title: string): Promise<AppProjectSnapshot> => projection.create(title),
    acceptSpec: (project: AppProjectSnapshot, request: AcceptAppSpecRequest): Promise<AppProjectSnapshot> =>
      projection.acceptSpec(project, request),
    refresh: (): Promise<void> => projection.refresh(),
  }

  ctx.slots.inject('conversation', () => ctx.slots.register({
    name: 'conversation',
    locale: NS,
    inject: (): AppBuilderWorkbenchInjected => injected,
  }, AppBuilderWorkbench))
}
