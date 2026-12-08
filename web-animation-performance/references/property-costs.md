# Property costs, layout-forcing reads and layout shift

Read this when you need the stage of a specific property, when a review turns up DOM measurements, or when an animation touches content above the fold.

## Contents

1. Pipeline stages per property
2. Where the animation runs: compositor or main thread
3. DOM reads that force layout
4. Layout shift (CLS) rules that matter for motion
5. Containment

## 1. Pipeline stages per property

Each frame the browser runs, as needed: style → layout → paint → composite. Changing a property reruns its own stage and every stage after it.

### Composite only (cheapest)

| Property | Notes |
|---|---|
| `transform` and the individual `translate`, `rotate`, `scale` properties | Moving, rotating, scaling. Prefer the individual properties when two effects animate the same element (they compose instead of overwriting each other) |
| `opacity` | Fading. Remember: `opacity: 0` elements still take space, receive layout shifts and can intercept clicks (`pointer-events: none` or `visibility: hidden` when hidden) |

These are the only properties every engine reliably animates on the compositor. Some engines composite more in specific cases (Chromium has shipped compositor animations for `filter`, `background-color` and `clip-path` under some conditions); do not rely on it across browsers.

### Paint (repaint, then composite)

| Property | Notes |
|---|---|
| `color`, `background-color`, `border-color`, `outline-color` | Cheap on small elements |
| `background-image` (gradients), `background-position`, `background-size` | Repaints the whole box; avoid on full-screen backgrounds (classic "parallax via background-position" is a paint storm) |
| `box-shadow`, `text-shadow` | Blur radius makes it expensive. Animate the `opacity` of a pseudo-element that has the final shadow instead |
| `border-radius` | Fine on buttons and cards, briefly |
| `clip-path`, `mask` | Good for reveals on small or medium elements |
| `filter` (`blur`, `drop-shadow`, `brightness`…) | Cost grows with area and radius. Cross-fade to a pre-filtered copy for large areas |
| `backdrop-filter` | Among the most expensive things a page can animate: it re-reads and blurs everything behind it every frame |
| `visibility` | A discrete switch; cheap |
| SVG `fill`, `stroke`, `stroke-dashoffset` | Repaints the SVG; fine for icons and line drawings, watch large or complex paths |

### Layout (geometry, then paint, then composite)

| Property | Notes |
|---|---|
| `width`, `height`, `min-*`, `max-*`, `aspect-ratio` | Classic jank source, including the "`max-height: 1000px`" accordion hack |
| `top`, `right`, `bottom`, `left`, `inset` | Use `translate` instead |
| `margin*`, `padding*`, `border-width`, `gap` | Moves or resizes neighbours too |
| `font-size`, `font-weight`, `line-height`, `letter-spacing`, `word-spacing` | Re-wraps text; often reflows the whole block |
| `display`, `position`, `float`, `overflow`, `white-space` | Discrete, but each switch is a layout |
| `flex-*` sizing, `grid-template-*`, `grid-row`/`grid-column` | Layout of the whole container |
| `height: auto` transitions via `interpolate-size` / `calc-size()` | Convenient (Chromium), but still a layout per frame |

### Custom properties

Animating a registered custom property (`@property --x`) costs style recalculation for every element that uses it, plus the stage of the property it feeds. It runs on the main thread even when it ends up in a `transform`. Fine for a handful of elements; for many, animate `transform` directly.

## 2. Where the animation runs: compositor or main thread

| Technique | Thread for `transform`/`opacity` | Thread for other properties |
|---|---|---|
| CSS transitions and `@keyframes` | Compositor (usually) | Main |
| Web Animations API (`element.animate`) | Compositor (usually) | Main |
| GSAP, anime.js, `requestAnimationFrame` loops | Main: they write inline styles every frame | Main |
| Motion (React) | Uses WAAPI for some values where it can, otherwise main | Main |
| CSS scroll-driven animations (`animation-timeline`) | Compositor where supported | Main |

A compositor animation keeps running when the main thread is blocked by a long task; a main-thread animation freezes with it. For sequences that need a JS timeline (scrubbing, measured positions), keep the main thread free while they play: no heavy hydration, parsing or analytics bursts at that moment.

## 3. DOM reads that force layout

Reading any of these after a style change in the same task forces a synchronous layout. Read them before writes, or cache them.

- Element box: `offsetLeft`, `offsetTop`, `offsetWidth`, `offsetHeight`, `offsetParent`, `clientLeft`, `clientTop`, `clientWidth`, `clientHeight`, `getClientRects()`, `getBoundingClientRect()`
- Scrolling: `scrollWidth`, `scrollHeight`, `scrollLeft`, `scrollTop` (reading and writing), `scrollBy()`, `scrollTo()`, `scrollIntoView()`
- Computed style: `getComputedStyle()` when you read a layout-dependent value (sizes, positions, transforms)
- Text: `innerText` (`textContent` is safe)
- Window: `scrollX`, `scrollY`, `innerWidth`/`innerHeight` in some engines, `getSelection()`, `elementFromPoint()`
- Focus: `focus()` can force layout to scroll the element into view (`focus({ preventScroll: true })` avoids the scroll)
- Ranges: `range.getBoundingClientRect()`, `range.getClientRects()`

What does not force layout: values from the event (`clientX`, `deltaY`), `IntersectionObserver` and `ResizeObserver` entries (they arrive after layout), `textContent`, `dataset`, and your own cached measurements.

### The thrashing pattern and its fix

```js
// Thrashing: one forced layout per item
items.forEach((el) => {
  const h = el.offsetHeight;          // read (forces layout after the previous write)
  el.style.height = `${h * 2}px`;     // write (invalidates layout)
});

// Batched: one forced layout total
const heights = items.map((el) => el.offsetHeight);   // all reads first
items.forEach((el, i) => {                             // then all writes
  el.style.height = `${heights[i] * 2}px`;
});
// If this runs every frame (an animation), batching is not enough:
// animate a transform instead of height (see SKILL.md, step 2).
```

## 4. Layout shift (CLS) rules that matter for motion

- CLS counts changes of an element's layout position between frames. Movement by `transform` does not count.
- Hidden elements (`visibility: hidden`, `display: none`) are not counted; `opacity: 0` elements are. If an element must change geometry during an intro, hide it with `visibility` (GSAP's `autoAlpha` does this) while it does.
- Shifts within 500 ms after a discrete user input (click, key, tap) are excluded from CLS. An expand-on-click may change layout without hurting CLS, but it still costs layout per frame if you animate it.
- Late fonts re-wrap text and shift everything below. Preload them and use `font-display: optional` or fallbacks with matching metrics (`size-adjust`, `ascent-override`).
- Images, embeds and ads without reserved dimensions shift content when they load; give them `width`/`height` or `aspect-ratio`.

## 5. Containment

- `contain: layout paint` (or `contain: content`) on a self-contained component (card, accordion item, widget) keeps its layout and paint from invalidating the rest of the page, and makes small layout animations inside it much cheaper.
- `content-visibility: auto` with `contain-intrinsic-size` skips rendering of off-screen sections entirely; useful on long pages with many animated sections.
- `isolation: isolate` creates a stacking context without a layer; useful for z-index tricks around animated elements without promoting them.
