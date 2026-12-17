/* THE 213 — shared site script */

// ▶ Put your permanent Discord invite here. Every "Join the Discord" button uses it.
const DISCORD_INVITE = "https://discord.gg/the213";

document.querySelectorAll("[data-discord]").forEach((a) => {
  a.href = DISCORD_INVITE;
  a.target = "_blank";
  a.rel = "noopener";
});

// Header turns solid once you scroll past the top.
const header = document.querySelector(".site-header");
if (header) {
  const onScroll = () => header.classList.toggle("is-solid", window.scrollY > 40 || header.dataset.solid === "true");
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });
}

// Mobile menu
const toggle = document.querySelector(".nav-toggle");
const links = document.querySelector(".nav-links");
if (toggle && links) {
  toggle.addEventListener("click", () => {
    const open = links.classList.toggle("is-open");
    toggle.setAttribute("aria-expanded", String(open));
  });
  links.addEventListener("click", (e) => {
    if (e.target.closest("a")) {
      links.classList.remove("is-open");
      toggle.setAttribute("aria-expanded", "false");
    }
  });
}

// Department cards that aren't live yet don't navigate.
document.querySelectorAll(".dept.is-soon").forEach((card) => {
  card.addEventListener("click", (e) => e.preventDefault());
});

// Fade sections in as they scroll into view.
const reveals = document.querySelectorAll(".reveal");
if ("IntersectionObserver" in window) {
  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (en.isIntersecting) {
        en.target.classList.add("is-in");
        io.unobserve(en.target);
      }
    });
  }, { threshold: 0.15 });
  reveals.forEach((el) => io.observe(el));
} else {
  reveals.forEach((el) => el.classList.add("is-in"));
}

// Footer year
document.querySelectorAll("[data-year]").forEach((el) => (el.textContent = new Date().getFullYear()));
