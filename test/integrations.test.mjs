import sharp from 'sharp'
import { strict as assert } from 'node:assert'
import test from 'node:test'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { Animator, createCatalog } from '@xlsft/animator/vue'
import { catalog } from '@xlsft/animator/nuxt'
import { render } from '@xlsft/animator/preview'

const line = {
    origin: '12px 12px',
    default: 'left',
    states: { left: {}, right: { end: true } },
    transition: { duration: 180, easing: 'linear' },
    layers: [{ d: 'M4 5V19', endD: 'M20 5V19' }],
}

test('SSR and the named catalog render the requested state without browser globals', async () => {
    const svg = await renderToString(h(Animator, { icon: line, state: 'right', size: 32 }))
    assert.match(svg, /d="M20 5V19"/)
    assert.match(svg, /width="32"/)
    const Named = createCatalog({ line })
    assert.equal(await renderToString(h(Named, { name: 'line', state: 'right', size: 32 })), svg)
})

test('Nuxt emits the resolved catalog and optional GIF previews render offline', async t => {
    const dir = await mkdtemp(join(tmpdir(), 'animator-'))
    t.after(() => rm(dir, { recursive: true, force: true }))
    await writeFile(join(dir, 'line.json'), JSON.stringify(line))
    const code = await catalog(dir, {})
    assert.match(code, /"line": /)
    assert.match(code, /createCatalog/)
    const gif = join(dir, 'line.gif')
    await render('line', line, gif)
    const image = await readFile(gif)
    assert.equal(image.subarray(0, 6).toString(), 'GIF89a')
    assert.ok(image.includes(Buffer.from('NETSCAPE2.0')))
    const { data, info } = await sharp(image).removeAlpha().raw().toBuffer({ resolveWithObject: true })
    const rgb = (x, y) => {
        const index = (y * info.width + x) * 3
        return [...data.subarray(index, index + 3)]
    }
    assert.deepEqual(rgb(0, 0), [0, 0, 0])
    assert.ok(rgb(0, 240).every((v, i) => Math.abs(v - [43, 127, 255][i]) <= 2))
    assert.ok(Array.from({ length: 150 }, (_, x) => rgb(x + 20, 230)[0]).some(red => red > 210))
})

