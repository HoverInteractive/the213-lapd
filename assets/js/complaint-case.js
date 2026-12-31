/* Complaints in the officer portal: the list and one complaint. portal.js calls it. What each button does, and who may use it, is decided by the bot (la-rp-bot/src/complaints.js). */
window.complaintCase = ({ el, tag, title, box, facts, cols, field, input, area, select, ask, small, time, none, act, state }) => {
  const STATUS = { new: ["New", "bad"], investigation: ["Being investigated", "wait"], decide: ["Needs a finding", "wait"], closed: ["Closed", "ok"] };
  const plain = (text, onclick) => small(text, onclick, "plain");
  const about = (c) => c.officers.map((o) => o.name).join(", ") || "Unknown officer";
  const moment = (t) => new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(t));
  const late = (c) => c.status === "investigation" && Date.now() > c.inv.due;
  const found = { Sustained: "bad", "Sustained - No Penalty": "wait" };

  function value(x) {
    if (x.type === "rows") return el("ul", { class: "ticks" }, x.a.map((r) => el("li", {}, r.link ? el("a", { href: r.link, target: "_blank", rel: "noopener noreferrer" }, r.link) : el("b", {}, r.name), el("br"), r.text)));
    return x.a;
  }

  // ---------- one complaint ----------

  function page(c) {
    const S = state(), send = (action, d, done, b) => act({ action, id: c.id, ...d }, done, b), office = S.complaints.office;

    const linkOfficer = () => {
      const free = S.roster.filter((o) => !c.officers.some((x) => x.cid === o.cid));
      const search = el("input", { type: "search", placeholder: "Name, serial or badge number", oninput: () => fill() });
      const list = el("select", { name: "cid", required: true, size: 7, style: "height:auto" });
      const fill = () => {
        const q = search.value.trim().toLowerCase();
        list.replaceChildren(...free.filter((o) => [o.name, o.serial, o.badge].join(" ").toLowerCase().includes(q)).map((o) => el("option", { value: o.cid }, `${o.name}, ${o.rankLabel}, serial ${o.serial}`)));
      };
      fill();
      ask("Link an officer", "Link", (d, b) => send("complaintOfficer", { cid: Number(d.cid) }, "Officer linked.", b), field("Search", search), field("Officer", list));
    };

    const decide = (o) => {
      const F = S.complaints.findings;
      ask(`Findings about ${o.name}`, "Save findings", (d, b) => confirm("These findings can't be changed afterwards. Save them?") && send("complaintDecide", { cid: o.cid, findings: c.kinds.map((_, i) => d[`f${i}`]), text: d.text }, "Findings saved.", b),
        c.kinds.map((k, i) => field(k, select(`f${i}`, [{ value: "", label: "Pick a finding" }, ...F.map((f) => ({ value: f.name, label: `${f.name}: ${f.about}` }))], { required: true }))),
        field("Why?", area("text", { rows: 6, maxlength: 5000 }), `Only for ${office} and command staff. The officer and the person who complained hear the findings.`));
    };

    const officerBox = (o) => el("li", { class: "record" }, el("div", { class: "record-head" }, el("b", {}, o.name), o.told && tag("Knows about it"), o.left && tag("Left the department")),
      el("p", { class: "meta" }, `${o.rank}, serial ${o.serial}`),
      o.decision && [el("ul", { class: "ticks" }, Object.entries(o.decision.findings).map(([k, f]) => el("li", {}, `${k}: `, tag(f, found[f])))), el("blockquote", {}, o.decision.text), el("p", { class: "meta" }, `Decided by ${o.decision.by} on ${time(o.decision.at)}.`),
        Object.values(o.decision.findings).includes("Sustained") && el("p", {}, `Discipline goes in the officer's file, with ${c.id} in the reason.`)],
      o.earlier.length > 0 && el("p", { class: "meta" }, "Other complaints: ", o.earlier.map((x, i) => [i > 0 && ", ", el("a", { href: `#complaints/${x.id}` }, x.id), x.findings.length ? ` (${x.findings.join(", ")})` : " (open)"])),
      el("div", { class: "actions" }, c.can.decide.includes(o.cid) && small("Give findings", () => decide(o)),
        c.can.work && !o.told && !o.decision && !o.left && plain("Tell the officer", (b) => confirm(`Tell ${o.name} about this complaint? The bot sends them what it's about, not who sent it.`) && send("complaintTell", { cid: o.cid }, "The officer knows.", b)),
        o.file && el("a", { class: "btn btn-small btn-plain", href: `#officer/${o.cid}` }, "Open file"),
        c.can.work && !o.decision && plain("Take off", (b) => confirm(`Take ${o.name} off this complaint?`) && send("complaintOfficer", { cid: o.cid, on: false }, "Taken off.", b))));

    const assign = () => ask(c.inv ? "Pick another investigator" : "Who investigates it?", "Save", (d, b) => send("complaintAssign", { cid: Number(d.cid) }, "Saved. The bot tells them.", b),
      c.serious && el("p", { class: "muted" }, `${office} investigates this kind of complaint itself.`),
      field("Investigator", select("cid", c.can.assign.map((p) => ({ value: p.cid, label: `${p.name}, ${p.rank}${p.ia ? ", Internal Affairs" : ""}` }))), "Pick somebody who wasn't there. The list only has people who may investigate it."));

    const report = () => {
      const t = area("text", { rows: 14, maxlength: 20000 });
      t.value = c.report?.text || "";
      ask("Report", c.report ? "Save the report" : "Finish the report", (d, b) => send("complaintReport", d, "Report saved.", b), field("What did you find out?", t, "Who you talked to, what you looked at and what it shows, for every officer and every part of the complaint."));
    };

    const next = c.status === "closed" ? el("p", {}, `Closed on ${time(c.closed.at)}.`) : [
      c.inv ? el("p", {}, el("b", {}, c.inv.me ? "You investigate this." : `${c.inv.name} investigates this.`), el("br"), c.report ? `Report finished on ${time(c.report.at)}.` : `The report is due ${time(c.inv.due)}.`) : el("p", {}, "Nobody investigates this yet."),
      c.status === "decide" && !c.can.decide.length && el("p", { class: "muted" }, "It waits for a lieutenant or higher who outranks the officer and didn't investigate it."),
      el("div", { class: "actions" }, c.can.assign.length > 0 && small(c.inv ? "Change investigator" : "Pick an investigator", assign, c.inv ? "plain" : ""), c.can.report && small(c.report ? "Change the report" : "Write the report", report, c.report ? "plain" : ""),
        c.can.run && !c.officers.length && plain("Close without an officer", () => ask("Close without an officer", "Close complaint", (d, b) => send("complaintClose", d, "Closed.", b), el("p", { class: "muted" }, "Only when nobody can find out who it was."), field("What do we tell the person who complained?", area("text", { maxlength: 2000 })))))];

    return [
      el("a", { class: "back", href: "#complaints" }, "All complaints"),
      el("section", { class: "box app-head" }, title(`${c.id}, about ${about(c)}`, null, el("div", {}, c.serious && tag("Serious", "bad"), " ", late(c) ? tag("Report overdue", "bad") : tag(...STATUS[c.status]))),
        facts([["From", c.from ? c.from.name || c.from.discord : "Anonymous"], c.from && ["Discord", c.from.discord], ["Involved", c.involved], ["Sent", time(c.at)]])),
      cols([
        box("The complaint", el("dl", { class: "answers" }, el("dt", {}, "What it's about"), el("dd", {}, el("ul", { class: "ticks" }, c.kinds.map((k) => el("li", {}, k)))), c.unknown && [el("dt", {}, "Description of the officer"), el("dd", {}, c.unknown)],
          c.sections.map((s) => s.list.map((x) => [el("dt", {}, x.q), el("dd", {}, value(x))])))),
        c.report && box("Report", el("p", { class: "record-text" }, c.report.text), el("p", { class: "meta" }, `${c.report.by}, ${time(c.report.at)}`)),
        box("Contact with the person who complained", c.talk.length ? c.talk.map((t) => el("blockquote", {}, el("b", {}, `${t.them ? "They wrote" : t.by}, ${moment(t.at)}`), el("br"), t.text)) : none("No messages yet."),
          c.can.work && el("div", { class: "actions" }, small("Ask something", () => ask("Ask something", "Send", (d, b) => send("complaintMessage", d, null, b), field("Your question or message", area("text", { rows: 5, maxlength: 3000 }), "The bot sends it on Discord. They answer on the website."))))),
      ], [
        box("Next step", next),
        box(c.officers.length === 1 ? "Officer" : "Officers", c.officers.length ? el("ul", { class: "records" }, c.officers.map(officerBox)) : none("No officer is linked yet."), c.can.work && el("p", { style: "margin:16px 0 0" }, plain("Link an officer", linkOfficer))),
        c.log.length > 0 && box("What was done", el("ul", { class: "log" }, c.log.map((l) => el("li", {}, `${l.by} ${l.what}`, el("small", {}, moment(l.at)))))),
      ]),
    ];
  }

  // ---------- the list ----------

  let find = "";
  function list(open) {
    const C = state().complaints, all = C.list.filter((c) => (c.status !== "closed") === open), out = el("div");
    const search = el("input", { type: "search", placeholder: "Search by officer, serial number or complaint number", "aria-label": "Search complaints", value: find });
    const fill = () => {
      find = search.value;
      const q = find.trim().toLowerCase();
      const hits = all.filter((c) => [c.id, c.from?.name, c.from?.discord, ...c.officers.flatMap((o) => [o.name, o.serial])].join(" ").toLowerCase().includes(q));
      out.replaceChildren(hits.length ? el("div", { class: "table-box" }, el("table", { class: "table table-apps" }, el("thead", {}, el("tr", {}, ["About", "What", "From", "Investigator", "Sent", "Status"].map((h) => el("th", {}, h)))),
        el("tbody", {}, hits.map((c) => el("tr", { onclick: (e) => { if (!e.target.closest("a") && !String(getSelection())) location.hash = `#complaints/${c.id}`; } },
          el("td", { class: "cell-name", style: "white-space:normal" }, el("a", { href: `#complaints/${c.id}` }, about(c)), el("small", {}, c.id)), el("td", { "data-label": "What" }, c.kinds.join(", ")),
          el("td", { "data-label": "From" }, c.from ? c.from.name || c.from.discord : "Anonymous"), el("td", { "data-label": "Investigator" }, c.inv?.name || "Nobody yet"), el("td", { "data-label": "Sent" }, time(c.at)),
          el("td", { "data-label": "Status" }, late(c) ? tag("Report overdue", "bad") : tag(...STATUS[c.status])))))))
        : el("div", { class: "panel" }, none(all.length ? "Nothing found." : open ? "No open complaints." : "Nothing closed yet.")));
    };
    search.addEventListener("input", fill);
    fill();
    return [el("div", { class: "list-head" }, el("div", { class: "search", style: "width:min(460px,100%)" }, search)), out];
  }

  return {
    todo: () => (state().complaints ? state().complaints.list.filter((c) => c.todo).length : 0),
    view(tab) {
      const C = state().complaints;
      if (/^CF-/i.test(tab)) {
        const c = C.list.find((x) => x.id === tab.toUpperCase());
        return c ? page(c) : [title("Not found", "This complaint is gone, or it isn't yours to handle."), el("a", { href: "#complaints" }, "All complaints")];
      }
      const open = tab !== "closed";
      return [
        title("Complaints", C.all ? `Complaints about officers. ${C.office} and command staff see all of them.` : "Complaints you investigate or decide."),
        el("div", { class: "tabs" }, [["open", "Open", C.list.filter((c) => c.todo).length], ["closed", "Closed"]].map(([key, label, n]) => el("a", { href: `#complaints/${key}`, "aria-current": (key === "open") === open ? "page" : null }, label, n > 0 && el("i", {}, n)))),
        ...list(open),
      ];
    },
  };
};
