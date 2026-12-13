import { strict as assert } from 'node:assert'
import test from 'node:test'
import { JSDOM } from 'jsdom'
import { createAnimator, resolveIcon } from '@xlsft/animator'

const motion = {
    duration: 250, delay: 0, easing: 'linear',
    frames: [{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }],
}
const icon = {
    origin: '12px 12px',
    default: 'idle',
    active: 'done',
    states: { idle: {}, running: { loop: true }, done: { end: true }, failed: {} },
    transition: { duration: 150, easing: 'settle' },
    layers: [
        { d: 'M2 12H20', endD: 'M2 10H20', motion, cycles: { running: motion } },
        { d: 'M4 12V18', show: ['failed'] },
    ],
}

function mount(options = {}, definition = icon) {
    const { window } = new JSDOM('<svg></svg>')
    const svg = window.document.querySelector('svg')
    const animations = new Set()
    const media = new window.EventTarget()
    window.matchMedia = () => media
    window.SVGElement.prototype.getAnimations = () => [...animations]
    window.SVGElement.prototype.animate = function(frames, timing) {
        const { promise, resolve } = Promise.withResolvers()
        const animation = {
            frames, timing, finished: promise,
            effect: { target: this, getComputedTiming: () => ({ endTime: timing.iterations * timing.duration }) },
            cancel() { animations.delete(animation); resolve() },
            updatePlaybackRate(rate) { this.playbackRate = rate },
        }
        animations.add(animation)
        return animation
    }
    const controller = createAnimator(svg, definition, options)
    return { controller, svg, animations, media, window }
}

test('resolve local Iconify paths and reject invalid references', () => {
    const input = { source: 'local:line', origin: '12px 12px', layers: [{ path: 1 }] }
    const data = { local: { icons: { line: { body: '<path d="M1 1V2"/><path d="M2 2V3"/>' } } } }
    assert.deepEqual(resolveIcon(input, data).layers, [{ d: 'M2 2V3' }])
    assert.throws(() => resolveIcon(input), /Unknown source/)
    assert.throws(() => resolveIcon({ ...input, layers: [{ path: 2 }] }, data), /Invalid path/)
    assert.throws(() => resolveIcon({ ...icon, default: 'missing' }), /Unknown default/)
})

test('play holds the current pose and only the latest state survives', async () => {
    const { svg, animations, controller } = mount()
    const playing = controller.play()
    controller.update({ state: 'failed' })
    controller.update({ state: 'done' })
    assert.equal(svg.querySelector('path').getAttribute('d'), 'M2 12H20')
    assert.equal(animations.size, 1)
    for (const animation of animations) animation.cancel()
    await playing
    await Promise.resolve()
    assert.equal(svg.querySelector('path').getAttribute('d'), 'M2 10H20')
    assert.equal(svg.querySelectorAll('path')[1].style.opacity, '0')
    controller.destroy()
    assert.equal(svg.children.length, 0)
})

test('destroy preserves renderer-owned paths until the leave transition ends', () => {
    const { window } = new JSDOM('<svg><g><path/><path/></g></svg>')
    const svg = window.document.querySelector('svg')
    const group = svg.firstElementChild
    const path = group.firstElementChild
    const controller = createAnimator(svg, icon, { state: 'done' })
    controller.destroy()
    assert.equal(svg.firstElementChild, group)
    assert.equal(group.firstElementChild, path)
    assert.equal(path.getAttribute('d'), 'M2 10H20')
})

test('loop delay and speed are independent, reduced motion stops playback', () => {
    const { media, window, animations, controller, svg } = mount({ loop: true, delay: 100, speed: 2 })
    assert.equal([...animations][0].timing.duration, 225)
    media.matches = true
    media.dispatchEvent(new window.Event('change'))
    controller.update({ active: true })
    assert.equal(animations.size, 0)
    assert.equal(svg.querySelector('path').getAttribute('d'), 'M2 10H20')
    assert.equal(svg.querySelector('path').style.transitionProperty, 'none')
    controller.destroy()
})

test('a named cycle changes speed in place and is cancelled on unmount', () => {
    const { animations, controller } = mount({ state: 'running', active: true })
    const cycle = [...animations][0]
    controller.update({ speed: 0.5 })
    assert.equal(cycle.playbackRate, 0.5)
    assert.equal([...animations][0], cycle)
    controller.destroy()
    assert.equal(animations.size, 0)
})

