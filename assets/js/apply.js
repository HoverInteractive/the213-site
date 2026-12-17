/* THE 213 — apply page: department status + civilian application form. */

// ▶ Where civilian applications are sent: the Discord bot's web address (see la-rp-bot README).
//   While testing on your own PC (localhost) it talks to the bot running on the same PC.
const APPLY_ENDPOINT = location.hostname === "localhost" || location.hostname === "127.0.0.1"
  ? "http://localhost:8213/apply"
  : "https://apply.the213.org/apply";

const ERRORS = {
  not_in_server: "We couldn't find that Discord username in our server. Join the Discord first, check the spelling (your username, not your display name) and send it again.",
  pending: "You already have an application waiting for review. You'll hear back on Discord.",
  already_accepted: "You've already been accepted. See you in the city.",
  rate_limited: "Too many attempts. Try again in an hour.",
  length: "One of your answers is too long or too short.",
};

// Departments: open/closed comes from data-open on each card in apply.html.
document.querySelectorAll(".dept[data-open]").forEach((card) => {
  const open = card.dataset.open === "true";
  card.classList.toggle("is-soon", !open);
  card.classList.toggle("is-open", open);
  card.querySelector(".dept-status").textContent = open ? "Open" : "Closed";
  if (!open) {
    card.setAttribute("aria-disabled", "true");
    card.removeAttribute("href");
  }
});

// Civilian application
(() => {
  const form = document.getElementById("civilian-form");
  if (!form) return;
  const msg = form.querySelector(".app-msg");
  const btn = form.querySelector('button[type="submit"]');

  // live character count on the backstory
  form.querySelectorAll("[data-count-for]").forEach((out) => {
    const field = form.elements[out.dataset.countFor];
    const min = Number(field.getAttribute("minlength")) || 0;
    const update = () => {
      const n = field.value.trim().length;
      out.textContent = `${n} / ${min} characters minimum`;
      out.classList.toggle("is-ok", n >= min);
    };
    field.addEventListener("input", update);
    update();
  });

  const say = (text, kind) => {
    msg.textContent = text;
    msg.dataset.kind = kind || "";
  };

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    form.classList.add("was-checked");
    const bad = [...form.elements].find((el) => el.willValidate && !el.checkValidity());
    if (bad) {
      say("Some answers are missing or too short. Check the highlighted fields.", "error");
      bad.focus();
      return;
    }
    const data = Object.fromEntries(new FormData(form));
    data.rules = form.elements.rules.checked;
    data.type = "civilian";
    btn.disabled = true;
    say("Sending…");
    try {
      const res = await fetch(APPLY_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) {
        btn.disabled = false;
        say(ERRORS[out.error] || "Something went wrong sending your application. Try again later.", "error");
        if (out.error === "not_in_server") form.elements.discord.focus();
        return;
      }
      form.classList.add("is-sent");
      form.innerHTML =
        '<div class="app-done"><p class="eyebrow">Sent</p><h3>Application received.</h3>' +
        "<p>Staff will review it and the bot will message you on Discord with the result.</p></div>";
    } catch {
      btn.disabled = false;
      say("Couldn't reach our server. Try again in a few minutes.", "error");
    }
  });
})();
