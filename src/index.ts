import { gestureFor } from './gesture.js'
import type { Definition, Input, Layer, Track } from './types.js'
export type * from './types.js'

export interface Options {
    state?: string
    active?: boolean
    loop?: boolean
    speed?: number
    /** Milliseconds between plays or before a state change. */
    delay?: number
}

export interface Collections {
    [prefix: string]: { icons: Record<string, { body: string }> }
}

/** Resolve zero-based <path> references against local Iconify JSON. */
export function resolveIcon(input: Input, collections: Collections = {}): Definition {
    const { source, ...icon } = input
    const paths: string[] = []
    if (source !== undefined) {
        const [, prefix, key] = /^([a-z0-9-]+):([a-z0-9-]+)$/.exec(source) ?? []
        const glyph = collections[prefix]?.icons?.[key]
        if (!glyph?.body) throw new Error('Unknown source: ' + source)
        for (const match of glyph.body.matchAll(/<path\b[^>]*?\sd=(["'])(.*?)\1/g)) paths.push(match[2])
    }
    if (!Array.isArray(icon.layers) || !icon.layers.length) throw new Error('Missing layers')
    if (icon.states && (!Object.hasOwn(icon.states, icon.default) ||
        (icon.active !== undefined && !Object.hasOwn(icon.states, icon.active)))) {
        throw new Error('Unknown default or active state')
    }
    for (const part of [icon, ...icon.layers]) {
        for (const key of Object.keys(part.actions ?? {})) {
            if (!icon.states || !Object.hasOwn(icon.states, key)) throw new Error('Unknown action state: ' + key)
            if ('show' in part && part.show && !part.show.includes(key)) throw new Error('Hidden action layer: ' + key)
        }
    }
    const layers = icon.layers.map((layer, index): Layer => {
        if ('path' in layer) {
            const { path, ...rest } = layer
            if ('d' in layer || !Number.isInteger(path) || !paths[path]) {
                throw new Error('Invalid path on layer ' + index)
            }
            return { d: paths[path], ...rest }
        }
        if (!layer.d?.trim()) throw new Error('Missing contour on layer ' + index)
        return layer
    })
    return { ...icon, layers }
}

function requested(icon: Definition, options: Options) {
    if (!icon.states) return ''
    if (options.state && Object.hasOwn(icon.states, options.state)) return options.state
    return options.active && icon.active ? icon.active : icon.default
}

function positive(n: number | undefined, fallback: number) {
    return n && n > 0 && Number.isFinite(n) ? n : fallback
}

const settle = 'cubic-bezier(.48,.04,.12,1.22)'
const isSettle = (easing: string) => easing === 'settle' || easing === 'var(--ease-settle)'

export const attributes = {
    'aria-hidden': 'true', width: '1em', height: '1em', viewBox: '0 0 24 24',
    fill: 'none', stroke: 'currentColor', 'stroke-width': '2',
    'stroke-linecap': 'round', 'stroke-linejoin': 'round',
}

/** Shared by server rendering, hydration and later updates. */
export function paths(icon: Definition, options: Options = {}, reduced = false) {
    const key = requested(icon, options)
    const end = icon.states?.[key]?.end
    const timing = icon.transition
    return icon.layers.map(layer => ({
        d: layer.cycles?.[key]?.d ?? (end && layer.endD ? layer.endD : layer.d),
        'stroke-dasharray': layer.draw ? layer.draw + ' ' + layer.draw * 2 : undefined,
        'stroke-dashoffset': layer.draw ? String(Boolean(end) !== Boolean(layer.reverse) ? 0 : layer.draw + 1) : undefined,
        style: {
            transformOrigin: layer.origin ?? '',
            opacity: layer.show && !layer.show.includes(key) ? '0' : '1',
            transform: layer.turn?.[key] ?? layer[end ? 'end' : 'start'] ?? 'none',
            transitionProperty: timing && !reduced ? 'transform, opacity, d, stroke-dashoffset' : 'none',
            transitionDuration: timing ? timing.duration / positive(options.speed, 1) + 'ms' : '',
            transitionTimingFunction: timing && isSettle(timing.easing)
                ? 'var(--ease-settle, ' + settle + ')' : timing?.easing ?? '',
        },
    }))
}

export interface Animator {
    play(): Promise<void>
    update(options: Options): void
    destroy(): void
}

/** Own the contents of a dedicated SVG until destroy(). */
export function createAnimator(svg: SVGSVGElement, icon: Definition, initial: Options = {}): Animator {
    const doc = svg.ownerDocument
    const win = doc.defaultView!
    const reduced = win.matchMedia?.('(prefers-reduced-motion: reduce)')
    const staticOnly = () => !!reduced?.matches || !root.animate
    for (const [name, value] of Object.entries(attributes)) {
        if (!svg.hasAttribute(name)) svg.setAttribute(name, value)
    }
    const previous = svg.firstElementChild
    const hydrate = previous?.localName === 'g' && previous.children.length === icon.layers.length &&
        Array.from(previous.children).every(node => node.localName === 'path')
    const root = hydrate ? previous as SVGGElement : doc.createElementNS('http://www.w3.org/2000/svg', 'g')
    root.style.transformOrigin = icon.origin
    const nodes = hydrate ? Array.from(root.children) as SVGPathElement[] :
        icon.layers.map(() => root.appendChild(doc.createElementNS('http://www.w3.org/2000/svg', 'path')))
    let options = { ...initial }
    let current = requested(icon, options)
    let speed = positive(options.speed, 1)
    let delay = positive(options.delay, 0)
    let timer: number | undefined
    let revision = 0
    let destroyed = false
    let repeating = false

    function paint() {
        paths(icon, { ...options, state: current }, staticOnly()).forEach(({ style, ...attrs }, i) => {
            Object.assign(nodes[i].style, style)
            for (const [key, value] of Object.entries(attrs)) {
                if (value !== undefined) nodes[i].setAttribute(key, value)
            }
        })
    }

    // Some frameworks detach the SVG before cleanup. getAnimations() then drops live tracks.
    const owned = new Set<Animation>()
    function start(target: Element, frames: Keyframe[], timing: KeyframeAnimationOptions) {
        const animation = target.animate(frames, timing)
        owned.add(animation)
        const release = () => owned.delete(animation)
        animation.finished.then(release, release)
        return animation
    }

    function resolveEasing(target: SVGElement, easing: string) {
        return isSettle(easing)
            ? win.getComputedStyle(target).getPropertyValue('--ease-settle').trim() || settle : easing
    }

    function animate(target: SVGElement, track: Track, cycle?: number, additive = false) {
        const easing = resolveEasing(target, track.easing)
        const frames = track.frames.map((frame, index) => ({
            ...frame, easing,
            offset: cycle
                ? (track.delay + track.duration * (frame.offset ?? index / (track.frames.length - 1))) / cycle
                : frame.offset,
        }))
        const last = frames.at(-1)
        if (cycle && last && last.offset !== 1) frames.push({ ...last, offset: 1 })
        return start(target, frames, {
            composite: additive ? 'add' : 'replace',
            duration: (cycle ?? track.duration) / speed,
            delay: cycle ? 0 : track.delay / speed,
            iterations: cycle ? Infinity : 1,
        })
    }

    function run(loop: boolean) {
        const pose = icon.states?.[current]
        const key = loop && pose?.loop ? current : undefined
        const actions: Animation[] = []
        const explicit = !loop && repeating
        const group = key ? undefined : gestureFor(icon, current, pose?.end, explicit)
        const tracks = icon.layers.map(layer => key
            ? layer.motion
            : gestureFor(layer, current, pose?.end, explicit))
        const cycle = loop
            ? Math.max(0, ...[group, ...tracks].map(track => track ? track.duration + track.delay : 0))
                + (key ? 0 : delay * speed)
            : undefined
        if (group) actions.push(animate(root, group, cycle))
        nodes.forEach((node, i) => {
            const layer = icon.layers[i]
            const track = key ? layer.cycles?.[key] : undefined
            if (track) {
                const animation = start(node, track.frames.map(frame => ({ ...frame })), {
                    composite: layer.turn ? 'add' : 'replace',
                    duration: track.duration, delay: track.delay, easing: resolveEasing(node, track.easing), iterations: Infinity,
                })
                animation.id = 'cycle'
                animation.playbackRate = speed
            } else if (tracks[i] && (!key || !layer.show || layer.show.includes(key))) {
                actions.push(animate(node, tracks[i], cycle, !!layer.turn))
            }
        })
        for (const action of actions) action.id = 'action'
        return actions
    }

    function animations() {
        return root.getAnimations?.({ subtree: true }) ?? []
    }

    // Retire a spinning contour at the nearest equivalent angle ahead of it.
    function stop(animation: Animation, changing: boolean) {
        const effect = animation.effect as KeyframeEffect | null
        const target = effect?.target
        if (!target || !changing || staticOnly() || !icon.transition) return animation.cancel()
        const layer = icon.layers[nodes.indexOf(target as SVGPathElement)]
        if (layer?.turn && animation.commitStyles) {
            animation.commitStyles()
            animation.cancel()
            void win.getComputedStyle(target).transform
            return
        }
        const style = win.getComputedStyle(target)
        const frame = { transform: style.transform, d: style.getPropertyValue('d'), strokeWidth: style.strokeWidth }
        const symmetry = layer?.cycles?.[current]?.symmetry
        const progress = effect?.getComputedTiming().progress
        animation.cancel()
        const duration = icon.transition.duration / speed
        if (symmetry && typeof progress === 'number') {
            const turn = Math.ceil(progress * symmetry) * 360 / symmetry
            start(target, [
                { d: frame.d, transform: 'rotate(' + progress * 360 + 'deg)', easing: 'ease-out' },
                { d: frame.d, transform: 'rotate(' + turn + 'deg)', offset: 0.65, easing: 'ease-out' },
                { d: 'path("' + layer.d + '")', transform: 'rotate(' + turn + 'deg)' },
            ], { duration })
        } else start(target, [frame, {}], { duration, easing: 'ease-out' })
    }

    function apply(next: string, retime = false) {
        const previous = current
        const pose = icon.states?.[next]
        const repeat = !staticOnly() && (pose?.loop === 'optional' ? !!options.loop :
            !!pose?.loop || (!!options.loop && (!icon.states || (!options.state && next === icon.default))))
        const reset = next !== previous || repeat !== repeating || retime
        if (reset) {
            for (const animation of animations()) {
                if (animation.effect?.getComputedTiming().endTime === Infinity) stop(animation, next !== previous)
            }
        }
        current = next
        repeating = repeat
        paint()
        if (repeat && reset) run(true)
        if (!staticOnly() && previous !== next) {
            const impact = icon.impact?.[pose?.end ? 'end' : 'start']
            if (impact && (!impact.from || impact.from === previous)) animate(root, impact).id = 'impact'
        }
    }

    // Only the newest request survives the finite action and the optional hold.
    async function schedule(retime = false) {
        const ticket = ++revision
        win.clearTimeout(timer)
        const next = requested(icon, options)
        if (staticOnly()) {
            for (const animation of animations()) animation.cancel()
            return apply(next)
        }
        const pending = animations().filter(animation => animation.playState !== 'finished'
            && animation.effect?.getComputedTiming().endTime !== Infinity)
        if (pending.length) await Promise.allSettled(pending.map(animation => animation.finished))
        if (ticket !== revision) return
        if (delay && next !== current) timer = win.setTimeout(() => apply(next, retime), delay)
        else apply(next, retime)
    }

    function preference() { void schedule() }
    reduced?.addEventListener('change', preference)
    paint()
    if (!hydrate) svg.replaceChildren(root)
    apply(current)

    return {
        async play() {
            if (destroyed || (repeating && !icon.states?.[current]?.loop) || staticOnly() ||
                animations().some(a => a.id === 'action' && a.effect?.getComputedTiming().endTime !== Infinity)) return
            const actions = run(false)
            if (actions.length) {
                void schedule()
                await Promise.allSettled(actions.map(action => action.finished))
            }
        },
        update(changes) {
            if (destroyed) return
            options = { ...options, ...changes }
            const oldSpeed = speed
            const oldDelay = delay
            speed = positive(options.speed, 1)
            delay = positive(options.delay, 0)
            const continuous = icon.states?.[current]?.loop &&
                icon.layers.every(layer => !layer.motion || layer.cycles?.[current])
            if (continuous && oldSpeed !== speed) {
                for (const animation of animations()) {
                    if (animation.id === 'cycle') animation.updatePlaybackRate(speed)
                }
            }
            void schedule(!continuous && (speed !== oldSpeed || delay !== oldDelay))
        },
        destroy() {
            destroyed = true
            revision++
            win.clearTimeout(timer)
            reduced?.removeEventListener('change', preference)
            for (const animation of owned) animation.cancel()
            owned.clear()
            // Hydrated paths belong to the renderer and may still be fading out.
            if (!hydrate) root.remove()
        },
    }
}

