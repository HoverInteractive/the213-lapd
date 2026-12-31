/* The Complaints page of the LAPD. The questions and the officers come from the Discord bot (la-rp-bot/src/complaints.js), which checks everything again. */
(() => {
  const main = document.getElementById("complaints");
  const LOCAL = location.hostname === "localhost" || location.hostname === "127.0.0.1";
  const API = (LOCAL ? "http://localhost:8213" : "https://apply.the213.org") + "/apply";
  let S = null; // what the bot last told us
  let sent = null; // the complaint that was just sent

  const el = (tag, props, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else if (v !== null && v !== undefined && v !== false) e.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat(3)) if (kid !== null && kid !== undefined && kid !== false) e.append(kid);
    return e;
  };

  async function call(path, body) {
    let res, out;
    try {
      res = await fetch(`${API}/portal/${path}`, { credentials: "include", ...(body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
      out = await res.json();
    } catch {
      throw new Error("Couldn't reach our server. Try again in a few minutes.");
    }
    if (!res.ok) throw new Error(out.error || "Something went wrong. Try again in a few minutes.");
    return out;
  }

  // What someone typed stays on their own computer until it's sent, so a closed page or a new login doesn't lose it.
  const KEY = "complaint-LAPD";
  const draft = {
    get() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } },
    set(v) { try { v ? localStorage.setItem(KEY, JSON.stringify(v)) : localStorage.removeItem(KEY); } catch { /* no storage */ } },
  };

  // ---------- the form ----------

  function question(f, value) {
    const label = f.label + (f.optional ? " (optional)" : "");
    const props = { name: f.key, required: !f.optional, maxlength: f.max, placeholder: f.example };
    if (f.type === "checks") {
      return el("div", { class: "ap-checks ap-wide", role: "group", "aria-label": f.label, "data-checks": f.key }, el("p", {}, label, f.hint && el("small", { style: "display:block;font-weight:400" }, f.hint)),
        f.options.map((o) => el("label", {}, el("input", { type: "checkbox", value: o, required: !!f.every, checked: !!value?.includes?.(o) }), el("span", {}, o))));
    }
    if (f.type === "rows") {
      const row = (v) => el("div", { class: "ap-row ap-two" }, f.cols.map((c) => el("label", { class: "ap-field" }, el("span", {}, `${c.label} (optional)`),
        el("input", { type: "text", "data-col": c.key, maxlength: c.max, placeholder: c.example, value: v?.[c.key] || null }))));
      const rows = el("div", { "data-rows": f.key }, (Array.isArray(value) && value.length ? value : [null]).map(row));
      const add = el("button", { class: "ap-add", type: "button", onclick: () => { rows.append(row()); rows.lastChild.querySelector("input").focus(); add.hidden = rows.children.length >= f.limit; } }, f.add);
      return el("div", { class: "ap-wide" }, rows, add);
    }
    let input;
    if (f.type === "area") { input = el("textarea", { ...props, class: f.size, minlength: f.min }); input.value = value || ""; }
    else if (f.type === "select") input = el("select", props, el("option", { value: "" }, "Choose"), f.options.map((o) => el("option", { selected: o === value }, o)));
    else input = el("input", { ...props, type: f.type, max: f.type === "date" ? S.today : null, value: value || null });
    const hint = [f.hint, f.min && `At least ${f.min} characters.`].filter(Boolean).join(" ");
    return el("label", { class: "ap-field" + (f.wide || f.type === "area" ? " ap-wide" : ""), "data-named": f.named }, el("span", {}, label), input, hint && el("small", {}, hint));
  }

  const line = (o) => [o.rank, `serial ${o.serial}`, o.badge && `badge ${o.badge}`, o.station].filter(Boolean).join(" · ");

  // Search by name, serial or badge number, and pick as many officers as it's about.
  function officerPicker(picked, changed) {
    const list = el("ul", { class: "cp-picked", "aria-label": "Officers you picked" }), hits = el("div", { class: "cp-hits", role: "status" });
    const search = el("input", { type: "search", autocomplete: "off", placeholder: "Name, serial number or badge number", maxlength: 60 });
    let timer, turn = 0;
    const fill = () => list.replaceChildren(...picked.map((o, n) => el("li", {}, el("span", {}, el("b", {}, o.name), el("small", {}, line(o))),
      el("button", { class: "ap-add", type: "button", "aria-label": `Take ${o.name} off`, onclick: () => { picked.splice(n, 1); fill(); changed(); search.focus(); } }, "Remove"))));
    const look = async () => {
      const q = search.value.trim(), mine = ++turn;
      if (q.length < 2) return hits.replaceChildren();
      try {
        const { officers } = await call(`officers?q=${encodeURIComponent(q)}`);
        if (mine !== turn) return; // they typed on
        const free = officers.filter((o) => !picked.some((p) => p.cid === o.cid));
        hits.replaceChildren(...(free.length ? free.map((o) => el("button", { type: "button", onclick: () => {
          if (picked.length >= 10) return hits.replaceChildren(el("p", {}, "10 officers is the most. Describe the others below."));
          picked.push(o); search.value = ""; hits.replaceChildren(); fill(); changed(); search.focus();
        } }, el("b", {}, o.name), el("small", {}, line(o)))) : [el("p", {}, officers.length ? "You already picked this officer." : "No officer found. You can describe them below.")]));
      } catch (e) { if (mine === turn) hits.replaceChildren(el("p", {}, e.message)); }
    };
    search.addEventListener("input", (e) => { e.stopPropagation(); clearTimeout(timer); timer = setTimeout(look, 250); });
    search.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); clearTimeout(timer); look(); } }); // Enter doesn't send the complaint
    fill();
    return el("div", { class: "ap-wide" }, el("div", { class: "cp-find" }, el("label", { class: "ap-field" }, el("span", {}, "Find an officer"), search), hits), list);
  }

  function complaintForm() {
    const saved = draft.get(), picked = Array.isArray(saved.officers) ? saved.officers : [];
    const problem = el("p", { class: "ap-problem", role: "alert", hidden: true }), button = el("button", { class: "ap-btn", type: "submit" }, "Send your complaint");
    const anon = el("input", { type: "checkbox", checked: saved.anon === true });
    const read = () => {
      const out = {};
      for (const i of form.querySelectorAll("[name]:not(:disabled)")) out[i.name] = i.value;
      for (const g of form.querySelectorAll("[data-checks]")) out[g.dataset.checks] = [...g.querySelectorAll(":checked")].map((i) => i.value);
      for (const r of form.querySelectorAll("[data-rows]")) out[r.dataset.rows] = [...r.children].map((x) => Object.fromEntries([...x.querySelectorAll("[data-col]")].map((i) => [i.dataset.col, i.value.trim()]))).filter((x) => Object.values(x).some(Boolean));
      return out;
    };
    const hide = () => form.querySelectorAll("[data-named]").forEach((f) => { f.hidden = anon.checked; f.querySelector("input").disabled = anon.checked; });
    const keep = () => draft.set({ answers: read(), officers: picked, anon: anon.checked });
    const values = { character: S.me.character, ...saved.answers };
    const form = el("form", { class: "ap-memo" }, S.form.map((s, n) => el("fieldset", {}, el("legend", {}, `${n + 1}. ${s.title}`, s.officers && el("small", {}, "Pick one officer, or more if there were more.")),
      el("div", { class: "ap-two" },
        n === 0 && el("label", { class: "cp-anon ap-wide" }, anon, el("span", {}, el("b", {}, "Don't show who I am"), el("small", {}, "Nobody at the LAPD sees your name or Discord account. The bot only keeps your account to send you messages."))),
        s.officers && officerPicker(picked, keep), s.q.map((f) => question(f, values[f.key]))))),
      el("div", { class: "ap-end" }, problem, button, el("p", {}, "You can't change it after you send it, but you can add something later on this page.")));
    form.addEventListener("input", () => { hide(); keep(); });
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      button.disabled = true;
      problem.hidden = true;
      try {
        S = await call("complaint", { anon: anon.checked, officers: picked.map((o) => o.cid), answers: read() });
        sent = S.sent;
        draft.set(null);
        draw();
        main.querySelector(".ap-done").focus();
        main.querySelector(".ap-done").scrollIntoView({ block: "center" });
      } catch (err) {
        problem.textContent = err.message;
        problem.hidden = false;
        button.disabled = false;
      }
    });
    hide();
    return form;
  }

  // ---------- their own complaints ----------

  const STATUS = { new: ["Received", " is-wait"], investigation: ["Being investigated", " is-wait"], decide: ["Waiting for a decision", " is-wait"], closed: ["Closed", ""] };
  const when = (t) => new Intl.DateTimeFormat("en-US", { dateStyle: "long" }).format(new Date(t));

  function mine(c) {
    const asked = c.talk.length > 0 && !c.talk.at(-1).them, problem = el("p", { class: "ap-problem", role: "alert", hidden: true });
    const box = el("textarea", { class: "short", maxlength: 4000, required: true }), button = el("button", { class: "ap-btn", type: "submit" }, "Send");
    const form = el("form", {}, el("label", { class: "ap-field" }, el("span", {}, asked ? "Your answer" : "Something to add?"), box), problem, button);
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      button.disabled = true;
      problem.hidden = true;
      try { S = await call("complaint-reply", { id: c.id, text: box.value }); draw(); } catch (err) { problem.textContent = err.message; problem.hidden = false; button.disabled = false; }
    });
    const [label, kind] = asked && c.status !== "closed" ? ["Waiting for your answer", " is-wait"] : STATUS[c.status];
    return el("section", { class: "cp-mine" }, el("h3", {}, `${c.id}, about ${c.about}`), el("p", { class: "cp-sent" }, `Sent on ${c.at}${c.anon ? ", without your name" : ""}`), el("span", { class: "ap-tag" + kind }, label),
      c.talk.map((t) => el("p", { class: "cp-said" + (t.them ? " is-them" : "") }, el("b", {}, `${t.them ? "You" : "The investigator"}, ${when(t.at)}`), t.text)),
      c.findings.map((f) => el("div", { class: "cp-result" }, el("b", {}, f.name), el("ul", {}, f.list.map((x) => el("li", {}, `${x.kind}: `, el("b", {}, x.finding)))))),
      c.closed && el("p", { class: "cp-said" }, c.closed), c.status !== "closed" && form);
  }

  // ---------- the page ----------

  const login = (text, kind) => el("a", { class: kind, href: `${API}/login?to=complaints` }, text);

  function left() {
    if (S.step === "login") {
      const failed = new URLSearchParams(location.search).get("login");
      return el("div", { class: "ap-done" }, el("h2", {}, "Log in first"), el("p", {}, failed ? "The Discord login didn't work. Try again." : "Log in with Discord to write your complaint. This way we can ask you a question and tell you the outcome. You can still keep your name out of it."), login("Log in with Discord", "ap-btn"));
    }
    return [
      el("p", { class: "ap-who" }, el("span", {}, "Logged in as ", el("b", {}, S.me.discord)),
        el("a", { href: "#", onclick: async (e) => { e.preventDefault(); draft.set(null); await call("do", { action: "logout" }).catch(() => {}); S = { step: "login" }; sent = null; draw(); } }, "Log out")),
      sent && el("div", { class: "ap-done", tabindex: "-1", style: "margin-bottom:32px" }, el("h2", {}, "Your complaint has been sent"), el("p", {}, "Its number is ", el("b", {}, sent.id), "."),
        el("p", {}, sent.copy ? "You get a message from the bot on Discord when there is a question or an outcome." : "The bot can't message you on Discord, so come back to this page to see if there is a question or an outcome.")),
      S.complaints.length > 0 && el("div", { class: "cp-list" }, el("h2", {}, "Your complaints"), S.complaints.map(mine)),
      sent ? el("p", {}, el("button", { class: "ap-add", type: "button", onclick: () => { sent = null; draw(); main.querySelector("form.ap-memo").scrollIntoView(); } }, "File another complaint"))
        : [S.complaints.length > 0 && el("h2", {}, "File a new complaint"), complaintForm()],
    ];
  }

  function draw() {
    main.querySelector(".ap-grid").replaceChildren(el("div", {}, ...[left()].flat(3).filter(Boolean)), el("aside", { class: "ap-side" },
      el("section", {}, el("h2", {}, "What happens next"), el("ol", {}, el("li", {}, "Internal Affairs reads your complaint and decides who investigates it."), el("li", {}, "The investigator looks at the evidence and talks to the people involved. If they have a question for you, you answer it on this page."), el("li", {}, "A lieutenant or higher decides, and you hear the outcome."))),
      el("section", {}, el("h2", {}, "Good to know"), el("p", {}, "Nobody investigates a complaint about themselves."), el("p", {}, "If you only disagree with a ticket, an arrest or an impound, that isn't a complaint about an officer."), el("p", {}, "You hear what was found, but not which penalty an officer gets."),
        el("p", {}, "Does the LAPD have a decision about you that you disagree with? ", el("a", { class: "ap-link", href: "appeals.html" }, "Go to Appeals"), "."))));
  }

  (async () => {
    try {
      S = await call("complaints");
      draw();
    } catch (e) {
      main.querySelector(".ap-grid").replaceChildren(el("div", { class: "ap-done" }, el("h2", {}, "Not available"), el("p", {}, e.message)));
    }
  })();
})();
