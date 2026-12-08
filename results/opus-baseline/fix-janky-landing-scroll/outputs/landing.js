// Landing page: shrinking header, reading progress, hero parallax, card fade-in, testimonials.
//
// Performance rules followed here:
// - only `transform` and `opacity` are animated (no width / top / left / padding /
//   background-position, which cost layout or a full repaint every frame);
// - nothing reads layout inside scroll or touch handlers (no getBoundingClientRect / offsetWidth);
// - DOM writes happen at most once per frame, inside requestAnimationFrame;
// - no listener can block scrolling.

const header = document.querySelector(".site-header");
const progress = document.querySelector(".progress");
const heroBg = document.querySelector(".hero-bg");
const reveals = document.querySelectorAll(".reveal");
const track = document.querySelector(".track");

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

// Where the browser supports CSS scroll-driven animations (Chrome/Edge, including Android),
// landing.css runs the progress bar and the parallax on the compositor, in sync with the
// scroll even when the main thread is busy. Must match the @supports condition in landing.css.
const cssScrollEffects =
  typeof CSS !== "undefined" &&
  CSS.supports(
    "(animation-timeline: scroll()) and (animation-range: 0px 1px) and (animation-duration: auto)",
  );

// ---------- Scroll: shrinking header (+ progress bar and parallax fallback) ----------

const COMPACT_AFTER = 80; // px
const PARALLAX_RATE = 0.4;

let compact = false;
let maxScroll = 1;
let needsMeasure = true;
let scrollFrame = 0;

function onScroll() {
  if (!scrollFrame) scrollFrame = requestAnimationFrame(updateOnScroll);
}

function updateOnScroll() {
  scrollFrame = 0;

  // Reads first, while layout is still clean at the start of the frame...
  const y = window.scrollY;
  if (needsMeasure) {
    maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    needsMeasure = false;
  }

  // ...then writes. The class is touched only when the state actually flips.
  if ((y > COMPACT_AFTER) !== compact) {
    compact = !compact;
    header.classList.toggle("compact", compact);
  }

  if (!cssScrollEffects) {
    const ratio = Math.min(1, Math.max(0, y / maxScroll));
    progress.style.transform = `scaleX(${ratio})`;
    heroBg.style.transform = reducedMotion.matches
      ? ""
      : `translate3d(0, ${Math.max(0, y) * PARALLAX_RATE}px, 0)`;
  }
}

window.addEventListener("scroll", onScroll, { passive: true });

if (!cssScrollEffects) {
  // The page height is cached and re-measured only when it can actually change.
  const remeasure = () => {
    needsMeasure = true;
    onScroll();
  };
  window.addEventListener("resize", remeasure);
  if ("ResizeObserver" in window) new ResizeObserver(remeasure).observe(document.body);
}

onScroll(); // correct state right away if the page opens already scrolled (reload, #anchor)

// ---------- Cards fade in when they enter the viewport ----------

if ("IntersectionObserver" in window) {
  const revealer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        // Same trigger as before: the card's top is 80px above the bottom of the viewport.
        // Cards already above the viewport (e.g. after jumping to #pricing) are shown too.
        if (entry.isIntersecting || entry.boundingClientRect.top < 0) {
          entry.target.classList.add("visible");
          revealer.unobserve(entry.target);
        }
      }
    },
    { rootMargin: "0px 0px -80px 0px" },
  );
  reveals.forEach((el) => revealer.observe(el));
} else {
  reveals.forEach((el) => el.classList.add("visible"));
}

// ---------- Testimonials: auto-advance and swipe ----------

const slider = track.parentElement;
const slideCount = track.children.length;
const AUTOPLAY_MS = 4000;
const SWIPE_THRESHOLD = 50; // px

let index = 0;
let autoplay = 0;

// -100% of the track is exactly one slide, so nothing is measured and the position stays
// right after a resize or rotation.
function renderSlide(dragPx = 0) {
  track.style.transform = `translate3d(calc(${-index * 100}% + ${dragPx}px), 0, 0)`;
}

function startAutoplay() {
  clearInterval(autoplay);
  autoplay = setInterval(() => {
    index = (index + 1) % slideCount;
    renderSlide();
  }, AUTOPLAY_MS);
}

let activePointer = null;
let startX = 0;
let dragX = 0;
let dragFrame = 0;

slider.addEventListener("pointerdown", (e) => {
  // Swipe is for touch and pen, as before; mouse users get the auto-advance.
  if (e.pointerType === "mouse" || activePointer !== null) return;
  activePointer = e.pointerId;
  startX = e.clientX;
  dragX = 0;
  slider.setPointerCapture(e.pointerId);
  clearInterval(autoplay); // the timer must not move the track from under the finger
  track.classList.add("is-dragging"); // no transition while dragging: the track follows 1:1
});

slider.addEventListener("pointermove", (e) => {
  if (e.pointerId !== activePointer) return;
  dragX = e.clientX - startX;
  if (!dragFrame) {
    dragFrame = requestAnimationFrame(() => {
      dragFrame = 0;
      renderSlide(dragX);
    });
  }
});

function endDrag(e) {
  if (e.pointerId !== activePointer) return;
  activePointer = null;
  cancelAnimationFrame(dragFrame);
  dragFrame = 0;

  // pointercancel = the browser took the gesture over as a vertical scroll: snap back.
  const dx = e.type === "pointerup" ? e.clientX - startX : 0;
  if (Math.abs(dx) > SWIPE_THRESHOLD) {
    index = Math.max(0, Math.min(slideCount - 1, index + (dx < 0 ? 1 : -1)));
  }

  track.classList.remove("is-dragging"); // transition back on: glide to the slide
  renderSlide();
  startAutoplay();
}

slider.addEventListener("pointerup", endDrag);
slider.addEventListener("pointercancel", endDrag);
slider.addEventListener("lostpointercapture", endDrag);

startAutoplay();
