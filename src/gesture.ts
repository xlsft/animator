import type { Layer, Playback } from './types.js'

/** Pick a visible gesture for the displayed pose, independently of the requested next pose. */
export function gestureFor(part: Playback & Partial<Pick<Layer, 'show' | 'endD'>>, key: string, end = false, explicit = false) {
    if (part.show && !part.show.includes(key)) return
    if (part.actions && Object.hasOwn(part.actions, key)) return part.actions[key]
    if (explicit || (end && part.endD && part.motion?.frames.some(frame => frame.d))) return
    return part.motion
}
