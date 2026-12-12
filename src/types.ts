/** A transform stop with an optional time and stroke correction. */
export interface Frame {
    transform: string
    d?: string
    opacity?: number
    offset?: number
    strokeWidth?: number
}

/** Local keyframes and timing in milliseconds. */
export interface Track {
    frames: Frame[]
    duration: number
    delay: number
    easing: string
}

/** One-shot gestures on an icon or a layer. */
export interface Playback {
    /** Default gesture. A matching state action takes precedence. */
    motion?: Track
    actions?: Record<string, Track>
}

export interface Layer extends Playback {
    d: string
    origin?: string
    /** State-specific repeating tracks. Only the transform repeats when d is fixed. */
    cycles?: Record<string, Track & { d?: string, symmetry?: number }>
    start?: string
    end?: string
    endD?: string
    /** Dash length in SVG units for a stroke drawn from start to end. */
    draw?: number
    /** Retract a visible stroke along its fixed path when active. */
    reverse?: boolean
    /** Restrict visibility to named poses. */
    show?: string[]
    /** Override the endpoint transform for individual poses. */
    turn?: Record<string, string>
}

export interface Pose {
    end?: boolean
    /** Optional cycles require the caller to enable the loop prop. */
    loop?: boolean | 'optional'
}

/** A local contour or a zero-based path in a local Iconify source. */
export type Input = Definition<Layer | (Omit<Layer, 'd'> & { path: number })> & { source?: string }

/** Resolved definitions always have a concrete path on every layer. */
export type Definition<L = Layer> = Playback & { origin: string, layers: L[] } & ({
    states?: undefined
    default?: undefined
    active?: undefined
    transition?: undefined
    impact?: undefined
} | {
    default: string
    /** Legacy active=true destination, when supported. */
    active?: string
    states: Record<string, Pose>
    transition: { duration: number, easing: string }
    impact?: Partial<Record<'start' | 'end', Track & { from?: string }>>
})
