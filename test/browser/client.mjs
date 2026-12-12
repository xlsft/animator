import { createElement, createRef } from 'react'
import { hydrateRoot } from 'react-dom/client'
import { flushSync } from 'svelte'
import { createClassComponent } from 'svelte/legacy'
import { createSSRApp, h, ref, shallowRef } from 'vue'
import { Animator as ReactIcon } from '@xlsft/animator/react'
import { Animator as VueIcon } from '@xlsft/animator/vue'
import { Animator as SvelteIcon } from '@xlsft/animator/svelte'

const node = document.querySelector('main')
const props = window.initial
const adapters = {
    react() {
        const ref = createRef()
        const view = () => createElement(ReactIcon, { ...props, ref })
        const app = hydrateRoot(node, view())
        return {
            play: () => ref.current.play(),
            update: data => { Object.assign(props, data); app.render(view()) },
            destroy: () => app.unmount(),
        }
    },
    vue() {
        const player = ref()
        const current = shallowRef(props)
        const app = createSSRApp({ render: () => h(VueIcon, { ...current.value, ref: player }) })
        app.mount(node)
        return {
            play: () => player.value.play(),
            update: data => { current.value = { ...current.value, ...data } },
            destroy: () => app.unmount(),
        }
    },
    svelte() {
        const app = createClassComponent({ component: SvelteIcon, target: node, props, hydrate: true })
        flushSync()
        return {
            play: () => app.play(),
            update: data => flushSync(() => app.$set(data)),
            destroy: () => app.$destroy(),
        }
    },
}
window.player = adapters[window.framework]()
