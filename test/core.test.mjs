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

function mount(options = {}) {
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
    const controller = createAnimator(svg, icon, options)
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

