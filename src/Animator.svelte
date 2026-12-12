<script>
    import { untrack } from 'svelte'
    import { attributes, createAnimator, paths } from './index.js'

    let { icon, size = '1em', state, active, loop, speed, delay } = $props()
    let element
    let controller
    const options = () => ({ state, active, loop, speed, delay })
    const initial = untrack(() => ({ origin: icon.origin, layers: paths(icon, options()) }))

    $effect(() => {
        const definition = icon
        untrack(() => {
            controller = createAnimator(element, definition, options())
        })
        return () => controller.destroy()
    })

    $effect(() => {
        controller.update(options())
    })

    export async function play() {
        await controller?.play()
    }
</script>

<svg {...attributes} width={size} height={size} bind:this={element}>
    <g style:transform-origin={initial.origin}>
        {#each initial.layers as layer}
            <path d={layer.d}
                stroke-dasharray={layer['stroke-dasharray']}
                stroke-dashoffset={layer['stroke-dashoffset']}
                style:transform-origin={layer.style.transformOrigin}
                style:transform={layer.style.transform}
                style:opacity={layer.style.opacity}
                style:transition-property={layer.style.transitionProperty}
                style:transition-duration={layer.style.transitionDuration}
                style:transition-timing-function={layer.style.transitionTimingFunction}
            />
        {/each}
    </g>
</svg>
