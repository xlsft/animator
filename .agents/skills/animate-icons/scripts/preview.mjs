import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { basename, resolve } from 'node:path'
import { paths, resolveIcon } from '@xlsft/animator'
import { render } from '@xlsft/animator/preview'

const [input, output] = process.argv.slice(2)
assert(input && output?.endsWith('.gif'), 'Expected an icon.json and an output.gif')
const name = basename(input, '.json')
assert(/^[a-z][a-z0-9-]*$/.test(name), 'Use kebab-case filenames')
const data = JSON.parse(await readFile(input, 'utf8'))
const collections = Object.create(null)
if (data.source) {
    const [prefix] = data.source.split(':')
    assert(/^[a-z0-9-]+$/.test(prefix))
    collections[prefix] = createRequire(resolve(input))('@iconify-json/' + prefix + '/icons.json')
}
const icon = resolveIcon(data, collections)
function checkTrack(track) {
    assert(track.duration > 0 && track.delay >= 0 && track.easing && track.frames.length >= 2)
    let previous = -1
    for (const frame of track.frames) {
        assert.equal(typeof frame.transform, 'string')
        if (frame.offset === undefined) continue
        assert(frame.offset >= 0 && frame.offset <= 1 && frame.offset > previous, 'Invalid offset')
        previous = frame.offset
    }
}
for (const part of [icon, ...icon.layers]) {
    for (const track of Object.values(part.actions ?? {})) checkTrack(track)
}
if (icon.motion) checkTrack(icon.motion)
for (const track of Object.values(icon.impact ?? {})) checkTrack(track)
for (const layer of icon.layers) {
    if (layer.motion) checkTrack(layer.motion)
    if (layer.endD) assert.deepEqual(layer.d.match(/[a-z]/gi), layer.endD.match(/[a-z]/gi))
    for (const key of [...layer.show ?? [], ...Object.keys(layer.turn ?? {})]) {
        assert(Object.hasOwn(icon.states ?? {}, key), 'Undefined state ' + key)
    }
    for (const [key, track] of Object.entries(layer.cycles ?? {})) {
        assert(icon.states?.[key]?.loop, 'Missing loop on ' + key)
        checkTrack(track)
    }
}
for (const [state, pose] of Object.entries(icon.states ?? {})) {
    assert(icon.transition?.duration > 0 && icon.transition.easing)
    if (pose.loop) assert(icon.layers.some(layer => layer.cycles?.[state] || layer.motion), 'Missing cycle for ' + state)
    assert.equal(paths(icon, { state }).length, icon.layers.length)
}
await render(name, icon, output)
console.log(output, Object.keys(icon.states ?? {}))
