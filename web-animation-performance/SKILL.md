---
name: web-animation-performance
description: Plan, build, fix and review web animations so they hold 60fps and never shift the layout. Classifies every animated property by rendering cost (composite, paint, layout), swaps expensive ones for transform/opacity/FLIP, keeps DOM reads apart from writes, manages compositor layers, builds complex sequences as one scrubbable timeline measured from the DOM, handles scroll-driven motion, reduced motion and CLS, and verifies the result with a bundled linter. Use this skill whenever the task involves any animation, transition or motion on a web page, such as page-load or hero sequences, micro-interactions, accordions, modals, carousels, parallax, scroll effects, drag and gestures, or when the user mentions jank, stutter, dropped frames, laggy scrolling, repaint, reflow, relayout, layout thrashing, will-change, GPU layers, GSAP, Motion/Framer Motion, CSS transitions or keyframes, the Web Animations API or View Transitions. Use it even if the user does not say "performance".
---

# Web animation performance

Most janky animations are not slow because of the animation library. They are slow because every frame asks the browser to redo work it could have skipped: recalculating layout, repainting large areas, or measuring the page in the middle of changing it. This skill is a working method for building motion that stays cheap per frame, does not move the layout under the reader, and still feels rich.

Use it both when writing new motion and when reviewing or fixing existing code. For a single small effect (one hover state, one transition), steps 2, 6 and 8 are usually all you need; open the references only for bigger work.

## The frame budget in one minute

At 60 Hz the browser has 16.7 ms per frame (8.3 ms at 120 Hz), and JavaScript, style, layout, paint and compositing all share it. Each animated property decides which of these stages must run again on every frame:

| Stage that reruns | Typical properties | Cost per frame |
|---|---|---|
| Composite only | `transform`, `opacity` | Cheapest. CSS/WAAPI animations of these can run on the compositor thread, so they stay smooth even while the main thread is busy |
| Paint + composite | `color`, `background-color`, `box-shadow`, `border-radius`, `clip-path`, `filter`, `background-position` | Repaints the element's pixels. Fine on small elements for short moments, expensive on large areas |
| Layout + paint + composite | `width`, `height`, `top`/`left`, `margin`, `padding`, `font-size`, `border-width`, `inset`, `gap`, grid/flex sizing | Recomputes geometry of the element and often its ancestors and siblings, then repaints. Avoid animating these |

Two consequences shape everything below:

