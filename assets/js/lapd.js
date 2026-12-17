/* LAPD on THE 213 — hub script */

// ▶ Same Discord invite as the main site.
const DISCORD_INVITE = "https://discord.gg/the213";

document.querySelectorAll("[data-discord]").forEach((a) => {
  a.href = DISCORD_INVITE;
  a.target = "_blank";
  a.rel = "noopener";
});

// When testing on this PC, links to the other sites go to their local copies.
if (location.hostname === "localhost" || location.hostname === "127.0.0.1") {
  const local = {
    "https://the213.org": "http://localhost:5213",
    "https://join.lapd.the213.org": "http://localhost:5215",
  };
  document.querySelectorAll("a[href^='https://']").forEach((a) => {
    for (const [live, dev] of Object.entries(local)) {
      if (a.href.startsWith(live)) a.href = dev + a.href.slice(live.length);
    }
  });
}

// Header shrinks once you scroll.
const header = document.querySelector(".header");
const onScroll = () => header.classList.toggle("is-stuck", window.scrollY > 60);
onScroll();
window.addEventListener("scroll", onScroll, { passive: true });

// Mobile menu
const btn = document.querySelector(".menu-btn");
const menu = document.querySelector(".menu");
btn.addEventListener("click", () => {
  const open = menu.classList.toggle("is-open");
  btn.setAttribute("aria-expanded", String(open));
});
menu.addEventListener("click", (e) => {
  if (e.target.closest("a")) {
    menu.classList.remove("is-open");
    btn.setAttribute("aria-expanded", "false");
  }
});

document.querySelectorAll("[data-year]").forEach((el) => (el.textContent = new Date().getFullYear()));
