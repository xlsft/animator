import type { Component } from 'svelte'
import type { Definition, Options } from './index.js'

export interface Props extends Options {
    icon: Definition
    size?: string | number
}

export interface Handle {
    play(): Promise<void>
}

export declare const Animator: Component<Props, Handle>
