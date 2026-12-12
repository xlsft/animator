import { copyFile, readFile, writeFile } from 'node:fs/promises'
import { compile } from 'svelte/compiler'

const filename = 'src/Animator.svelte'
const source = await readFile(filename, 'utf8')
await copyFile(filename, 'dist/Animator.svelte')
await copyFile('src/svelte.d.ts', 'dist/svelte.d.ts')
await writeFile('dist/svelte.js', "export { default as Animator } from './Animator.svelte'\n")
for (const generate of ['client', 'server']) {
    const { js, warnings } = compile(source, { filename, generate })
    if (warnings.length) throw new Error(warnings.map(item => item.message).join('\n'))
    await writeFile(`dist/svelte.${generate}.js`, js.code + '\nexport { Animator }\n')
}
