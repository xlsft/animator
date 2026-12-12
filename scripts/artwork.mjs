import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { openSync } from 'fontkit'

// Compile the preview artwork once. Neither the font parser nor a system font is needed at runtime.
const font = openSync(fileURLToPath(import.meta.resolve(
    '@fontsource/cascadia-code/files/cascadia-code-latin-500-normal.woff2',
)))
const cyrillicFace = openSync(fileURLToPath(import.meta.resolve(
    '@fontsource/cascadia-code/files/cascadia-code-cyrillic-500-normal.woff2',
)))
const glyphs = {}
for (const code of [...font.characterSet, ...cyrillicFace.characterSet]) {
    if (code < 32 || (code > 255 && code < 1024) || code > 1279) continue
    const face = code >= 1024 ? cyrillicFace : font
    glyphs[code] = face.glyphForCodePoint(code).path.toSVG()
}
const logo = readFileSync('docs/assets/logo-full.svg', 'utf8')
const contours = [...logo.matchAll(/<path d="([^"]+)"/g)].map(match => match[1])
if (contours.length !== 2) throw Error('Expected a mark and wordmark')
const artwork = {
    logo: contours.join(' '), glyphs, units: font.unitsPerEm,
    advance: font.glyphForCodePoint(65).advanceWidth,
}
writeFileSync('dist/artwork.json', JSON.stringify(artwork))
const license = readFileSync(new URL('../LICENSE', import.meta.resolve(
    '@fontsource/cascadia-code/files/cascadia-code-latin-500-normal.woff2',
)), 'utf8')
writeFileSync('dist/OFL.txt', license.replace(/^.*?\n/, font.copyright + '\n'))
