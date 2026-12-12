import { defineComponent, h, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { PropType, VNode } from 'vue'
import { attributes, createAnimator, paths } from './index.js'
import type { Definition, Options, Animator as Controller } from './index.js'

const props = {
    size: { type: [String, Number], default: '1em' },
    state: String,
    active: Boolean,
    loop: Boolean,
    speed: Number,
    delay: Number,
}

export interface Handle {
    play(): Promise<void>
}

export const Animator = defineComponent({
    name: 'Animator',
    props: { ...props, icon: { type: Object as PropType<Definition>, required: true } },
    setup(props, { expose }) {
        const element = ref<SVGSVGElement>()
        const options = (): Options => ({
            state: props.state, active: props.active, loop: props.loop, speed: props.speed, delay: props.delay,
        })
        let controller: Controller | undefined
        function mount() {
            controller?.destroy()
            controller = createAnimator(element.value!, props.icon, options())
        }
        onMounted(mount)
        watch(() => props.icon, mount, { flush: 'post' })
        watch(options, opts => controller?.update(opts), { flush: 'post' })
        onBeforeUnmount(() => controller?.destroy())
        expose({ play: async () => controller?.play() } satisfies Handle)

        // Freeze the initial SVG tree. The controller owns subsequent path changes.
        const group = h('g', { style: { transformOrigin: props.icon.origin } },
            paths(props.icon, options()).map(attrs => h('path', attrs)))
        return () => h('svg', { ...attributes, width: props.size, height: props.size, ref: element }, [group])
    },
})

export type CatalogComponent<C extends Record<string, Definition>> = {
    new <N extends keyof C>(): Handle & {
        $props: Omit<Options, 'state'> & {
            name: N
            state?: keyof NonNullable<C[NoInfer<N>]['states']> & string
            size?: string | number
        }
        $el: SVGSVGElement
    }
}

/** Create a typed, name-based component for a local catalog. */
export function createCatalog<const C extends Record<string, Definition>>(catalog: C): CatalogComponent<C> {
    return defineComponent({
        name: 'AnimatedIcon',
        props: { ...props, name: { type: String, required: true } },
        setup(props, { expose }) {
            const component = ref<Handle>()
            expose({ play: async () => component.value?.play() } satisfies Handle)
            return (): VNode | null => {
                const { name, ...options } = props
                if (!Object.hasOwn(catalog, name)) return null
                return h(Animator, { ...options, icon: catalog[name], ref: component })
            }
        },
    }) as unknown as CatalogComponent<C>
}

