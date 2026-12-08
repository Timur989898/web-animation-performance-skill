const header = document.querySelector(".site-header");
const progress = document.querySelector(".progress");
const heroBg = document.querySelector(".hero-bg");
const reveals = document.querySelectorAll(".reveal");
const track = document.querySelector(".track");

window.addEventListener("scroll", () => {
  // Shrink the header after 80px.
  if (window.scrollY > 80) header.classList.add("compact");
  else header.classList.remove("compact");

  // Reading progress bar.
  const max = document.body.scrollHeight - window.innerHeight;
  progress.style.width = (window.scrollY / max) * 100 + "%";

  // Parallax hero background.
  heroBg.style.backgroundPosition = `center ${window.scrollY * 0.4}px`;

  // Reveal cards when they enter the viewport.
  reveals.forEach((el) => {
    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight - 80) el.classList.add("visible");
  });
});

// Testimonials slider: auto-advance and swipe.
let index = 0;
const slides = track.children.length;
setInterval(() => {
  index = (index + 1) % slides;
  track.style.left = -index * track.parentElement.offsetWidth + "px";
}, 4000);

let startX = 0;
track.addEventListener("touchstart", (e) => { startX = e.touches[0].clientX; });
track.addEventListener("touchmove", (e) => {
  const dx = e.touches[0].clientX - startX;
  track.style.left = -index * track.parentElement.offsetWidth + dx + "px";
});
track.addEventListener("touchend", (e) => {
  const dx = e.changedTouches[0].clientX - startX;
  if (Math.abs(dx) > 50) index = Math.max(0, Math.min(slides - 1, index + (dx < 0 ? 1 : -1)));
  track.style.left = -index * track.parentElement.offsetWidth + "px";
});
