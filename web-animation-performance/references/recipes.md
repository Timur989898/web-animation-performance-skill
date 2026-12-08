# Recipes

Working patterns for the effects that most often go wrong. Each one names its cost, so the motion budget can quote it. Adapt the code to the project's framework and library; the principles carry over.

## Contents

1. FLIP: animate a layout change with transforms
2. Expand / collapse (accordions, "show more")
3. Reveal on scroll without layout shift
4. Scroll-driven effects: progress bars, reveals, parallax
5. Pointer-follow and drag
6. A page-load sequence (hero intro)
7. Pausing what nobody sees
8. Reduced motion, centrally

## 1. FLIP: animate a layout change with transforms

First, Last, Invert, Play: let the layout jump to its final state, then animate a transform from the old position back to none. The browser does one layout per change instead of one per frame.

```js
// Animate `el` from where it is now to wherever `applyChange` puts it.
function flip(el, applyChange, options = { duration: 300, easing: "cubic-bezier(0.2, 0, 0, 1)" }) {
  const first = el.getBoundingClientRect();     // read
  applyChange();                                 // write: class, DOM move, new size
  const last = el.getBoundingClientRect();       // one forced layout per change, not per frame
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const dx = first.left - last.left;
  const dy = first.top - last.top;
  const sx = first.width / last.width;
  const sy = first.height / last.height;
  if (!dx && !dy && sx === 1 && sy === 1) return;

  el.animate(
    [
      { transformOrigin: "top left", transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})` },
      { transformOrigin: "top left", transform: "none" },
    ],
    options,
  );
}
```

- **Many elements:** read every `first`, apply the change once, read every `last`, then start all animations. Never interleave per element.
- **Scale distorts content:** text and rounded corners stretch while scaled. Animate a wrapper and counter-scale its content, cross-fade the content, or let a library correct it per frame (Motion `layout` does).
- **Libraries:** Motion `layout` / `layoutId`, GSAP Flip (`Flip.getState()` → change → `Flip.from()`), and the View Transitions API for whole-page or shared-element changes (see `libraries.md`).

## 2. Expand / collapse (accordions, "show more")

There is no free way to animate content to its natural height, because the space it takes is layout. Pick the option deliberately and state its cost.

| Option | Cost per frame | When to use |
|---|---|---|
| A. Animate the content, not the container | Composite only | Default for heavy pages and phones |
| B. FLIP the siblings, clip-reveal the panel | Composite + small paint | When the push-down must look continuous |
| C. `grid-template-rows: 0fr → 1fr` | Layout of the page below | Small FAQ blocks with little below them |
| D. `interpolate-size: allow-keywords` + `height` transition, or `details::details-content` | Layout of the page below | Progressive enhancement in Chromium; same cost as C |
| ✗ `max-height: 0 → 1000px` | Layout, and the timing is wrong | Never: it animates over the fake 1000px, so closing starts with a visible delay and easing is off |

### A. Animate the content, not the container

The panel's height changes instantly (one layout, right after the click, so it does not count toward CLS), and only its content moves. Animate both directions: on close, play the content's exit first and hide the panel when it ends.

```css
.panel[hidden] { display: none; }
.panel > .panel-inner { animation: panel-in 220ms cubic-bezier(0.2, 0, 0, 1); }
.panel[data-state="closing"] > .panel-inner { animation: panel-out 160ms ease-in forwards; }

@keyframes panel-in { from { opacity: 0; transform: translateY(-6px); } }
@keyframes panel-out { to { opacity: 0; transform: translateY(-6px); } }

