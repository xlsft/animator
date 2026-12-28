// npm ci && npm run build && node docs/banner.cjs [frames-directory] (requires FFmpeg)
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
        '<g transform="translate(56 157) scale(.326)" fill="none">',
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

const { sampleIcon } = require('../dist/frame.js')
const curve = require('../examples/bezier.json')
const duration = curve.layers[0].motion.duration
const fps = 25
const frameCount = duration * fps / 1000
const round = n => Math.round(n * 100) / 100

// Derive both handles and the tracing point from Animator's interpolated cubic.
function sample(i) {
    const { paths } = sampleIcon(curve, duration * i / frameCount, '', '', true)
    const d = paths.match(/ d="([^"]+)"/)[1]
    const [x, y, a, b, c, e, u, v] = d.match(/[\d.]+/g).map((n, j) =>
        round((Number(n) - 12) * (j % 2 ? 12 : 20)))
    const t = (1 + Math.sin(2 * Math.PI * i / frameCount)) / 2
    const s = 1 - t
    const at = (p, q, r, end) => round(s ** 3 * p + 3 * s * s * t * q + 3 * s * t * t * r + t ** 3 * end)
    return {
        curve: `M${x} ${y}C${a} ${b} ${c} ${e} ${u} ${v}`,
        guides: `M${x} ${y}L${a} ${b}M${u} ${v}L${c} ${e}`,
        a, b, c, e, px: at(x, a, c, u), py: at(y, b, e, v),
    }
}
const frames = Array.from({ length: frameCount }, (_, i) => sample(i))
const header = `
<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="416" viewBox="0 0 1280 416">
<title>xlsft’s animator</title>
<defs>
  <pattern id="grid" width="80" height="80" x="10" y="48" patternUnits="userSpaceOnUse">
    <path d="M0 20H80M0 40H80M0 60H80M20 0V80M40 0V80M60 0V80" stroke="white" opacity=".085"/>
    <path d="M0 80V0H80" fill="none" stroke="white" stroke-width="2" opacity=".17"/>
  </pattern>
</defs>
<path fill="#09090B" d="M0 0H1280V416H0Z"/>
<path fill="#2B7FFF" d="M660 0H1280V416H660Z"/>
${brand}
${line('TypeScript / React / Svelte / Vue / Nuxt', 500, 19, 258, '#A1A1AA').svg}
<path fill="url(#grid)" d="M660 0H1280V416H660Z"/>
<g transform="translate(970 208)" stroke="white" fill="none">
  <path d="M-286-168v-16h16M286-168v-16h-16M-286 168v16h16M286 168v16h-16" stroke-width="2" opacity=".8"/>
  <path d="M-250 0H250M0-164V164M-200-140V140M200-140V140M-242-72H242M-242 72H242" opacity=".42" stroke-dasharray="5 6"/>
  <path d="M-200 110V156M200 110V156M-200 144H200M-208 152l16-16M192 152l16-16M-250 72H-220M-250-72H-220M-238 72V-72M-246 80l16-16M-246-64l16-16" opacity=".75"/>
  <path d="M-200 72L200-72" opacity=".45" stroke-dasharray="4 5"/>
`

function banner(frame, animated = false) {
    function element(tag, style, attrs) {
        const keys = Object.entries(attrs)
        const initial = keys.map(([name, key]) => `${name}="${frame[key]}"`).join(' ')
        const tracks = animated ? keys.map(([name, key]) => {
            const values = [...frames, frames[0]].map(f => f[key]).join(';')
            return `<animate attributeName="${name}" dur="${duration}ms" repeatCount="indefinite" values="${values}"/>`
        }).join('') : ''
        return `<${tag} ${style} ${initial}>${tracks}</${tag}>`
    }
    const handle = 'r="8" fill="#2B7FFF" stroke-width="3"'
    return `${header}
  ${element('path', 'stroke-width="2"', { d: 'guides' })}
  ${element('circle', handle, { cx: 'a', cy: 'b' })}
  ${element('circle', handle, { cx: 'c', cy: 'e' })}
  ${element('path', 'stroke-width="6"', { d: 'curve' })}
  <path d="M-209 63h18v18h-18ZM191-81h18v18h-18Z" fill="#2B7FFF" stroke-width="4"/>
  ${element('circle', 'r="15" fill="#2B7FFF" stroke-width="2"', { cx: 'px', cy: 'py' })}
  ${element('circle', 'r="8" fill="white"', { cx: 'px', cy: 'py' })}
</g>
</svg>\n`
}

async function render() {
    fs.writeFileSync('docs/assets/banner.svg', banner(frames[0], true))
    const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'animator-'))
    try {
        for (const [i, frame] of frames.entries())
            await sharp(Buffer.from(banner(frame))).png().toFile(path.join(dir, i + '.png'))
        if (process.argv[2]) fs.cpSync(dir, process.argv[2], { recursive: true })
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
