/* One appeal as a case: the interview, statements and documents, the report and the decision. The same file on the LAPD and the LAFD site; portal.js calls it.
   What each button does, and who may use it, is decided by the bot (la-rp-bot/src/cases.js). */
window.appealCase = ({ el, tag, box, facts, field, input, area, select, ask, small, time, none, act, draw, state, files }) => {
  const STATUS = { reversed: ["Reversed", "ok"], changed: ["Changed", "wait"], stays: ["Stays"], board: ["Sent to the board", "ok"], overturned: ["Overturned", "ok"], again: ["May apply again", "wait"] };
  const appealTag = (a) => (a.status !== "open" ? tag(...STATUS[a.status]) : a.waiting ? tag(`Waiting for ${a.waiting}`, "wait") : a.handler ? tag("Under review", "wait") : tag("New", "bad"));
  const about = (a) => [a.type, a.title].filter(Boolean).join(": ");
  const moment = (t, zone) => new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: zone }).format(new Date(t));
  const planned = (l) => `${moment(l.at, "America/Los_Angeles")}, Los Angeles time. ${l.where}`;
  const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const plain = (text, onclick) => small(text, onclick, "plain");
  const later = (days) => { const d = new Date(Date.now() + days * 864e5); return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(d); };
  const check = (name, label, on = true) => el("label", { class: "check" }, el("input", { type: "checkbox", name, checked: on }), el("span", {}, label));

  // What is typed but not sent yet, per appeal, so another button on the page doesn't wipe it.
  const memory = new Map();
  const mine = (a) => { if (!memory.has(a.id)) memory.set(a.id, { tab: "appeal", questions: [""], to: "person", report: null }); return memory.get(a.id); };

  // ---------- pieces ----------

  function value(x) {
    if (x.type === "checks") return el("ul", { class: "ticks" }, x.a.map((o) => el("li", {}, o)));
    if (x.type === "rows") return el("ul", { class: "ticks" }, x.a.map((r) => el("li", {}, r.link ? el("a", { href: r.link, target: "_blank", rel: "noopener noreferrer" }, r.link) : el("b", {}, r.name), el("br"), r.text)));
    return x.a;
  }

  // A long statement starts closed.
  function longText(text) {
    const quote = el("blockquote", {}, text);
    if (text.length < 700) return quote;
    quote.classList.add("is-short");
    const more = el("button", { class: "text", type: "button", "aria-expanded": "false", onclick: () => { const short = quote.classList.toggle("is-short"); more.textContent = short ? "Read all of it" : "Show less"; more.setAttribute("aria-expanded", String(!short)); } }, "Read all of it");
    return el("div", {}, quote, el("p", {}, more));
  }

  const fileLink = (id, f) => el("a", { class: "file", href: `${files}?id=${id}&f=${f.n}`, target: "_blank", rel: "noopener" }, f.name, el("small", {}, f.size > 1e6 ? `${(f.size / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(f.size / 1e3))} kB`));

  const answersOf = (r) => el("ul", { class: "qa" }, r.list.map((x) => el("li", {}, el("b", {}, x.q), x.a ? el("p", {}, x.a) : el("p", { class: "muted" }, "No answer yet."))));

  const received = (id, x) => x.got.map((g) => el("div", { class: "got" }, el("p", { class: "meta" }, `Received ${moment(g.at)}`), g.text && longText(g.text),
    g.link && el("p", {}, el("a", { href: g.link, target: "_blank", rel: "noopener noreferrer" }, g.link)), g.file && fileLink(id, g.file)));

  const reportText = (r) => [el("dl", { class: "answers" }, [["Summary", r.summary], ["Findings", r.findings], ["Conclusion", r.conclusion]].map(([k, v]) => [el("dt", {}, k), el("dd", {}, v || "Nothing filled in.")])),
    r.attach.length > 0 && el("p", { class: "meta" }, `Attached: ${r.attach.join(", ")}`), r.signed && el("p", { class: "meta" }, `Signed by ${r.signed.name}, ${time(r.signed.at)}`)];

  // Who something is for: the person, whoever decided, or anybody else in the department.
  function people(a, props, voters) {
    const near = new Set(a.near.map((p) => p.id)), rest = state().appeals.people.filter((p) => !near.has(p.id));
    const option = (v, label) => el("option", { value: v, selected: v === props?.now }, label);
    const { now, ...more } = props || {};
    return el("select", { name: "to", ...more }, option("person", a.name), voters && a.near.filter((p) => /^voted/.test(p.role)).length > 1 && option("voters", "Everybody who voted"),
      a.near.length > 0 && el("optgroup", { label: "About the decision" }, a.near.map((p) => option(p.id, `${p.name}, ${p.role}`))),
      rest.length > 0 && el("optgroup", { label: "Somebody else in the department" }, rest.map((p) => option(p.id, `${p.name}, ${p.role}`))));
  }

  // ---------- the tabs ----------

  const TABS = {
    appeal: (a) => [
      box("The decision", el("div", { class: "record-head" }, tag(a.type, "bad"), a.title && el("b", {}, a.title)), el("p", { class: "meta" }, `${a.date}, by ${a.by.replace(/^The /, "the ")}${a.outcome ? `. ${a.outcome}` : ""}`),
        a.text && el("p", { class: "record-text" }, a.text), a.file && el("a", { href: `#officer/${a.file}` }, `Open ${a.name}'s file`), a.app && state().hiring && el("a", { href: `#hiring/${a.app}` }, "Open the application")),
      a.sections.map((s) => box(s.title, el("dl", { class: "answers" }, s.list.map((x) => [el("dt", {}, x.q), el("dd", {}, value(x))])))),
      el("p", { class: "meta" }, `Signed by ${a.sign} on ${time(a.at)}.`),
    ],

    interview: (a, send) => {
      const M = mine(a), open = a.status === "open";
      const drop = (r) => plain(r.live ? "Cancel the interview" : "Take it back", (b) => confirm(r.live ? `Cancel the interview with ${r.to}? The bot tells them.` : `Take back these questions to ${r.to}?`) && send({ action: "caseDrop", item: r.id }, r.live ? "Interview cancelled." : "Taken back.", b));
      const rounds = a.rounds.map((r, n) => box(null, el("div", { class: "round" }, el("h2", {}, r.live ? "Live interview" : `Round ${n + 1}`), el("small", {}, `${r.to}, ${moment(r.answered || r.at)}`)),
        r.live && el("p", {}, planned(r.live)), r.list.length > 0 && answersOf(r),
        open && r.live && el("div", { class: "actions" }, small(r.answered ? "Change the answers" : "Write down the answers", () => writeDown(r, send), r.answered ? "plain" : ""), !r.answered && drop(r)),
        open && !r.live && !r.answered && el("div", { class: "actions" }, drop(r))));
      if (!open) return rounds.length ? rounds : [box(null, none("There was no interview."))];
      const typed = () => M.questions.map((q) => q.trim()).filter(Boolean);
      const sent = (ok) => { if (ok) { M.questions = [""]; draw(); } return ok; };
      return [rounds, box(a.rounds.length ? "Next round" : "Ask questions",
        M.questions.map((q, n) => el("div", { class: "draft" }, el("textarea", { rows: 2, maxlength: 1000, value: q, "aria-label": `Question ${n + 1}`, oninput: (e) => { M.questions[n] = e.target.value; } }),
          M.questions.length > 1 && plain("Remove", () => { M.questions.splice(n, 1); draw(); }))),
        M.questions.length < 15 && el("p", {}, plain("Add a question", () => { M.questions.push(""); draw(); [...document.querySelectorAll(".draft textarea")].at(-1)?.focus(); })),
        field("Who are the questions for?", people(a, { now: M.to, onchange: (e) => { M.to = e.target.value; } }, true), "The bot tells them. They answer on the website, so an answer can be as long as they want."),
        el("div", { class: "actions" }, small("Send questions", async (b) => sent(await send({ action: "caseAsk", to: M.to, questions: typed() }, "Questions sent.", b))),
          plain("Plan a live interview", () => ask("Plan a live interview", "Send invitation", async (d, b) => sent(await send({ action: "casePlan", ...d, questions: typed() }, "Invitation sent.", b)),
            field("With", people(a, { now: M.to === "voters" ? "person" : M.to })), field("Day", input("day", { type: "date", min: later(0), value: later(1) })), field("Time", input("time", { type: "time", value: "20:00" }), "Los Angeles time"),
            field("Where", select("where", state().appeals.where)), el("p", { class: "muted" }, typed().length ? `The ${plural(typed().length, "question")} you typed ${typed().length === 1 ? "is" : "are"} saved with it, for you to ask. They don't see them.` : "Write down the questions and answers here afterwards.")))))];
    },

    documents: (a, send) => {
      const open = a.status === "open", due = () => field("Due", input("due", { type: "date", min: later(0), value: later(3) }));
      return [
        a.asked.map((x) => box(null, el("div", { class: "round" }, el("h2", {}, x.title), x.open ? tag(open ? (x.late ? `Was due ${x.due}` : `Due ${x.due}`) : "Not sent", x.late ? "bad" : "wait") : tag("Received", "ok")),
          el("p", { class: "meta" }, `${x.kind} from ${x.to}`), el("p", { class: "record-text" }, x.why), x.more.map((m) => el("p", { class: "record-text" }, el("b", {}, "Asked for more: "), m.text)), received(a.id, x),
          open && el("div", { class: "actions" }, x.open ? plain("Take it back", (b) => confirm(`Take back the request "${x.title}"?`) && send({ action: "caseDrop", item: x.id }, "Taken back.", b))
            : plain("Ask for more", () => ask("Ask for more", "Send", (d, b) => send({ action: "caseMore", request: x.id, ...d }, "Sent.", b), field("What's missing?", area("text", { maxlength: 3000 })), due()))))),
        !a.asked.length && box(null, none(open ? "Nothing was asked for yet. You can ask for a detailed statement, a document or a clip." : "Nothing was asked for.")),
        open && el("p", {}, small("Ask for something", () => ask("Ask for something", "Send request", (d, b) => send({ action: "caseRequest", ...d }, "Request sent.", b),
          field("What do you need?", select("kind", state().appeals.kinds), "A statement is a long text they write on the website."), field("Title", input("title", { maxlength: 120, placeholder: "Your plan for the first month" })),
          field("What should be in it?", area("why", { maxlength: 3000 })), field("From", people(a)), due(), el("p", { class: "muted" }, "The bot reminds them the day before.")))),
      ];
    },

    report: (a, send) => {
      const M = mine(a), R = a.report, open = a.status === "open", A = state().appeals.attach;
      if (R?.signed || !open) {
        return [box(null, el("div", { class: "round" }, el("h2", {}, "Report"), R && tag(R.signed ? "Signed" : "Not signed", R.signed ? "ok" : "")), R ? reportText(R) : none("No report was written."),
          open && el("div", { class: "actions" }, plain("Change the report", async (b) => { M.report = null; await send({ action: "caseReport", sign: false, summary: R.summary, findings: R.findings, conclusion: R.conclusion, attach: R.keys }, null, b); })))];
      }
      const T = M.report ||= { summary: R?.summary || "", findings: R?.findings || "", conclusion: R?.conclusion || "", attach: R?.keys || Object.keys(A) };
      const part = (key, label, rows, max, hint) => field(label, el("textarea", { rows, maxlength: max, value: T[key], oninput: (e) => { T[key] = e.target.value; } }), hint);
      const save = async (sign, done, b) => { if (await send({ action: "caseReport", sign, ...T }, done, b)) { M.report = null; draw(); } };
      return [el("section", { class: "box report" }, el("div", { class: "round" }, el("h2", {}, "Report"), tag(R ? `Draft, saved ${moment(R.at)}` : "Draft", "wait")),
        part("summary", "Summary", 5, 8000, "What was decided, and what they say about it."), part("findings", "Findings", 9, 15000, "What you found out, and what you base it on."), part("conclusion", "Conclusion", 5, 8000, "What should happen, and why."),
        el("p", { class: "label" }, "Attached to this report"), Object.entries(A).map(([key, label]) => el("label", { class: "check" }, el("input", { type: "checkbox", checked: T.attach.includes(key), onchange: (e) => { T.attach = e.target.checked ? [...T.attach, key] : T.attach.filter((k) => k !== key); } }), el("span", {}, label))),
        el("div", { class: "actions" }, small("Sign the report", (b) => save(true, "Report signed.", b)), plain("Save draft", (b) => save(false, "Saved.", b))))];
    },
  };
  const LABEL = { appeal: "Appeal", interview: "Interview", documents: "Statements and documents", report: "Report" };

  // After a live interview: the questions with room for the answers.
  function writeDown(r, send) {
    const row = (x) => el("div", { class: "written" }, field("Question", el("textarea", { rows: 2, maxlength: 1000, "data-q": true, value: x?.q || "" })), field("Answer", el("textarea", { rows: 4, maxlength: 8000, "data-a": true, value: x?.a || "" })));
    const rows = el("div", {}, (r.list.length ? r.list : [null]).map(row));
    ask(`Interview with ${r.to}`, "Save", (d, b) => send({ action: "caseLive", round: r.id, list: [...rows.children].map((x) => ({ q: x.querySelector("[data-q]").value, a: x.querySelector("[data-a]").value })) }, "Saved.", b),
      rows, el("p", {}, plain("Add a question", () => { rows.append(row()); rows.lastChild.querySelector("textarea").focus(); })));
  }

  // ---------- deciding ----------

  function decide(a, send) {
    const N = a.now, A = state().appeals, word = a.app ? "denial" : "decision";
    const answer = (heading, how, button, ...kids) => ask(heading, button, (d, b) => send({ action: "appealAnswer", how, ...d, report: d.report === "on", file: d.file === "on" }, null, b), ...kids);
    const reason = (label = `Reason (sent to ${a.name})`, props) => field(label, area("reason", { maxlength: 3000, rows: 5, ...props }));
    const ranks = (list, label = "At which rank?", hint) => field(label, select("rank", list.map((r) => ({ value: r.key, label: r.label, selected: r.key === N.rank }))), hint);
    const level = A.ranks.find((r) => r.key === N.has)?.level || 0;
    const swap = (control, target, on) => { const show = () => { target.hidden = !on(control.value); target.querySelectorAll("input, select").forEach((i) => { i.disabled = target.hidden; }); }; control.addEventListener("change", show); show(); };
    const days = (max, now) => field("How many days?", input("days", { type: "number", min: 1, max, value: now || "" }));

    const ALL = {
      board: ["Send to the Hiring Board", "With your recommendation. The board votes again.", () => {
        const pick = select("recommend", A.recommend), rank = ranks(A.ranks, "Which rank?");
        swap(pick, rank, (v) => v === "Accept at another rank");
        const theirs = a.rounds.some((r) => r.to === a.name && r.answered) || a.asked.some((x) => x.to === a.name && x.got.length);
        answer("Send to the Hiring Board", "board", "Send to the board", field("Your recommendation", pick), rank, field("Message to the board", area("text", { required: false, maxlength: 4000, rows: 5 }), "Only the board reads this. It's advice, so the board still decides."),
          a.report?.signed ? check("report", "Let the board read the report") : el("p", { class: "muted" }, a.report ? "Your report isn't signed yet, so the board won't see it." : "There is no report, so the board won't see one."),
          theirs && check("file", `Let the board read ${a.name}'s interview and documents`), reason(`Message to ${a.name} (optional)`, { required: false, rows: 3 }));
      }],
      overturn: ["Overturn the denial", "You accept them yourself, without a new vote.", () => answer("Overturn the denial", "overturn", "Accept them", ranks(A.ranks), reason())],
      again: ["Let them apply again now", "The denial stays, but they don't have to wait.", () => answer("Let them apply again now", "again", "Send", reason("What should be better this time?"))],
      rank: ["Give the rank back", "They get their old rank, or one in between.", () => answer("Give the rank back", "rank", "Change the rank", ranks(A.ranks.filter((r) => r.level > level), "Which rank?", "Their old rank also takes the demotion off their record. One in between leaves it there."), reason())],
      back: ["Take them back in", "They're in the department again, with the Discord role.", () => answer("Take them back in", "back", "Take them back", ranks(A.ranks), reason())],
      end: ["End the suspension", "They're back on active status.", () => answer("End the suspension", "end", "End it", reason())],
      clear: ["Take it off their record", N.type === "Suspension" ? "They're back on active status too." : N.type === "Demotion" ? "Their rank stays as it is now." : "It no longer counts.", () => answer("Take it off their record", "clear", "Take it off", reason())],
      shorten: ["Shorten the suspension", `It's ${N.days} days now.`, () => answer("Shorten the suspension", "shorten", "Shorten it", days(N.days - 1), reason())],
      lighter: ["Make it lighter", "Change it to something less serious.", () => {
        const pick = select("type", A.types.slice(0, A.types.indexOf(N.type)).reverse()), d = days(365);
        swap(pick, d, (v) => v === "Suspension");
        answer("Make it lighter", "lighter", "Change it", field(`${N.type} becomes`, pick), d, reason());
      }],
      correct: ["Correct what it says", "The record stays, with another text.", () => answer("Correct what it says", "correct", "Save the correction", field("Subject", input("title", { maxlength: 120, value: N.title || "" })), field("What happened", area("text", { maxlength: 6000, rows: 6, value: N.text || "" })), reason())],
      reversed: ["Reverse the decision", "You undo it yourself in the supervisor panel.", () => answer("Reverse the decision", "reversed", "Send answer", reason())],
      changed: ["Change the decision", "Say what it becomes. You make the change yourself in the supervisor panel.", () => answer("Change the decision", "changed", "Send answer", reason())],
      stays: [`Keep the ${word}`, "Nothing changes. They get your reason.", () => answer(`Keep the ${word}`, "stays", "Send answer", a.hold && el("p", {}, "The suspension is on hold now. It starts again."), reason())],
    };
    return [el("ul", { class: "steps" }, a.can.list.map((k, n) => el("li", {}, small(ALL[k][0], ALL[k][2], n ? "plain" : ""), el("p", {}, ALL[k][1])))),
      a.can.hold && el("div", { class: "hold" }, a.hold ? [el("p", {}, `The suspension is on hold since ${time(a.hold.at)}, by ${a.hold.by}.`), plain("Start the suspension again", (b) => confirm(`Suspend ${a.name} again? The bot tells them.`) && send({ action: "caseHold", on: false }, "Suspended again.", b))]
        : [plain("Put the suspension on hold", (b) => confirm(`Put ${a.name} back on active status until you decide? The bot tells them.`) && send({ action: "caseHold", on: true }, "On hold.", b)), el("p", { class: "muted" }, "They can play until there is an answer.")])];
  }

  // What the office sent along to the Hiring Board. x = what the board gets, or null.
  function forBoard(x) {
    return x && el("section", { class: "box boardview" }, el("h2", {}, `From the ${x.office}`), x.recommend && el("p", {}, el("b", {}, `Recommendation: ${x.recommend}`)), x.text && el("p", { class: "record-text" }, x.text), el("p", { class: "meta" }, `${x.by}, ${time(x.at)}. It's advice, the board decides.`),
      x.report && el("details", {}, el("summary", {}, "Read the report"), reportText(x.report)),
      x.rounds.length > 0 && el("details", {}, el("summary", {}, "Read the interview"), x.rounds.map(answersOf)),
      x.asked.length > 0 && el("details", {}, el("summary", {}, "Statements and documents"), x.asked.map((y) => el("div", {}, el("p", {}, el("b", {}, y.title)), received(x.id, y)))));
  }

  // ---------- the page ----------

  function page(a) {
    const send = (data, done, b) => act({ id: a.id, ...data }, done, b);
    const M = mine(a), P = a.person, open = a.status === "open", W = a.answer;
    const waits = { interview: a.rounds.filter((r) => !r.answered).length, documents: a.asked.filter((x) => x.open).length };
    return [
      el("div", { class: "list-head" }, el("a", { href: `#appeals/${open ? "open" : "answered"}` }, "All appeals")),
      el("div", { class: "box app-head case-head" }, el("div", { class: "title" }, el("div", {}, el("h1", {}, a.name), el("p", {}, about(a))), appealTag(a)),
        facts([["Appeal", a.id], P.rank && ["Rank", P.rank], P.station && ["Station", P.station], P.serial && ["Serial number", P.serial], ["Discord", P.discord], ["Sent", time(a.at)], ["Best time", a.best], ["Handled by", a.handler || "Nobody yet"]]),
        open && el("p", { class: "case-hand" }, plain(a.handler ? "Hand it over" : "Pick who handles it", () => ask(a.handler ? "Hand it over" : "Who handles it?", "Save", (d, b) => send({ action: "caseHand", ...d }, "Saved.", b),
          field("To", select("to", state().appeals.command.map((p) => ({ value: p.id, label: p.name }))), `${state().appeals.from} and higher. The bot tells them.`))))),
      el("div", { class: "tabs case-tabs", role: "tablist" }, Object.keys(TABS).map((k) => el("button", { type: "button", role: "tab", "aria-selected": String(k === M.tab), onclick: () => { M.tab = k; draw(); } }, LABEL[k], open && waits[k] > 0 && el("i", {}, waits[k])))),
      el("div", { class: "cols" }, el("div", {}, TABS[M.tab](a, send)), el("div", {},
        open ? box("Decide", decide(a, send)) : box("Decision", el("p", {}, el("b", {}, W.how || STATUS[a.status][0])), W.reason && el("p", { class: "record-text" }, W.reason), el("p", { class: "meta" }, `${W.by}, ${moment(W.at)}`), W.todo && el("p", { class: "alert" }, W.todo),
          !W.told && el("p", { class: "muted" }, `The bot couldn't message ${a.name}. They can read it on the Appeals page.`)),
        W?.board && box("Sent along to the board", el("p", {}, el("b", {}, W.board.recommend)), W.board.text && el("p", { class: "record-text" }, W.board.text), el("p", { class: "meta" }, `The board can read: ${[W.board.report && "the report", W.board.file && "the interview and documents"].filter(Boolean).join(", ") || "only this message"}.`)),
        (open || a.notes.length > 0) && box("Office notes", a.notes.map((n) => el("blockquote", {}, n.text, el("small", {}, `${n.by}, ${moment(n.at)}`))), open && plain("Add a note", () => ask("Add a note", "Save", (d, b) => send({ action: "caseNote", ...d }, "Saved.", b), field("Note", area("text", { maxlength: 3000 }), `Only ${state().appeals.from} and higher can read this.`)))),
        a.earlier.length > 0 && box("Earlier appeals", el("ul", { class: "records" }, a.earlier.map((x) => el("li", { class: "record" }, el("div", { class: "record-head" }, el("a", { href: `#appeals/${x.id}` }, x.type), x.status === "open" ? tag("Open", "wait") : appealTag(x)), el("p", { class: "meta" }, [x.title, x.id, time(x.at)].filter(Boolean).join(", ")))))),
        box("History", el("ul", { class: "log" }, a.log.map((l) => el("li", {}, l.what, el("small", {}, `${l.by}, ${moment(l.at)}`))))))),
    ];
  }

  return { page, forBoard, tag: appealTag };
};