@media (prefers-reduced-motion: reduce) {
  .panel > .panel-inner { animation: none !important; }
}
```

```js
function close(panel) {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduce) { panel.hidden = true; return; }
  panel.dataset.state = "closing";
  panel.addEventListener("animationend", () => {
    panel.hidden = true;                  // the height collapses once, after the content has left
    delete panel.dataset.state;
  }, { once: true });
}
```

In React, keep a `closing` flag in state, render the panel while it is set, and clear it in `onAnimationEnd`.


### B. FLIP the siblings, clip-reveal the panel

```js
function toggle(item) {
  const followers = [...item.parentElement.children].filter(
    (el) => el.compareDocumentPosition(item) & Node.DOCUMENT_POSITION_PRECEDING,
  );
  const before = followers.map((el) => el.getBoundingClientRect().top);  // reads
  const panel = item.querySelector(".panel");
  const opening = panel.hidden;
  panel.hidden = !opening;                                                // one write
  item.querySelector("button").setAttribute("aria-expanded", String(opening));
  const after = followers.map((el) => el.getBoundingClientRect().top);   // one forced layout

  const timing = { duration: 260, easing: "cubic-bezier(0.2, 0, 0, 1)" };
  followers.forEach((el, i) =>
    el.animate([{ transform: `translateY(${before[i] - after[i]}px)` }, { transform: "none" }], timing),
  );
  if (opening) {
    panel.animate([{ clipPath: "inset(0 0 100% 0)" }, { clipPath: "inset(0 0 0 0)" }], timing);
  }
}
```

Closing is the mirror image: keep the panel visible, animate the clip to `inset(0 0 100% 0)` and the followers up, then set `hidden` when the animation finishes (`animation.finished.then(...)`).

### C. Grid rows

```css
.panel { display: grid; grid-template-rows: 0fr; transition: grid-template-rows 240ms ease; }
.panel[data-open] { grid-template-rows: 1fr; }
.panel > .panel-inner { overflow: hidden; min-height: 0; }
```

Simple and accurate, but every frame lays out the page below the accordion. Keep it for short pages or small blocks, and say so in the budget.

### Accessibility for every option

The trigger is a `<button aria-expanded aria-controls>`. Closed content is `hidden` (or `inert`) after the closing animation, so it is not reachable by Tab or screen readers.

## 3. Reveal on scroll without layout shift

```html
<script>document.documentElement.classList.add("js")</script>  <!-- inline, in <head> -->
```

```css
/* Only hide when JS is there to reveal; without JS everything is visible. */
.js [data-reveal] {
  opacity: 0;
  transform: translateY(16px);
  transition: opacity 500ms ease, transform 500ms cubic-bezier(0.2, 0, 0, 1);
  transition-delay: calc(var(--i, 0) * 60ms);
}
.js [data-reveal].is-in { opacity: 1; transform: none; }

@media (prefers-reduced-motion: reduce) {
  .js [data-reveal] { opacity: 1; transform: none; transition: none; }
}
```

```js
const io = new IntersectionObserver(
  (entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add("is-in");
      io.unobserve(entry.target);               // reveal once, then stop watching
    }
  },
  { rootMargin: "0px 0px -10% 0px" },
);
document.querySelectorAll("[data-reveal]").forEach((el, i) => {
  el.style.setProperty("--i", String(i % 6)); // stagger within a group
  io.observe(el);
});
```

No scroll listener, no measurements, only `transform` and `opacity`, and the elements keep their place in the layout throughout.

## 4. Scroll-driven effects: progress bars, reveals, parallax

### CSS scroll-driven animations (preferred where supported)

```css
@supports (animation-timeline: scroll()) {
  @media (prefers-reduced-motion: no-preference) {
    .read-progress {
      transform-origin: 0 50%;
      animation: grow-x linear both;
      animation-timeline: scroll(root);
    }
    [data-reveal-on-scroll] {
      animation: rise linear both;
      animation-timeline: view();
      animation-range: entry 0% cover 30%;
    }
  }
}
@keyframes grow-x { from { transform: scaleX(0); } to { transform: scaleX(1); } }
@keyframes rise { from { opacity: 0; transform: translateY(24px); } to { opacity: 1; transform: none; } }
```

Feature-detect with `@supports`, and give unsupported browsers a static or IntersectionObserver version.

### JavaScript fallback: one reader, cached geometry

```js
let docScrollable = 0;
const measure = () => { docScrollable = document.documentElement.scrollHeight - innerHeight; };
measure();
new ResizeObserver(measure).observe(document.documentElement);

