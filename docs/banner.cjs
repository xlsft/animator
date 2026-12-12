// From the repository root, with FFmpeg on PATH:
// npm install --no-save --package-lock=false @fontsource/cascadia-code fontkit @iconify-json/vadivam@1.2.9
// npm run build && node docs/banner.cjs /path/to/assets/icons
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

function line(text, weight, size, baseline, color, left = 56) {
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
    return {
        width: x * ratio,
        svg: `<g transform="translate(${left} ${baseline}) scale(${ratio} ${-ratio})" fill="${color}">${paths.join('')}</g>`,
    }
}
const type =
    brand +
    line('Give your icons a pulse.', 600, 30, 241, '#fafafa').svg +
    line('SVG motion for TypeScript, Vue and Nuxt.', 400, 21, 282, '#a1a1aa')
        .svg
const black = '#0a0a0c',
    white = '#fafafa',
    blue = '#2b7fff'
const { resolveIcon } = require('../dist/index.js')
const { sampleIcon } = require('../dist/frame.js')
const { icons: vadivam } = require('@iconify-json/vadivam')
const source = process.argv[2]
if (!source) throw Error('Pass the path to the motion JSON directory.')

function caption(name, color) {
    const slug = { 'play-pause': 'play', refresh: 'refresh-cw' }[name] ?? name
    const original = vadivam.icons[slug].body.replaceAll('currentColor', color)
    const { width, svg } = line('vadivam:' + slug, 600, 15, 5, color, 26)
    return `<g transform="translate(${-(width + 26) / 2} 0)"><g transform="translate(0 -10) scale(${20 / 24})">${original}</g>${svg}</g>`
}

// Times in milliseconds. Strings select persistent poses, numbers trigger play().
const timeline = [
    [
        'play-pause',
        [
            [80, 'pause'],
            [2480, 'play'],
        ],
    ],
    ['bell', [360, 2760]],
    ['refresh', [720, 3120]],
    ['layers', [1680, 4080]],
    [
        'square',
        [
            [1360, 'checked'],
            [3760, 'unchecked'],
        ],
    ],
    [
        'gauge',
        [
            [0, 'low'],
            [640, 'mid'],
            [1120, 'high'],
            [3380, 'mid'],
            [3960, 'low'],
        ],
    ],
].map(([name, events], index) => {
    const color = index % 2 ? black : white
    const input = JSON.parse(
        fs.readFileSync(path.join(source, name + '.json'), 'utf8'),
    )
    return {
        icon: resolveIcon(input, { vadivam }),
        events,
        color,
        label: caption(name, color),
    }
})

function tile({ icon, events, color, label }, index, time) {
    let key = icon.default ?? ''
    let last = key
    let gesture = false
    let elapsed = 0
    for (const event of events) {
        const [at, next] = Array.isArray(event) ? event : [event, null]
        if (time < at) break
        last = at === 0 ? next : key
        gesture = next === null
        key = next ?? key
        elapsed = time - at
    }
    const { paths, transform } = sampleIcon(icon, elapsed, last, key, gesture)
    const x = 778 + (index % 3) * 192
    const y = 95 + Math.floor(index / 3) * 192
    return `<g transform="translate(${x} ${y}) scale(4.25) translate(-12 -12) ${transform}" stroke="${color}">${paths}</g><g transform="translate(${x} ${y + 75})">${label}</g>`
}

function frame(i) {
    const content = timeline
        .map((entry, index) => tile(entry, index, i * 40))
        .join('')
    return `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="428">
      <path fill="${black}" d="M0 0H660V416H0Z"/>
      <path fill="${blue}" d="M660 0H1280V416H660Z"/>
      ${type}
      <g fill="none" stroke-linecap="round" stroke-linejoin="round">${content}</g>
      <rect y="416" width="1280" height="12" fill="#303038"/>
      <rect y="416" width="${Math.round((1280 * i) / 119)}" height="12" fill="#fafafa"/>
    </svg>`
}
async function render() {
    const dir = fs.mkdtempSync(
        path.join(require('node:os').tmpdir(), 'animator-'),
    )
    try {
        for (let i = 0; i < 120; i++)
            await sharp(Buffer.from(frame(i)))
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
