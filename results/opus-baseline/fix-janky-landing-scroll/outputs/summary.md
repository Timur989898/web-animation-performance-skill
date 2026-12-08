I've fixed the animations in all three files, and every effect is still there. I haven't run the page in a real browser. I syntax-checked the JS and ran it against a fake page object to exercise every path (scroll, cards appearing, auto-advance, swipe, cancelled swipe, clamping at the last slide, reduced motion). Please still check it on a real Android phone.

Files: `index.html`, `landing.css`, `landing.js`.

**Why it stuttered:** on every scroll event the old code changed the progress bar's `width` and the hero's `background-position`, then read every card's position with `getBoundingClientRect()`. That made the phone recalculate the whole page layout several times per frame and repaint a full-screen image each frame. The header's height and padding transition made the whole page shift during scrolling. The slider moved with `left` while a 0.4s transition was on, so during a swipe it always eased along behind your finger. Its touch listeners also had to finish running before the page could scroll.

**What I changed:**
- **Progress bar:** it's now always full width and stretched with `transform: scaleX()` instead of changing `width`.
- **Parallax hero:** the image layer moves with `transform: translateY()` instead of `background-position`, at the same 0.4× rate.
- **Moving them off the main thread:** in browsers that support CSS scroll-driven animations (Chrome on Android included), the progress bar and parallax now run in CSS. They stay in sync with the scroll even when the page is busy. Other browsers get a JS fallback that updates at most once per frame.
- **Shrinking header:** the header keeps its 88px space on the page. The compact look (56px bar, 24px side padding, shadow) is drawn by moving it up 32px and its contents back down 16px. The shadow sits on its own layer and fades in. The header only changes when you cross the 80px mark.
- **Cards fading in:**
  - An `IntersectionObserver` (built-in visibility watcher) now detects when cards come into view, so scrolling doesn't measure them any more. The trigger point is the same as before (80px above the bottom of the screen).
  - They slide in with `transform` instead of `top`.
  - I removed the permanent `will-change` from all nine cards, which was using GPU memory for nothing.
- **Slider:**
  - It moves with `transform` in percent, so no widths are measured and it stays aligned after rotating the phone.
  - The transition is off while a finger is down, so the slider follows it 1:1, then glides to the slide on release.
  - It uses pointer events with `touch-action: pan-y`, so vertical scrolling over the slider is handled natively and can't be blocked.
  - The 50px swipe threshold is unchanged, and mouse users still just get the auto-advance.
- **Hover effects:** the button no longer changes its padding and the pricing card no longer changes its width, because both moved other content. Now only the background layer grows by about the same amount, and the button's glow fades in.
- **Auto-advance:** it pauses while you swipe and restarts 4s after you let go, so the timer can't move slides out from under your finger.

**Small differences you might notice (all fixes):**
- When the header shrinks, the content below no longer jumps up 32px. That jump could also make the header flicker back and forth around the 80px mark.
- Hovering a button no longer pushes everything below the hero down by 4px, and hovering a pricing card no longer shifts the cards next to it.
- Cards that are already on screen when the page loads now appear without needing a scroll first. The header also shows the right size if the page opens already scrolled.

**Additions you didn't ask for:**
- A one-line script in `<head>` adds a `js` class, so the cards are only hidden for the fade-in when JS runs. Without it they would stay invisible forever if the script failed.
- For people who turn on "reduce motion" in their phone settings, the parallax is off, cards fade without sliding and testimonials change without the slide. Everyone else sees the same effects as before.

There's also an existing bug I left alone: the "Start free" button in the header has dark text on indigo, because the header link style overrides the button's white text.
