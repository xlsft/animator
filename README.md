<p align="center">
  <a href="https://github.com/xlsft/animator"><img src="https://raw.githubusercontent.com/xlsft/animator/main/docs/assets/banner.gif?v=e21b8ef54af1" alt="xlsft’s animator. A point follows a changing Bézier curve on a blueprint." width="100%"></a>
</p>

**xlsft\`s animator** animates SVG graphics with TypeScript. Morph a curve, draw a chart line by line, or bring a logo to life. Describe paths, layers and keyframes in JSON, then use your application state to trigger transitions or loop a sequence.

The TypeScript core has no runtime dependencies. React, Svelte, Vue, Nuxt and offline GIF rendering are separate entry points.

[Get started](#get-started) / [Playback](#playback) / [React](#react) / [Svelte](#svelte) / [Vue](#vue) / [Nuxt](#nuxt) / [Iconify](#iconify) / [Previews](#previews)

## Get started

```sh
npm install @xlsft/animator
```

Start with a button and an empty SVG. The button owns the accessible label and pressed state.

```html
<button id="task" aria-pressed="false">
  <svg width="24" height="24"></svg> Complete
</button>
```

Save [check.json](https://github.com/xlsft/animator/blob/main/examples/check.json) next to your script. The first path draws a box. The second reveals the check as the state changes.

```json
{
  "origin": "12px 12px",
  "default": "empty",
  "active": "checked",
  "states": {
    "empty": {},
    "checked": { "end": true }
  },
  "transition": { "duration": 300, "easing": "ease-in-out" },
  "layers": [
    { "d": "M3 9Q3 3 9 3H15Q21 3 21 9V15Q21 21 15 21H9Q3 21 3 15Z" },
    { "d": "M8 12L11 15L16 9", "draw": 13 }
  ]
}
```

```ts
import { createAnimator } from '@xlsft/animator'
import check from './check.json'

const button = document.querySelector<HTMLButtonElement>('#task')!
const icon = createAnimator(button.querySelector('svg')!, check)

button.onclick = () => {
  const done = button.getAttribute('aria-pressed') !== 'true'
  button.setAttribute('aria-pressed', String(done))
  icon.update({ state: done ? 'checked' : 'empty' })
}
```

Call `icon.destroy()` when the host unmounts. The SVG inherits `currentColor` and uses a 24 × 24 viewBox.

## Playback

| Intent | Definition | Controller |
| --- | --- | --- |
| Run a gesture once | Add a `motion` track to the whole SVG or a layer | `await icon.play()` |
| Keep a pose | Declare `states`, `default` and `transition` | `icon.update({ state: 'checked' })` |
| Toggle between two states | Set `active` to the second state’s name | `icon.update({ active: true })` |
| Play a different gesture for each state | Set `actions[stateName]` on the whole SVG or a layer | `await icon.play()` |
| Repeat a gesture | Supply a motion track | `icon.update({ loop: true, delay: 500 })` |
| Spin until work finishes | Give a state `loop: true` and a layer a matching `cycles` track | Switch to that state, then send the result |
| Adjust tempo | Durations are in milliseconds | `icon.update({ speed: 1.5 })` |

A state requested during a one-shot gesture waits for it to finish. If several requests arrive, the most recent wins. A named state takes precedence over `active`. Delay controls the gap between gestures or the wait before switching state. Reduced motion keeps the requested pose visible.

For a path morph, keep the same SVG commands in `d` and `endD`. Use `show` for layers that only appear in particular states. See the [definition types](https://github.com/xlsft/animator/blob/main/src/types.ts) for every field.

### State-specific gestures

`play()` uses the displayed state. Set `actions` on a shared layer to give the same path a different gesture in each pose. For example, this layer grows in front and recedes in back.

```ts
const layer = {
    d: 'M6 6H18V18H6Z',
    origin: '12px 12px',
    actions: {
        front: {
            duration: 360, delay: 0, easing: 'ease-in-out',
            frames: [1, 1.2, 1].map(s => ({ transform: `scale(${s})`, strokeWidth: 2 / s })),
        },
        back: {
            duration: 420, delay: 0, easing: 'ease-in-out',
            frames: [1, 0.8, 1].map(s => ({ transform: `scale(${s})`, strokeWidth: 2 / s })),
        },
    },
}
```

Each visible layer and the group select their own track. A matching action overrides `motion`. Hidden layers stay idle. During a named loop only explicit actions play over the running cycle. The cycle continues underneath. A gesture leaves the state intact and the newest queued state takes effect once it finishes.

## React

React 18 and 19 can hydrate the server-rendered SVG. Keep the definition stable between renders. Replacing it starts a new controller.

```tsx
'use client'

