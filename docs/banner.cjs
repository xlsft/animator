// From the repository root, with FFmpeg on PATH:
// npm install --no-save --package-lock=false @fontsource/cascadia-code fontkit
// node docs/banner.cjs
const sharp = require('sharp')
const { openSync } = require('fontkit')
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const brand = fs
    .readFileSync('docs/assets/logo-full.svg', 'utf8')
    .replace(
        /^<svg[^>]*>/,
        '<g transform="translate(56 132) scale(.3218)" fill="none">',
    )
    .replace('</svg>', '</g>')

function line(text, weight, size, baseline, color) {
    const file =
        '@fontsource/cascadia-code/files/cascadia-code-latin-' +
        weight +
        '-normal.woff2'
    const font = openSync(require.resolve(file))
    const ratio = size / font.unitsPerEm
    const run = font.layout(text)
    let x = 0
    const paths = run.glyphs.map((glyph, i) => {
        const pos = run.positions[i]
        const d = glyph.path.toSVG()
        const offset = x + pos.xOffset
        x += pos.xAdvance
        return d
            ? `<path transform="translate(${offset} ${pos.yOffset})" d="${d}"/>`
            : ''
    })
    return `<g transform="translate(56 ${baseline}) scale(${ratio} ${-ratio})" fill="${color}">${paths.join('')}</g>`
}
const type =
    brand +
    line('Give your icons a pulse.', 600, 30, 241, '#fafafa') +
    line('SVG motion for TypeScript, Vue and Nuxt.', 400, 21, 282, '#a1a1aa')
const black = '#0a0a0c',
    white = '#fafafa',
    blue = '#2b7fff'
const smooth = (t) => (t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t))
// Equal edge insets for a 3 × 2 grid. Measure each icon from the center of its 24-unit cell.
const inset = 106
const dx = (620 - 2 * inset) / 2
const dy = 416 - 2 * inset
function frame(t) {
    let content = ''
    for (let i = 0; i < 6; i++) {
        const u = (t + 4.8 - [0, 0.31, 0.62, 1.55, 1.24, 0.93][i]) % 4.8
        const elapsed = u % 2.4
        const a = smooth(elapsed / 0.58),
            b = u >= 2.4 ? 1 - a : a
        const pulse = Math.sin(a * Math.PI)
        const sign = u >= 2.4 ? -1 : 1
        const group = (d, tr = '') =>
            '<g transform="' + tr + '"><path d="' + d + '"/></g>'
        let s = ''
        if (i === 0) {
            const width = 9 - 7 * b
            s = group('M-10 0A10 10 0 1 0 10 0A10 10 0 1 0 -10 0')
            s += group(
                'M-2.7 -4L' + width * 0.49 + ' 0L-2.7 4Z',
                'translate(' +
                    b * 1.2 +
                    ' 0) scale(' +
                    (1 - b) +
                    ' ' +
                    (1 - b) +
                    ')',
            )
            s += '<path d="M-3 -4V4M3 -4V4" opacity="' + b + '"/>'
        }
        if (i === 1) {
            const r = Math.sin(a * 3 * Math.PI) * pulse * 23 * sign
            s = group(
                'M-8 5Q-6 2 -6 -2A6 6 0 0 1 6 -2Q6 2 8 5Q0 6.5 -8 5ZM-2 9Q0 11 2 9M0 -10V-8',
                'rotate(' + r + ' 0 -8)',
            )
        }
        if (i === 2) {
            s = group(
                'M-9 0A9 9 0 0 1 7.6 -4.8L8 -9M7.6 -4.8L3 -5M9 0A9 9 0 0 1-7.6 4.8L-8 9M-7.6 4.8L-3 5',
                'rotate(' + (360 * a + ') scale(' + (1 - 0.18 * pulse) + ')'),
            )
        }
        if (i === 3) {
            s =
                group(
                    'M-9 -4L0 -9L9 -4L0 1Z',
                    'translate(0 ' + -pulse * 2.2 + ')',
                ) +
                group('M-9 0L0 5L9 0') +
                group('M-9 4L0 9L9 4', 'translate(0 ' + pulse * 2.2 + ')')
        }
        if (i === 4) {
            s = group(
                'M-9 -3Q-9 -9 -3 -9H3Q9 -9 9 -3V3Q9 9 3 9H-3Q-9 9 -9 3Z',
                'scale(' + (1 - 0.1 * pulse) + ')',
            )
            s +=
                '<path d="M-4 0L-1 3L4 -3" stroke-dasharray="13 26" stroke-dashoffset="' +
                14 * (1 - b) +
                '"/>'
        }
        if (i === 5) {
            s =
                group('M-9 6A10 10 0 1 1 9 6M-5 8H5') +
                group(
                    'M0 2V-5',
                    'rotate(' +
                        (-50 +
                            100 * b +
                            sign * 10 * Math.sin(a * 2 * Math.PI)) +
                        ' 0 2)',
                )
        }
        content +=
            '<g transform="translate(' +
            (970 + ((i % 3) - 1) * dx) +
            ' ' +
            (208 + (Math.floor(i / 3) - 0.5) * dy) +
            ') scale(4.25)" stroke="' +
            ([1, 3, 5].includes(i) ? black : white) +
            '">' +
            s +
            '</g>'
    }
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="428"><path fill="' +
        black +
        '" d="M0 0H660V416H0Z"/><path fill="' +
        blue +
        '" d="M660 0H1280V416H660Z"/>' +
        type +
        '<g fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.15">' +
        content +
        '</g><rect y="416" width="1280" height="12" fill="#303038"/><rect y="416" width="' +
        Math.round((1280 * t * 25) / 119) +
        '" height="12" fill="#fafafa"/></svg>'
    )
}

async function render() {
    const dir = fs.mkdtempSync(
        path.join(require('node:os').tmpdir(), 'animator-'),
    )
    try {
        for (let i = 0; i < 120; i++)
            await sharp(Buffer.from(frame(i / 25)))
                .png()
                .toFile(path.join(dir, i + '.png'))
        execFileSync('ffmpeg', [
            '-y',
            '-v',
            'error',
            '-framerate',
            '25',
            '-i',
            path.join(dir, '%d.png'),
            '-vf',
            'split[a][b];[a]palettegen=max_colors=192[p];[b][p]paletteuse=dither=none',
            '-loop',
            '0',
            'docs/assets/banner.gif',
        ])
    } finally {
        fs.rmSync(dir, { recursive: true, force: true })
    }
}
render()
