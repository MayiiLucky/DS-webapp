# @deepseek-ai/dsh-app-builder

English | [中文](README.zh.md)

Optional App Builder overlay for a composed Web profile. Its [`cordis.patch.yml`](cordis.patch.yml) adds the local [`dsh-app-runtime-local`](../../app-builder/app-runtime-local/README.md) Provider and durable [`dsh-app-project`](../../app-builder/app-project/README.md) Host service, then replaces the `ui-conversation` row with [`dsh-client-ui-app-builder`](../../client/ui-app-builder/README.md). It assumes the base and Web bundle layers have already supplied subprocess, storage-domain, Agent, API Remotes, Workspace, layout, locale, and renderer infrastructure.

The overlay is deliberately separate from [`dsh-web-app`](../web-app/README.md): the standard `web` profile remains the general conversation product, while a profile that stacks this bundle becomes the App Builder workbench. Removing the layer removes both the project service and its presentation without patching the agent loop.

## Model Experience

Indirectly, through the Host and browser plugins selected by this overlay, which own any model-facing behavior.

#### KV Cache effect

None; the overlay adds no prompt section or tool schema.

## Known Limitations and Deferred Work

- **Web layer prerequisite.** This is an overlay, not a standalone surface bundle.
- **Local execution only.** Cloud planning, deployment, and incident Providers are intentionally absent.
- **Not yet a built-in profile template.** Development launches apply the patch explicitly; a dedicated packaged desktop profile follows the Electron shell.
