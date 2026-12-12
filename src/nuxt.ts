import { addComponent, addTemplate, defineNuxtModule, updateTemplates } from '@nuxt/kit'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, readdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { resolveIcon } from './index.js'
import type { Collections, Definition } from './index.js'

export interface ModuleOptions {
    /** Directory relative to Nuxt srcDir. */
    dir?: string
    /** Installed @iconify-json collection names. */
    collections?: string[]
    /** Generate local GIF links in the build directory. Requires sharp. */
    previews?: boolean
}

export async function catalog(dir: string, collections: Collections, output?: string): Promise<string> {
    const entries: string[] = []
    if (output) await mkdir(output, { recursive: true })
    for (const file of (await readdir(dir)).sort()) {
        if (!file.endsWith('.json')) continue
        const name = file.slice(0, -5)
        if (!/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(name)) throw new Error('Invalid icon name: ' + file)
        let icon: Definition
        try {
            icon = resolveIcon(JSON.parse(await readFile(join(dir, file), 'utf8')), collections)
        } catch (cause) {
            throw new Error('Invalid icon: ' + file, { cause })
        }
        const json = JSON.stringify(icon)
        if (output && (icon.states || icon.motion || icon.layers.some(l => l.motion))) {
            const hash = createHash('sha256').update('preview-v3:').update(json).digest('hex').slice(0, 16)
            const dest = join(output, name + '-' + hash + '.gif')
            if (!existsSync(dest)) await (await import('./preview.js')).render(name, icon, dest)
            entries.push('/** [Open GIF](' + pathToFileURL(dest).href + ') */')
        }
        entries.push(JSON.stringify(name) + ': ' + json + ',')
    }
    return [
        "import { createCatalog } from '@xlsft/animator/vue'",
        'export default createCatalog({',
        ...entries, '})', '',
    ].join('\n')
}

export default defineNuxtModule<ModuleOptions>({
    meta: { name: '@xlsft/animator', configKey: 'animator' },
    defaults: { dir: 'assets/icons', collections: [], previews: false },
    setup(options, nuxt) {
        const root = nuxt.options.srcDir
        const dir = resolve(root, options.dir ?? 'assets/icons')
        const require = createRequire(join(nuxt.options.rootDir, 'package.json'))
        const collections: Collections = Object.create(null)
        for (const prefix of options.collections ?? []) {
            if (!/^[a-z0-9-]+$/.test(prefix)) throw new Error('Invalid collection: ' + prefix)
            collections[prefix] = require('@iconify-json/' + prefix + '/icons.json')
        }
        const output = options.previews ? join(nuxt.options.buildDir, 'animator/previews') : undefined
        const template = addTemplate({
            filename: 'animator/component.ts',
            write: true,
            getContents: () => catalog(dir, collections, output),
        })
        addComponent({ name: 'AnimatedIcon', filePath: template.dst })
        if (nuxt.options.dev) {
            nuxt.options.watch.push(dir)
            nuxt.hook('builder:watch', async (_, file) => {
                if (file.endsWith('.json') && dirname(resolve(root, file)) === dir) {
                    await updateTemplates({ filter: item => item.dst === template.dst })
                }
            })
        }
    },
})

