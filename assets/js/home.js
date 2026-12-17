/* THE 213 — home hero slideshow. Shots crossfade every few seconds; the bars show which one is up. */
(() => {
  const slides = [...document.querySelectorAll(".slides img")];
  const bars = [...document.querySelectorAll(".slide-bars i")];
  if (slides.length < 2 || matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const HOLD = 6500;
  let cur = 0;
  const show = (i) => {
    slides[cur].classList.remove("is-on");
    bars[cur] && bars[cur].classList.remove("is-on");
    cur = i;
    // restart the slow zoom on the incoming shot
    slides[cur].style.animation = "none";
    void slides[cur].offsetWidth;
    slides[cur].style.animation = "";
    slides[cur].classList.add("is-on");
    bars[cur] && bars[cur].classList.add("is-on");
  };
  setInterval(() => { if (!document.hidden) show((cur + 1) % slides.length); }, HOLD);
})();
