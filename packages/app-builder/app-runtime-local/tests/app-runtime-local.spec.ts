import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { AppRuntimeClaimId } from '@deepseek-ai/dsh-app-runtime'
import LocalSubprocessRuntime from '@deepseek-ai/dsh-subprocess-local'
import LocalAppRuntime, { AppRuntimeLocalError } from '../src/index.ts'

const roots: string[] = []

afterEach(async () => {
  await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true })))
})

async function runtimeHarness(previewStartPort = 4173) {
  const root = await mkdtemp(join(tmpdir(), 'dsh-app-runtime-'))
  roots.push(root)
  const ctx = new Context()
  await ctx.plugin(LocalSubprocessRuntime)
  await ctx.plugin(LocalAppRuntime, {
    processGraceMs: 200,
    previewStartPort,
    previewPortAttempts: 20,
    previewReadyTimeoutMs: 10_000,
  })
  return { ctx, root, runtime: ctx.appRuntime }
}

describe('LocalAppRuntime Git checkpoints', () => {
  it('claims an empty directory, records ordered changes, and restores tracked and untracked files', async () => {
    const { ctx, root, runtime } = await runtimeHarness()
    const claim = AppRuntimeClaimId('app-1')
    await expect(runtime.claimWorkspace(claim, root)).resolves.toBe(root)
    const baseline = await runtime.checkpoint(claim, root, 'Baseline')

    await mkdir(join(root, 'app'))
    await writeFile(join(root, 'app', 'page.tsx'), 'export default function Page() { return <main>First</main> }\n')
    const result = await runtime.checkpoint(claim, root, 'Generated', baseline.revision)
    expect(result.changes).toEqual([{ path: 'app/page.tsx', operation: 'added' }])

    await writeFile(join(root, 'untracked.txt'), 'temporary\n')
    await runtime.restore(claim, root, baseline.revision)
    await expect(readFile(join(root, 'app', 'page.tsx'), 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
    await expect(readFile(join(root, 'untracked.txt'), 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
    await expect(readFile(join(root, '.dsh-app-builder.json'), 'utf8')).resolves.toContain('app-1')
    await ctx.fiber.dispose()
  })

  it('rejects existing source and a claim owned by another project', async () => {
    const { ctx, root, runtime } = await runtimeHarness()
    await writeFile(join(root, 'README.md'), '# Existing\n')
    await expect(runtime.claimWorkspace(AppRuntimeClaimId('app-1'), root)).rejects.toMatchObject({
      code: 'APP_RUNTIME_WORKSPACE_NOT_EMPTY',
    } satisfies Partial<AppRuntimeLocalError>)
    await rm(join(root, 'README.md'))
    await runtime.claimWorkspace(AppRuntimeClaimId('app-1'), root)
    await expect(runtime.claimWorkspace(AppRuntimeClaimId('app-2'), root)).rejects.toMatchObject({
      code: 'APP_RUNTIME_WORKSPACE_CLAIMED',
    } satisfies Partial<AppRuntimeLocalError>)
    await ctx.fiber.dispose()
  })

  it('owns preview readiness and drains the complete development-server process', async () => {
    const { ctx, root, runtime } = await runtimeHarness(45_000 + Math.floor(Math.random() * 5_000))
    const claim = AppRuntimeClaimId('app-preview')
    await runtime.claimWorkspace(claim, root)
    await writeFile(join(root, 'package.json'), JSON.stringify({
      private: true,
      scripts: { dev: 'node server.mjs' },
    }, null, 2))
    await writeFile(join(root, 'server.mjs'), [
      "import { createServer } from 'node:http'",
      "const port = Number(process.argv[process.argv.indexOf('--port') + 1])",
      "const server = createServer((_request, response) => { response.end('preview-ready') })",
      "server.listen(port, '127.0.0.1')",
      "process.on('SIGTERM', () => { server.close(() => process.exit(0)) })",
      '',
    ].join('\n'))

    const preview = await runtime.startPreview(claim, root)
    expect(preview).toMatchObject({ status: 'ready' })
    await expect(fetch(preview.url!).then(response => response.text())).resolves.toBe('preview-ready')
    await runtime.stopPreview(claim)
    expect(runtime.getPreview(claim)).toMatchObject({ status: 'stopped' })
    await ctx.fiber.dispose()
  })
})
