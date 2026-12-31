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
  const title = (text, sub, extra) => el("div", { class: "title" }, el("div", {}, el("h1", {}, text), sub && el("p", {}, sub)), extra);
  const cols = (left, right, kind) => el("div", { class: "cols" + (kind ? " " + kind : "") }, el("div", {}, left), el("div", {}, right));
  const box = (heading, ...kids) => el("section", { class: "box" }, heading && el("h2", {}, heading), ...kids);
  const facts = (pairs) => el("dl", { class: "facts" }, pairs.filter(Boolean).map(([k, v]) => el("div", {}, el("dt", {}, k), el("dd", {}, v || "None"))));
  const photo = (cid, name) => {
    const img = el("img", { src: `${API}/portal/photo?cid=${cid}`, alt: name ? `Photo of ${name}` : "", loading: "lazy" });
    const frame = el("span", { class: "photo" }, img);
    img.addEventListener("error", () => img.remove());
    return frame;
  };

  // The little drawings on the tiles
  const ICONS = {
    leave: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4", hiring: "M9 12l2.5 2.5L16 9M4 4h16v16H4z", training: "M12 15a5 5 0 1 0 0-10 5 5 0 0 0 0 10ZM9 14l-1.500 7 4.500-2.500 4.500 2.500L15 14",
    supervisor: "M12 3l2.700 5.700 6.300.8-4.600 4.300 1.200 6.200L12 17l-5.600 3 1.200-6.200L3 9.500l6.300-.8z", requests: "M4 13h4l2 3h4l2-3h4M4 13v6h16v-6M4 13l3-8h10l3 8", officers: "M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7ZM2.500 20c0-3.500 3-5.500 6.500-5.500s6.500 2 6.500 5.500M16 4.300a3.500 3.500 0 0 1 0 6.400M18 15c2.200.8 3.500 2.500 3.500 5",
    notices: "M4 10v4h3l7 4V6l-7 4zM17.500 9a4 4 0 0 1 0 6", department: "M12 5v14M5 12h14", log: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"
  };
  const svg = (box, path, fill) => {
    const NS = "http://www.w3.org/2000/svg", e = document.createElementNS(NS, "svg"), d = document.createElementNS(NS, "path");
    for (const [k, v] of Object.entries({ viewBox: `0 0 ${box} ${box}`, "aria-hidden": "true", ...(fill ? { fill: "currentColor" } : { fill: "none", stroke: "currentColor", "stroke-width": "1.7", "stroke-linejoin": "round", "stroke-linecap": "round" }) })) e.setAttribute(k, v);
    d.setAttribute("d", path);
    e.append(d);
    return e;
  };
  const quick = (href, icon, label, n, now) => el("a", { href, "aria-current": now ? "page" : null }, svg(24, ICONS[icon]), label, n > 0 && el("i", {}, n));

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

  // Sends something to the bot and shows the new state. true = it worked. A form with a file goes to upload.
  async function act(data, done, button) {
    if (button) button.disabled = true;
    try {
      S = data instanceof FormData ? await call("upload", { method: "POST", body: data })
        : await call("do", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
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
  const loginLink = (text, kind) => el("a", { class: kind, href: loginUrl, onclick: () => { if (location.hash) sessionStorage.setItem("portal-page", location.hash); } }, text); // so a link from Discord still opens the right page
  function gate() {
    side.hidden = true;
    const failed = new URLSearchParams(location.search).get("login");
    const card = (heading, ...kids) => main.replaceChildren(el("section", { class: "gate" }, el("h1", {}, heading), ...kids));
    const other = () => el("p", { class: "gate-other" }, `Logged in as ${S.me.discord}. `, loginLink("Use another account"));

    if (S.step === "login") {
      return card("Officer login", el("p", {}, failed ? "The Discord login didn't work. Try again." : "Your file, documents, the roster, internal positions and leave. For LAPD officers only."),
        loginLink("Log in with Discord", "btn btn-discord"));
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
    return cols([
      records(o, "discipline", "Disciplinary record", "Nothing on file.", own),
      o.manage && records(o, "note", "Supervisor notes", "No notes. The officer never sees these."),
      records(o, "training", "Training and certifications", "None on file."),
      records(o, "commendation", "Commendations", "None yet."),
    ], [
      box("Career", o.career.length ? el("ul", { class: "career" }, o.career.map((c) =>
        el("li", {}, el("time", {}, time(c.at)), el("span", {}, (CAREER[c.what] || (() => c.what))(c)), el("small", {}, c.by)))) : none("Nothing yet.")),
      o.manage && box("Leave", o.leave.length ? leaveList(o.leave) : none("No leave.")),
    ]);
  }

  // ---------- home ----------

  const PICTURES = ["traffic-stop", "traffic-motor", "officers-detective", "neighborhood", "officers-cruiser"];
  const picture = (name) => el("img", { src: `assets/img/${name}.webp`, alt: "" });
  const tile = (href, img, name, sub) => el("a", { class: "tile", href }, picture(img), el("span", {}, el("b", {}, name), el("small", {}, sub)));
  const alertLink = (href, text) => el("a", { class: "alert", href }, text);
  // Who posted it, with rank and station
  const signed = (n) => el("div", { class: "signed" }, n.cid && photo(n.cid), el("div", {}, el("b", {}, n.by), n.rank && el("span", {}, [n.rank, n.station].filter(Boolean).join(" · ")), el("small", {}, time(n.at))));
  const noticePicture = (n) => picture(PICTURES[(Number(String(n.id).replace(/\D/g, "")) || 0) % PICTURES.length]);
  const noticeItem = (n, short) => el("article", { class: "news" }, noticePicture(n), el("div", {},
    el("h3", {}, short ? el("a", { href: "#notices" }, n.title) : n.title), el("p", { class: "record-text" + (short ? " clamp" : "") }, n.text), signed(n)));
  const noticeList = (list, short) => el("div", { class: "panel" }, list.length ? list.map((n) => noticeItem(n, short)) : none("No notices."));
  const notices = () => [title("Notices"), noticeList(S.notices)];

  function home() {
    const o = S.file, D = S.documents;
    const unsigned = o ? o.records.filter((r) => r.kind === "discipline" && !r.ack) : [];
    const waiting = toApprove().length;
    const fresh = D.files.filter((d) => d.status === "ok").slice(0, 4);
    const done = D.needed?.filter((n) => n.done).length;
    return [el("div", { class: "home" },
      !o && title(`Welcome, ${S.me.name}`, S.me.commissioner ? "You're here as Commissioner." : "You're here as Management."),
      unsigned.length > 0 && alertLink("#file", `You have ${unsigned.length === 1 ? "a disciplinary record" : unsigned.length + " disciplinary records"} to read and sign.`),
      waiting > 0 && alertLink("#documents/waiting", `${waiting} ${waiting === 1 ? "document is" : "documents are"} waiting for your approval.`),
      el("div", { class: "hero" },
        tile("#documents", "academy-class", "Documents", "SOPs and training material for every officer."),
        o ? tile("#file", "officers-cruiser", "My file", "Rank, records and certificates") : tile("#supervisor/officers", "officers-cruiser", "Officers", "Files of everyone in the department"),
        tile("#roster", "officers-helicopter", "Roster", "Who's who in the department"),
        tile("#positions", "officers-detective", "Positions", "Open jobs inside the LAPD"),
        tile("#notices", "traffic-motor", "Notices", "News from the command staff")),
      (o || S.hiring || S.training || S.supervisor) && el("div", { class: "quick" },
        o && quick("#leave", "leave", "Leave"), S.hiring && quick("#hiring", "hiring", "Hiring Board", myTurn().length),
        S.training && quick("#training", "training", "Rifle certificates"), S.supervisor && quick("#supervisor", "supervisor", "Supervisor panel", todo())),
      cols([
        el("div", { class: "sec" }, el("h2", {}, "Notices"), S.notices.length > 3 && el("a", { href: "#notices" }, "See all")), noticeList(S.notices.slice(0, 3), true),
      ], [
        el("div", { class: "sec" }, el("h2", {}, "New documents"), el("a", { href: "#documents" }, "See all")),
        el("div", { class: "panel" }, fresh.length ? fresh.map((d) => el("button", { class: "mini", type: "button", onclick: () => details(d) }, icon(d), el("span", {}, el("b", {}, d.title), el("small", { class: "meta" }, time(d.at))))) : none("No documents yet.")),
        D.needed && el("div", { class: "panel progress" }, el("b", {}, `${done} of ${D.needed.length} documents done`), el("div", { class: "bar" }, el("div", { style: `width:${(done / D.needed.length) * 100}%` })), el("a", { href: "#documents/list" }, "See the document list")),
        !o && el("div", { style: "margin-top:16px" }, box("Link your officer", el("p", {}, "Play an LAPD officer yourself? Link them to see your own file here."), linkForm("Link officer"))),
      ]))];
  }

  // ---------- documents ----------

  const toApprove = () => (S.documents.approve ? S.documents.files.filter((d) => d.status === "wait") : []);
  const folderName = (key) => S.documents.folders.find((f) => f.key === key)?.name || "Supervisors only";
  const icon = (d) => el("span", { class: `ft ft-${d.ext}` }, { docx: "DOC", pptx: "PPT" }[d.ext] || "PDF");
  const openLink = (d, kind) => el("a", { class: "btn" + (kind || ""), href: `${API}/portal/document?id=${d.id}`, target: "_blank", rel: "noopener" }, d.ext === "pdf" ? "Open" : "Download");
  let folder = null, find = "";

  // The window at the side with everything about one document
  function details(d) {
    const D = S.documents, w = el("dialog", { class: "pane" }), close = () => w.close();
    w.append(el("h2", {}, d.title), d.about ? el("p", {}, d.about) : "",
      el("dl", {}, [["Folder", folderName(d.folder)], ["Version", d.version], ["Changed", time(d.at)], ["Written by", d.by], ["Approved by", d.ok || "Not yet"]].map(([k, v]) => [el("dt", {}, k), el("dd", {}, v)]).flat()),
      el("div", { class: "actions" }, openLink(d, " btn-small"),
        d.status === "ok" && D.write && small("Upload new version", () => { close(); uploadForm(d.key); }, "plain"),
        d.status === "ok" && D.approve && small("Remove", async (b) => { if (confirm(`Remove "${d.title}" from the library?`) && await act({ action: "removeDocument", id: d.id }, "Removed from the library.", b)) close(); }, "bad"),
        small("Close", close, "plain")));
    w.addEventListener("close", () => w.remove());
    document.body.append(w);
    w.showModal();
  }

  function uploadForm(key) {
    const D = S.documents;
    const own = D.files.filter((d) => d.status === "ok" && !D.needed.some((n) => n.key === d.key));
    const options = D.folders.map((f) => {
      const list = [...D.needed, ...own].filter((n) => n.folder === f.key);
      return list.length > 0 && el("optgroup", { label: f.name }, list.map((n) => el("option", { value: n.key, selected: n.key === key }, n.title)));
    });
    const which = el("select", { name: "document", required: true }, el("option", { value: "" }, "Pick one"), options, el("option", { value: "other" }, "Something else"));
    const name = field("Name of the document", input("name", { maxlength: 80 })), where = field("Folder", select("folder", D.folders.map((f) => ({ value: f.key, label: f.name }))));
    const sync = () => { name.hidden = where.hidden = which.value !== "other"; name.querySelector("input").required = !name.hidden; };
    which.addEventListener("change", sync);
    sync();
    ask("Upload document", "Send for approval", async (d, b) => {
      if (d.file.size > 20 * 1024 * 1024) { toast("That file is too big. 20 MB is the most.", true); return false; }
      const f = new FormData();
      for (const [k, v] of Object.entries(d)) f.append(k, v);
      b.textContent = "Uploading…";
      const ok = await act(f, "Sent. The bot messages you when it's approved or sent back.", b);
      b.textContent = "Send for approval";
      if (ok) location.hash = D.approve ? "#documents/waiting" : "#documents/mine";
      return ok;
    }, field("Which document?", which), name, where,
      field("File", el("input", { type: "file", name: "file", required: true, accept: ".pdf,.docx,.pptx" }), "PDF, Word or PowerPoint, 20 MB at most"),
      field("Note for the person who approves it (optional)", area("note", { required: false, rows: 3, maxlength: 1000 })));
  }

  function documents(tab) {
    const D = S.documents, n = toApprove().length;
    const tabs = [["library", "Library"], D.write && ["list", "Document list"], D.write && !D.approve && ["mine", "My uploads"], D.approve && ["waiting", "Waiting for approval", n]].filter(Boolean);
    const now = tabs.some((t) => t[0] === tab) ? tab : "library";
    return [
      title("Documents", null, D.write && el("button", { class: "btn", type: "button", onclick: () => uploadForm() }, "Upload document")),
      tabs.length > 1 && el("div", { class: "tabs" }, tabs.map(([key, label, c]) => el("a", { href: `#documents/${key}`, "aria-current": key === now ? "page" : null }, label, c > 0 && el("i", {}, c)))),
      ...DOCS[now](D),
    ];
  }

  const DOCS = {
    library(D) {
      const files = D.files.filter((d) => d.status === "ok").sort((a, b) => a.title.localeCompare(b.title));
      if (!D.folders.some((f) => f.key === folder)) folder = null;
      const list = el("div"), folders = el("div", { class: "folders" }), heading = el("h2");
      const search = el("input", { type: "search", placeholder: "Search documents", "aria-label": "Search documents", value: find });
      const pick = (key) => { folder = key; fill(); };
      const fill = () => {
        find = search.value;
        const hits = files.filter((d) => (folder === null || d.folder === folder) && d.title.toLowerCase().includes(find.trim().toLowerCase()));
        folders.replaceChildren(...D.folders.map((f) => el("button", { type: "button", "aria-pressed": String(folder === f.key), onclick: () => pick(folder === f.key ? null : f.key) },
          svg(32, "M3 7a2 2 0 0 1 2-2h7l3 3h12a2 2 0 0 1 2 2v15a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z", true), el("span", {}, el("b", {}, f.name), el("small", {}, files.filter((d) => d.folder === f.key).length || "Empty")))));
        heading.replaceChildren(folder === null ? "All documents" : folderName(folder), folder === null ? "" : el("button", { class: "text", type: "button", onclick: () => pick(null) }, "Show all"));
        list.replaceChildren(hits.length ? el("div", { class: "table-box" }, el("table", { class: "table" }, el("thead", {}, el("tr", {}, ["Name", "Folder", "Version", "Changed", "Written by"].map((h) => el("th", {}, h)))),
          el("tbody", {}, hits.map((d) => el("tr", {}, el("td", {}, el("div", { class: "doc" }, icon(d), el("button", { class: "text", type: "button", onclick: () => details(d) }, d.title))),
            el("td", { "data-label": "Folder" }, folderName(d.folder)), el("td", { "data-label": "Version" }, d.version), el("td", { "data-label": "Changed" }, time(d.at)), el("td", { "data-label": "Written by" }, d.by)))))) : el("div", { class: "panel" }, none(files.length ? "Nothing found." : "No documents yet.")));
      };
      search.addEventListener("input", fill);
      fill();
      return [folders, el("div", { class: "list-head" }, heading, el("div", { class: "search" }, search)), list];
    },
    list: (D) => [
      el("p", { class: "muted" }, "Everything the department needs on paper. Start with the ones marked \"Write first\"."),
      ...D.folders.map((f) => {
        const list = D.needed.filter((n) => n.folder === f.key);
        return list.length > 0 && [el("h2", { class: "group" }, f.name), el("div", { class: "table-box" }, el("table", { class: "table table-list" }, el("thead", {}, el("tr", {}, ["Document", "Written by", "Status", ""].map((h) => el("th", {}, h)))),
          el("tbody", {}, list.map((n) => el("tr", {}, el("td", {}, el("b", {}, n.title), " ", n.first && !n.done && !n.waiting && tag("Write first", "bad"), el("div", { class: "muted" }, n.about)), el("td", { "data-label": "Written by" }, n.who),
            el("td", { "data-label": "Status" }, n.waiting ? tag("Waiting for approval", "wait") : n.back ? tag("Sent back", "bad") : n.done ? tag("Done", "ok") : tag("To write")),
            el("td", {}, !n.waiting && small(n.done ? "New version" : "Upload", () => uploadForm(n.key), "plain")))))))];
      }).flat(),
    ],
    mine(D) {
      const list = D.files.filter((d) => d.mine && d.status !== "ok");
      return [el("div", { class: "panel" }, list.length ? list.map((d) => el("div", { class: "doc-row" },
        el("div", { class: "doc" }, icon(d), el("div", {}, el("b", {}, d.title), el("p", { class: "meta" }, `Version ${d.version}, uploaded ${time(d.at)}`)), d.status === "wait" ? tag("Waiting for approval", "wait") : tag("Sent back", "bad")),
        d.why && el("p", { class: "record-text" }, el("b", {}, "What has to change: "), d.why),
        el("div", { class: "actions" }, openLink(d, " btn-small btn-plain"), small("Upload again", () => uploadForm(d.key)))))
        : none("Nothing here. Approved documents are in the library."))];
    },
    waiting(D) {
      const list = toApprove().sort((a, b) => a.at - b.at);
      return [el("div", { class: "panel" }, list.length ? list.map((d) => el("div", { class: "doc-row" },
        el("div", { class: "doc" }, icon(d), el("div", {}, el("b", {}, d.title), el("p", { class: "meta" }, D.files.some((x) => x.key === d.key && x.status === "ok") ? `Version ${d.version}. The one in the library stays there until you approve this.` : "New document"))),
        d.note && el("p", { class: "record-text" }, d.note), el("p", { class: "meta" }, `${folderName(d.folder)} · ${d.by} · ${time(d.at)}`),
        el("div", { class: "actions" }, openLink(d, " btn-small btn-plain"), small("Approve", (b) => confirm(`Approve "${d.title}"? Everyone who can see that folder can read it then.`) && act({ action: "approveDocument", id: d.id }, "Approved. It's in the library now.", b)),
          small("Send back", () => ask(`Send back: ${d.title}`, "Send back", (x, b) => act({ action: "returnDocument", id: d.id, ...x }, "Sent back.", b), field("What has to change?", area("why", { maxlength: 1000 }), "The writer reads this.")), "plain"))))
        : none("Nothing is waiting for you."))];
    },
  };

  // ---------- pages ----------

  function file() {
    return [person(S.file), fileSections(S.file, true)];
  }

  function officerTable(list) {
    const body = el("tbody");
    const search = el("input", { type: "search", placeholder: "Search by name, serial, rank, station or assignment", "aria-label": "Search officers" });
    const fill = () => {
      const q = search.value.trim().toLowerCase();
      const hits = list.filter((o) => [o.name, o.serial, o.badge, o.rankLabel, o.station, ...o.assignments].join(" ").toLowerCase().includes(q));
      body.replaceChildren(...hits.map((o) => el("tr", {},
        el("td", { class: "cell-name" }, photo(o.cid), el("a", { href: `#officer/${o.cid}` }, o.name)),
        el("td", { "data-label": "Rank" }, o.rankLabel), el("td", { "data-label": "Serial" }, o.serial), el("td", { "data-label": "Badge" }, o.badge || "None"), el("td", { "data-label": "Station" }, o.station || "None"),
        el("td", { "data-label": "Assignments", class: "cell-assign" }, o.assignments.length > 3 ? el("span", { title: o.assignments.join(", ") }, `${o.assignments.slice(0, 3).join(", ")} and ${o.assignments.length - 3} more`) : o.assignments.join(", ") || "None"),
        el("td", { "data-label": "Status" }, stateTag(o)))));
      if (!hits.length) body.append(el("tr", {}, el("td", { colspan: 7 }, "Nobody found.")));
    };
    search.addEventListener("input", fill);
    fill();
    return [el("div", { class: "list-head" }, el("h2", {}, "Officers"), el("div", { class: "search" }, search)), el("div", { class: "table-box" }, el("table", { class: "table" },
      el("thead", {}, el("tr", {}, ["Officer", "Rank", "Serial", "Badge", "Station", "Assignments", "Status"].map((h) => el("th", {}, h)))), body))];
  }
  function roster() {
    const list = el("ul", { class: "people" }), search = el("input", { type: "search", placeholder: "Search by name, rank, station...", "aria-label": "Search officers" });
    const fill = () => {
      const q = search.value.trim().toLowerCase();
      const hits = S.roster.filter((o) => [o.name, o.serial, o.badge, o.rankLabel, o.station, ...o.assignments].join(" ").toLowerCase().includes(q));
      list.replaceChildren(...hits.map((o) => el("li", {}, photo(o.cid), el("div", {}, el("b", {}, o.name), el("p", {}, o.rankLabel), el("p", { class: "meta" }, `Serial ${o.serial} · Badge ${o.badge || "none"}`),
        el("p", { class: "meta", title: o.assignments.join(", ") }, [o.station, ...o.assignments.slice(0, 3)].filter(Boolean).join(" · ") + (o.assignments.length > 3 ? ` and ${o.assignments.length - 3} more` : "")), stateTag(o)))), ...(hits.length ? [] : [el("li", {}, "Nobody found.")]));
    };
    search.addEventListener("input", fill);
    fill();
    return [title("Roster", `${S.roster.length} ${S.roster.length === 1 ? "officer" : "officers"}`, el("div", { class: "search" }, search)), list];
  }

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
        : S.positions.length ? el("ul", { class: "openings" }, S.positions.map((p) => {
          const applied = S.applications.some((a) => a.title === p.title && a.status === "pending");
          return el("li", {}, el("a", { href: `#position/${p.id}` }, el("b", {}, p.title), el("small", {}, p.unit), el("p", { class: "clamp" }, p.description), (p.internal || applied) && el("span", {}, p.internal && tag("Internal"), applied && tag("Applied", "wait"))));
        })) : none("No open positions right now."),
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
      cols(box("The job", el("p", { class: "record-text" }, p.description), p.requirements?.length > 0 && [el("h3", {}, "Requirements"), el("ul", { class: "ticks" }, p.requirements.map((r) => el("li", {}, r)))]),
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
          el("label", { class: "check" }, el("input", { type: "checkbox", name: "rules", required: true }), el("span", {}, "I've read and will follow the ", el("a", { href: "https://the213.org/rules.html", target: "_blank", rel: "noopener" }, "server rules"), ".")))), "cols-even"),
    ];
  }

  const leaveList = (list, own) => el("ul", { class: "records" }, list.map((l) => el("li", { class: "record" },
    el("div", { class: "record-head" }, el("b", {}, l.from === l.to ? day(l.from) : `${day(l.from)} to ${day(l.to)}`), statusTag(l.status)),
    el("p", { class: "record-text" }, l.reason), l.why && el("p", { class: "muted" }, `Reason: ${l.why}`), el("p", { class: "meta" }, l.id + (l.by ? ` · ${l.by}` : "")),
    own && (l.status === "pending" || (l.status === "approved" && l.to >= todayIso())) && small("Cancel leave", (b) => confirm("Cancel this leave?") && act({ action: "cancelLeave", id: l.id }, "Leave cancelled.", b), "plain"))));

  function leave() {
    return [
      title("Leave", "Going to be away for a while? Ask for leave so nobody wonders where you are."),
      cols(box("Ask for leave", form("Send request", (d, b) => act({ action: "leave", ...d }, "Request sent.", b),
        el("div", { class: "two" }, field("First day", input("from", { type: "date", min: todayIso() })), field("Last day", input("to", { type: "date", min: todayIso() }))),
        field("Reason", area("reason", { rows: 3, maxlength: 1000 })))),
        box("Your leave", S.file.leave.length ? leaveList(S.file.leave, true) : none("You have no leave.")), "cols-even"),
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
      el("div", { class: "quick quick-nav" }, tabs.map(([key, label, n]) => quick(`#supervisor/${key}`, key, label, n, key === now))),
      ...PANEL[now](V),
    ];
  }

  const PANEL = {
    requests: (V) => [cols(
      box("Portal access", V.requests.length ? el("ul", { class: "records" }, V.requests.map((r) => el("li", { class: "record" },
        el("div", { class: "record-head" }, el("b", {}, nameOf(r.cid))), el("p", {}, `Discord account: ${r.discord}. Only approve this if you know that account belongs to this officer.`), el("p", { class: "meta" }, time(r.at)),
        small("Approve", (b) => act({ action: "access", id: r.id, approve: true }, "Access approved.", b)), small("Refuse", (b) => act({ action: "access", id: r.id, approve: false }, "Access refused.", b), "plain")))) : none("Nobody is waiting for access.")),
      box("Leave", V.leave.length ? el("ul", { class: "records" }, V.leave.map((l) => el("li", { class: "record" },
        el("div", { class: "record-head" }, el("b", {}, nameOf(l.cid)), tag(l.from === l.to ? day(l.from) : `${day(l.from)} to ${day(l.to)}`)), el("p", { class: "record-text" }, l.reason),
        small("Approve", (b) => act({ action: "decideLeave", id: l.id, approve: true }, "Leave approved.", b)),
        small("Deny", () => ask("Deny leave", "Deny", (d, b) => act({ action: "decideLeave", id: l.id, approve: false, ...d }, "Leave denied.", b), field("Reason (sent to the officer)", area("why"))), "plain")))) : none("No leave requests.")), "cols-even")],
    officers: (V) => (V.officers.length ? officerTable(V.officers.slice().sort((a, b) => b.level - a.level)) : [none("There are no officers who rank below you.")]),
    notices: () => [cols(
      box("Post a notice", form("Post notice", (d, b) => act({ action: "addNotice", ...d }, "Notice posted.", b), field("Title", input("title", { maxlength: 120 })), field("Text", area("text", { rows: 6, maxlength: 6000 })))),
      box("Posted", S.notices.length ? S.notices.map((n) => el("article", { class: "notice" }, el("h3", {}, n.title), el("p", { class: "record-text" }, n.text), signed(n),
        n.mine && small("Remove", (b) => confirm(`Remove "${n.title}"?`) && act({ action: "removeNotice", id: n.id }, "Notice removed.", b), "plain"))) : none("No notices.")), "cols-even")],
    department: (V) => [cols(
      box("Hire someone", V.candidates.length ? form("Hire", (d, b) => {
        const c = V.candidates.find((x) => String(x.cid) === d.cid);
        if (confirm(`Hire ${c.name} as a new officer?`)) act({ action: "hire", cid: c.cid }, `${c.name} was hired.`, b);
      }, field("Character", select("cid", V.candidates.map((c) => ({ value: c.cid, label: c.name }))), "They start as Police Officer I on patrol and get their serial number, badge number and ID card.")) : none("Every character is already in the department.")),
      box("Former officers", V.former.length ? el("ul", { class: "career" }, V.former.map((f) => el("li", {}, el("time", {}, f.left), el("span", {}, `${f.name}, ${f.rankLabel}, serial number ${f.serial}`), el("small", {}, f.by)))) : none("Nobody has left.")), "cols-even")],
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
        V.stations?.length > 0 && small("Station", () => ask(`Station of ${o.name}`, "Save", (d, b) => {
          const more = [...document.querySelectorAll(".dialog input[name=more]:checked")].map((x) => x.value);
          return act({ action: "station", cid: o.cid, value: d.value, more }, "Station saved.", b);
        }, field("Main station", select("value", [...(o.stationKey ? [] : [{ value: "", label: "Pick a station" }]), ...V.stations.map((x) => ({ value: x.key, label: x.label, selected: x.key === o.stationKey }))]), "Their locker is only at this station."),
          el("fieldset", {}, el("legend", {}, "Also in charge of"), el("div", { class: "picks" }, V.stations.map((x) => el("label", {}, el("input", { type: "checkbox", name: "more", value: x.key, checked: o.moreStations.includes(x.key) }), x.label))))), "plain"),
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
      fileSections(o, false),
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
    sergeant: "The board votes, then it goes to a Commander or higher for the final review.",
    command: "The board votes, then it goes to a Commander or higher for the final review.",
    high: "The board votes, then it goes to the Commissioner for the final review.",
  };
  const isMyTurn = (a) => (a.can.vote && !a.mine) || a.can.decide;
  const myTurn = () => S.hiring.applications.filter(isMyTurn);

  function stageTag(a) {
    if (a.status !== "pending") return statusTag(a.status);
    if (a.stage === "tie") return tag("Tie", "bad");
    if (a.stage === "commissioner") return tag("With the Commissioner", "wait");
    if (a.stage === "approval" || a.stage === "review") return tag("Final review", "wait");
    return a.mine ? tag("You voted") : tag("Voting", "wait");
  }

  // One list of questions per application. The chairperson sends it, once; the applicant answers in a DM from the bot.
  function questions(a, send) {
    if (!a.questions.length && !a.canAdd) return null;
    return box("Questions for the applicant",
      a.questions.length > 0 && el("ol", { class: "questions" }, a.questions.map((x) => el("li", {}, el("b", {}, x.q), x.by && el("small", {}, x.by),
        x.a ? el("p", { class: "record-text" }, x.a) : a.sent && el("p", { class: "muted" }, "No answer yet."),
        x.drop && small("Remove", (b) => send({ action: "dropQuestion", id: x.id }, "Question removed.", b), "plain")))),
      a.sent ? el("p", { class: "muted" }, `Sent ${a.sent.by ? `by ${a.sent.by} ` : ""}on ${time(a.sent.at)}.`)
        : a.status === "pending" && el("p", { class: "muted" }, a.questions.length ? "Not sent yet. The chairperson closes the list and sends it, once." : "Nobody added a question yet."),
      (a.canAdd || a.canSend) && el("div", { class: "actions" },
        a.canAdd && small("Add a question", () => ask(`Question for ${a.name}`, "Add", (d, b) => send({ action: "question", ...d }, "Question added.", b), field("Question", area("question", { maxlength: 300 }), "It's sent together with the other questions.")), "plain"),
        a.canSend && small("Close the list and send", (b) => confirm(`Send ${a.questions.length === 1 ? "this question" : `these ${a.questions.length} questions`} to ${a.name}? This can only be done once, so nobody can add questions after this.`) && send({ action: "sendQuestions" }, "Questions sent.", b))));
  }

  // One application on a page of its own: the answers on the left, deciding on the right.
  function applicationPage(a) {
    const send = (data, done, b) => act({ key: a.key, ...data }, done, b);
    // Commanders and higher pick the rank; the chairperson just says yes.
    const accept = (word, kind, extra = "") => small(word, a.can.rank
      ? () => ask(`Accept ${a.name}`, "Accept", (d, b) => send({ action: "decide", accept: true, ...d }, "Accepted.", b),
        el("p", {}, `Applied for ${a.title} (${a.rankLabel}).${extra}`),
        field("Accept as", select("rank", S.hiring.ranks.map((r) => ({ value: r.key, label: r.label + (r.key === a.asked ? " (applied for)" : ""), selected: r.key === a.rank }))),
          S.me.commissioner ? "The bot messages them." : "Commander and higher goes to the Commissioner for the final review. Otherwise the bot messages them right away."))
      : (b) => confirm(`Accept ${a.name} for ${a.title}? The bot messages them.`) && send({ action: "decide", accept: true }, "Accepted.", b), kind);
    const deny = (action, heading, label, name, word = "Deny") => small(word, () => ask(heading, word === "Nay" ? "Vote nay" : word, (d, b) => send({ action, accept: false, ...d }, "Saved.", b), field(label, area(name, { maxlength: name === "note" ? 2000 : 1000 }))), "plain");
    const list = shown(a.status === "pending"), at = list.findIndex((x) => x.at < a.at);
    const newer = list.filter((x) => x.at > a.at).at(-1), older = at < 0 ? null : list[at];
    const go = (x, label) => (x ? el("a", { class: "btn btn-small btn-plain", href: `#hiring/${x.id}` }, label) : el("span", { class: "btn btn-small btn-plain is-off" }, label));
    const buttons = [
      a.own && a.status === "pending" && el("p", { class: "muted" }, "This is your own application, so you can't vote on it."),
      a.can.vote && [a.mine && el("p", {}, "You voted ", el("b", {}, a.mine.accept ? "yay" : "nay"), ". You can still change it."), el("div", { class: "actions" },
        small("Yay", () => ask(`Yay for ${a.name}`, "Vote yay", (d, b) => send({ action: "vote", accept: true, ...d }, "Vote saved.", b), field("Why? (optional)", area("note", { required: false, maxlength: 2000 }), "Only the people who decide on applications see this."))),
        deny("vote", `Nay for ${a.name}`, "Why? Only the people who decide on applications see this.", "note", "Nay"))],
      a.can.decide && el("div", { class: "actions" }, accept(a.stage === "tie" ? "Yay" : "Accept"),
        deny("decide", `${a.stage === "tie" ? "Nay for" : "Deny"} ${a.name}`, "Reason (sent to the applicant)", "reason", a.stage === "tie" ? "Nay" : "Deny")),
      a.can.close && el("div", { class: "actions actions-command" }, small("Close the vote now", (b) => confirm(`Close the vote with ${a.voted} of ${a.voters} votes?`) && send({ action: "closeVote" }, "Vote closed.", b), "plain")),
      a.can.override && el("div", { class: "actions actions-command" }, el("span", { class: "actions-label" }, "Without a vote:"), accept("Accept", "plain", " This skips the vote."),
        deny("decide", `Deny ${a.name} without a vote`, "Reason (sent to the applicant)", "reason")),
    ].flat().filter(Boolean);
    return [
      el("div", { class: "list-head" }, el("a", { href: `#hiring/${a.status === "pending" ? "open" : "decided"}` }, "All applications"), el("div", { class: "actions" }, go(newer, "Previous"), go(older, "Next"))),
      el("div", { class: "box app-head" }, el("div", { class: "title" }, el("div", {}, el("h1", {}, a.name), el("p", {}, a.title)), turnTag(a)),
        facts([["Discord", discordOf(a)], ["Rank", a.rankLabel], ["Applied", time(a.at)], ["Applied as", a.officer ? "LAPD officer" : "From the website"], ["Application", a.id]])),
      cols(box("Answers", el("dl", { class: "answers" }, a.answers.map((x) => [el("dt", {}, x.q), el("dd", {}, x.a)]))), [
        a.status !== "pending" ? box("Decision", el("p", {}, a.outcome || STATUS[a.status]), a.reason && el("p", { class: "record-text" }, el("b", {}, "Reason: "), a.reason))
          : box(a.can.decide ? (a.stage === "tie" ? "Break the tie" : "Final review") : a.can.vote ? "Your vote" : "Decision",
            a.proposal && el("p", { class: "alert" }, `${a.proposal.by} suggests ${a.proposal.rank}. It's with the Commissioner for the final review.`),
            a.stage === "review" && el("p", {}, "The board voted nay. The applicant hears back after the final review."),
            buttons, el("p", { class: "muted rule" }, RULES[a.group])),
        (a.votes?.length > 0 || a.status === "pending") && box(a.status === "pending" ? `Votes (${a.voted} of ${a.voters})` : "Votes", a.votes?.length > 0
          ? el("ul", { class: "votes" }, a.votes.map((v) => el("li", {}, el("b", {}, v.name), tag(v.accept ? "Yay" : "Nay", v.accept ? "ok" : "bad"), v.note && el("p", { class: "record-text" }, v.note))))
          : none(a.voted === 0 ? "Nobody voted yet." : a.own ? "You can't see the votes on your own application." : "You see the votes after you voted.")),
        questions(a, send),
      ]),
    ];
  }

  // The list: one row per application. What someone searched and picked stays when they come back from an application.
  const pick = { text: "", status: "", title: "" };
  const discordOf = (a) => [a.display !== a.discord && a.display, a.discord].filter(Boolean).join(" · ");
  const turnTag = (a) => (isMyTurn(a) ? tag(a.can.decide ? (a.stage === "tie" ? "Break the tie" : "Your final review") : "Your vote", "bad") : stageTag(a));
  const STAGES = [["mine", "Waiting for me", isMyTurn], ["voting", "Vote is open", (a) => a.stage === "voting"], ["review", "Final review or tie", (a) => a.stage && a.stage !== "voting"], ["asked", "Questions sent", (a) => !!a.sent]];
  const RESULTS = [["accepted", "Accepted", (a) => a.status === "accepted"], ["denied", "Denied", (a) => a.status === "denied"]];

  function shown(open) {
    const q = pick.text.trim().toLowerCase(), test = (open ? STAGES : RESULTS).find((x) => x[0] === pick.status)?.[2];
    return S.hiring.applications.filter((a) => (a.status === "pending") === open && (!test || test(a)) && (!pick.title || a.title === pick.title)
      && [a.name, a.discord, a.display, a.id, a.title, a.rankLabel].join(" ").toLowerCase().includes(q)).sort((a, b) => b.at - a.at);
  }

  function applicationList(open) {
    const all = S.hiring.applications.filter((a) => (a.status === "pending") === open);
    const list = el("div"), count = el("p", { class: "muted", role: "status" });
    const titles = [...new Set(all.map((a) => a.title))].sort();
    if (!titles.includes(pick.title)) pick.title = "";
    if (!(open ? STAGES : RESULTS).some((x) => x[0] === pick.status)) pick.status = "";
    const search = el("input", { type: "search", placeholder: "Search by name, Discord or number", "aria-label": "Search applications", value: pick.text });
    const choose = (key, label, options) => el("select", { "aria-label": label, onchange: (e) => { pick[key] = e.target.value; fill(); } }, el("option", { value: "" }, label), options.map(([v, l]) => el("option", { value: v, selected: v === pick[key] }, l)));
    const clear = el("button", { class: "text", type: "button", onclick: () => { Object.assign(pick, { text: "", status: "", title: "" }); draw(); } }, "Clear");
    const fill = () => {
      pick.text = search.value;
      const hits = shown(open);
      clear.hidden = !pick.text && !pick.status && !pick.title;
      count.textContent = hits.length === all.length ? "" : `${hits.length} of ${all.length} applications`;
      list.replaceChildren(hits.length ? el("div", { class: "table-box" }, el("table", { class: "table table-apps" },
        el("thead", {}, el("tr", {}, ["Applicant", "Discord", "Position", "Applied", open ? "Votes" : "", "Status"].filter(Boolean).map((h) => el("th", {}, h)))),
        el("tbody", {}, hits.map((a) => el("tr", { onclick: (e) => { if (!e.target.closest("a") && !String(getSelection())) location.hash = `#hiring/${a.id}`; } },
          el("td", { class: "cell-name" }, el("a", { href: `#hiring/${a.id}` }, a.name), el("small", {}, a.id)),
          el("td", { "data-label": "Discord" }, el("span", {}, a.display || a.discord), a.display && a.display !== a.discord && el("small", {}, a.discord)),
          el("td", { "data-label": "Position" }, a.title), el("td", { "data-label": "Applied" }, time(a.at)),
          open && el("td", { "data-label": "Votes" }, `${a.voted} of ${a.voters}`), el("td", { "data-label": "Status" }, turnTag(a))))))) : el("div", { class: "panel" }, none(all.length ? "Nothing found." : open ? "No applications are waiting." : "Nothing decided yet.")));
    };
    search.addEventListener("input", fill);
    fill();
    return [el("div", { class: "filters" }, search, choose("status", open ? "Every stage" : "Every decision", open ? STAGES : RESULTS), choose("title", "Every position", titles.map((t) => [t, t])), clear), count, list];
  }

  function members() {
    const H = S.hiring, others = S.roster.filter((o) => !H.board.some((m) => m.cid === o.cid));
    return [cols(box("Members", H.board.length ? el("ul", { class: "records" }, H.board.map((m) => el("li", { class: "record" },
      el("div", { class: "record-head" }, el("b", {}, [m.name, S.roster.find((o) => o.cid === m.cid)?.rankLabel].filter(Boolean).join(", ")), m.chair && tag("Chairperson", "ok"), !m.access && tag("No portal access", "bad")),
      S.me.manager && !m.chair && small("Make chairperson", (b) => act({ action: "chair", cid: m.cid }, `${m.name} is the chairperson now.`, b)),
      S.me.manager && small("Take off the board", (b) => confirm(`Take ${m.name} off the Hiring Board?`) && act({ action: "board", cid: m.cid, on: false }, "Taken off the board.", b), "plain")))) : none("Nobody is on the board yet.")),
    S.me.manager && others.length > 0 && box("Add someone", form("Add to the board", (d, b) => act({ action: "board", cid: Number(d.cid), on: true }, "Added to the board.", b),
      field("Officer", select("cid", others.map((o) => ({ value: o.cid, label: `${o.name}, ${o.rankLabel}` })))))), "cols-even")];
  }

  function hiring(tab) {
    const H = S.hiring, open = H.applications.filter((a) => a.status === "pending").length;
    if (/^APP-/i.test(tab)) {
      const a = H.applications.find((x) => x.id === tab.toUpperCase());
      return a ? applicationPage(a) : [title("Not found", "This application isn't on the Hiring Board."), el("a", { href: "#hiring" }, "All applications")];
    }
    const TABS = [["open", "Open", () => applicationList(true), open], ["decided", "Decided", () => applicationList(false)], ["members", "Members", members]];
    const now = TABS.find((t) => t[0] === tab) || TABS[0];
    return [
      title("Hiring Board", H.chair ? "You're the chairperson. You vote on every application, and break ties for police officers." : H.member ? "Open an application to read it and vote." : "You're not on the board, so you don't vote."),
      el("div", { class: "tabs" }, TABS.map(([key, label, , n]) => el("a", { href: `#hiring/${key}`, "aria-current": key === now[0] ? "page" : null }, label, n > 0 && el("i", {}, n)))),
      ...now[2](),
    ];
  }

  // ---------- appeals ----------

  const APPEAL = { reversed: ["Reversed", "ok"], changed: ["Changed", "wait"], stays: ["Stays"] };
  const appealTag = (a) => (a.status !== "open" ? tag(...APPEAL[a.status]) : a.locked ? tag("Your own decision") : a.waiting ? tag(`Waiting for ${a.waiting}`, "wait") : tag("Your answer", "bad"));
  const toAnswer = () => (S.appeals ? S.appeals.list.filter((a) => a.status === "open" && !a.locked && !a.waiting).length : 0);
  const about = (a) => [a.type, a.title].filter(Boolean).join(": ");

  function appealValue(x) {
    if (x.type === "checks") return el("ul", { class: "ticks" }, x.a.map((o) => el("li", {}, o)));
    if (x.type === "rows") return el("ul", { class: "ticks" }, x.a.map((r) => el("li", {}, r.link ? el("a", { href: r.link, target: "_blank", rel: "noopener noreferrer" }, r.link) : el("b", {}, r.name), el("br"), r.text)));
    return x.a;
  }

  // One appeal: the decision and everything they wrote on the left, the answer on the right.
  function appealPage(a) {
    const send = (data, done, b) => act({ id: a.id, ...data }, done, b);
    const answer = (result, word, heading, hint) => small(word, () => ask(heading, "Send answer", (d, b) => send({ action: "appealAnswer", result, ...d }, null, b),
      field(`Reason (sent to ${a.name})`, area("reason", { maxlength: 2000, rows: 5 }), hint)), "plain");
    const question = (to, name, hint) => small(`Ask ${name}`, () => ask(`Ask ${name}`, "Send question", (d, b) => send({ action: "appealAsk", to, ...d }, "Question sent.", b), field("Your question", area("question", { maxlength: 1000 }), hint)), "plain");
    const open = a.status === "open", P = a.person, undo = a.app ? "Their application goes back to the Hiring Board, which votes again." : /^R-/.test(a.record) ? `The record comes off their file.${/^(Suspension|Demotion)/.test(a.type) ? " Their rank or status you change back yourself in the supervisor panel." : ""}` : "You undo the decision yourself in the supervisor panel.";
    return [
      el("div", { class: "list-head" }, el("a", { href: `#appeals/${open ? "open" : "answered"}` }, "All appeals")),
      el("div", { class: "box app-head" }, el("div", { class: "title" }, el("div", {}, el("h1", {}, a.name), el("p", {}, about(a))), appealTag(a)),
        facts([P.rank && ["Rank", P.rank], P.station && ["Station", P.station], P.serial && ["Serial number", P.serial], ["Discord", P.discord], ["Sent", time(a.at)], ["Best time", a.best], ["Appeal", a.id]])),
      el("div", { class: "cols" }, el("div", {},
        box("The decision", el("div", { class: "record-head" }, tag(a.type, "bad"), a.title && el("b", {}, a.title)), el("p", { class: "meta" }, `${a.date}, by ${a.by.replace(/^The /, "the ")}${a.outcome ? `. ${a.outcome}` : ""}`),
          a.text && el("p", { class: "record-text" }, a.text), a.file && el("a", { href: `#officer/${a.file}` }, `Open ${a.name}'s file`), a.app && S.hiring && el("a", { href: `#hiring/${a.app}` }, "Open the application")),
        a.sections.map((s) => box(s.title, el("dl", { class: "answers" }, s.list.map((x) => [el("dt", {}, x.q), el("dd", {}, appealValue(x))])))),
        el("p", { class: "meta" }, `Signed by ${a.sign} on ${time(a.at)}.`)),
      el("div", {},
        box(open ? "Your answer" : "Answer", open ? [el("div", { class: "actions" }, answer("reversed", "Reverse", "Reverse the decision", undo), !a.app && answer("changed", "Change", "Change the decision", "Say what it becomes. You make the change yourself in the supervisor panel."), answer("stays", "Stays", "The decision stays", "Nothing changes.")),
          el("p", { class: "muted rule" }, `${a.name} gets your answer and the reason on Discord.`)]
          : [el("p", {}, el("b", {}, APPEAL[a.status][0]), `, ${time(a.answer.at)} by ${a.answer.by}`), el("p", { class: "record-text" }, a.answer.reason), a.answer.todo && el("p", { class: "alert" }, a.answer.todo), !a.answer.told && el("p", { class: "muted" }, `The bot couldn't message ${a.name}. They can read it on the Appeals page.`)]),
        (open || a.questions.length > 0) && box("Questions", a.questions.map((q) => [el("blockquote", {}, el("b", {}, `To ${q.to}, ${time(q.at)}`), "\n", q.q), q.a ? el("blockquote", {}, el("b", {}, `${q.to}, ${time(q.answered)}`), "\n", q.a) : el("p", { class: "muted" }, "No answer yet.")]),
          open && el("div", { class: "actions" }, question("person", a.name, "The bot sends it on Discord. The answer appears here."), a.decider && question("decider", a.decider, "The bot sends it on Discord. They only see your question, not the appeal."))),
        a.earlier.length > 0 && box("Earlier appeals", el("ul", { class: "records" }, a.earlier.map((x) => el("li", { class: "record" }, el("div", { class: "record-head" }, el("b", {}, x.type), x.status === "open" ? tag("Open", "wait") : appealTag(x)), el("p", { class: "meta" }, [x.title, x.id, time(x.at)].filter(Boolean).join(", "))))))))
    ];
  }

  function appeals(tab) {
    const A = S.appeals;
    if (/^AP-/i.test(tab)) {
      const a = A.list.find((x) => x.id === tab.toUpperCase() && !x.locked);
      return a ? appealPage(a) : [title("Not found", "This appeal isn't yours to answer, or it's gone."), el("a", { href: "#appeals" }, "All appeals")];
    }
    const open = tab !== "answered", list = A.list.filter((a) => (a.status === "open") === open);
    return [
      title("Appeals", `Written to the ${A.office}. ${A.from} and higher can read and answer them.`),
      el("div", { class: "tabs" }, [["open", "Open", toAnswer()], ["answered", "Answered"]].map(([key, label, n]) => el("a", { href: `#appeals/${key}`, "aria-current": (key === "open") === open ? "page" : null }, label, n > 0 && el("i", {}, n)))),
      list.length ? el("div", { class: "table-box" }, el("table", { class: "table table-apps" }, el("thead", {}, el("tr", {}, ["From", "About", "Decided by", "Sent", "Status"].map((h) => el("th", {}, h)))),
        el("tbody", {}, list.map((a) => el("tr", { class: a.locked ? "is-locked" : null, onclick: (e) => { if (!a.locked && !e.target.closest("a") && !String(getSelection())) location.hash = `#appeals/${a.id}`; } },
          el("td", { class: "cell-name" }, a.locked ? a.name : el("a", { href: `#appeals/${a.id}` }, a.name), el("small", {}, a.id)),
          el("td", { "data-label": "About" }, a.type, a.title && el("small", {}, a.title)), el("td", { "data-label": "Decided by" }, a.by), el("td", { "data-label": "Sent" }, time(a.at)), el("td", { "data-label": "Status" }, appealTag(a)))))))
        : box(null, none(open ? "No appeals are waiting." : "Nothing answered yet.")),
    ];
  }

  // ---------- drawing ----------

  function draw() {
    who.replaceChildren(...(S.step === "login" ? [] : [S.file && photo(S.file.cid), el("span", {}, S.me.name), el("button", { class: "link", type: "button", onclick: () => act({ action: "logout" }) }, "Log out")].filter(Boolean)));
    if (S.step !== "in") return gate();

    const [page, ...rest] = decodeURIComponent(location.hash.slice(1)).split("/");
    const arg = rest.join("/");
    const PAGES = { home, notices, documents, positions, position, roster, ...(S.file ? { file, leave } : {}), ...(S.hiring ? { hiring } : {}), ...(S.appeals ? { appeals } : {}), ...(S.training ? { training } : {}), ...(S.supervisor ? { supervisor, officer } : {}) };
    const now = Object.hasOwn(PAGES, page) ? page : "home";
    const active = { position: "positions", officer: "supervisor" }[now] || now;
    const items = [["home", "Home"], S.file && ["file", "My file"], ["roster", "Roster"], ["documents", "Documents", toApprove().length], ["positions", "Positions"], S.file && ["leave", "Leave"], S.hiring && ["hiring", "Hiring Board", myTurn().length], S.appeals && ["appeals", "Appeals", toAnswer()], S.training && ["training", "Rifle certificates"], S.supervisor && ["supervisor", "Supervisor panel", todo()]].filter(Boolean);
    side.replaceChildren(...items.map(([key, label, n]) => el("a", { href: `#${key}`, "aria-current": key === active ? "page" : null }, label, n > 0 && el("i", {}, n))));
    side.hidden = false;
    main.replaceChildren(...PAGES[now](arg).flat(3).filter(Boolean));
    const here = side.querySelector("[aria-current]");
    if (here) side.scrollLeft = here.offsetLeft - side.offsetLeft - 60; // on a phone the menu slides
  }

  addEventListener("hashchange", () => { if (S) { draw(); scrollTo(0, 0); } });

  (async () => {
    try {
      S = await call("state");
      const page = sessionStorage.getItem("portal-page");
      if (S.step === "in" && page) {
        sessionStorage.removeItem("portal-page");
        if (!location.hash) history.replaceState(null, "", page);
      }
      draw();
    } catch (e) {
      main.replaceChildren(el("section", { class: "gate" }, el("h1", {}, "Not available"), el("p", {}, e.message)));
    }
  })();
})();
