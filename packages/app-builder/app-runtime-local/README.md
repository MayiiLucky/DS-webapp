# @deepseek-ai/dsh-app-runtime-local

English | [中文](README.zh.md)

Local Git and subprocess Provider for `ctx.appRuntime`. It accepts only an empty directory or a directory carrying the same project's `.dsh-app-builder.json` marker. It never adopts existing source or a directory claimed by another project. A newly claimed directory receives a private Git repository; dependency output, build output, coverage, and environment files are excluded from checkpoints.

Each checkpoint stages the complete workspace and creates an immutable Git commit with a local service identity. Restore verifies that the requested commit exists, stops preview, runs an exact hard reset, removes untracked and ignored files, and revalidates the project marker. The destructive cleanup is confined to the canonical claimed repository root.

Preview launches the generated package's `dev` script through the managed subprocess service on the first available configured localhost port. It resolves after an HTTP response below 500, retains bounded stdout and stderr for failures, replaces any prior preview, and drains the complete process tree on stop or Provider disposal. Windows `.cmd` and `.bat` package-manager shims run through the resolved `ComSpec`; other executables remain direct argv processes.

## Configuration

`gitCommand` and `packageManagerCommand` select execution-world commands. `previewStartPort`, `previewPortAttempts`, and `previewReadyTimeoutMs` bound readiness. `processGraceMs` bounds graceful process termination, and `commandOutputMaxBytes` bounds retained diagnostics per stream.

## Model Experience

None, as this Provider receives workspace operations after the Harness turn and contributes no model context.

#### KV Cache effect

None; checkpoint and preview state do not alter a model request.

## Known Limitations and Deferred Work

- V0.1 intentionally refuses existing repositories; importing or upgrading user-owned source requires a separate reviewed ownership flow.
- Git is the only checkpoint backend, and `pnpm run dev` is the only preview command form.
- Preview readiness checks HTTP availability, not application acceptance scenarios.
