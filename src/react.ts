'use client'

import { createElement, forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import type { ReactElement, RefAttributes } from 'react'
import { attributes, createAnimator, paths } from './index.js'
import type { Definition, Options, Animator as Controller } from './index.js'

export interface Handle {
    play(): Promise<void>
}

export interface Props extends Options {
    icon: Definition
    size?: string | number
}

const { 'stroke-width': strokeWidth, 'stroke-linecap': strokeLinecap, 'stroke-linejoin': strokeLinejoin, ...svg } = attributes

/** Render the initial pose during SSR, then hand the group to the DOM controller. */
export const Animator = forwardRef<Handle, Props>(function Animator(
    { icon, size = '1em', state, active, loop, speed, delay }, ref,
) {
    const element = useRef<SVGSVGElement>(null)
    const controller = useRef<Controller | undefined>(undefined)
    const [group] = useState(() => createElement('g', { style: { transformOrigin: icon.origin } },
        paths(icon, { state, active, speed }).map((path, key) => createElement('path', {
            key, d: path.d, style: path.style,
            strokeDasharray: path['stroke-dasharray'], strokeDashoffset: path['stroke-dashoffset'],
        }))))

    useEffect(() => {
        controller.current = createAnimator(element.current!, icon, { state, active, loop, speed, delay })
        return () => {
            controller.current?.destroy()
            controller.current = undefined
        }
    }, [icon])
    useEffect(() => {
        controller.current?.update({ state, active, loop, speed, delay })
    }, [state, active, loop, speed, delay])
    useImperativeHandle(ref, () => ({ play: async () => controller.current?.play() }), [])

    return createElement('svg', {
        ...svg, strokeWidth, strokeLinecap, strokeLinejoin, width: size, height: size, ref: element,
    }, group)
})

/** Bind a catalog and narrow state suggestions to the selected icon. */
export function createCatalog<const C extends Record<string, Definition>>(catalog: C) {
    return forwardRef<Handle, Omit<Props, 'icon'> & { name: string }>(function AnimatedIcon({ name, ...props }, ref) {
        if (!Object.hasOwn(catalog, name)) return null
        return createElement(Animator, { ...props, icon: catalog[name], ref })
    }) as <N extends keyof C>(props: Omit<Props, 'icon' | 'state'> & RefAttributes<Handle> & {
        name: N
        state?: keyof NonNullable<C[NoInfer<N>]['states']> & string
    }) => ReactElement | null
}
