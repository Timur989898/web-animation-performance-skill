The hero intro is done: one `index.html` with no build step and no external requests. I checked it in headless Chrome at 320, 375, 667 and 812 (landscape), 1024 and 1440 px wide. Layout shift was 0 at every width. The largest element (LCP) was always recorded on the first frame. The page never scrolled sideways while the cursor was flying in.

**The sequence:**
1. **Headline:** the words rise and fade in one after another, starting on the first frame.
2. **Screenshot:** it rises into place from a slight tilt, then scales up a little.
3. **Feature cards:** the three cards stagger in under the screenshot.
4. **Cursor:** a small cursor flies in from the right edge on a curve and clicks "Start free". The button dips, darkens briefly and a click ring pops. Then the cursor fades out.

The whole intro takes about 3 seconds.

**I didn't use GSAP.** A library from a CDN has to download over a new connection before anything can move, so the hero would sit hidden or frozen in its starting state until then. That delay counts against LCP. Instead the sequence is plain CSS animations: they start on the first frame, keep running smoothly even when the page is busy, and add no download. All the start times are in one block of CSS variables at the top of the stylesheet (`--t-shot`, `--t-cards`, `--t-cursor`, …), so it's still easy to retime.

**What protects LCP and layout:**
- The final layout is in the HTML from the start. The animations only move and fade elements that are already at their final size, so nothing shifts.
- The headline is split into words in the HTML rather than by a script, so the line breaks are final from the first frame.
- The screenshot has `width`/`height`, which reserves its space before it loads. It's a plain `<img>` with `fetchpriority="high"` and no lazy loading.
- Fonts are system fonts, so no web font can swap in late and reflow the text.
- The cursor takes no space and is clipped at the right edge, so it can't cause sideways scrolling.

**One thing I found and fixed while measuring:** my first version faded the screenshot in from fully transparent. Chrome didn't count it as the largest element until the intro ended, so LCP came out at about 3.0 s on desktop and 3.7 s on mobile. The screenshot now only moves and scales (no fade), and LCP is back to the first frame. Keep that rule for anything that might become the largest element on screen. The headline words and the cards can still fade, because they never end up as the late LCP entry.

**Nobody has to sit through it:**
- "Start free" and every link work from the first frame.
- Any scroll, tap, click or key press jumps straight to the final state.
- It plays once per browser session; reloads and coming back from another page show the final page right away.
- With "reduce motion" turned on, it doesn't play at all.
- Without JavaScript it still plays once and ends in the right state.
- To replay it while testing, add `?intro` to the URL.

**Before shipping:**
- **Screenshot:** the current one is an inline SVG mock-up of a support inbox, so the file has no requests. Swap in your real image, keep `width`, `height` and `fetchpriority="high"`, and add `srcset`/`sizes` (there's a ready example in an HTML comment above the image).
- **Copy:** "Acme", the feature text and the `#` links are all placeholders.
- **Speed test:** run a Lighthouse test with the real image on your server. The figures above are from local runs with the inline placeholder.
