import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'

const { props, react, svelte } = JSON.parse(readFileSync(0, 'utf8'))
const { window } = new JSDOM('<main></main>')
for (const key of ['window', 'document', 'Element', 'HTMLElement', 'SVGElement', 'Node', 'Text', 'Comment', 'customElements']) {
    globalThis[key] = window[key]
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let listeners = 0
let plays = 0
window.matchMedia = () => ({
    addEventListener() { listeners++ },
    removeEventListener() { listeners-- },
})
window.SVGElement.prototype.animate = () => {
    plays++
    return { finished: Promise.resolve() }
}

const { createElement, createRef, act } = await import('react')
const { hydrateRoot } = await import('react-dom/client')
const { Animator } = await import('@xlsft/animator/react')
const { createClassComponent } = await import('svelte/legacy')
const { flushSync } = await import('svelte')
const { Animator: SvelteAnimator } = await import('@xlsft/animator/svelte')
const target = document.querySelector('main')

async function mountReact() {
    const ref = createRef()
    let root
    const view = data => createElement(Animator, { ...data, ref })
    await act(() => { root = hydrateRoot(target, view(props)) })
    return {
        play: () => ref.current.play(),
        update: data => act(() => root.render(view({ ...props, ...data }))),
        destroy: () => act(() => root.unmount()),
    }
}

function mountSvelte() {
    const instance = createClassComponent({ component: SvelteAnimator, target, props, hydrate: true })
    flushSync()
    return {
        play: () => instance.play(),
        update: data => flushSync(() => instance.$set(data)),
        destroy: () => instance.$destroy(),
    }
}

for (const [markup, mount] of [[react, mountReact], [svelte, mountSvelte]]) {
    target.innerHTML = markup
    const path = target.querySelector('path')
    const component = await mount()
    assert.equal(target.querySelector('path'), path)
    assert.equal(listeners, 1)
    plays = 0
    await component.play()
    assert.equal(plays, 1)
    await component.update({ state: undefined, size: 16 })
    assert.equal(path.getAttribute('d'), 'M4 5V19')
    assert.equal(target.querySelector('svg').getAttribute('width'), '16')
    await component.update({ icon: { origin: '0 0', layers: [{ d: 'M1 2V3' }, { d: 'M2 2V4' }] } })
    assert.equal(target.querySelectorAll('path').length, 2)
    assert.equal(listeners, 1)
    await component.destroy()
    assert.equal(listeners, 0)
    assert.equal(target.querySelector('svg'), null)
}
window.close()
