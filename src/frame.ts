import { gestureFor } from './gesture.js'
import type { Frame, Definition, Track } from './types.js'

export function escapeXml(value: string) {
    return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
}

const NUMBER = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g

const methods = {
    cubic(a: number, b: number, t: number): number {
        return 3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t ** 2 * b + t ** 3
    },

    /** Invert the time axis of the CSS timing function before sampling distance. */
    ease(x: number, easing: string): number {
        if (x <= 0 || x >= 1 || easing === 'linear') return Math.max(0, Math.min(1, x))
        // CSS linear() distributes unitless samples evenly across the duration.
        if (easing.startsWith('linear(')) {
            const samples = easing.slice(7, -1).split(',').map(Number)
            const position = x * (samples.length - 1)
            const index = Math.floor(position)
            const start = samples[index]
            const end = samples[index + 1]
            if (start === undefined || end === undefined || !Number.isFinite(start + end)) throw new Error(`Invalid easing ${easing}`)
            return start + (end - start) * (position - index)
        }
        const [a, b, c, d] = easing.includes('settle') ? [0.48, 0.04, 0.12, 1.22] : [0.42, 0, 0.58, 1]
        let lo = 0
        let hi = 1
        for (let i = 0; i < 18; i++) {
            const t = (lo + hi) / 2
            if (methods.cubic(a, c, t) < x) lo = t
            else hi = t
        }
        return methods.cubic(b, d, (lo + hi) / 2)
    },

    mix(start: string, end: string, p: number): string {
        const values = end.match(NUMBER) ?? []
        let i = 0
        let previousEnd = -1
        return start.replace(NUMBER, (value, offset: number) => {
            // SVG allows adjacent numbers such as 10-2. Interpolation can erase the sign.
            const separator = offset === previousEnd ? ' ' : ''
            previousEnd = offset + value.length
            return separator + String(+value + (Number(values[i++]) - +value) * p)
        })
    },

    sample(track: Track | undefined, ms: number): Frame {
        if (!track || ms < track.delay || ms >= track.delay + track.duration) return { transform: '' }
        const t = (ms - track.delay) / track.duration
        const frames = track.frames
        const at = (i: number) => frames[i]?.offset ?? i / (frames.length - 1)
        let i = 0
        while (i < frames.length - 2 && at(i + 1) < t) i++
        const p = methods.ease((t - at(i)) / (at(i + 1) - at(i)), track.easing)
        const a = frames[i]
        const b = frames[i + 1]
        if (!a || !b) throw new Error('Expected two icon keyframes')
        return {
            transform: methods.mix(a.transform, b.transform, p),
            d: a.d && b.d ? methods.mix(a.d, b.d, p) : undefined,
            opacity: (a.opacity ?? 1) * (1 - p) + (b.opacity ?? 1) * p,
            strokeWidth: (a.strokeWidth ?? 2) * (1 - p) + (b.strokeWidth ?? 2) * p,
        }
    },

    transform(value: string, origin = '0 0'): string {
        if (!value || value === 'none') return ''
        const [x = 0, y = 0] = origin.split(' ').map(parseFloat)
        const svg = value.replace(/px|deg/g, '').replace(/translateX\((.*?)\)/g, 'translate($1 0)').replace(/translateY\((.*?)\)/g, 'translate(0 $1)')
        return `translate(${x} ${y}) ${svg} translate(${-x} ${-y})`
    },
}

/** Sample a single pose or gesture for offline SVG composition. */
export function sampleIcon(icon: Definition, ms: number, last: string, key: string, gesture: boolean, periodMs?: number, poseMs = ms) {
    const state = !!icon.states
    const duration = icon.transition?.duration ?? 1
    const from = state && icon.states[last]?.end ? 1 : 0
    const to = state && icon.states[key]?.end ? 1 : 0
    const t = methods.ease(ms / duration, state ? icon.transition.easing : 'linear')
    const p = from + (to - from) * t
    const impact = state && key !== last ? icon.impact?.[to ? 'end' : 'start'] : undefined
    const contact = impact?.from && impact.from !== last ? undefined : impact
    const group = methods.sample(gesture ? gestureFor(icon, key, !!to, !!icon.states?.[key]?.loop) : contact, ms)
    const looping = icon.states?.[key]?.loop
    const paths = icon.layers.map(layer => {
        const action = gesture ? gestureFor(layer, key, !!to, !!looping) : undefined
        const cycle = layer.cycles?.[key]
        const track = looping ? cycle ?? layer.motion : undefined
        const lead = cycle?.delay ?? 0
        const period = cycle?.duration ?? periodMs
        const elapsed = period && poseMs >= lead ? lead + (poseMs - lead) % period : poseMs
        const frame = action ? methods.sample(action, ms) : methods.sample(track, elapsed)
        const visible = (pose: string) => !layer.show || layer.show.includes(pose) ? 1 : 0
        const alpha = visible(last) + (visible(key) - visible(last)) * t
        const pose = (id: string, end: number) => layer.turn?.[id] ?? (end ? layer.end : layer.start)
        const start = pose(last, from) ?? layer.end?.replace(NUMBER, '0')
        const end = pose(key, to) ?? layer.end?.replace(NUMBER, '0')
        const poseTransform = start && end ? methods.mix(start, end, t) : undefined
        const move = poseTransform && layer.turn && frame.transform && frame.transform !== 'none'
            ? `${poseTransform} ${frame.transform}`
            : frame.transform || poseTransform || ''
        const contour = (id: string, end: number) => layer.cycles?.[id]?.d ?? (end && layer.endD ? layer.endD : layer.d)
        const d = frame.d?.slice(6, -2) ?? (layer.cycles || layer.endD
            ? methods.mix(contour(last, from), contour(key, to), t)
            : layer.d)
        const dash = layer.draw
            ? ` stroke-dasharray="${layer.draw} ${layer.draw * 2}" stroke-dashoffset="${(layer.draw + 1) * (layer.reverse ? p : 1 - p)}"`
            : ''
        return `<path${dash} opacity="${Math.max(0, Math.min(1, alpha)) * (frame.opacity ?? 1)}" d="${escapeXml(d)}" transform="${escapeXml(methods.transform(move, layer.origin))}" stroke-width="${frame.strokeWidth ?? group.strokeWidth ?? 2}"/>`
    }).join('')
    return { paths, transform: escapeXml(methods.transform(group.transform, icon.origin)) }
}