test('a delayed change can be superseded or cancelled by unmount', () => {
    const { controller, window, svg } = mount({ delay: 50 })
    const pending = new Map()
    let sequence = 0
    window.setTimeout = (fn, delay) => {
        assert.equal(delay, 50)
        pending.set(++sequence, fn)
        return sequence
    }
    window.clearTimeout = id => pending.delete(id)
    controller.update({ state: 'failed' })
    controller.update({ state: 'done' })
    assert.equal(pending.size, 1)
    assert.equal(svg.querySelector('path').getAttribute('d'), 'M2 12H20')
    for (const commit of pending.values()) commit()
    assert.equal(svg.querySelector('path').getAttribute('d'), 'M2 10H20')
    controller.update({ state: 'idle' })
    controller.destroy()
    assert.equal(pending.size, 0)
})

test('destroy invalidates a queued state even when play resolves afterwards', async () => {
    const { controller, svg, animations } = mount()
    const path = svg.querySelector('path')
    const playing = controller.play()
    controller.update({ state: 'done' })
    controller.destroy()
    await playing
    await controller.play()
    controller.update({ active: true })
    assert.equal(path.getAttribute('d'), 'M2 12H20')
    assert.equal(animations.size, 0)
})

test('optional cycles respect loop and retain the selected pose when stopped', () => {
    const definition = { ...icon, states: { ...icon.states, running: { loop: 'optional' } } }
    const { controller, animations } = mount({ state: 'running' }, definition)
    assert.equal(animations.size, 0)
    controller.update({ loop: true })
    assert.equal([...animations][0].id, 'cycle')
    controller.update({ loop: false })
    assert.equal(animations.size, 0)
    controller.destroy()
})

test('state tracks resolve settle using the same CSS override as an action', () => {
    const layer = { ...icon.layers[0], cycles: { running: { ...motion, easing: 'settle' } } }
    const { controller, animations, svg } = mount({}, { ...icon, layers: [layer] })
    svg.querySelector('path').style.setProperty('--ease-settle', 'ease-out')
    controller.update({ state: 'running' })
    assert.equal([...animations][0].timing.easing, 'ease-out')
    controller.destroy()
})

test('without Web Animations the last pose is visible and has no transition', async () => {
    const { window } = new JSDOM('<svg width="16" height="16"></svg>')
    const svg = window.document.querySelector('svg')
    const controller = createAnimator(svg, icon, { delay: 200, loop: true })
    controller.update({ state: 'done' })
    await controller.play()
    assert.equal(svg.querySelector('path').getAttribute('d'), 'M2 10H20')
    assert.equal(svg.querySelector('path').style.transitionProperty, 'none')
    assert.equal(svg.getAttribute('width'), '16')
    controller.destroy()
})

test('play selects the current action, skips hidden layers and falls back to motion', async () => {
    const back = { ...motion, duration: 450 }
    const { controller, animations, svg } = mount({ active: true }, {
        ...icon,
        layers: [
            { d: 'M1 1h3', motion, actions: { done: back } },
            { d: 'M2 2h3', show: ['failed'], motion },
        ],
    })
    const play = controller.play()
    assert.equal(animations.size, 1)
    const [action] = animations
    assert.equal(action.timing.duration, 450)
    assert.equal(action.effect.target, svg.querySelector('path'))
    controller.update({ state: 'failed' })
    controller.update({ state: 'idle' })
    action.cancel()
    await play
    const fallback = controller.play()
    assert.equal(animations.size, 1)
    assert.equal([...animations][0].timing.duration, 250)
    controller.destroy()
    await fallback
})

test('an action on a looping state preserves the underlying cycle', async () => {
    const { controller, animations } = mount({ state: 'running' }, {
        ...icon, actions: { running: motion },
    })
    const [cycle] = animations
    const playing = controller.play()
    await controller.play()
    assert.equal(animations.size, 2)
    const action = [...animations].find(a => a.id === 'action')
    assert.equal(action.timing.iterations, 1)
    action.cancel()
    await playing
    assert.deepEqual([...animations], [cycle])
    controller.destroy()
})

test('unknown gesture keys are rejected on groups and layers', () => {
    assert.throws(() => resolveIcon({ ...icon, actions: { typo: motion } }), /Unknown action state/)
    assert.throws(() => resolveIcon({ ...icon, layers: [{ d: 'M1 1', actions: { typo: motion } }] }), /Unknown action state/)
})
