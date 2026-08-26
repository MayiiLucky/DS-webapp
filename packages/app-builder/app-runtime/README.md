# @deepseek-ai/dsh-app-runtime

English | [中文](README.zh.md)

Service Definition for generated application workspaces (`ctx.appRuntime`). Providers claim a project directory, create immutable source checkpoints, restore an exact recorded revision, and own one development preview process per project. [`dsh-app-project`](../app-project/README.md) is the current consumer; [`dsh-app-runtime-local`](../app-runtime-local/README.md) is the local Provider.

`claimWorkspace` returns the canonical root after a Provider has either established or verified exclusive project ownership. `checkpoint` persists all source changes and returns the Provider revision plus changes relative to an optional prior revision. `restore` must stop the preview and make tracked and untracked workspace content equal the requested revision before it resolves. `startPreview` replaces an earlier process and resolves only after HTTP readiness; `stopPreview` is idempotent and drains the managed process tree.

Providers publish every preview transition through `app-runtime/preview-changed`. The event value must equal `getPreview(claimId)` at notification time. A ready preview has a URL, and a failed preview has an owner-facing detail.

## Model Experience

None, as the Service Definition registers no prompt, tool, or Session event.

#### KV Cache effect

None; App Runtime operations do not assemble model requests.

## Known Limitations and Deferred Work

- The current API models one source workspace and one development preview per project; remote sandboxes may implement the same execution-world semantics later.
- Deployment, cloud resources, database migrations, and release health belong to separate capabilities.
