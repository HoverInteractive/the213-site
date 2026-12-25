/* THE 213 — apply page: department status + civilian application form. */

// ▶ Where civilian applications are sent: the Discord bot's web address (see la-rp-bot README).
//   While testing on your own PC (localhost) it talks to the bot running on the same PC.
const APPLY_ENDPOINT = location.hostname === "localhost" || location.hostname === "127.0.0.1"
  ? "http://localhost:8213/apply"
  : "https://apply.the213.org/apply";

const ERRORS = {
  login: "Your login expired. Copy your answers, reload the page and log in again.",
  not_in_server: "You're not in our Discord anymore. Join it again first.",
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

  // The form only shows up after logging in with Discord.
  (async () => {
    const box = document.getElementById("civilian-gate");
    const login = box.querySelector("[data-login]");
    const gate = (text, label) => {
      box.querySelector(".app-gate-text").textContent = text;
      login.hidden = !label;
      login.textContent = label || "";
    };
    document.querySelectorAll("[data-login]").forEach((a) => (a.href = `${APPLY_ENDPOINT}/login?to=civilian`));

    let res, me;
    try {
      res = await fetch(`${APPLY_ENDPOINT}/me`, { credentials: "include" });
      me = await res.json();
    } catch {
      return gate("Couldn't reach our server. Try again in a few minutes.");
    }
    if (res.status === 401) {
      return gate(new URLSearchParams(location.search).get("login")
        ? "The Discord login didn't work. Try again."
        : "Log in with Discord to fill in the application. You need to be in our Discord, because the bot messages you there with the result.", "Log in with Discord");
    }
    if (!res.ok) return gate("Something went wrong on our side. Try again in a few minutes.");
    if (!me.member) return gate(`You're logged in as ${me.name}, but that account isn't in our Discord. Join it first, then reload this page.`, "Use another account");

    const img = form.querySelector(".app-who img");
    if (me.avatar) { img.src = me.avatar; img.hidden = false; }
    form.querySelector(".app-who b").textContent = me.name;
    box.hidden = true;
    form.hidden = false;
  })();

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
        credentials: "include", // the Discord login
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) {
        btn.disabled = false;
        say(ERRORS[out.error] || "Something went wrong sending your application. Try again later.", "error");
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
