import { gestureFor } from './gesture.js'
import type { Definition } from './types.js'

/** Schedule the visible gesture immediately before each pose, including shared gestures. */
export function timeline(icon: Definition) {
    const names = icon.states
        ? [icon.default, ...Object.keys(icon.states).filter(key => key !== icon.default)]
        : ['']
    let stop = 0
    return names.flatMap((key, i) => {
        const pose = icon.states?.[key]
        const duration = Math.max(0, ...[icon, ...icon.layers].map(part => {
            const track = gestureFor(part, key, pose?.end, !!pose?.loop)
            return track ? track.delay + track.duration : 0
        }))
        const period = pose?.loop ? Math.max(0, ...icon.layers.map(layer =>
            layer.cycles?.[key]?.duration ?? (layer.motion ? layer.motion.delay + layer.motion.duration : 0))) : 0
        const lead = Math.max(0, ...icon.layers.map(layer => layer.cycles?.[key]?.delay ?? 0))
        const from = names[i - 1] ?? key
        const arrival = stop
        const segments = []
        if (duration) {
            const wait = i ? (icon.transition?.duration ?? 0) + 120 : 240
            stop += wait + duration + 160
            if (!icon.states) stop = Math.max(2400, stop + 80)
            segments.push({ key, from, period, arrival, play: true, start: arrival, stop, wait, duration,
                label: key ? key + ' / play' : 'play' })
        }
        if (icon.states) {
            const start = stop
            stop += period ? lead + 3 * period : 800
            segments.push({ key, from: duration ? key : from, period, arrival, play: false,
                start, stop, wait: 0, duration: stop - start, label: key })
        } else if (!duration) throw new Error('Preview requires a motion track or named states')
        return segments
    })
}