import { useState } from 'react'
import { Animator } from '@xlsft/animator/react'
import check from './check.json'

export function Complete() {
  const [done, setDone] = useState(false)
  return (
    <button aria-pressed={done} onClick={() => setDone(!done)}>
      <Animator icon={check} active={done} size={24} />
      Complete
    </button>
  )
}
```

Use `createCatalog({ check })` for name-based rendering. A ref from `useRef<Handle>(null)` exposes `ref.current?.play()` on animations with a gesture.

## Svelte

The Svelte 5 entry (5.60.2 and later) provides the component source for Svelte-aware bundlers and compiled server and browser builds. The controller takes over the initial paths on mount.

```svelte
<script lang="ts">
  import { Animator } from '@xlsft/animator/svelte'
  import check from './check.json'

  let done = $state(false)
</script>

<button aria-pressed={done} onclick={() => done = !done}>
  <Animator icon={check} active={done} size={24} />
  Complete
</button>
```

For gestures, declare `let player: Handle` with `Handle` imported as a type from the Svelte entry. Use `bind:this={player}` on the component and call `player.play()` from an event handler.

## Vue

With Vue 3.5+, the first pose renders on the server. Animation starts after mount.

```vue
<script setup lang="ts">
import { ref } from 'vue'
import { Animator } from '@xlsft/animator/vue'
import check from './check.json'

const done = ref(false)
</script>

<template>
  <button :aria-pressed="done" @click="done = !done">
    <Animator :icon="check" :active="done" size="24" />
    Complete
  </button>
</template>
```

Use `createCatalog({ check })` from the same entry point for a component that accepts `name="check"`. For gestures, type the template ref with `Handle` and call `play()`.

## Nuxt

```ts
export default defineNuxtConfig({
  modules: ['@xlsft/animator/nuxt'],
  animator: { dir: 'assets/icons', previews: false },
})
```

Place `check.json` under `assets/icons` relative to `srcDir` (usually `app/assets/icons` in Nuxt 4). The module generates a typed catalog and registers the component.

```vue
<AnimatedIcon name="check" state="checked" />
```

## Iconify

Reuse paths from a locally installed collection. With `@iconify-json/vadivam` installed, you can address its first path by index.

```ts
import { resolveIcon } from '@xlsft/animator'
import { icons } from '@iconify-json/vadivam'

const chart = resolveIcon({
  source: 'vadivam:chart-line',
  origin: '12px 12px',
  layers: [{ path: 0 }],
}, { vadivam: icons })
```

The resolver reads zero-based `<path d>` contours. It does not import styles, transforms or other SVG elements. In Nuxt, set `animator.collections` to `['vadivam']` to resolve sources at build time.

## Authoring SVG animations

The [animated blueprint](https://github.com/xlsft/animator/blob/main/docs/assets/banner.svg) uses [one motion track](https://github.com/xlsft/animator/blob/main/examples/bezier.json). The [banner generator](https://github.com/xlsft/animator/blob/main/docs/banner.cjs) samples the curve with Animator and draws its handles and tracing point at each frame.

The [animate-icons skill](https://github.com/xlsft/animator/blob/main/.agents/skills/animate-icons/SKILL.md) covers path morphs, pivots, loops and playback checks. In a checkout, run `npm ci` and `npm run build`, then validate an icon and render it with the same helper used for the examples below.

```sh
node .agents/skills/animate-icons/scripts/preview.mjs examples/gauge.json gauge.gif
```

## Previews

| One shot / [layers.json](https://github.com/xlsft/animator/blob/main/examples/layers.json) | Named states / [gauge.json](https://github.com/xlsft/animator/blob/main/examples/gauge.json) |
| --- | --- |
| ![Layers separate and settle back into a stack](https://raw.githubusercontent.com/xlsft/animator/main/docs/assets/layers.gif?v=bf5eac2880eb) | ![Gauge needle moves through low, mid and high and vibrates at high](https://raw.githubusercontent.com/xlsft/animator/main/docs/assets/gauge.gif?v=3a7058c3e7dc) |

Both GIFs play at normal speed and half speed. Each short segment plays a gesture immediately before its longer state segment. States without a gesture get a single long segment. The high-state tremor runs for three cycles.

Install `sharp` and run this in Node.js to share a GIF without starting a browser.

```js
import { render } from '@xlsft/animator/preview'
import check from './check.json' with { type: 'json' }

await render('check', check, 'check.gif')
```

In Nuxt, `previews: true` caches GIFs under the build directory and adds local links to the generated catalog.

[Contributing](https://github.com/xlsft/animator/blob/main/CONTRIBUTING.md) / [Discussions](https://github.com/xlsft/animator/discussions) / [MIT](https://github.com/xlsft/animator/blob/main/LICENSE)
