import { strict as assert } from 'node:assert'
import { after, before, test } from 'node:test'
import { build } from 'esbuild'
import { chromium } from 'playwright-core'
import { createElement } from 'react'
import { renderToString as react } from 'react-dom/server'
import { render as svelte } from 'svelte/server'
import { h } from 'vue'
import { renderToString as vue } from 'vue/server-renderer'
import { Animator as ReactIcon } from '@xlsft/animator/react'
import { Animator as SvelteIcon } from '@xlsft/animator/svelte'
import { Animator as VueIcon } from '@xlsft/animator/vue'

const track = {
    duration: 360, delay: 0, easing: 'linear',
    frames: [{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }],
}
const props = {
    state: 'done', size: 32,
    icon: {
        origin: '12px 12px', default: 'idle', active: 'done',
        transition: { duration: 100, easing: 'settle' },
        states: { idle: {}, done: { end: true }, failed: {}, pending: { loop: true } },
        layers: [
            { d: 'M4 5V19', endD: 'M20 5V19', origin: '12px 12px', motion: track,
              actions: { done: { ...track, duration: 540 }, pending: track },
              cycles: { pending: { ...track, easing: 'settle' } } },
            { d: 'M4 5L20 19', show: ['failed'] },
        ],
    },
}
const render = {
    react: () => react(createElement(ReactIcon, props)),
    vue: () => vue(h(VueIcon, props)),
    svelte: () => svelte(SvelteIcon, { props }).body,
}
let browser
let bundle
before(async () => {
    const result = await build({
        entryPoints: ['test/browser/client.mjs'], bundle: true, write: false,
        define: { __VUE_OPTIONS_API__: 'true', __VUE_PROD_DEVTOOLS__: 'false', __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'true' },
    })
    bundle = result.outputFiles[0].text
    browser = await chromium.launch({ channel: 'chrome' })
})
after(async () => browser?.close())

for (const [framework, ssr] of Object.entries(render)) {
    test(framework + ' hydrates, queues playback and respects motion preferences', async t => {
        const page = await browser.newPage()
        page.setDefaultTimeout(5000)
        t.after(() => page.close())
        const errors = []
        page.on('pageerror', err => errors.push(err.message))
        page.on('console', message => {
            if (['error', 'warning'].includes(message.type())) errors.push(message.text())
        })
        await page.setContent('<main>' + await ssr() + '</main>')
        await page.evaluate(data => {
            Object.assign(window, data)
            window.path = document.querySelector('path')
            window.group = path.parentNode
            window.tracks = () => group.getAnimations({ subtree: true })
        }, { framework, initial: props })
        const d = () => page.evaluate(() => path.getAttribute('d'))
        const update = data => page.evaluate(data => player.update(data), data)
        assert.equal(await d(), 'M20 5V19')
        await page.addScriptTag({ content: bundle })
        await page.waitForFunction(() => !!window.player && group.style.transformOrigin !== '')
        await update({ size: 28 })
        await page.waitForFunction(() => document.querySelector('svg').getAttribute('width') === '28')
        assert.ok(await page.evaluate(() => path === document.querySelector('path')))

        // Hold a real Web Animation in flight while two distinct renders request new states.
        await page.evaluate(() => {
            window.playing = player.play()
            window.action = tracks().find(a => a.id === 'action')
            action.pause()
            action.currentTime = 120
        })
        assert.equal(await page.evaluate(() => action.effect.getTiming().duration), 540)
        await update({ state: 'failed', size: 22 })
        await page.waitForFunction(() => document.querySelector('svg').getAttribute('width') === '22')
        await update({ state: 'idle', size: 24 })
        await page.waitForFunction(() => document.querySelector('svg').getAttribute('width') === '24')
        assert.equal(await d(), 'M20 5V19')
        await page.evaluate(() => { action.finish(); return playing })
        await page.waitForFunction(() => path.getAttribute('d') === 'M4 5V19')
        assert.equal(await page.evaluate(() => path.nextElementSibling.style.opacity), '0')

        await update({ state: 'pending' })
        await page.waitForFunction(() => tracks().some(a => a.id === 'cycle'))
        await page.evaluate(() => { window.spin = tracks().find(a => a.id === 'cycle') })
        await page.evaluate(() => player.play())
        assert.ok(await page.evaluate(() => tracks().includes(spin) && spin.playState === 'running'))
        await update({ speed: 2 })
        await page.waitForFunction(() => spin.playbackRate === 2 && spin.currentTime > 0)
        assert.ok(await page.evaluate(() => tracks().includes(spin)))
        await page.emulateMedia({ reducedMotion: 'reduce' })
        await page.waitForFunction(() => !tracks().length)
        await update({ state: 'done' })
        await page.waitForFunction(() => path.getAttribute('d') === 'M20 5V19')
        await page.evaluate(() => player.play())
        assert.equal(await page.evaluate(() => tracks().length), 0)
        await update({ state: 'pending' })
        await page.waitForFunction(() => path.getAttribute('d') === 'M4 5V19')
        await page.emulateMedia({ reducedMotion: 'no-preference' })
        await page.waitForFunction(() => tracks().some(a => a.id === 'cycle'))
        await page.evaluate(() => {
            window.loop = tracks().find(a => a.id === 'cycle')
            player.destroy()
        })
        await page.waitForFunction(() => !document.querySelector('svg'))
        assert.equal(await page.evaluate(() => loop.playState), 'idle')
        assert.deepEqual(errors, [])
    })
}
