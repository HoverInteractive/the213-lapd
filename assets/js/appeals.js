/* The Appeals page: the same file on the LAPD and the LAFD site. The questions and the decisions come from the Discord bot, which checks everything again. */
(() => {
  const main = document.getElementById("appeals"), DEPT = main.dataset.name, OFFICE = main.dataset.office;
  const LOCAL = location.hostname === "localhost" || location.hostname === "127.0.0.1";
  const API = (LOCAL ? "http://localhost:8213" : "https://apply.the213.org") + "/apply";
  const DRAFT = `appeal-${DEPT}`, ANSWERS = `appeal-answers-${DEPT}`;
  let S = null; // what the bot last told us
  let sent = null; // the appeal that was just sent
  let answered = false; // did they just answer the office?
  let writing = false; // a new appeal, next to questions that are still open

  const el = (tag, props, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else if (v !== null && v !== undefined && v !== false) e.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat(3)) if (kid !== null && kid !== undefined && kid !== false) e.append(kid);
    return e;
  };

  // A form with a file goes to one address for both departments.
  async function call(path, body) {
    let res, out;
    try {
      res = body instanceof FormData ? await fetch(`${API}/portal/upload?appeal=1&dept=${DEPT.toLowerCase()}`, { method: "POST", credentials: "include", body })
        : await fetch(`${API}/${main.dataset.api}/${path}`, { credentials: "include", ...(body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
      out = await res.json();
    } catch {
      throw new Error("Couldn't reach our server. Try again in a few minutes.");
    }
    if (!res.ok) throw new Error(out.error || "Something went wrong. Try again in a few minutes.");
    return out;
  }

  // What someone typed stays on their own computer until it's sent, so a closed page or a new login doesn't lose it.
  const keeper = (key) => ({
    get() { try { return JSON.parse(localStorage.getItem(key)) || {}; } catch { return {}; } },
    set(v) { try { v ? localStorage.setItem(key, JSON.stringify(v)) : localStorage.removeItem(key); } catch { /* no storage */ } },
  });
  const draft = keeper(DRAFT), answers = keeper(ANSWERS);

  // ---------- what the office needs from them ----------

  function task(t) {
    const saved = answers.get()[t.key] || {}, statement = t.kind === "Statement", questions = t.type === "round";
    const problem = el("p", { class: "ap-problem", role: "alert", hidden: true }), button = el("button", { class: "ap-btn", type: "submit" }, questions ? "Send your answers" : "Send it");
    const area = (name, label, size, max, required) => {
      const i = el("textarea", { name, class: size, maxlength: max, required });
      i.value = saved[name] || "";
      return el("label", { class: "ap-field ap-wide" }, el("span", {}, label), i);
    };
    const file = !questions && !statement && el("input", { type: "file", name: "file", accept: ".pdf,.docx,.png,.jpg,.jpeg,.webp", required: t.kind === "Document" });
    const form = el("form", { class: "ap-memo" },
      el("dl", {}, el("dt", {}, "From"), el("dd", {}, OFFICE), el("dt", {}, "About"), el("dd", {}, t.about), el("dt", {}, "Subject"), el("dd", {}, t.title)),
      el("fieldset", {}, el("legend", {}, questions ? (t.questions.length === 1 ? "They have a question" : `They have ${t.questions.length} questions`) : t.title, el("small", {}, questions ? "Take your time. Write as much as you need." : `Send it before the end of ${t.due}.`)),
        el("div", { class: "ap-two" }, !questions && el("p", { class: "ap-why ap-wide" }, t.why), t.more && el("p", { class: "ap-why ap-wide" }, el("b", {}, "They need a bit more: "), t.more),
          questions ? t.questions.map((q, n) => area(`a${n}`, q, "", 8000, true)) : statement ? area("text", "Your statement", "long", 30000, true)
            : [el("label", { class: "ap-field ap-wide" }, el("span", {}, t.kind === "Document" ? "Your file" : "Your file (or a link)"), file, el("small", {}, "PDF, Word (.docx) or a picture, 20 MB at most")),
              t.kind !== "Document" && el("label", { class: "ap-field ap-wide" }, el("span", {}, "Link (or a file)"), el("input", { type: "url", name: "link", maxlength: 500, placeholder: "https://", value: saved.link || null })),
              area("text", "Anything you want to say about it? (optional)", "short", 3000, false)])),
      el("div", { class: "ap-end" }, problem, button, el("p", {}, "You can't change it after you send it. Until then, what you type stays saved on this device.")));
    form.addEventListener("input", () => answers.set({ ...answers.get(), [t.key]: Object.fromEntries([...form.elements].filter((i) => i.name && i.type !== "file").map((i) => [i.name, i.value])) }));
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      button.disabled = true;
      problem.hidden = true;
      try {
        const get = (name) => form.elements[name]?.value.trim() || "";
        if (file && !file.files.length && !get("link")) throw new Error("Choose a file, or fill in a link.");
        if (file && file.files[0]?.size > 20 * 1024 * 1024) throw new Error("That file is too big. 20 MB is the most.");
        let body = { key: t.key, ...(questions ? { answers: t.questions.map((q, n) => get(`a${n}`)) } : { text: get("text"), link: get("link") }) };
        if (file && file.files.length) {
          body = new FormData();
          body.append("key", t.key);
          body.append("text", [get("link"), get("text")].filter(Boolean).join("\n"));
          body.append("file", file.files[0]);
        }
        S = await call("appeal-answer", body);
        const { [t.key]: done, ...rest } = answers.get();
        answers.set(rest);
        answered = true;
        draw();
        main.querySelector(".ap-done").focus();
        main.querySelector(".ap-done").scrollIntoView({ block: "center" });
      } catch (err) {
        problem.textContent = err.message;
        problem.hidden = false;
        button.disabled = false;
      }
    });
    return form;
  }

  // ---------- the form ----------

  function question(f, value, kind) {
    const optional = f.optional === true || !!f.optional?.includes(kind);
    const wide = f.wide || f.type === "area" ? " ap-wide" : "";
    const label = f.label + (optional ? " (optional)" : "");
    const props = { name: f.key, required: !optional, maxlength: f.max, placeholder: f.example };
    if (f.type === "checks") {
      return el("div", { class: "ap-checks ap-wide", role: "group", "aria-label": f.label, "data-checks": f.key }, el("p", {}, label),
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
    else input = el("input", { ...props, type: f.type, value: value || null });
    const hint = [f.hint, f.min && `At least ${f.min} characters.`].filter(Boolean).join(" ");
    return el("label", { class: "ap-field" + wide }, el("span", {}, label), input, hint && el("small", {}, hint));
  }

  const known = (label, value) => value && el("label", { class: "ap-field" }, el("span", {}, label), el("input", { type: "text", readonly: true, value }));

  function sections(kind, values) {
    const M = S.me;
    return S.form.map((s, n) => {
      const list = s.q.filter((f) => (!f.for || f.for.includes(kind)) && !(f.key === "character" && M.name));
      return list.length > 0 && el("fieldset", {},
        el("legend", {}, `${n + 1}. ${s.title}`, (s.hint || (n === 0 && M.serial)) && el("small", {}, s.hint || "Filled in from your file. Something wrong? Say so at the end.")),
        el("div", { class: "ap-two" },
          n === 0 && [known("Name", M.name), known("Serial number", M.serial), known("Rank", M.rank), known("Station", M.station), known("Discord", M.discord)],
          list.map((f) => {
            const q = question(f, values[f.key], kind);
            if (f.when) q.dataset.when = f.when.join("|");
            return q;
          }),
          s.q.some((f) => f.key === "sign") && known("Date", S.today)));
    });
  }

  function read(form) {
    const out = {};
    for (const i of form.querySelectorAll("[name]:not([name=decision]):not(:disabled)")) out[i.name] = i.value;
    for (const g of form.querySelectorAll("[data-checks]")) out[g.dataset.checks] = [...g.querySelectorAll(":checked")].map((i) => i.value);
    for (const r of form.querySelectorAll("[data-rows]")) out[r.dataset.rows] = [...r.children].map((x) => Object.fromEntries([...x.querySelectorAll("[data-col]")].map((i) => [i.dataset.col, i.value.trim()]))).filter((x) => Object.values(x).some(Boolean));
    return out;
  }

  function appealForm() {
    const saved = draft.get(), OTHER = { key: "other", kind: "o", subject: "A decision that isn't listed" };
    const choices = [...S.decisions, OTHER];
    const memo = el("div", { class: "ap-memo" }), problem = el("p", { class: "ap-problem", role: "alert", hidden: true });
    let now = null;
    // Questions that depend on another answer
    const depend = () => memo.querySelectorAll("[data-when]").forEach((q) => {
      const [key, value] = q.dataset.when.split("|");
      q.hidden = form.elements[key]?.value !== value;
      q.querySelector("textarea, input, select").disabled = q.hidden;
    });
    const pick = (x, values) => {
      now = x;
      problem.hidden = true;
      const button = el("button", { class: "ap-btn", type: "submit" }, "Send your appeal");
      memo.replaceChildren(
        el("dl", {}, el("dt", {}, "To"), el("dd", {}, OFFICE), el("dt", {}, "From"), el("dd", {}, [S.me.name || S.me.discord, S.me.rank, S.me.station].filter(Boolean).join(", ")), el("dt", {}, "Subject"), el("dd", {}, x.subject)),
        ...sections(x.kind, values).filter(Boolean),
        el("div", { class: "ap-end" }, problem, button, el("p", {}, "You get a copy on Discord. You can't change it after you send it.")));
      depend();
    };
    const keep = () => { if (now) draft.set({ ...draft.get(), ...read(form), decision: now.key }); };
    const line = (x) => el("label", {},
      el("input", { type: "radio", name: "decision", value: x.key, disabled: x.kind !== "o" && !x.can, onchange: () => { pick(x, draft.get()); keep(); } }),
      x.kind === "o" ? el("span", {}, el("b", {}, "Something that isn't listed"), el("small", {}, "For example if you were removed from the department a while ago"))
        : el("span", {}, el("b", {}, x.type), el("small", {}, x.title), el("small", {}, `${x.date}, by ${x.by.replace(/^The /, "the ")}`)),
      x.kind !== "o" && el("em", {}, x.done ? "Already appealed" : x.can ? `Appeal until ${x.until}` : `More than ${S.days} days ago`));
    const form = el("form", {}, el("h2", { id: "which" }, "Which decision is it about?"), el("div", { class: "ap-list", role: "radiogroup", "aria-labelledby": "which" }, choices.map(line)), memo);
    form.addEventListener("input", () => { depend(); keep(); });
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const button = form.querySelector(".ap-btn");
      button.disabled = true;
      problem.hidden = true;
      try {
        S = await call("appeal", { key: now.key, answers: read(form) });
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
    const before = choices.find((x) => x.key === saved.decision && (x.kind === "o" || x.can));
    if (before) { form.querySelector(`input[value="${CSS.escape(before.key)}"]`).checked = true; pick(before, saved); }
    return form;
  }

  // ---------- the page ----------

  const login = (text, kind) => el("a", { class: kind, href: `${API}/login?to=${main.dataset.login}` }, text);
  const RESULT = { open: ["Waiting for an answer", " is-wait"], reversed: ["Reversed", ""], changed: ["Changed", " is-same"], stays: ["Stays", " is-same"], board: ["Back with the Hiring Board", ""], overturned: ["Overturned", ""], again: ["You can apply again now", " is-same"] };

  function left() {
    if (S.step === "login") {
      const failed = new URLSearchParams(location.search).get("login");
      return el("div", { class: "ap-done" }, el("h2", {}, "Log in first"), el("p", {}, failed ? "The Discord login didn't work. Try again." : "Log in with Discord to see the decisions about you and write your appeal."), login("Log in with Discord", "ap-btn"));
    }
    if (S.step === "refused") {
      return el("div", { class: "ap-done" }, el("h2", {}, "You're not in our Discord"), el("p", {}, `You're logged in as ${S.me.discord}. Join the Discord first, because the answer to your appeal is sent there.`),
        el("p", {}, el("a", { class: "ap-link", href: "https://discord.gg/the213", target: "_blank", rel: "noopener" }, "Join the Discord")), el("p", {}, login("Use another account", "ap-link")));
    }
    return [
      el("p", { class: "ap-who" }, el("span", {}, "Logged in as ", el("b", {}, S.me.name || S.me.discord)),
        el("a", { href: "#", onclick: async (e) => { e.preventDefault(); draft.set(null); answers.set(null); await call("do", { action: "logout" }).catch(() => {}); S = { ...S, step: "login" }; sent = null; draw(); } }, "Log out")),
      sent ? el("div", { class: "ap-done", tabindex: "-1" }, el("h2", {}, "Your appeal has been sent"), el("p", {}, `The ${OFFICE} has it now. Its number is `, el("b", {}, sent.id), "."),
        el("p", {}, sent.copy ? "You'll get a message from the bot on Discord when they have a question or an answer." : "The bot couldn't message you on Discord. Allow direct messages from people in our server, or you'll miss their questions. You can always read the answer here."))
        : [answered && el("div", { class: "ap-done", tabindex: "-1" }, el("h2", {}, "Sent"), el("p", {}, `The ${OFFICE} has it now.${S.tasks.length ? " There is more to answer below." : " The bot tells you when there is something else, or an answer."}`)),
          S.tasks.map(task),
          !(S.tasks.length || answered) || writing || draft.get().decision ? el("div", { class: S.tasks.length || answered ? "ap-new" : null }, appealForm())
            : el("p", { class: "ap-new" }, el("button", { class: "ap-add", type: "button", onclick: () => { writing = true; draw(); main.querySelector("#which").scrollIntoView(); } }, "Write a new appeal"))],
    ];
  }

  function draw() {
    const days = S.days;
    main.querySelector(".ap-grid").replaceChildren(el("div", {}, left()), el("aside", { class: "ap-side" },
      el("section", {}, el("h2", {}, "What happens next"), el("ol", {}, el("li", {}, `The ${OFFICE} reads your appeal and the decision.`), el("li", {}, "If they have questions or need something from you, the bot tells you on Discord and you answer it on this page."), el("li", {}, "You get an answer with a reason. The decision stays, is changed or is reversed."))),
      el("section", {}, el("h2", {}, "Good to know"), el("p", {}, `You have ${days} days to appeal, and you can appeal a decision once.`), el("p", {}, "The decision stands until you get an answer."), el("p", {}, "Nobody reviews an appeal about their own decision.")),
      S.appeals?.length > 0 && el("section", {}, el("h2", {}, "Your appeals"), S.appeals.map((a) => el("div", { class: "ap-mine" }, el("p", {}, el("b", {}, a.type), el("br"), [a.title, a.id].filter(Boolean).join(", "), el("br"), `Sent on ${a.at}`),
        a.sent.map((x) => el("p", {}, `${x.what}, ${x.at}`)), a.interviews.map((x) => el("p", {}, el("b", {}, "Interview"), el("br"), x)),
        el("span", { class: "ap-tag" + (a.waiting ? " is-wait" : RESULT[a.status][1]) }, a.waiting ? "Waiting for you" : RESULT[a.status][0]), a.reason && el("p", { class: "ap-reason" }, a.reason))))));
  }

  (async () => {
    try {
      S = await call("appeals");
      draw();
    } catch (e) {
      main.querySelector(".ap-grid").replaceChildren(el("div", { class: "ap-done" }, el("h2", {}, "Not available"), el("p", {}, e.message)));
    }
  })();
})();