- **What you animate matters more than how.** A `transform` tween in any library beats a `height` tween in the fastest one.
- **JavaScript-driven animations (GSAP, Motion's JS path, `requestAnimationFrame` loops) run on the main thread.** Even when they only touch `transform`, a long task elsewhere stalls them. Keep the main thread free during motion, and prefer CSS or WAAPI for simple fire-and-forget effects.

The full property table, including engine differences and the list of DOM reads that force layout, is in `references/property-costs.md`.

## Workflow

Follow these steps in order. For a one-line hover effect they take seconds; for a page-load sequence or a scroll scene they are the difference between smooth and janky.

### 1. Write down the motion plan

Before writing code, list every moving thing: element, property, trigger (load, hover, click, scroll, scrub, drag), duration, and what happens with reduced motion. Do it in a short comment or in your reply. Problems are cheap to spot here: two effects that fight over the same `transform`, a "slide in" that secretly animates `left`, a scroll effect that needs a measurement on every frame.

Plan entering and leaving separately. When something opens and closes, or shows and hides, both directions need motion unless you decide otherwise and say why. An element hidden with `hidden` or `display: none` cannot animate out by itself: play the exit first, then hide it.

### 2. Classify each property and choose the cheapest equivalent

Look up each property's stage (table above or `references/property-costs.md`). For anything that triggers layout, use the equivalent that does not:

| Instead of animating | Animate | Notes |
|---|---|---|
| `top` / `left` / `margin` to move | `transform: translate()` | Identical look, no layout |
| `width` / `height` to grow or shrink | `transform: scale()` with counter-scale on children, or `clip-path: inset()` reveal | Counter-scale keeps text undistorted; `clip-path` keeps it unscaled but repaints |
| Size or position change between two layouts (expand card, reorder list, shared element) | FLIP: measure first and last box, apply the inverse `transform`, animate it to none | Library versions: Motion `layout` / `layoutId`, GSAP Flip, the View Transitions API |
| `font-size` | `transform: scale()` on the text box | Reserve the final size in layout |
| `box-shadow` intensity | `opacity` of a pseudo-element that carries the final shadow | Paint happens once |
| `background-color` of a large area | `opacity` of an overlay layer | Same for gradients |
| `filter: blur()` on a large area | Cross-fade to a pre-blurred copy | Blur cost grows with radius and area |
| Expand/collapse to `height: auto` | See the accordion recipe in `references/recipes.md` | Every option has a trade-off; choose consciously |

Sometimes the layout version is acceptable: a small, isolated element (`contain: layout paint` or its own subtree), a short duration, nothing else animating at that moment. When you choose it, say so in the motion budget (step 10) with the reason. That is very different from animating layout by accident.

### 3. Keep reads and writes apart

Reading geometry (`getBoundingClientRect()`, `offsetWidth`, `scrollTop`, `getComputedStyle()` and similar) right after changing styles forces the browser to do layout immediately, synchronously, in the middle of your script. Do it in a loop and you get layout thrashing: one full layout per iteration.

- Measure everything first, then write everything. When a loop needs both, split it into two loops.
- Measure once, at setup and when the layout really changes (`ResizeObserver`, font loading, viewport size), not on every frame or every scroll event.
- Inside `requestAnimationFrame` callbacks, scroll handlers and pointer handlers, only write. Use values measured earlier, or values the event already gives you (`event.clientX`).
- Batch DOM writes into one `requestAnimationFrame` per frame rather than writing from several handlers.

### 4. Make scroll and pointer handlers cheap

- Do not measure elements in a `scroll` handler to decide whether they are visible. Use `IntersectionObserver`.
- For effects tied to scroll position (progress bars, parallax, reveal-on-scroll), prefer CSS scroll-driven animations (`animation-timeline: scroll()` / `view()`), feature-detected with `@supports`. They run off the main thread where supported. Otherwise use one throttled reader (or ScrollTrigger) that computes progress from cached measurements.
- Mark `touchstart`, `touchmove` and `wheel` listeners `{ passive: true }` unless they must call `preventDefault()`.
- Prefer `position: sticky` over JavaScript pinning when the design allows it.
- Do not hijack scrolling (custom smooth scroll, snapping that fights the user) unless the product really needs it; it breaks expectations and accessibility.

Recipes for these patterns are in `references/recipes.md`.

### 5. Promote layers deliberately

A compositor layer lets the browser move an element without repainting it, but every layer costs GPU memory (about width × height × 4 bytes, times the device pixel ratio squared) and management time.

- Use `will-change: transform` (or `opacity`) only on elements that are about to animate, and remove it when they stop. Keep it permanently only on things that animate continuously.
- Never apply `will-change` to many elements at once (`*`, every list item). Setting it in `:hover` is usually too late to help.
- Watch for layer explosion: elements overlapping a composited element may be promoted too. Check DevTools Layers when there are many moving parts.
- Use `contain: layout paint` (or `content-visibility: auto` for off-screen sections) to keep a change from invalidating the rest of the page.

### 6. Never let motion shift the layout

Cumulative Layout Shift counts elements whose layout position changes. Transforms do not count; layout changes do.

- The final layout must exist from the first frame. Entrance animations start from an offset applied with `transform` (and/or `opacity`) and end at `transform: none`, so nothing around them moves.
- If an element has to change its geometry during a sequence, hide it while it does so with `visibility: hidden`, not only `opacity: 0`. Elements with `opacity: 0` still count for layout shift; hidden ones do not.
- Never start the largest element above the fold (the headline or hero image: the likely LCP element) from `opacity: 0` or `visibility: hidden`. The browser records LCP only when that element is painted, so fading it in, or keeping it hidden until an animation library loads, delays LCP by the whole wait. Keep it visible from the first paint and bring it in with `transform`, colour or clipping instead.
- Reserve space for anything that arrives late (images with dimensions, fonts with metric-matched fallbacks or `font-display: optional`).
- Do not hide primary content until JavaScript runs. If the script fails or loads late, content must still be visible: gate the "before" state on a class that the script adds, or give it a CSS-only fallback that finishes the animation after a timeout.

### 7. Build complex sequences as one timeline

Page-load sequences, scroll scenes and multi-step interactions get hard to reason about when they are a tangle of `setTimeout` calls and class toggles. Treat them as one timeline:

- **Pick the lightest engine that does the job.** A sequence that only plays forward once can be plain CSS: stage times as custom properties in one place, `animation-delay` taken from them, and a class that jumps to the final state. It starts on the first frame with no library to download. Use a JavaScript timeline when you need scrubbing, reversing, positions measured at runtime or rebuilding on resize.

- **One source of truth.** A single master timeline (GSAP timeline, a WAAPI group driven by one clock, or a progress value from 0 to 1), with labeled stages. Stage times are points on it.
- **The timeline owns every property it changes.** Animate inline styles over a CSS base state instead of toggling classes mid-sequence. Then it can be reversed, scrubbed, paused or jumped to the end, and reverting it restores the original page.
- **Positions come from the DOM.** Measure real elements (relative to the container) to place things, never hard-coded pixel coordinates. When the container size or fonts change, rebuild the timeline and seek back to the same progress, so it works at every width and in every language.
- **The user is never blocked.** Primary content is readable immediately; any interaction (scroll, click, key) fast-forwards the intro; nothing important waits for the animation.
- **Pause what nobody sees.** Stop infinite or ambient loops when the section is off-screen (`IntersectionObserver`) or the tab is hidden.
- **Clean up.** Kill or revert timelines, observers and listeners when the component unmounts (`gsap.context()` / `useGSAP`, effect cleanups).

A worked pattern for a page-load sequence is in `references/recipes.md`.

### 8. Respect reduced motion and every device

- Under `prefers-reduced-motion: reduce`, remove motion that is not essential (parallax, large movement, autoplay loops) and show the final state. Keep state changes understandable with instant changes or short opacity fades.
- Nothing may flash more than three times per second (WCAG 2.3.1).
- Do not fade text in through partial opacity when you can avoid it. Mid-animation it fails contrast and is hard to read; reveal with `transform`, clipping or an instant switch.
- Drive motion by time, not by frame count, so it runs at the same speed at 60 Hz and 120 Hz.
- On weak devices, simplify the effect (fewer elements, no blur, shorter distances) instead of accepting dropped frames.

### 9. Use the library's cheap path

Each library has a fast path and a few traps. Read only the section you need in `references/libraries.md`: CSS transitions and keyframes, the Web Animations API, GSAP, Motion for React, and the View Transitions API.

### 10. Verify, then report a motion budget

Run the bundled linter over the files you touched. It catches animated layout properties, reads after writes in loops and frame callbacks, measurements in scroll handlers, blanket `will-change`, `transition: all` and missing reduced-motion handling:

```bash
node <skill-dir>/scripts/lint-animations.mjs src/          # human-readable report
node <skill-dir>/scripts/lint-animations.mjs src/ --json   # machine-readable
```

It is a regex-based smoke detector, not a proof: fix or consciously justify each finding (a justified line can carry an `animation-lint-ignore` comment with the reason). Also check the parts a linter cannot see. When you can run a browser, record a DevTools Performance trace with 4× CPU throttling and confirm that frames during the animation show no purple Layout or large green Paint blocks; the Rendering panel's Paint flashing, Layer borders and Layout Shift Regions show the rest. When you cannot, say which checks remain for the user.

End your reply with a short motion budget, so the reviewer can see the cost of every effect at a glance:

```
Motion budget
- <element>: <property> → <stage: composite | paint | layout> (<why it's acceptable>)
- Measurements: <what is measured, and when: setup / resize / per interaction>
- Layers: <what gets will-change or its own layer, and when it's released>
- Reduced motion: <what the user sees instead>
- Verified: <linter result; what was checked in DevTools or is left to check>
```

## Example

**Request:** "The cards on our pricing page slide in when you scroll down, but scrolling is choppy on phones."

**Found:** a `scroll` listener calls `getBoundingClientRect()` on each card and then sets `card.style.top`; cards have `transition: all 0.6s`; every card has `will-change: transform` permanently; no reduced-motion handling.

**Fixed:** an `IntersectionObserver` adds an `is-visible` class once per card; cards start at `transform: translateY(24px); opacity: 0` and transition only `transform` and `opacity`; `will-change` is removed; `@media (prefers-reduced-motion: reduce)` shows the cards without movement.

```
Motion budget
- Pricing cards: transform, opacity → composite (CSS transition, runs off the main thread)
- Measurements: none per frame; IntersectionObserver reports visibility
- Layers: promoted by the browser only while the transition runs; no permanent will-change
- Reduced motion: cards are visible at once, no movement
- Verified: linter clean; scroll trace at 4× throttling shows no Layout during scrolling
```
