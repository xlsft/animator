import sharp from 'sharp'
import type { Frame, Definition, Track } from './types.js'

function escapeXml(value: string) {
    return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
}

const NUMBER = /-?(?:\d*\.)?\d+/g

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
        return start.replace(NUMBER, value => String(+value + (Number(values[i++]) - +value) * p))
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

/**
 * Render every named pose at both playback speeds in one GIF, merging consecutive holds.
 * @param name Short icon name.
 * @param icon Motion data from the icon directory.
 * @param output Generated GIF path.
 * @returns A promise that resolves when the GIF has been written.
 */
export async function render(name: string, icon: Definition, output: string): Promise<void> {
    const state = !!icon.states
    const action = Math.max(0, ...[icon, ...icon.layers].map(({ motion }) => motion ? motion.duration + motion.delay : 0))
    if (!state && !action) throw new Error('Preview requires a motion track or named states')
    const intro = state && action ? action + 480 : 0
    const bg = state ? '#151515' : '#fafafa'
    const fg = state ? '#fafafa' : '#151515'
    const duration = state ? icon.transition.duration : action
    const names = state ? [icon.default, ...Object.keys(icon.states).filter(key => key !== icon.default)] : []
    let total = 0
    const steps = names.map(key => {
        const start = total
        const loop = state && icon.states[key]?.loop
        const period = loop ? Math.max(...icon.layers.map(layer => {
            const cycle = layer.cycles?.[key]
            if (cycle) return cycle.duration
            return layer.motion ? layer.motion.delay + layer.motion.duration : 0
        })) : 0
        const lead = Math.max(0, ...icon.layers.map(layer => layer.cycles?.[key]?.delay ?? 0))
        total += period ? lead + 3 * period : 800
        return { key, start, period }
    })
    const length = state ? intro + total + 400 : Math.max(2400, action + 480)
    const label = 'Animator'
    const inset = 27
    const right = 800 - inset
    // Reserve the widest caption for both speeds so the timeline stays still.
    const captions = [...names, 'play'].map(key => `0.5× / ${key}`)
    const measure = async (text: string) => {
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="32"><text y="22" font-family="sans-serif" font-size="16">${escapeXml(text)}</text></svg>`
        return (await sharp(Buffer.from(svg)).trim().toBuffer({ resolveWithObject: true })).info.width
    }
    const title = inset + await measure(label)
    const status = right - Math.max(...await Promise.all(captions.map(measure)))
    const gap = 44
    const first = title + gap + 15
    const left = intro ? first + 46 : first
    const end = status - gap - 15
    const ticks = steps.slice(1).map(({ start }) => `<path d="M${left + (end - left) * start / total} 280v16"/>`).join('')
    const frames: string[] = []
    const delay: number[] = []
    const width = 640
    const height = 256

    for (const speed of [1, 0.5]) {
        for (let time = 0; time < length; time += 40 * speed) {
            const clock = time - intro
            const gesture = !state || clock < 0
            const index = clock >= total ? steps.length : steps.findLastIndex(step => step.start <= clock)
            const step = steps[index]
            const key = step?.key ?? names[0] ?? ''
            const last = names[index - 1] ?? key
            const from = state && icon.states[last]?.end ? 1 : 0
            const to = state && icon.states[key]?.end ? 1 : 0
            const ms = gesture ? time - 240 : clock - (step?.start ?? total)
            const t = methods.ease(ms / duration, state ? icon.transition.easing : 'linear')
            const p = from + (to - from) * t
            const progress = state ? Math.min(1, clock / total) : methods.ease(ms / action, 'linear')
            const impact = state && key !== last ? icon.impact?.[to ? 'end' : 'start'] : undefined
            const contact = impact?.from && impact.from !== last ? undefined : impact
            const group = methods.sample(gesture ? icon.motion : contact, ms)
            const playing = gesture || icon.states?.[key]?.loop
            const paths = icon.layers.map(layer => {
                const cycle = gesture ? undefined : layer.cycles?.[key]
                const track = playing ? cycle ?? layer.motion : undefined
                const lead = cycle?.delay ?? 0
                const period = cycle?.duration ?? step?.period
                const elapsed = period && ms >= lead ? lead + (ms - lead) % period : ms
                const frame = methods.sample(track, elapsed)
                const visible = (pose: string) => !layer.show || layer.show.includes(pose) ? 1 : 0
                const alpha = visible(last) + (visible(key) - visible(last)) * t
                const pose = (id: string, end: number) => layer.turn?.[id] ?? (end ? layer.end : layer.start)
                const start = pose(last, from) ?? layer.end?.replace(NUMBER, '0')
                const end = pose(key, to) ?? layer.end?.replace(NUMBER, '0')
                const poseTransform = start && end ? methods.mix(start, end, t) : undefined
                const move = poseTransform && layer.turn && frame.transform && frame.transform !== 'none'
                    ? `${poseTransform} ${frame.transform}`
                    : poseTransform ?? frame.transform
                const contour = (id: string, end: number) => layer.cycles?.[id]?.d ?? (end && layer.endD ? layer.endD : layer.d)
                const d = frame.d?.slice(6, -2) ?? (layer.cycles || layer.endD
                    ? methods.mix(contour(last, from), contour(key, to), t)
                    : layer.d)
                const dash = layer.draw
                    ? ` stroke-dasharray="${layer.draw} ${layer.draw * 2}" stroke-dashoffset="${(layer.draw + 1) * (layer.reverse ? p : 1 - p)}"`
                    : ''
                return `<path${dash} opacity="${Math.max(0, Math.min(1, alpha)) * (frame.opacity ?? 1)}" d="${escapeXml(d)}" transform="${escapeXml(methods.transform(move, layer.origin))}" stroke-width="${frame.strokeWidth ?? group.strokeWidth ?? 2}"/>`
            }).join('')
            const frame = `<g font-family="sans-serif" fill="${fg}">
                <rect width="800" height="256" fill="${bg}"/>
                <g transform="translate(328 38) scale(6) ${escapeXml(methods.transform(group.transform, icon.origin))}" fill="none" stroke="${fg}" stroke-linecap="round" stroke-linejoin="round">${paths}</g>
                <text x="400" y="222" font-size="22" text-anchor="middle">${escapeXml(name)}</text>
                <rect y="256" width="800" height="64"/>
                <g fill="${bg}" font-size="16">
                    <text x="${inset}" y="294">${label}</text>
                    <g stroke="${bg}" fill="none" opacity=".24">${intro ? `<circle cx="${first}" cy="288" r="15"/>` : ''}<path d="M${left} 288H${end}"/><circle cx="${left}" cy="288" r="15"/><circle cx="${end}" cy="288" r="15"/>${ticks}</g>
                    <circle cx="${clock < 0 ? first : left + (end - left) * progress}" cy="288" r="15"/>
                    <text x="${right}" y="294" text-anchor="end">${speed}× / ${gesture ? 'play' : escapeXml(key)}</text>
                </g>
            </g>`
            if (frame === frames.at(-1)) {
                delay.push((delay.pop() ?? 0) + 40)
            } else {
                frames.push(frame)
                delay.push(40)
            }
        }
    }

    // Keep each SVG strip below the rasterizer's dimension limit.
    const strips: Buffer[] = []
    for (let offset = 0; offset < frames.length; offset += 80) {
        const batch = frames.slice(offset, offset + 80)
        const strip = batch.map((frame, i) => `<g transform="translate(0 ${320 * i})">${frame}</g>`).join('')
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height * batch.length}" viewBox="0 0 800 ${320 * batch.length}">${strip}</svg>`
        strips.push(await sharp(Buffer.from(svg)).removeAlpha().raw().toBuffer())
    }
    await sharp(Buffer.concat(strips), { raw: { width, height: height * frames.length, channels: 3, pageHeight: height } })
        .gif({ delay, loop: 0, effort: 2, colours: 64, dither: 0 }).toFile(output)
}


