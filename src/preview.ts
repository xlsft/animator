import { gestureFor } from './gesture.js'
import { readFileSync } from 'node:fs'
import sharp from 'sharp'
import type { Definition } from './types.js'
import { sampleIcon } from './frame.js'

const art: { logo: string, glyphs: Record<number, string>, units: number, advance: number } =
    JSON.parse(readFileSync(new URL('./artwork.json', import.meta.url), 'utf8'))

function measure(text: string, size: number) {
    return Array.from(text).length * size * art.advance / art.units
}

function lettering(text: string, x: number, y: number, size: number) {
    const scale = size / art.units
    const glyphs = Array.from(text, (char, index) => {
        const d = art.glyphs[char.codePointAt(0)!] ?? art.glyphs[63]
        return d ? `<path transform="translate(${index * art.advance} 0)" d="${d}"/>` : ''
    })
    return `<g transform="translate(${x} ${y}) scale(${scale} ${-scale})">${glyphs.join('')}</g>`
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
    const names = state ? [icon.default, ...Object.keys(icon.states).filter(key => key !== icon.default)] : []
    const parts = [icon, ...icon.layers]
    const selection = (key: string) => parts.map(part =>
        gestureFor(part, key, icon.states?.[key]?.end, !!icon.states?.[key]?.loop))
    const initial = selection(icon.default ?? '')
    const duration = (tracks: typeof initial) => Math.max(0, ...tracks.map(t => t ? t.delay + t.duration : 0))
    const action = duration(initial)
    if (!state && !action) throw new Error('Preview requires a motion track or named states')
    const intro = state && action ? action + 480 : 0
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
        const tracks = selection(key)
        const play = tracks.some((track, i) => track && track !== initial[i]) ? duration(tracks) : 0
        const at = start + Math.max(480, (icon.transition?.duration ?? 0) + 120)
        const hold = period ? lead + 3 * period : 800
        total += play ? Math.max(hold, at - start + play + 240) : hold
        return { key, start, period, at, play }
    })
    const variants = steps.some(step => step.play)
    const length = state ? intro + total + 400 : Math.max(2400, action + 480)
    const inset = 26
    const right = 800 - inset
    const labels = variants ? steps.filter(step => step.play || (intro && step.key === icon.default)).map(step => step.key + ' / play') : []
    const captions = [...names, ...labels, 'play'].map(key => `0.5× / ${key}`)
    const size = Math.min(18, 220 / Math.max(...captions.map(text => measure(text, 1))))
    const end = right - Math.max(...captions.map(text => measure(text, size))) - 32
    const first = inset + 187 + 32
    const left = intro || variants ? first + 38 : first
    const ticks = steps.slice(1).map(({ start }) =>
        `<rect x="${left + (end - left) * start / total - 1.5}" y="280" width="3" height="16"/>`).join('')
    const titleSize = Math.min(23, 740 / Math.max(1, measure(name, 1)))
    const title = lettering(name, (800 - measure(name, titleSize)) / 2, 226, titleSize)
    const definitions = new Map<string, string>()
    function reuse(svg: string) {
        if (!definitions.has(svg)) definitions.set(svg, 'item' + definitions.size)
        return `<use xlink:href="#${definitions.get(svg)}"/>`
    }
    const logo = reuse(`<path transform="translate(${inset} 279.5) scale(.11)" d="${art.logo}"/>`)
    const frames: string[] = []
    const delay: number[] = []
    const width = 640
    const height = 256

    for (const speed of [1, 0.5]) {
        for (let time = 0; time < length; time += 40 * speed) {
            const clock = time - intro
            const opening = !state || clock < 0
            const index = clock >= total ? steps.length : steps.findLastIndex(step => step.start <= clock)
            const step = steps[index]
            const key = step?.key ?? names[0] ?? ''
            const replay = step && clock >= step.at && clock < step.at + step.play
            const gesture = opening || !!replay
            const last = gesture ? key : names[index - 1] ?? key
            const ms = opening ? time - 240 : clock - (replay ? step.at : step?.start ?? total)
            const progress = state ? Math.min(1, clock / total) : Math.max(0, Math.min(1, ms / action))
            const { paths, transform } = sampleIcon(icon, ms, last, key, gesture, step?.period, step ? clock - step.start : ms)
            const label = variants ? key + ' / play' : 'play'
            const caption = `${speed}× / ${gesture ? label : key}`
            const frame = `<g fill="#fff">
                <rect width="800" height="256" fill="#000"/>
                <g transform="translate(328 38) scale(6) ${transform}" fill="none" stroke="#fff" stroke-linecap="round" stroke-linejoin="round">${paths}</g>
                ${reuse(title)}
                <rect y="256" width="800" height="64" fill="#2b7fff"/>
                <g fill="#fff">
                    ${logo}
                    <rect x="${left}" y="283" width="${end - left}" height="10" opacity=".24"/>
                    ${intro || variants ? `<rect x="${first}" y="283" width="26" height="10" opacity="${gesture ? 1 : .24}"/>` : ''}
                    <rect x="${left}" y="283" width="${(end - left) * Math.max(0, progress)}" height="10"/>
                    <g fill="#2b7fff">${ticks}</g>
                    ${reuse(lettering(caption, right - measure(caption, size), 294, size))}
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
    const defs = [...definitions].map(([svg, id]) => `<g id="${id}">${svg}</g>`).join('')
    const strips: Buffer[] = []
    for (let offset = 0; offset < frames.length; offset += 80) {
        const batch = frames.slice(offset, offset + 80)
        const strip = batch.map((frame, i) => `<g transform="translate(0 ${320 * i})">${frame}</g>`).join('')
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height * batch.length}" viewBox="0 0 800 ${320 * batch.length}"><defs>${defs}</defs>${strip}</svg>`
        strips.push(await sharp(Buffer.from(svg)).removeAlpha().raw().toBuffer())
    }
    await sharp(Buffer.concat(strips), { raw: { width, height: height * frames.length, channels: 3, pageHeight: height } })
        .gif({ delay, loop: 0, effort: 2, colours: 128, dither: 0 }).toFile(output)
}