let queued = false;
addEventListener("scroll", () => {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    const p = docScrollable > 0 ? scrollY / docScrollable : 0;   // scrollY only, no element reads
    bar.style.transform = `scaleX(${p})`;
  });
}, { passive: true });
```

### Parallax

Move layers with `transform: translate3d(0, y, 0)` driven by a scroll timeline or the reader above, with each layer's offset measured once (on resize). Do not use `background-position`, `top` or `background-attachment: fixed`: each repaints or relayouts on every scroll frame. Turn parallax off under reduced motion.

## 5. Pointer-follow and drag

Write transforms from the event's own coordinates; never measure the page inside `pointermove`.

```js
// GSAP: quickTo reuses one tween instead of creating a new one per event.
const xTo = gsap.quickTo(dot, "x", { duration: 0.35, ease: "power3" });
const yTo = gsap.quickTo(dot, "y", { duration: 0.35, ease: "power3" });
addEventListener("pointermove", (e) => { xTo(e.clientX); yTo(e.clientY); }, { passive: true });
```

```js
// Vanilla: the handler only stores the target; one rAF loop eases toward it and stops when settled.
let tx = 0, ty = 0, x = 0, y = 0, running = false;
addEventListener("pointermove", (e) => { tx = e.clientX; ty = e.clientY; if (!running) { running = true; requestAnimationFrame(tick); } }, { passive: true });
function tick() {
  x += (tx - x) * 0.2; y += (ty - y) * 0.2;
  dot.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  if (Math.abs(tx - x) + Math.abs(ty - y) > 0.1) requestAnimationFrame(tick); else running = false;
}
```

For drag, measure the draggable's bounds once on `pointerdown`, then only write transforms until `pointerup`. Commit the final position to layout once, at the end, if it must persist.

## 6. A page-load sequence (hero intro)

The pattern behind intros that look rich but cost nothing in LCP or CLS:

1. **Server HTML is the final layout.** Text, buttons and images are in place and readable from the first paint.
2. **The "before" look is a CSS state on top of it**, gated by an attribute that only exists while the intro is pending (`<section data-intro="pending">`). It may change `transform`, `opacity`, colours and other paint-only properties, never geometry.
3. **A safety net without JavaScript.** If the script has not taken over after a few seconds, a CSS animation brings the section to its final look by itself:

   ```css
   .hero[data-intro="pending"]:not([data-js]) .title { animation: settle 0.6s ease 3s both; }
   @keyframes settle { to { opacity: 1; transform: none; } }
   ```

   The script sets `data-js` as soon as it runs, which turns the net off.
4. **One timeline, measured from the DOM.** Wait for fonts (`document.fonts.ready`, with a timeout) so measurements are final, read every position you need, then build the timeline. Stage labels make it seekable.
5. **Never block.** Any `pointerdown`, `keydown`, `wheel` or `touchstart` speeds the timeline up (`timeScale(4)`) or jumps to the end.
6. **Rebuild on resize.** Debounce, and if the section's size really changed: remember progress, revert, rebuild from new measurements, restore progress.
7. **Reduced motion:** skip building and show the final state.

```js
function startIntro(root) {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  root.setAttribute("data-js", "");
  if (reduce) return root.removeAttribute("data-intro");

  let tl;
  const build = () => {
    const base = root.getBoundingClientRect();
    const box = (el) => {
      const r = el.getBoundingClientRect();
      return { x: r.left - base.left, y: r.top - base.top, w: r.width, h: r.height };
    };
    const title = root.querySelector(".title");
    const cta = root.querySelector(".cta");
    const cursor = root.querySelector(".cursor");
    const ctaBox = box(cta);                                   // all reads before any tween

    tl = gsap.timeline({ paused: true, onComplete: () => root.removeAttribute("data-intro") })
      .addLabel("text")
      .to(title, { opacity: 1, y: 0, duration: 0.6, ease: "power3.out" }, "text")
      .addLabel("cta", "-=0.2")
      .fromTo(cursor, { autoAlpha: 0, x: base.width + 40, y: ctaBox.y },
        { autoAlpha: 1, x: ctaBox.x + ctaBox.w * 0.6, y: ctaBox.y + ctaBox.h * 0.6, duration: 0.7, ease: "power3.inOut" }, "cta")
      .to(cta, { scale: 1, opacity: 1, duration: 0.4 }, "cta+=0.5");
  };

  const fontsReady = Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1500))]);
  fontsReady.then(() => {
    build();
    tl.play();
    const skip = () => tl.timeScale(4);
    for (const type of ["pointerdown", "keydown", "wheel", "touchstart"]) {
      addEventListener(type, skip, { once: true, passive: true });
    }
  });

  let lastWidth = root.clientWidth;
  new ResizeObserver(() => {
    if (!tl || root.clientWidth === lastWidth) return;
    lastWidth = root.clientWidth;
    const progress = tl.progress();
    tl.revert();      // removes every inline style the timeline wrote
    build();
    tl.progress(progress);
  }).observe(root);
}
```

In React, create the timeline inside `useGSAP()` (or `gsap.context()`), so it is reverted on unmount.

## 7. Pausing what nobody sees

```js
const loop = gsap.to(".orb", { rotate: 360, duration: 20, repeat: -1, ease: "none" });
new IntersectionObserver(([entry]) => (entry.isIntersecting ? loop.play() : loop.pause()))
  .observe(document.querySelector(".orb-section"));
```

For CSS loops, toggle `animation-play-state: paused` with an attribute set by the same observer. Browsers already throttle `requestAnimationFrame` in background tabs, but not for sections scrolled out of view.

## 8. Reduced motion, centrally

Decide once, in one place, instead of per component:

```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 1ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 1ms !important;
    scroll-behavior: auto !important;
  }
}
```

This blanket rule is a safety net, not the design. Still design the reduced version of important sequences (show the final state, keep fades that explain a state change), and gate JavaScript motion on `matchMedia("(prefers-reduced-motion: reduce)")` (GSAP: `gsap.matchMedia()`; Motion: `MotionConfig reducedMotion="user"` or `useReducedMotion()`).
