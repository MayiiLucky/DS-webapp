import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import * as yaml from 'js-yaml'
import { entryListSchema } from '@deepseek-ai/cordis-plugin-include'

describe('dsh-app-builder bundle', () => {
  it('declares the narrow optional App Builder overlay', () => {
    const root = fileURLToPath(new URL('..', import.meta.url))
    const manifest = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')) as {
      dsh?: { bundle?: { patch?: string } }
    }
    expect(manifest.dsh?.bundle?.patch).toBe('./cordis.patch.yml')
    const parsed = yaml.load(
      readFileSync(resolve(root, manifest.dsh!.bundle!.patch!), 'utf8'),
      { schema: entryListSchema },
    )
    expect(parsed).toEqual([
      { id: 'ui-conversation', name: '@deepseek-ai/dsh-client-ui-conversation', disabled: true },
      { insert: [
        { id: 'app-runtime-local', name: '@deepseek-ai/dsh-app-runtime-local' },
        { id: 'app-project', name: '@deepseek-ai/dsh-app-project' },
        { id: 'ui-app-builder', name: '@deepseek-ai/dsh-client-ui-app-builder' },
      ] },
    ])
  })
})
