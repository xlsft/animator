---
name: animate-icons
description: Author, adapt and verify JSON SVG icons for @xlsft/animator. Use for one-shot gestures, named states, loops, path morphs, local Iconify geometry and GIF previews.
---

# Animate icons

Inspect the target project's catalog and search for an existing definition before drawing. Preserve public names, defaults and boolean shortcuts when editing. Use one lowercase kebab-case JSON file per icon in the configured directory. In this checkout, add examples under `examples/` and check the contract in `src/types.ts`.

## Choose the behavior

- **Gesture**. Put `motion` on the moving layer or the whole icon. Start and finish in the resting pose, allowing full rotations. See [layers](../../../examples/layers.json) for staggered motion.
- **Persistent state**. Name the observable poses in `states`, set `default`, and supply `transition.duration` in ms and `transition.easing`. Set `active` only when a boolean has a clear destination. See [check](../../../examples/check.json).
- **Combined behavior**. Keep both in one definition. A tap can call `play()` while the application sets `state`. During the gesture the latest request wins. Keep success and failure under application control.
- **State gestures**. Use `actions[stateName]` on the group or a visible layer to override `motion` for that pose. Match the first and last frame to that pose. During a named loop only explicit actions run on `play()`. Keep the action on a separate layer when the cycle must stay visible.
- **Loop**. Set the pose's `loop` to `true` for continuous work or `"optional"` for an opt-in effect. Put the repeating track in `layer.cycles[stateName]`. Match the seam, including direction and speed. See [gauge](../../../examples/gauge.json) for a fixed pivot, three positions and a delayed high-state tremor.

## Draw the parts

Work in a 24 × 24 viewBox with 2-unit strokes and round caps. Leave room for caps and overshoot. Use a local `d` or reference a zero-based `path` with a top-level `source` such as `vadivam:square`. Inspect the collection body first. Only path data is resolved. Split compound contours when parts need independent motion.

Anchor hinges and needles at their physical pivot with `origin` in px. Prefer a fixed silhouette and a moving detail. Use the same commands, point order and arc flags for `d` and `endD`. In motion frames wrap path data as CSS `path("…")`. For a drawn stroke set `draw` just above its length and mark the destination pose `end: true`. Use `show` for mutually exclusive glyphs and `turn` for state-specific transforms.

Each track needs `duration`, `delay`, `easing` and at least two frames with `transform`. Use `none` for path-only motion. Keep offsets increasing. When scaling an individual stroke by s, use `strokeWidth` of 2/s. Check intermediate frames for collisions.

## Verify

From this checkout run `npm ci` if needed, then `npm run build`. Run the helper below with a new output path. It resolves local Iconify references, checks poses and tracks, and renders both speeds.

```sh
node .agents/skills/animate-icons/scripts/preview.mjs examples/gauge.json /tmp/gauge.gif
```

Check 16, 24 and 32 px in the consuming application. Confirm the initial server-rendered pose, reduced motion, a repeated click and two state changes during playback. Exit loops into each result. Compare the browser with the GIF, especially for custom easing. Run `npm test` for changes in this checkout. Keep generated previews outside the catalog.
