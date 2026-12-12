// From the repository root, with FFmpeg on PATH:
// npm install --no-save --package-lock=false @fontsource/cascadia-code fontkit @iconify-json/vadivam@1.2.9
// npm run build && node docs/banner.cjs /path/to/assets/animations
const { createHash } = require('node:crypto')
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
    line('TypeScript · Vue · Nuxt · React · Svelte', 400, 21, 282, '#a1a1aa')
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

// Every cue uses milliseconds. A number triggers play(), a pair selects a pose.
const duration = 8800
const fps = 25
const frameCount = (duration * fps) / 1000
const timeline = [
    [
        'play-pause',
        [
            [560, 'pause'],
            [2680, 'play'],
            [4640, 'pause'],
            [6800, 'play'],
        ],
    ],
    [
        'bell',
        [200, [1360, 'ringing'], [3340, 'muted'], [5840, 'enabled'], 6500],
    ],
    [
        'refresh',
        [
            360,
            [1000, 'refreshing'],
            [3300, 'refreshed'],
            [4440, 'idle'],
            [4880, 'refreshing'],
            [7180, 'failed'],
            [8240, 'idle'],
        ],
    ],
    ['layers', [1040, 2960, 5000, 7080]],
    [
        'square',
        [
            [840, 'checked'],
            [2440, 'mixed'],
            [3880, 'unchecked'],
            [5400, 'mixed'],
            [6760, 'checked'],
            [7960, 'unchecked'],
        ],
    ],
    [
        'gauge',
        [
            [0, 'low'],
            [720, 'mid'],
            [1680, 'high'],
            [4580, 'mid'],
            [5680, 'low'],
            [6640, 'mid'],
            [7800, 'low'],
        ],
    ],
].map(([name, events]) => {
    const color = white
    const input = JSON.parse(
        fs.readFileSync(path.join(source, name + '.json'), 'utf8'),
    )
    const icon = resolveIcon(input, { vadivam })
    const states = Object.keys(icon.states ?? {})
    const cues = new Set(events.map((event) => event[1]).filter(Boolean))
    if (events[0][0] !== 0) cues.add(icon.default)
    if (
        states.some((key) => !cues.has(key)) ||
        [...cues].some((key) => key && !icon.states?.[key])
    ) {
        throw Error('Check state coverage for ' + name)
    }
    const status = new Map(
        [...states, 'play()'].map((key) => {
            const { width, svg } = line(key, 500, 15, 5, color, 0)
            return [
                key,
                `<g transform="translate(${-width / 2} 23)">${svg}</g>`,
            ]
        }),
    )
    const period = Math.max(
        0,
        ...[icon, ...icon.layers].map(({ motion }) =>
            motion ? motion.duration + motion.delay : 0,
        ),
    )
    return { icon, events, color, status, period, label: caption(name, color) }
})

function tile({ icon, events, color, label, status, period }, index, time) {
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
    const loop = !gesture && icon.states?.[key]?.loop
    const { paths, transform } = sampleIcon(
        icon,
        elapsed,
        last,
        key,
        gesture,
        loop ? period : undefined,
    )
    const current = !key || (gesture && elapsed < period) ? 'play()' : key
    const x = 778 + (index % 3) * 192
    const y = 84 + Math.floor(index / 3) * 192
    return `<g transform="translate(${x} ${y}) scale(4.25) translate(-12 -12) ${transform}" stroke="${color}">${paths}</g><g transform="translate(${x} ${y + 72})">${label}${status.get(current)}</g>`
}
function frame(i) {
    const content = timeline
        .map((entry, index) => tile(entry, index, (i * 1000) / fps))
        .join('')
    return `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="416">
      <path fill="${black}" d="M0 0H660V416H0Z"/>
      <path fill="${blue}" d="M660 0H1280V416H660Z"/>
      ${type}
      <g fill="none" stroke-linecap="round" stroke-linejoin="round">${content}</g>
    </svg>`
}
async function render() {
    const dir = fs.mkdtempSync(
        path.join(require('node:os').tmpdir(), 'animator-'),
    )
    try {
        for (let i = 0; i < frameCount; i++)
            await sharp(Buffer.from(frame(i)))
                .png()
                .toFile(path.join(dir, i + '.png'))
        execFileSync('ffmpeg', [
            '-y',
            '-v',
            'error',
            '-framerate',
            String(fps),
            '-i',
            path.join(dir, '%d.png'),
            '-vf',
            'split[a][b];[a]palettegen=max_colors=192[p];[b][p]paletteuse=dither=none',
            '-loop',
            '0',
            'docs/assets/banner.gif',
        ])
        // Give each distinct GIF a fresh URL in cached README previews.
        const hash = createHash('sha256')
            .update(fs.readFileSync('docs/assets/banner.gif'))
            .digest('hex')
            .slice(0, 12)
        const readme = fs.readFileSync('README.md', 'utf8')
        const updated = readme.replace(
            /docs\/assets\/banner\.gif(?:\?v=[a-f0-9]+)?(?=")/,
            `docs/assets/banner.gif?v=${hash}`,
        )
        if (readme !== updated) fs.writeFileSync('README.md', updated)
    } finally {
        fs.rmSync(dir, { recursive: true, force: true })
    }
}
render()
