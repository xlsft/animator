import { timeline } from './timeline.js'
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
    const steps = timeline(icon)
    const total = steps.at(-1)!.stop
    const length = total + (icon.states ? 400 : 0)
    const inset = 26
    const right = 800 - inset
    const captions = steps.map(step => `0.5× / ${step.label}`)
    const size = Math.min(18, 220 / Math.max(...captions.map(text => measure(text, 1))))
    const end = right - Math.max(...captions.map(text => measure(text, size))) - 32
    const first = inset + 187 + 32
    // Pair a short action bar with its pose. Leave a larger gap between pairs.
    let units = 0
    const bars = steps.map((step, i) => {
        if (i) units += steps[i - 1].play ? 6 : 12
        const left = units
        const width = step.play && icon.states ? 26 : 100
        units += width
        return { left, width }
    })
    const unit = (end - first) / units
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
            const index = steps.findIndex(step => time < step.stop)
            const step = steps[index]
            const key = step?.key ?? icon.default
            const elapsed = time - (step?.start ?? total)
            const entering = step?.play && elapsed < step.wait
            const gesture = !!step?.play && !entering
            const last = gesture ? key : step?.from ?? steps.at(-1)!.key
            const ms = gesture ? elapsed - step.wait : elapsed
            const { paths, transform } = sampleIcon(icon, ms, last, key, gesture, step?.period, time - (step?.arrival ?? total))
            const caption = `${speed}× / ${step?.label ?? key}`
            const progress = entering ? 0 : step ? Math.min(1, Math.max(0, ms / step.duration)) : 1
            const track = bars.map(({ left, width }, i) => {
                const fill = index < 0 || i < index ? 1 : i === index ? progress : 0
                return `<rect x="${first + left * unit}" y="283" width="${width * unit}" height="10" opacity=".24"/>
                    <rect x="${first + left * unit}" y="283" width="${width * unit * fill}" height="10"/>`
            }).join('')
            const frame = `<g fill="#fff">
                <rect width="800" height="256" fill="#000"/>
                <g transform="translate(328 38) scale(6) ${transform}" fill="none" stroke="#fff" stroke-linecap="round" stroke-linejoin="round">${paths}</g>
                ${reuse(title)}
                <rect y="256" width="800" height="64" fill="#2b7fff"/>
                <g fill="#fff">
                    ${logo}
                    ${track}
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


