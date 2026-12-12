import { strict as assert } from 'node:assert'
import test from 'node:test'
import { sampleIcon } from '../dist/frame.js'

const d = 'M0 0C14 5.1 10-2 4 3.459'
const endD = 'M0 0C15 8.1 9 .9 4 3.459'
const motion = {
    duration: 100, delay: 0, easing: 'linear',
    frames: [d, endD].map(value => ({ transform: 'none', d: 'path("' + value + '")' })),
}
const icon = {
    origin: '12px 12px', default: 'start', states: { start: {}, end: { end: true } },
    transition: { duration: 100, easing: 'linear' }, layers: [{ d, endD, motion }],
}

for (const gesture of [true, false]) {
    test((gesture ? 'gesture' : 'state') + ' preserves compact SVG coordinates across a sign change', () => {
        for (const ms of [5, 70, 90, 99]) {
            const { paths } = sampleIcon(icon, ms, 'start', 'end', gesture)
            const cubic = paths.match(/d="M0 0C([^"]+)"/)[1].split(' ').map(Number)
            assert.equal(cubic.length, 6)
            assert.ok(Math.abs(cubic[2] - (10 - ms / 100)) < 1e-8)
            assert.ok(Math.abs(cubic[3] - (-2 + ms / 100 * 2.9)) < 1e-8)
        }
    })
}

test('compressed decimals and exponents keep their boundaries in path data', () => {
    const layers = [{ d: 'M.5.5L2e-2-3', endD: 'M1 1L.08 5' }]
    const { paths } = sampleIcon({ ...icon, layers }, 50, 'start', 'end', false)
    assert.match(paths, /d="M0\.75 0\.75L0\.05 1"/)
})

test('the offline sampler uses the gesture for the selected pose', () => {
    const layer = { d, endD, motion, actions: { end: { ...motion, frames: [...motion.frames].reverse() } } }
    const data = { ...icon, layers: [layer] }
    assert.match(sampleIcon(data, 0, 'end', 'end', true).paths, /C15 8.1 9 0.9 4 3.459/)
    assert.match(sampleIcon(data, 0, 'start', 'start', true).paths, /C14 5.1 10 -2 4 3.459/)
})
