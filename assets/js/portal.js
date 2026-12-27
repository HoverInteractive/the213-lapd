/* LAPD officer portal. Gets everything from the Discord bot, which decides what each person may see and do. */
(() => {
  const LOCAL = location.hostname === "localhost" || location.hostname === "127.0.0.1";
  const API = (LOCAL ? "http://localhost:8213" : "https://apply.the213.org") + "/apply";
  const $ = (id) => document.getElementById(id);
  const main = $("main"), side = $("side"), who = $("who"), toastBox = $("toast");
  let S = null; // what the bot last told us

  // ---------- helpers ----------

  const el = (tag, props, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (k === "class") e.className = v;
      else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else if (k === "value") e.value = v;
      else if (v !== null && v !== undefined && v !== false) e.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat(3)) if (kid !== null && kid !== undefined && kid !== false) e.append(kid);
    return e;
  };
  const pad = (n) => String(n).padStart(2, "0");
  const time = (t) => { const d = new Date(t); return `${pad(d.getMonth() + 1)}/${pad(d.getDate())}/${d.getFullYear()}`; };
  const day = (iso) => (iso || "").replace(/^(\d{4})-(\d\d)-(\d\d)$/, "$2/$3/$1");
  const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const STATUS = { pending: "Waiting", approved: "Approved", denied: "Denied", cancelled: "Cancelled", accepted: "Accepted" };
  const tag = (text, kind) => el("span", { class: "tag" + (kind ? " tag-" + kind : "") }, text);
  const statusTag = (s) => tag(STATUS[s] || s, { approved: "ok", accepted: "ok", denied: "bad", pending: "wait" }[s]);
  const stateTag = (o) => (o.status === "suspended" ? tag("Suspended", "bad") : o.onLeave ? tag("On leave", "wait") : tag("Active", "ok"));
  const none = (text) => el("p", { class: "muted none" }, text);
  const title = (text, sub) => el("div", { class: "title" }, el("h1", {}, text), sub && el("p", {}, sub));
  const box = (heading, ...kids) => el("section", { class: "box" }, heading && el("h2", {}, heading), ...kids);
  const facts = (pairs) => el("dl", { class: "facts" }, pairs.filter(Boolean).map(([k, v]) => el("div", {}, el("dt", {}, k), el("dd", {}, v || "None"))));
  const photo = (cid, name) => {
    const img = el("img", { src: `${API}/portal/photo?cid=${cid}`, alt: name ? `Photo of ${name}` : "", loading: "lazy" });
    const frame = el("span", { class: "photo" }, img);
    img.addEventListener("error", () => img.remove());
    return frame;
  };

  let toastTimer;
  function toast(text, bad) {
    toastBox.textContent = text;
    toastBox.className = "toast" + (bad ? " is-bad" : "");
    if (toastBox.matches(":popover-open")) toastBox.hidePopover();
    toastBox.showPopover(); // a popover also shows on top of an open window
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastBox.hidePopover(), bad ? 7000 : 3500);
  }

  async function call(path, opts) {
    let res, out;
    try {
      res = await fetch(`${API}/portal/${path}`, { credentials: "include", ...opts });
      out = await res.json();
    } catch {
      throw new Error("Couldn't reach our server. Try again in a few minutes.");
    }
    if (!res.ok) throw Object.assign(new Error(out.error || "Something went wrong. Try again in a few minutes."), { status: res.status });
    return out;
  }

  // Sends something to the bot and shows the new state. true = it worked.
  async function act(data, done, button) {
    if (button) button.disabled = true;
    try {
      S = await call("do", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
      if (S.note || done) toast(S.note || done);
      draw();
      return true;
    } catch (e) {
      toast(e.message, true);
      return false;
    } finally {
      if (button) button.disabled = false;
    }
  }

  const field = (label, input, hint) => el("label", { class: "field" }, el("span", {}, label), input, hint && el("small", {}, hint));
  const input = (name, props) => el("input", { name, type: "text", autocomplete: "off", required: true, ...props });
  const area = (name, props) => el("textarea", { name, rows: 4, required: true, ...props });
  const select = (name, options, props) => el("select", { name, ...props }, options.map((o) => el("option", { value: o.value ?? o, selected: o.selected }, o.label ?? o)));

  function form(button, onsend, ...kids) {
    const b = el("button", { class: "btn", type: "submit" }, button);
    const f = el("form", { class: "form" }, ...kids, el("div", { class: "form-end" }, b));
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      onsend(Object.fromEntries(new FormData(f)), b, f);
    });
    return f;
  }

  // A button that opens a small window with a form in it.
  function ask(heading, button, onsend, ...kids) {
    const d = el("dialog", { class: "dialog" });
    const f = form(button, async (data, b) => { if (await onsend(data, b) !== false) d.close(); }, ...kids);
    f.querySelector(".form-end").append(el("button", { class: "btn btn-plain", type: "button", onclick: () => d.close() }, "Cancel"));
    d.append(el("h2", {}, heading), f);
    d.addEventListener("close", () => d.remove());
    document.body.append(d);
    d.showModal();
  }
  const small = (text, onclick, kind) => {
    const b = el("button", { class: "btn btn-small" + (kind ? " btn-" + kind : ""), type: "button" }, text);
    b.addEventListener("click", () => onclick(b));
    return b;
  };

  // ---------- before you're in ----------

  const loginUrl = `${API}/login?to=portal`;
  function gate() {
    side.hidden = true;
    $("shell").classList.add("is-gate");
    const failed = new URLSearchParams(location.search).get("login");
    const card = (heading, ...kids) => main.replaceChildren(el("section", { class: "gate" }, el("h1", {}, heading), ...kids));
    const other = () => el("p", { class: "gate-other" }, `Logged in as ${S.me.discord}. `, el("a", { href: loginUrl }, "Use another account"));

    if (S.step === "login") {
      return card("Officer login", el("p", {}, failed ? "The Discord login didn't work. Try again." : "Your file, the roster, internal positions and leave. For LAPD officers only."),
        el("a", { class: "btn btn-discord", href: loginUrl }, "Log in with Discord"));
    }
    if (S.step === "refused") return card("No access", el("p", {}, `${S.reason} The portal is only for LAPD officers.`), other());
    if (S.step === "waiting") {
      return card("Waiting for approval", el("p", {}, "Your details match. A supervisor has to approve your access once. The bot messages you on Discord when that's done."), other());
    }
    card("Which officer are you?",
      el("p", {}, S.step === "left" ? "The officer linked to your account is no longer with the department. If you have a new one, fill in their details." : "Fill this in once. A supervisor then approves your access."),
      linkForm("Ask for access"), other());
  }

  function linkForm(button) {
    return form(button, (d, b) => act({ action: "link", ...d }, null, b),
      field("Officer name", input("character", { placeholder: "First and last name" })),
      field("Date of birth", input("dob", { placeholder: "MM/DD/YYYY", inputmode: "numeric", maxlength: 10, pattern: "[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}" }), "As on your driver's license"),
      field("Serial number", input("serial", { maxlength: 6 }), "On your LAPD ID card"));
  }

  // ---------- an officer's file ----------

  const CAREER = {
    hired: (c) => `Joined as ${c.to}`,
    rank: (c) => `${c.from} to ${c.to}`,
    assign: (c) => `Assignments: ${c.to || "none"}`,
    station: (c) => `Station: ${c.to || "none"}`,
    rifle: (c) => (c.to === true ? "Rifle certificate given" : "Rifle certificate taken away"),
    status: (c) => (c.to === "suspended" ? "Suspended" : "Back on active status"),
    serial: (c) => `Serial number ${c.from} to ${c.to}`,
    badge: (c) => `Badge number ${c.from || "none"} to ${c.to || "none"}`,
    card: () => "New ID card issued",
  };

  function person(o) {
    return el("div", { class: "person" }, photo(o.cid, o.name),
      el("div", {}, el("h1", {}, o.name), el("p", { class: "person-rank" }, o.rankLabel, " ", stateTag(o)),
        facts([["Serial number", o.serial], ["Badge number", o.badge], ["Hired", o.hired], ["Station", o.station], ["Assignments", o.assignments.join(", ")],
          o.manage && ["Discord", o.discord ? o.discord.name : "No portal access"], o.manage && ["Last in the city", o.lastPlayed || "Unknown"]])));
  }

  function recordItem(r, o, own) {
    const mayVoid = o.manage && !r.void;
    return el("li", { class: "record" + (r.void ? " is-void" : "") },
      el("div", { class: "record-head" }, el("b", {}, r.title || "Note"), r.type && tag(r.type + (r.days ? `, ${r.days} days` : ""), r.kind === "discipline" ? "bad" : "ok"),
        r.void && tag("Voided"), r.kind === "discipline" && !r.void && (r.ack ? tag("Signed", "ok") : tag("Not signed", "wait"))),
      r.text && el("p", { class: "record-text" }, r.text),
      r.response && el("blockquote", {}, el("b", {}, "Officer's response"), el("p", {}, r.response)),
      r.void && el("p", { class: "muted" }, `Voided by ${r.void.by} on ${time(r.void.at)}: ${r.void.reason}`),
      el("p", { class: "meta" }, `${r.id} · ${day(r.date)} · ${r.by}`),
      own && r.kind === "discipline" && !r.ack && small("Read and sign", () => ask(`Sign ${r.id}`, "Sign", (d, b) => act({ action: "acknowledge", id: r.id, ...d }, "Signed.", b),
        el("p", {}, "Signing means you've read it, not that you agree. You can add a response. You can't change it afterwards."),
        field("Your response (optional)", area("response", { required: false })))),
      mayVoid && small("Void", () => ask(`Void ${r.id}`, "Void it", (d, b) => act({ action: "voidRecord", id: r.id, ...d }, "Record voided.", b),
        el("p", {}, "It stays in the file for supervisors, but no longer counts and the officer no longer sees it."), field("Reason", area("reason"))), "plain"));
  }

  // Kept by the game: the kit room only gives a rifle to officers who have it.
  function rifle(o) {
    if (typeof o.rifle !== "boolean") return null;
    return el("li", { class: "record" },
      el("div", { class: "record-head" }, el("b", {}, "Rifle certificate"), tag(o.rifle ? "Certified" : "Not certified", o.rifle ? "ok" : "wait")),
      el("p", { class: "record-text" }, o.rifle ? "Can get a rifle from the kit room." : "Can't get a rifle from the kit room. The Training Division gives this certificate."));
  }

  function records(o, kind, heading, empty, own) {
    const list = o.records.filter((r) => r.kind === kind);
    const cert = kind === "training" && rifle(o);
    return box(heading, list.length || cert ? el("ul", { class: "records" }, cert, list.map((r) => recordItem(r, o, own))) : none(empty));
  }

  function fileSections(o, own) {
    return [
      records(o, "discipline", "Disciplinary record", "Nothing on file.", own),
      records(o, "commendation", "Commendations", "None yet."),
      records(o, "training", "Training and certifications", "None on file."),
      o.manage && records(o, "note", "Supervisor notes", "No notes. The officer never sees these."),
      box("Career", o.career.length ? el("ul", { class: "career" }, o.career.map((c) =>
        el("li", {}, el("time", {}, time(c.at)), el("span", {}, (CAREER[c.what] || (() => c.what))(c)), el("small", {}, c.by)))) : none("Nothing yet.")),
      o.manage && box("Leave", o.leave.length ? leaveList(o.leave) : none("No leave.")),
    ];
  }

  // ---------- pages ----------

  function home() {
    const o = S.file;
    const unsigned = o ? o.records.filter((r) => r.kind === "discipline" && !r.ack) : [];
    const waiting = S.supervisor ? todo() : 0;
    return [
      o ? person(o) : title(`Welcome, ${S.me.name}`, S.me.commissioner ? "You're here as Commissioner." : "You're here as Management."),
      unsigned.length > 0 && el("a", { class: "alert", href: "#file" }, `You have ${unsigned.length === 1 ? "a disciplinary record" : unsigned.length + " disciplinary records"} to read and sign.`),
      waiting > 0 && el("a", { class: "alert", href: "#supervisor" }, `${waiting} ${waiting === 1 ? "request is" : "requests are"} waiting in the supervisor panel.`),
      S.hiring && myTurn().length > 0 && el("a", { class: "alert", href: "#hiring" }, `${myTurn().length} ${myTurn().length === 1 ? "application is" : "applications are"} waiting for you on the Hiring Board.`),
      box("Notices", S.notices.length ? S.notices.map((n) => el("article", { class: "notice" }, el("h3", {}, n.title), el("p", { class: "record-text" }, n.text), el("p", { class: "meta" }, `${time(n.at)} · ${n.by}`))) : none("No notices.")),
      !o && box("Link your officer", el("p", {}, "Play an LAPD officer yourself? Link them to see your own file here."), linkForm("Link officer")),
    ];
  }

  function file() {
    return [person(S.file), ...fileSections(S.file, true)];
  }

  function rosterTable(list, open) {
    const body = el("tbody");
    const search = el("input", { type: "search", placeholder: "Search by name, serial, rank, station or assignment", "aria-label": "Search officers" });
    const fill = () => {
      const q = search.value.trim().toLowerCase();
      const hits = list.filter((o) => [o.name, o.serial, o.badge, o.rankLabel, o.station, ...o.assignments].join(" ").toLowerCase().includes(q));
      body.replaceChildren(...hits.map((o) => el("tr", {},
        el("td", { class: "cell-name" }, photo(o.cid), open ? el("a", { href: `#officer/${o.cid}` }, o.name) : el("b", {}, o.name)),
        el("td", { "data-label": "Rank" }, o.rankLabel), el("td", { "data-label": "Serial" }, o.serial), el("td", { "data-label": "Badge" }, o.badge || "None"), el("td", { "data-label": "Station" }, o.station || "None"),
        el("td", { "data-label": "Assignments", class: "cell-assign" }, o.assignments.length > 3 ? el("span", { title: o.assignments.join(", ") }, `${o.assignments.slice(0, 3).join(", ")} and ${o.assignments.length - 3} more`) : o.assignments.join(", ") || "None"),
        el("td", { "data-label": "Status" }, stateTag(o)))));
      if (!hits.length) body.append(el("tr", {}, el("td", { colspan: 7 }, "Nobody found.")));
    };
    search.addEventListener("input", fill);
    fill();
    return [el("div", { class: "search" }, search), el("div", { class: "table-box" }, el("table", { class: "table" },
      el("thead", {}, el("tr", {}, ["Officer", "Rank", "Serial", "Badge", "Station", "Assignments", "Status"].map((h) => el("th", {}, h)))), body))];
  }
  const roster = () => [title("Roster", `${S.roster.length} ${S.roster.length === 1 ? "officer" : "officers"}`), ...rosterTable(S.roster, false)];

  // Only for the Training Division
  function training() {
    const has = new Map(S.training.map((t) => [t.cid, t.rifle]));
    const toggle = (o) => has.get(o.cid) ? small("Take away", (b) => confirm(`Take the rifle certificate from ${o.name}?`) && act({ action: "rifle", cid: o.cid, value: false }, "Certificate taken away.", b), "plain")
      : small("Give certificate", (b) => act({ action: "rifle", cid: o.cid, value: true }, "Certificate given.", b));
    return [
      title("Rifle certificates", "Only officers with this certificate can get a rifle from the kit room."),
      el("div", { class: "table-box" }, el("table", { class: "table" },
        el("thead", {}, el("tr", {}, ["Officer", "Rank", "Serial", "Rifle", ""].map((h) => el("th", {}, h)))),
        el("tbody", {}, S.roster.map((o) => el("tr", {},
          el("td", { class: "cell-name" }, photo(o.cid), el("b", {}, o.name)), el("td", { "data-label": "Rank" }, o.rankLabel), el("td", { "data-label": "Serial" }, o.serial),
          el("td", { "data-label": "Rifle" }, tag(has.get(o.cid) ? "Certified" : "Not certified", has.get(o.cid) ? "ok" : "wait")), el("td", {}, toggle(o))))))),
    ];
  }

  function positions() {
    return [
      title("Positions", "Pick one to read more and apply."),
      S.positions === null ? none("The positions couldn't be loaded. Try again in a few minutes.")
        : S.positions.length ? el("ul", { class: "jobs" }, S.positions.map((p) => el("li", {}, el("a", { href: `#position/${p.id}` }, el("span", {}, el("b", {}, p.title), el("small", {}, p.unit)), p.internal && tag("Internal"),
          S.applications.some((a) => a.title === p.title && a.status === "pending") && tag("Applied", "wait"))))) : none("No open positions right now."),
      box("Your applications", S.applications.length ? el("ul", { class: "records" }, S.applications.map((a) => el("li", { class: "record" },
        el("div", { class: "record-head" }, el("b", {}, a.title), statusTag(a.status)), a.as && el("p", {}, `Accepted as ${a.as}`), a.reason && el("p", { class: "record-text" }, a.reason), el("p", { class: "meta" }, `${a.id} · ${time(a.at)}`)))) : none("You haven't applied for anything yet.")),
    ];
  }

  function position(id) {
    const p = (S.positions || []).find((x) => x.id === id);
    if (!p) return [title("Position closed", "This position is no longer open."), el("a", { href: "#positions" }, "All positions")];
    const pending = S.applications.some((a) => a.title === p.title && a.status === "pending");
    return [
      el("a", { class: "back", href: "#positions" }, "All positions"),
      title(p.title, p.unit),
      box("The job", el("p", { class: "record-text" }, p.description), p.requirements?.length > 0 && [el("h3", {}, "Requirements"), el("ul", { class: "ticks" }, p.requirements.map((r) => el("li", {}, r)))]),
      box("Apply", !S.file ? none("Link your officer first.") : pending ? none("Your application is waiting for review. You'll hear back on Discord.")
        : form("Send application", async (d, b) => { if (await act({ action: "apply", position: p.id, ...d, rules: !!d.rules }, "Application sent. You'll hear back on Discord.", b)) location.hash = "#positions"; },
          el("p", { class: "muted" }, `You apply as ${S.file.name}, serial number ${S.file.serial}.`),
          field("When are you usually online?", input("availability")),
          el("div", { class: "two" }, field("Time zone", input("timezone", { placeholder: "e.g. CET or GMT+1" })), field("How long have you been with the LAPD?", input("tenure", { placeholder: "e.g. 3 months" }))),
          field("What experience do you have that fits this position?", area("experience")),
          field("Why do you want this position?", area("why", { minlength: 100 }), "At least 100 characters"),
          field("What are you good at, and what do you still need to work on?", area("strengths")),
          field("You and another officer disagree about how to handle something. What do you do?", area("conflict")),
          field("Have you ever been disciplined in the department? If so, what for?", area("discipline", { rows: 2 })),
          el("label", { class: "check" }, el("input", { type: "checkbox", name: "rules", required: true }), el("span", {}, "I've read and will follow the ", el("a", { href: "https://the213.org/rules.html", target: "_blank", rel: "noopener" }, "server rules"), ".")))),
    ];
  }

  const leaveList = (list, own) => el("ul", { class: "records" }, list.map((l) => el("li", { class: "record" },
    el("div", { class: "record-head" }, el("b", {}, l.from === l.to ? day(l.from) : `${day(l.from)} to ${day(l.to)}`), statusTag(l.status)),
    el("p", { class: "record-text" }, l.reason), l.why && el("p", { class: "muted" }, `Reason: ${l.why}`), el("p", { class: "meta" }, l.id + (l.by ? ` · ${l.by}` : "")),
    own && (l.status === "pending" || (l.status === "approved" && l.to >= todayIso())) && small("Cancel leave", (b) => confirm("Cancel this leave?") && act({ action: "cancelLeave", id: l.id }, "Leave cancelled.", b), "plain"))));

  function leave() {
    return [
      title("Leave", "Going to be away for a while? Ask for leave so nobody wonders where you are."),
      box("Ask for leave", form("Send request", (d, b) => act({ action: "leave", ...d }, "Request sent.", b),
        el("div", { class: "two" }, field("First day", input("from", { type: "date", min: todayIso() })), field("Last day", input("to", { type: "date", min: todayIso() }))),
        field("Reason", area("reason", { rows: 3, maxlength: 1000 })))),
      box("Your leave", S.file.leave.length ? leaveList(S.file.leave, true) : none("You have no leave.")),
    ];
  }

  // ---------- supervisor panel ----------

  const nameOf = (cid) => S.roster.find((o) => o.cid === cid)?.name || "Unknown";
  const todo = () => S.supervisor.requests.length + S.supervisor.leave.length;

  function supervisor(tab) {
    const V = S.supervisor;
    const tabs = [["requests", "Requests", V.requests.length + V.leave.length], ["officers", "Officers"], ["notices", "Notices"],
      V.log && ["department", "Hiring"], V.log && ["log", "Activity log"]].filter(Boolean);
    const now = tabs.some((t) => t[0] === tab) ? tab : "requests";
    return [
      title("Supervisor panel", S.me.manager ? "You can manage every officer." : "You can manage officers who rank below you."),
      el("div", { class: "tabs" }, tabs.map(([key, label, n]) => el("a", { href: `#supervisor/${key}`, "aria-current": key === now ? "page" : null }, label, n > 0 && el("i", {}, n)))),
      ...PANEL[now](V),
    ];
  }

  const PANEL = {
    requests: (V) => [
      box("Portal access", V.requests.length ? el("ul", { class: "records" }, V.requests.map((r) => el("li", { class: "record" },
        el("div", { class: "record-head" }, el("b", {}, nameOf(r.cid))), el("p", {}, `Discord account: ${r.discord}. Only approve this if you know that account belongs to this officer.`), el("p", { class: "meta" }, time(r.at)),
        small("Approve", (b) => act({ action: "access", id: r.id, approve: true }, "Access approved.", b)), small("Refuse", (b) => act({ action: "access", id: r.id, approve: false }, "Access refused.", b), "plain")))) : none("Nobody is waiting for access.")),
      box("Leave", V.leave.length ? el("ul", { class: "records" }, V.leave.map((l) => el("li", { class: "record" },
        el("div", { class: "record-head" }, el("b", {}, nameOf(l.cid)), tag(l.from === l.to ? day(l.from) : `${day(l.from)} to ${day(l.to)}`)), el("p", { class: "record-text" }, l.reason),
        small("Approve", (b) => act({ action: "decideLeave", id: l.id, approve: true }, "Leave approved.", b)),
        small("Deny", () => ask("Deny leave", "Deny", (d, b) => act({ action: "decideLeave", id: l.id, approve: false, ...d }, "Leave denied.", b), field("Reason (sent to the officer)", area("why"))), "plain")))) : none("No leave requests.")),
    ],
    officers: (V) => (V.officers.length ? rosterTable(V.officers.slice().sort((a, b) => b.level - a.level), true) : [none("There are no officers who rank below you.")]),
    notices: () => [
      box("Post a notice", form("Post notice", (d, b) => act({ action: "addNotice", ...d }, "Notice posted.", b), field("Title", input("title", { maxlength: 120 })), field("Text", area("text", { rows: 6, maxlength: 6000 })))),
      box("Posted", S.notices.length ? S.notices.map((n) => el("article", { class: "notice" }, el("h3", {}, n.title), el("p", { class: "record-text" }, n.text), el("p", { class: "meta" }, `${time(n.at)} · ${n.by}`),
        n.mine && small("Remove", (b) => confirm(`Remove "${n.title}"?`) && act({ action: "removeNotice", id: n.id }, "Notice removed.", b), "plain"))) : none("No notices.")),
    ],
    department: (V) => [
      box("Hire someone", V.candidates.length ? form("Hire", (d, b) => {
        const c = V.candidates.find((x) => String(x.cid) === d.cid);
        if (confirm(`Hire ${c.name} as a new officer?`)) act({ action: "hire", cid: c.cid }, `${c.name} was hired.`, b);
      }, field("Character", select("cid", V.candidates.map((c) => ({ value: c.cid, label: c.name }))), "They start as Police Officer I on patrol and get their serial number, badge number and ID card.")) : none("Every character is already in the department.")),
      box("Former officers", V.former.length ? el("ul", { class: "career" }, V.former.map((f) => el("li", {}, el("time", {}, f.left), el("span", {}, `${f.name}, ${f.rankLabel}, serial number ${f.serial}`), el("small", {}, f.by)))) : none("Nobody has left.")),
    ],
    log: (V) => [box(null, V.log.length ? el("ul", { class: "career" }, V.log.map((l) => el("li", {}, el("time", {}, time(l.at)), el("span", {}, l.what), el("small", {}, l.by)))) : none("Nothing yet."))],
  };

  function officer(cid) {
    const V = S.supervisor, o = V?.officers.find((x) => String(x.cid) === cid);
    if (!o) return [title("Not found", "This officer isn't in the department, or doesn't rank below you."), el("a", { href: "#supervisor/officers" }, "All officers")];
    const add = (kind, heading) => ask(heading, "Save", (d, b) => act({ action: "addRecord", cid: o.cid, kind, ...d }, "Saved.", b), ...recordFields(kind));
    return [
      el("a", { class: "back", href: "#supervisor/officers" }, "All officers"),
      person(o),
      box("Actions", el("div", { class: "actions" },
        small("Add discipline", () => add("discipline", `Discipline ${o.name}`)), small("Add commendation", () => add("commendation", `Commend ${o.name}`)),
        small("Add training", () => add("training", `Training for ${o.name}`)), small("Add note", () => add("note", `Note about ${o.name}`)),
        small("Assignments", () => ask("Assignments", "Save", (d, b) => {
          const picked = [...document.querySelectorAll(".dialog input[name=a]:checked")].map((x) => x.value);
          return act({ action: "assign", cid: o.cid, value: picked }, "Assignments saved.", b);
        }, V.assignments.map((g) => el("fieldset", {}, el("legend", {}, g.name), el("div", { class: "picks" }, g.list.map((a) => el("label", {}, el("input", { type: "checkbox", name: "a", value: a, checked: o.assignments.includes(a), onclick: a === "Hiring Board" && !S.me.manager ? (e) => { e.preventDefault(); toast("Only Management can change the Hiring Board.", true); } : () => {} }), a)))))), "plain"),
        V.stations?.length > 0 && small("Station", () => ask(`Station of ${o.name}`, "Save", (d, b) => act({ action: "station", cid: o.cid, ...d }, "Station saved.", b),
          field("Station", select("value", [...(o.station ? [] : [{ value: "", label: "Pick a station" }]), ...V.stations.map((s) => ({ value: s.key, label: s.label + (s.label === o.station ? " (now)" : ""), selected: s.label === o.station }))]), "Their locker is only at this station.")), "plain"),
        small("New ID card", (b) => confirm(`Issue a new ID card to ${o.name}? The old one stops working.`) && act({ action: "idCard", cid: o.cid }, "New card issued.", b), "plain"),
        S.me.manager && !o.discord && small("Link Discord account", () => ask(`Link ${o.name}`, "Link", (d, b) => act({ action: "linkManually", cid: o.cid, ...d }, "Linked. They can log in now.", b),
          field("Discord ID", input("discord", { inputmode: "numeric", pattern: "[0-9]{17,20}", maxlength: 20 }), "In Discord, turn on Developer Mode (Settings, Advanced). Then right-click the person and pick Copy User ID.")), "plain"),
        o.discord && small("Remove portal access", (b) => confirm(`Remove portal access for ${o.name}? They can ask for it again.`) && act({ action: "unlink", cid: o.cid }, "Access removed.", b), "plain")),
      S.me.command && el("div", { class: "actions actions-command" },
        small("Change rank", () => ask(`Rank of ${o.name}`, "Save", (d, b) => act({ action: "rank", cid: o.cid, ...d }, "Rank changed.", b),
          field("New rank", select("value", V.ranks.map((r) => ({ value: r.key, label: r.label + (r.key === o.rank ? " (now)" : ""), selected: r.key === o.rank })))))),
        small("Serial and badge", () => ask("Serial and badge number", "Save", (d, b) => act({ action: "numbers", cid: o.cid, ...d }, "Saved.", b),
          field("Serial number", input("serial", { value: o.serial, maxlength: 6 })), field("Badge number", input("badge", { value: o.badge || "", maxlength: 5, required: false }))), "plain"),
        o.status === "active" ? small("Suspend", (b) => confirm(`Suspend ${o.name}? Their ID card stops working.`) && act({ action: "status", cid: o.cid, value: "suspended" }, "Officer suspended.", b), "bad")
          : small("End suspension", (b) => act({ action: "status", cid: o.cid, value: "active" }, "Back on active status.", b)),
        small("Remove from the LAPD", (b) => confirm(`Remove ${o.name} from the department? Their records are kept.`) && act({ action: "remove", cid: o.cid }, `${o.name} was removed.`, b), "bad"))),
      ...fileSections(o, false),
    ];
  }

  function recordFields(kind) {
    const date = field("Date", input("date", { type: "date", value: todayIso(), max: todayIso() }));
    if (kind === "note") return [date, field("Note", area("text", { maxlength: 6000 }), "Only supervisors see this.")];
    if (kind === "training") return [date, field("Training or certification", input("title", { maxlength: 120, placeholder: "e.g. Field training completed" })), field("Details (optional)", area("text", { required: false, maxlength: 6000 }))];
    const type = select("type", S.supervisor.types[kind]);
    const days = field("Days", input("days", { type: "number", min: 1, max: 365, required: false }));
    const sync = () => { days.hidden = type.value !== "Suspension"; days.querySelector("input").required = !days.hidden; };
    type.addEventListener("change", sync);
    sync();
    return [el("div", { class: "two" }, field("Type", type), date), days, field("Subject", input("title", { maxlength: 120 })), field("What happened?", area("text", { rows: 6, maxlength: 6000 }), "The officer reads this.")];
  }

  // ---------- Hiring Board ----------

  const RULES = {
    officer: "Decided as soon as more than half of the board agrees. A tie goes to the chairperson.",
    sergeant: "The board votes, and a Commander or higher always makes the final decision.",
    command: "The board votes, and a Commander or higher always makes the final decision.",
    high: "The board votes, and the Commissioner always makes the final decision.",
  };
  const isMyTurn = (a) => (a.can.vote && !a.mine) || a.can.decide;
  const myTurn = () => S.hiring.applications.filter(isMyTurn);

  function stageTag(a) {
    if (a.status !== "pending") return statusTag(a.status);
    if (a.stage === "tie") return tag("Tie", "bad");
    if (a.stage === "commissioner") return tag("Needs the Commissioner", "wait");
    if (a.stage === "review") return tag("Denial needs review", "bad");
    if (a.stage === "approval") return tag("Needs approval", "wait");
    return tag(`${a.voted} of ${a.voters} voted`, "wait");
  }

  // One list of questions per application. The chairperson sends it, once; the applicant answers in a DM from the bot.
  function questions(a, send) {
    if (!a.questions.length && !a.canAdd) return null;
    return el("div", {}, el("h3", {}, "Questions for the applicant"),
      a.questions.length > 0 && el("ol", { class: "questions" }, a.questions.map((x) => el("li", {}, el("b", {}, x.q), x.by && el("small", {}, x.by),
        x.a ? el("p", { class: "record-text" }, x.a) : a.sent && el("p", { class: "muted" }, "No answer yet."),
        x.drop && small("Remove", (b) => send({ action: "dropQuestion", id: x.id }, "Question removed.", b), "plain")))),
      a.sent ? el("p", { class: "muted" }, `Sent ${a.sent.by ? `by ${a.sent.by} ` : ""}on ${time(a.sent.at)}.`)
        : a.status === "pending" && el("p", { class: "muted" }, a.questions.length ? "Not sent yet. The chairperson closes the list and sends it, once." : "Nobody added a question yet."),
      (a.canAdd || a.canSend) && el("div", { class: "actions" },
        a.canAdd && small("Add a question", () => ask(`Question for ${a.name}`, "Add", (d, b) => send({ action: "question", ...d }, "Question added.", b), field("Question", area("question", { maxlength: 300 }), "It's sent together with the other questions.")), "plain"),
        a.canSend && small("Close the list and send", (b) => confirm(`Send ${a.questions.length === 1 ? "this question" : `these ${a.questions.length} questions`} to ${a.name}? This can only be done once, so nobody can add questions after this.`) && send({ action: "sendQuestions" }, "Questions sent.", b))));
  }

  function applicationCard(a) {
    const send = (data, done, b) => act({ key: a.key, ...data }, done, b);
    // Commanders and higher pick the rank; the chairperson just says yes.
    const accept = (word, kind, extra = "") => small(word, a.can.rank
      ? () => ask(`Accept ${a.name}`, "Accept", (d, b) => send({ action: "decide", accept: true, ...d }, "Accepted.", b),
        el("p", {}, `Applied for ${a.title} (${a.rankLabel}).${extra}`),
        field("Accept as", select("rank", S.hiring.ranks.map((r) => ({ value: r.key, label: r.label + (r.key === a.asked ? " (applied for)" : ""), selected: r.key === a.rank }))),
          S.me.commissioner ? "The bot messages them." : "Commander and higher also needs the Commissioner's approval. Otherwise the bot messages them right away."))
      : (b) => confirm(`Accept ${a.name} for ${a.title}? The bot messages them.`) && send({ action: "decide", accept: true }, "Accepted.", b), kind);
    const deny = (action, heading, label, name, word = "Deny") => small(word, () => ask(heading, word === "Nay" ? "Vote nay" : word, (d, b) => send({ action, accept: false, ...d }, "Saved.", b), field(label, area(name, { maxlength: name === "note" ? 2000 : 1000 }))), "plain");
    return el("details", { class: "app", open: isMyTurn(a) },
      el("summary", {}, el("span", {}, el("b", {}, a.name), el("small", {}, `${a.title} · ${a.rankLabel} · ${time(a.at)}`)), stageTag(a)),
      el("p", { class: "muted" }, `${a.id} · Discord: ${a.discord} · ${a.officer ? "LAPD officer" : "From the website"}`),
      a.status === "pending" && el("p", { class: "muted" }, RULES[a.group]),
      el("dl", { class: "answers" }, a.answers.map((x) => [el("dt", {}, x.q), el("dd", {}, x.a)])),
      a.votes?.length > 0 && el("div", {}, el("h3", {}, "Votes"), el("ul", { class: "votes" }, a.votes.map((v) => el("li", {}, el("b", {}, v.name), tag(v.accept ? "Yay" : "Nay", v.accept ? "ok" : "bad"), v.note && el("p", { class: "record-text" }, v.note))))),
      a.proposal && el("p", { class: "alert" }, `${a.proposal.by} wants to accept them as ${a.proposal.rank}. That needs the Commissioner's approval.`),
      a.outcome && el("p", { class: "muted" }, a.outcome + (a.reason ? `. Reason: ${a.reason}` : "")),
      questions(a, send),
      a.stage === "review" && el("p", { class: "alert" }, `The board voted against this application. ${a.group === "high" ? "The Commissioner" : "A Commander or higher"} has to review that before anything is sent.`),
      a.own && a.status === "pending" && el("p", { class: "muted" }, "This is your own application, so you can't vote on it."),
      a.can.vote && el("div", { class: "actions" }, el("span", { class: "actions-label" }, a.mine ? `You voted ${a.mine.accept ? "yay" : "nay"}. Change it:` : "Your vote:"),
        small("Yay", () => ask(`Yay for ${a.name}`, "Vote yay", (d, b) => send({ action: "vote", accept: true, ...d }, "Vote saved.", b), field("Why? (optional)", area("note", { required: false, maxlength: 2000 }), "Only the people who decide on applications see this."))),
        deny("vote", `Nay for ${a.name}`, "Why? Only the people who decide on applications see this.", "note", "Nay")),
      a.can.decide && el("div", { class: "actions" }, el("span", { class: "actions-label" }, a.stage === "tie" ? "Break the tie:" : "Your decision:"),
        accept(a.stage === "tie" ? "Yay" : a.stage === "review" ? "Accept anyway" : "Approve"),
        deny("decide", `${a.stage === "tie" ? "Nay for" : "Deny"} ${a.name}`, "Reason (sent to the applicant)", "reason", a.stage === "tie" ? "Nay" : "Deny")),
      (a.can.close || a.can.override) && el("div", { class: "actions actions-command" },
        a.can.close && small("Close the vote now", (b) => confirm(`Close the vote with ${a.voted} of ${a.voters} votes?`) && send({ action: "closeVote" }, "Vote closed.", b), "plain"),
        a.can.override && [el("span", { class: "actions-label" }, "Without a vote:"),
          accept("Accept", "plain", " This skips the vote."),
          deny("decide", `Deny ${a.name} without a vote`, "Reason (sent to the applicant)", "reason")]));
  }

  function hiring() {
    const H = S.hiring, open = H.applications.filter((a) => a.status === "pending"), done = H.applications.filter((a) => a.status !== "pending");
    const others = S.roster.filter((o) => !H.board.some((m) => m.cid === o.cid));
    return [
      title("Hiring Board", H.chair ? "You're the chairperson. You vote on every application, and break ties for police officers." : H.member ? "Read each application and vote on it." : "You're not on the board, so you don't vote."),
      open.length ? open.map(applicationCard) : box(null, none("No applications are waiting.")),
      box("Members", H.board.length ? el("ul", { class: "records" }, H.board.map((m) => el("li", { class: "record" },
        el("div", { class: "record-head" }, el("b", {}, [m.name, S.roster.find((o) => o.cid === m.cid)?.rankLabel].filter(Boolean).join(", ")), m.chair && tag("Chairperson", "ok"), !m.access && tag("No portal access", "bad")),
        S.me.manager && !m.chair && small("Make chairperson", (b) => act({ action: "chair", cid: m.cid }, `${m.name} is the chairperson now.`, b)),
        S.me.manager && small("Take off the board", (b) => confirm(`Take ${m.name} off the Hiring Board?`) && act({ action: "board", cid: m.cid, on: false }, "Taken off the board.", b), "plain")))) : none("Nobody is on the board yet."),
        S.me.manager && others.length > 0 && form("Add to the board", (d, b) => act({ action: "board", cid: Number(d.cid), on: true }, "Added to the board.", b),
          el("h3", {}, "Add someone"), field("Officer", select("cid", others.map((o) => ({ value: o.cid, label: `${o.name}, ${o.rankLabel}` })))))),
      done.length > 0 && el("h2", { class: "sub" }, "Decided"), done.map(applicationCard),
    ];
  }

  // ---------- drawing ----------

  function draw() {
    who.replaceChildren(...(S.step === "login" ? [] : [el("span", {}, S.me.name), el("button", { class: "link", type: "button", onclick: () => act({ action: "logout" }) }, "Log out")]));
    if (S.step !== "in") return gate();
    $("shell").classList.remove("is-gate");

    const [page, ...rest] = decodeURIComponent(location.hash.slice(1)).split("/");
    const arg = rest.join("/");
    const PAGES = { home, positions, position, roster, ...(S.file ? { file, leave } : {}), ...(S.hiring ? { hiring } : {}), ...(S.training ? { training } : {}), ...(S.supervisor ? { supervisor, officer } : {}) };
    const now = Object.hasOwn(PAGES, page) ? page : "home";
    const active = { position: "positions", officer: "supervisor" }[now] || now;
    const items = [["home", "Home"], S.file && ["file", "My file"], ["roster", "Roster"], ["positions", "Positions"], S.file && ["leave", "Leave"], S.hiring && ["hiring", "Hiring Board", myTurn().length], S.training && ["training", "Rifle certificates"], S.supervisor && ["supervisor", "Supervisor panel", todo()]].filter(Boolean);
    side.replaceChildren(...items.map(([key, label, n]) => el("a", { href: `#${key}`, class: key === "supervisor" ? "side-sup" : null, "aria-current": key === active ? "page" : null }, label, n > 0 && el("i", {}, n))));
    side.hidden = false;
    main.replaceChildren(...PAGES[now](arg).flat().filter(Boolean));
  }

  addEventListener("hashchange", () => { if (S) { draw(); scrollTo(0, 0); } });

  (async () => {
    try {
      S = await call("state");
      draw();
    } catch (e) {
      main.replaceChildren(el("section", { class: "gate" }, el("h1", {}, "Not available"), el("p", {}, e.message)));
    }
  })();
})();
