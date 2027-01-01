/* The computers in the police station in the game (resource the213_stationpc) open the officer portal and the evidence site in a window.
   One file for both sites, loaded before the site's own script. Anywhere else it does nothing.
   There is no Discord login there: the game knows who sits at the computer. The game gives this page a ticket, the bot turns it into a session
   (la-rp-bot/src/station.js), and every request to the bot gets that session in a header. Cookies don't work in a window of the game. */
(() => {
  if (window.parent === window || !new URLSearchParams(location.search).has("station")) return;
  const LOCAL = location.hostname === "localhost" || location.hostname === "127.0.0.1";
  const BOT = LOCAL ? "http://localhost:8213" : "https://apply.the213.org";
  const GAME = LOCAL ? /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/ : /^(https:\/\/cfx-nui-|nui:\/\/)the213_stationpc$/;
  const TOOLS = { portal: /^https:\/\/lapd\.the213\.org\/portal\.html/, investigations: /^https:\/\/evidence\.lapd\.the213\.org\// };
  const root = document.documentElement;
  root.classList.add("station");

  // ---------- the session ----------

  let home = null, session = null, opening = null, answer = null;
  const say = (m) => window.parent.postMessage({ t213: 1, ...m }, home || "*"); // never a secret in here
  addEventListener("message", (e) => {
    if (e.source !== window.parent || !GAME.test(e.origin) || !e.data?.t213) return;
    home = e.origin;
    if (e.data.go !== undefined && /^#[\w\-/.%]*$/.test(e.data.go)) location.hash = e.data.go;
    if (answer && (e.data.ticket || e.data.no)) { answer(e.data); answer = null; }
  });

  const real = window.fetch.bind(window);
  async function log_on() {
    const a = await new Promise((ok) => {
      answer = ok;
      say({ want: "ticket" });
      setTimeout(() => { if (answer === ok) { answer = null; ok({ no: "The network doesn't answer. Try again in a moment." }); } }, 15000);
    });
    if (!a.ticket) throw new Error(a.no);
    const res = await real(`${BOT}/apply/station/open`, { method: "POST", credentials: "omit", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ticket: a.ticket }) });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.error && out.error !== "station" ? out.error : "The network doesn't answer. Try again in a moment.");
    return out.session;
  }
  const open = () => (session ? Promise.resolve(session) : (opening ||= log_on().then((s) => (session = s)).finally(() => { opening = null; })));

  const ours = (u) => String(u).startsWith(`${BOT}/`);
  window.fetch = async (url, opts = {}) => {
    if (!ours(url)) return real(url, opts);
    for (let again = false; ; again = true) {
      let s;
      try { s = await open(); } catch (e) { return new Response(JSON.stringify({ error: e.message }), { status: 403, headers: { "Content-Type": "application/json" } }); }
      const headers = new Headers(opts.headers);
      headers.set("X-Station", s);
      const res = await real(url, { ...opts, headers, credentials: "omit" });
      if (res.status !== 401 || again) return res;
      if (session === s) session = null; // it ended, or the bot started again: once more with a new ticket
    }
  };

  // ---------- pictures: an <img> can't send a header, so the picture is fetched and put in ----------

  const IMG = HTMLImageElement.prototype, src = Object.getOwnPropertyDescriptor(IMG, "src"), shots = new Map(), wanted = new WeakMap();
  function shot(u) {
    if (!shots.has(u)) {
      if (shots.size > 400) { const [k, old] = shots.entries().next().value; shots.delete(k); old.then((b) => URL.revokeObjectURL(b), () => {}); }
      const p = window.fetch(u).then((r) => { if (!r.ok) throw new Error(r.status); return r.blob(); }).then((b) => URL.createObjectURL(b));
      p.catch(() => shots.delete(u));
      shots.set(u, p);
    }
    return shots.get(u);
  }
  function put(img, u) {
    wanted.set(img, u);
    shot(u).then((b) => { if (wanted.get(img) === u) src.set.call(img, b); }, () => { if (wanted.get(img) === u) img.dispatchEvent(new Event("error")); });
  }
  Object.defineProperty(IMG, "src", { ...src, set(v) { if (ours(v)) put(this, String(v)); else { wanted.delete(this); src.set.call(this, v); } } });
  IMG.setAttribute = function (k, v) { if (String(k).toLowerCase() === "src") this.src = v; else Element.prototype.setAttribute.call(this, k, v); };

  // ---------- nothing leaves the window ----------

  const page = (p) => p.replace(/index\.html$/, "");
  addEventListener("click", (e) => {
    const a = e.target.closest?.("a[href]");
    if (!a) return;
    const u = new URL(a.href, location.href);
    if (u.origin === location.origin && page(u.pathname) === page(location.pathname) && (u.search === location.search || a.getAttribute("href").startsWith("#"))) return;
    e.preventDefault();
    const tool = Object.keys(TOOLS).find((k) => TOOLS[k].test(u.href));
    if (tool) say({ open: tool, hash: u.hash });
  }, true);
  window.open = () => null;
  window.print = () => {};

  // The game shows no confirm windows of the browser: the question comes as a window in the page, and OK does the same click again.
  let last = null, sure = false;
  addEventListener("click", (e) => { const b = e.target.closest?.("button, a, [role=button], input"); if (b) last = () => b.click(); }, true);
  addEventListener("submit", (e) => { const f = e.target, by = e.submitter; last = () => f.requestSubmit(by && by.isConnected ? by : undefined); }, true);
  window.confirm = (text) => {
    if (sure) { sure = false; return true; }
    const again = last, d = document.createElement("dialog"), p = document.createElement("p"), row = document.createElement("div");
    d.className = "station-ask";
    p.textContent = text;
    for (const [word, yes] of [["OK", true], ["Cancel", false]]) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = word;
      b.addEventListener("click", (e) => { e.stopPropagation(); d.close(); if (yes && again) { sure = true; try { again(); } finally { sure = false; } } });
      row.append(b);
    }
    d.append(p, row);
    d.addEventListener("close", () => d.remove());
    document.body.append(d);
    d.showModal();
    return false;
  };

  // Esc gets up from the computer, unless something on the page is open or being typed in
  addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || e.defaultPrevented || document.querySelector("dialog[open]")) return;
    const f = document.activeElement;
    if (f && f.matches("input, textarea, select, [contenteditable]")) return f.blur();
    const at = location.href; // the page may close something of its own with it
    setTimeout(() => { if (!e.defaultPrevented && location.href === at) say({ esc: true }); });
  });
  addEventListener("pointerdown", () => say({ front: true }), true);

  const css = document.createElement("style");
  css.textContent = `html.station .no-station, html.station #who button, html.station footer.foot, html.station .suite > a, html.station a[href*="/apply/login"], html.station :is(label, .field):has(input[type=file]), html.station form:has(input[type=file]) { display: none !important; }
html.station a[href^="http"]:not([href*="lapd.the213.org/portal.html"]):not([href*="evidence.lapd.the213.org"]) { pointer-events: none; color: inherit; text-decoration: none; }
.station-ask { border: 0; border-radius: 8px; padding: 22px 24px; max-width: 420px; font: inherit; color: #1b1f24; background: #fff; box-shadow: 0 18px 60px rgb(0 0 0 / .35); }
.station-ask::backdrop { background: rgb(10 20 30 / .45); }
.station-ask p { margin: 0 0 18px; line-height: 1.45; }
.station-ask div { display: flex; gap: 10px; justify-content: flex-end; }
.station-ask button { font: inherit; font-weight: 600; min-width: 84px; padding: 8px 16px; border-radius: 5px; border: 1px solid #0b2a45; background: #0b2a45; color: #fff; cursor: pointer; }
.station-ask button + button { background: #fff; color: #0b2a45; }`;
  document.head.append(css);
  window.Station = { on: true };
})();
