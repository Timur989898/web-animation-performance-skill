I've updated `Accordion.tsx` and `accordion.css`. There are no new dependencies: the animation uses `element.animate()`, which is built into every current browser.

## Why it felt this way

- **The pause on close comes from `max-height: 1000px`.** A typical answer is about 150px tall, but the close transition starts from 1000px. For roughly the first 250–300ms of the 500ms, the browser is shrinking a limit that has no visible effect, so nothing moves until it gets below the real height. Opening has the opposite problem: it reaches full height in well under 100ms and then keeps "animating" nothing. So opening feels abrupt and closing feels late.
- **The lag comes from what was animated.** `max-height` and `padding` are layout properties. On every frame the browser recalculated layout and repainted everything below the FAQ, which is a lot on a long page. The two properties also changed at different rates (padding over the full 500ms, height mostly in a short burst), which made the motion stutter. `transition: all` on the chevron also picked up any other property that changed.

## What changed

- **Exact height instead of `max-height`.** On each click the panel's real height is measured once, and it animates from where it is now to where it needs to be. It starts moving on the first frame and stops exactly at the content's size. When the animation ends the panel goes back to `height: auto`, so nothing stays fixed in pixels: window resizes, late-loading fonts and longer text still work. Answers taller than 1000px are no longer cut off.
- **Only one property animates.** I moved the 20px bottom padding onto a new inner `.accordion-content` wrapper inside the clipped box, so the padding no longer animates.
- **Shorter, more responsive timing.** The duration depends on the distance: 160–400ms, about 220ms for a typical answer instead of 500ms. The easing curve starts moving immediately and slows down at the end, so a click gets an instant response and less time is spent doing layout work.
- **Clicks can interrupt it.** If you click again mid-animation, the panel reverses from wherever it is, without snapping. If you open one item while another is open, both animate.
- **No JavaScript runs on each frame.** React re-renders once per click and the browser runs the animation on its own.
- **The chevron only animates `transform`,** which the browser can do without layout or repaint.
- **`prefers-reduced-motion: reduce` is respected.** The panel opens and closes instantly and the chevron doesn't animate.
- **Accessibility fixes made along the way:**
  - The header is now a real `<button>` with `aria-expanded` and `aria-controls`. Before, it was a `div` with `onClick`, which keyboard users couldn't reach. The CSS resets the button styles, so it looks the same as before.
  - Closed answers are `visibility: hidden`. Before, links inside them were invisible but you could still Tab into them.

## A limit you can't avoid

For the content below to slide smoothly, the page's layout has to be recalculated on every frame of the animation. That's true whether you use CSS, JavaScript or an animation library. The fix makes that work as small and as short as possible, but it can't remove it.

If it still drops frames on low-end phones because the sections below the FAQ are heavy, add this to those large sections. Don't add it to anything on the first screen:

```css
.heavy-section {
  content-visibility: auto;
  contain-intrinsic-size: auto 800px; /* rough height; `auto` remembers the real one once it has been rendered */
}
```

With this, the browser skips layout and paint for those sections while they're off-screen, and that's where most of the per-frame cost comes from on a long page.

## How to check

1. Open Chrome DevTools and go to the Performance tab.
2. Set CPU throttling to 4x slowdown.
3. Record while you open and close a few items, including double-clicking quickly.

You should see no long tasks, and Layout work should appear only during the ~0.2–0.4s the animation runs, not on every click handler.
