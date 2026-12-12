import sharp from 'sharp'
import type { Definition } from './types.js'
import { escapeXml, sampleIcon } from './frame.js'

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
            const ms = gesture ? time - 240 : clock - (step?.start ?? total)
            const progress = state ? Math.min(1, clock / total) : Math.max(0, Math.min(1, ms / action))
            const { paths, transform } = sampleIcon(icon, ms, last, key, gesture, step?.period)
            const frame = `<g font-family="sans-serif" fill="${fg}">
                <rect width="800" height="256" fill="${bg}"/>
                <g transform="translate(328 38) scale(6) ${transform}" fill="none" stroke="${fg}" stroke-linecap="round" stroke-linejoin="round">${paths}</g>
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


