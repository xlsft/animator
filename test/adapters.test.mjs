import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import test from 'node:test'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { render } from 'svelte/server'
import { Animator, createCatalog } from '@xlsft/animator/react'
import { Animator as SvelteAnimator } from '@xlsft/animator/svelte'

const icon = {
    origin: '12px 12px',
    default: 'left',
    active: 'right',
    states: { left: {}, right: { end: true } },
    transition: { duration: 180, easing: 'linear' },
    layers: [{ d: 'M4 5V19', endD: 'M20 5V19', draw: 14 }],
    motion: { delay: 0, duration: 100, easing: 'linear', frames: [{ transform: 'none' }, { transform: 'none' }] },
}
const props = { icon, state: 'right', size: 32 }

test('React and Svelte hydrate the server pose and release the controller on unmount', () => {
    const react = renderToString(createElement(Animator, props))
    const svelte = render(SvelteAnimator, { props }).body
    const Named = createCatalog({ line: icon })
    assert.equal(renderToString(createElement(Named, { name: 'line', active: true, size: 32 })), react)
    for (const svg of [react, svelte]) {
        assert.match(svg, /d="M20 5V19"/)
        assert.match(svg, /stroke-dashoffset="0"/)
        assert.match(svg, /width="32"/)
    }
    // Resolve both Svelte and the package with their browser exports in a fresh runtime.
    execFileSync(process.execPath, ['--conditions=browser', 'test/hydrate.mjs'], {
        input: JSON.stringify({ props, react, svelte }),
    })
})
