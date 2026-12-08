# Library notes

Read only the section for the tool the project uses. Each section has the fast path, the traps, reduced motion and cleanup.

## Contents

1. CSS transitions and keyframes
2. Web Animations API
3. GSAP
4. Motion for React (formerly Framer Motion)
5. View Transitions API

## 1. CSS transitions and keyframes

**Fast path.** Transitions and `@keyframes` on `transform` and `opacity` usually run on the compositor: the cheapest motion there is. Best for hover and focus states, entrance effects triggered by a class, and loops.

**Traps.**
- `transition: all` animates every property that changes, including layout ones you did not intend (a `padding` change on hover, a theme switch), and makes the browser check every property on every style change. List properties explicitly: `transition: transform 200ms ease, opacity 200ms ease`.
- Transitions do not run from `display: none`. For enter/exit use `@starting-style` and `transition-behavior: allow-discrete` (modern browsers), or animate `opacity`/`transform` and toggle `visibility`.
- Animating `transform` in two places (a hover transition and an entrance animation) makes the later one overwrite the first. Use the individual `translate`, `scale`, `rotate` properties, or put the effects on nested elements.
- `@keyframes` that list layout properties (`width`, `top`, `margin`) are layout animations, however small they look.

**Reduced motion.** Wrap motion in `@media (prefers-reduced-motion: no-preference) { … }` or override it under `reduce`.

**Cleanup.** Nothing to clean up, but remove `will-change` you added for the duration (`transitionend`).

## 2. Web Animations API

**Fast path.** `element.animate(keyframes, options)` gives CSS-like performance (compositor for `transform`/`opacity`) with JavaScript control: `pause()`, `reverse()`, `currentTime`, `playbackRate`, and a `finished` promise. Ideal for FLIP and for interactions computed at runtime.

```js
const anim = card.animate(
  [{ transform: "translateY(12px)", opacity: 0 }, { transform: "none", opacity: 1 }],
  { duration: 300, easing: "cubic-bezier(0.2, 0, 0, 1)", fill: "both" },
);
await anim.finished;
anim.commitStyles();   // write the end state to inline style…
anim.cancel();         // …and drop the animation, so filled animations don't pile up
```

**Traps.**
- `fill: "forwards"` animations stay alive and keep overriding styles; many of them leak memory and confuse later changes. Commit and cancel, or let the CSS end state match.
- Keyframes with layout properties are still layout animations.
- `composite: "add"` lets two animations combine on one property instead of replacing each other.

**Reduced motion.** Check `matchMedia("(prefers-reduced-motion: reduce)")` and apply the end state directly.

## 3. GSAP

GSAP tweens run on the main thread: every tick it writes inline styles. That is fine when the properties are cheap and the main thread is free.

**Fast path.**
- Animate `x`, `y`, `scale`, `rotation`, `opacity`, `autoAlpha`. GSAP writes them as one `transform`, keeps transforms of the same element consistent, and `autoAlpha` also toggles `visibility` (hidden elements do not count for layout shift).
- Build sequences as one `gsap.timeline()` with labels; stages are positions on it. Scrubbing (`tl.progress(p)`, `tweenTo`) and reversing then come for free.
- Measure before building, from the DOM; use function-based values (`x: () => target.offsetLeft`) together with `invalidateOnRefresh` in ScrollTrigger, so positions update on resize.
- `gsap.quickTo()` / `gsap.quickSetter()` for values updated on every pointer event, instead of a new tween per event.
- `gsap.context()` (vanilla) or `useGSAP()` from `@gsap/react` scopes everything created inside it; `ctx.revert()` restores the original inline styles.

**Traps.**
- `width`, `height`, `top`, `left`, `margin`, `padding` and `fontSize` tweens are layout animations, exactly as in CSS.
- `gsap.set()` of a layout property is one write, not an animation; it is fine at setup, but not inside a loop that also measures.
- `onUpdate` callbacks that read layout (`getBoundingClientRect`) run every frame: cache the value instead.
- ScrollTrigger `pin` re-parents the element and adds a spacer: create pins before measuring other triggers (or call `ScrollTrigger.refresh()`), and avoid pinning in the first viewport if it would shift layout on load.
- Many simultaneous ScrollTriggers each with `scrub`: one master timeline driven by a single trigger is cheaper and easier to reason about.

**Reduced motion.**
```js
const mm = gsap.matchMedia();
mm.add("(prefers-reduced-motion: no-preference)", () => {
  /* full motion; everything created here is reverted automatically when the query stops matching */
});
mm.add("(prefers-reduced-motion: reduce)", () => {
  gsap.set(".hero .title", { opacity: 1, y: 0 });
});
```

**Cleanup.** In React: `useGSAP(() => { … }, { scope: ref })`. In vanilla components: `const ctx = gsap.context(() => { … }, root)` and `ctx.revert()` on teardown. Kill ScrollTriggers you create outside a context.

## 4. Motion for React (formerly Framer Motion)

**Fast path.**
- Animate `x`, `y`, `scale`, `rotate` and `opacity`. Motion composes them into `transform` and, where possible, hands the animation to WAAPI so it runs off the main thread.
- `layout` on a `motion` element animates size and position changes with FLIP (transforms) and corrects the distortion of children and `borderRadius` per frame. Add `layout` to siblings that should move smoothly when something next to them grows.
- `layoutId` gives shared-element transitions (a card expanding into a modal) with the same FLIP mechanism.
- `AnimatePresence` for exit animations of components leaving the tree.
- `useScroll` + `useTransform` produce motion values that update styles without React re-renders.

**Traps.**
- `animate={{ width, height, top, left }}` animates layout properties: use `layout` (or `scale`/`x`/`y`) instead.
- Driving animations through React state on every frame (`setState` in `onScroll` or `requestAnimationFrame`) re-renders the tree per frame. Use motion values (`useMotionValue`, `useSpring`, `useTransform`), which bypass React.
- `layout` corrects scale distortion only on `motion` children that also have `layout` (or `layout="position"`); plain children of a scaled box will stretch.
- Several `layout` animations at once are each a measurement on mount and on change; keep `layout` to elements that actually move. Wrap related ones in `LayoutGroup`.
- Shared `layoutId` elements inside scrolled or transformed containers need `layoutScroll` / `layoutRoot` to measure correctly.

**Reduced motion.**
```tsx
<MotionConfig reducedMotion="user">   {/* transforms are skipped under prefers-reduced-motion; opacity still animates */}
  <App />
</MotionConfig>
```
or `const reduce = useReducedMotion()` for custom decisions.

**Cleanup.** Handled by the components; stop custom `animate()` controls in effect cleanups.

## 5. View Transitions API

**Fast path.** `document.startViewTransition(() => updateDOM())` snapshots the old state, applies the update, and cross-fades or morphs between snapshots. Elements with the same `view-transition-name` morph into each other (shared elements). The animations are ordinary CSS animations on the `::view-transition-*` pseudo-elements, so they are compositor-friendly.

```js
if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) {
  updateDOM();
} else {
  document.startViewTransition(() => updateDOM());
}
```

**Traps.**
- Snapshots are images: text inside a morphing element is scaled, not re-laid out, during the transition. Keep morphs short.
- Each named element is a separate snapshot and layer. Name only the elements that need to morph, and keep names unique on the page.
- While the transition runs, the page underneath does not receive input. Keep it brief (≈ 200–400 ms).
- Feature-detect; same-document transitions are newer in some browsers, and cross-document (`@view-transition { navigation: auto; }`) newer still.

**Reduced motion.** Skip the transition as above, or shorten the animations in CSS under `prefers-reduced-motion: reduce`.
