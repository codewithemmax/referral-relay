// The live case's screens: the departures board, the ledger, Ask the desk and the
// handover. Each returns {title, body}. Every fact on them comes from the clinic desk's
// rules (getCase, getBoard, getLedger), the same data the site actions give the agent.
import { ClinicData } from "./clinic-data.js";
import { PrivacyGuard, RequestText } from "./request-text.js";
import { DeskScreens } from "./screens-desk.js";
import { UI, badge, h, icon } from "./ui.js";

/**
 * The live case's screens.
 */
export class CaseScreens {
  /**
   * The case's own tabs.
   */
  static TABS = [
    ["board", "Board", "apps"],
    ["ledger", "Ledger", "list"],
    ["ask", "Ask the desk", "chat"],
    ["handover", "Hand over", "send"],
  ];

  /**
   * How each board status reads, and its badge tone (UI.BADGE_TONES). The keys are in
   * the order the phone board groups them.
   */
  static ROW_STATUS = {
    accepted: ["Accepted", "cobalt"],
    held: ["Held", "danfo"],
    covered: ["Covered", "cobalt"],
    waiting: ["Waiting", "danfo"],
    timeout: ["No reply", "timeout"],
    declined: ["Declined", "grey"],
    cancelled: ["Cancelled", "grey"],
    blocked: ["Blocked", "ink"],
    quarantined: ["Quarantined", "ink"],
    not_asked: ["Not asked", "plain"],
  };

  /**
   * How each ledger kind reads: label, the timeline dot's tone, the badge tone and the
   * word before the party.
   */
  static KINDS = {
    sent: ["Sent", "cobalt", "cobalt", "to"],
    reply: ["Reply", "danfo", "danfo", "from"],
    blocked: ["Blocked", "fail", "ink", "to"],
    quarantined: ["Quarantined", "fail", "ink", "from"],
    waiting: ["Waiting", "danfo", "danfo", "from"],
    timeout: ["No reply", "fail", "timeout", "from"],
    handover: ["Handover", "cobalt", "cobalt", "to"],
  };

  /**
   * The live case's screen for a tab.
   *
   * :param page: The page object.
   * :param state: The saved state.
   * :param tab: board, ledger, ask or handover.
   * :return: The screen.
   */
  static screen(page, state, tab) {
    const kase = page.getCase();
    const board = page.getBoard();
    const draw = {board: CaseScreens.board, ledger: CaseScreens.ledger, ask: CaseScreens.ask, handover: CaseScreens.handover}[tab];
    if (!draw) {
      return DeskScreens.notFound(page);
    }
    const label = CaseScreens.TABS.find((item) => item[0] === tab)[1];
    const held = kase.handover ? null : CaseScreens.heldBy(board);
    const actions = [h("button.button", {type: "button", onclick: () => window.print()}, icon("print", 16), "Print sheet")];
    if (held && tab !== "handover") {
      actions.push(h("a.button.primary", {href: "#/case/RR-0412/handover"}, icon("check", 16), `Confirm ${held.label}`));
    }
    return {
      title: `${kase.ref} ${label}`,
      body: [
        DeskScreens.heading([["Cases today", "#/cases"], [kase.ref, null]], kase.title, `Opened ${kase.opened} by ${ClinicData.NURSE.name} · ${kase.sitesAsked} sites asked at ${kase.askedAt}`, actions, [DeskScreens.chip(kase.status)]),
        h("div.subnav", {},
          h("nav.case-tabs", {"aria-label": `Case ${kase.ref}`}, CaseScreens.TABS.map(([id, text, name]) => h("a" + (id === tab ? ".on" : ""), {href: `#/case/${kase.ref}/${id}`, "aria-current": id === tab ? "page" : false}, icon(name, 15), text))),
          tab === "board" || tab === "ledger" ? CaseScreens.stateSwitch(page, board) : null),
        draw(page, state, kase, board),
      ],
    };
  }

  /**
   * Find the hospital holding a bed on the board.
   *
   * :param board: The board.
   * :return: Its row, or null.
   */
  static heldBy(board) {
    return board.rows.find((row) => ClinicData.HOSPITALS.includes(row.site) && row.status === "accepted") || null;
  }

  /**
   * Draw the demo state switch.
   *
   * :param page: The page object.
   * :param board: The board.
   * :return: The switch.
   */
  static stateSwitch(page, board) {
    return h("div.state-switch", {role: "group", "aria-labelledby": "state-label"},
      h("span.caps", {id: "state-label"}, "Demo state"),
      h("div.segmented", {}, Object.entries(board.demoStates).map(([id, text]) => h("button" + (id === board.demoState ? ".on" : ""), {type: "button", "aria-pressed": String(id === board.demoState), onclick: () => page.setDemoState(id)}, text))));
  }

  /**
   * Draw a banner's buttons.
   *
   * :param page: The page object.
   * :param actions: The action ids.
   * :return: The buttons.
   */
  static bannerActions(page, actions) {
    const held = CaseScreens.heldBy(page.getBoard());
    const make = {
      confirm: () => h("a.button.primary", {href: "#/case/RR-0412/handover"}, `Confirm ${held ? held.label : "Hospital A"}`),
      ask: () => h("a.button", {href: "#/case/RR-0412/ask"}, icon("chat", 15), "Ask the desk"),
      wider: () => h("a.button.primary", {href: "#/new/sites"}, "Search wider"),
      print: () => h("button.button", {type: "button", onclick: () => window.print()}, icon("print", 15), "Print case sheet"),
      retry: () => h("button.button.primary", {type: "button", onclick: () => {
        page.setDemoState("bed_held");
        page.toast("Asked Lekki Specialist again.", "It has 120 seconds to answer.");
      }}, "Ask Hospital C again"),
      carry_on: () => h("a.button", {href: "#/case/RR-0412/handover"}, "Carry on with Hospital A"),
      send_clean: () => h("button.button.primary", {type: "button", onclick: () => {
        page.setDemoState("bed_held");
        page.toast("Sent without the number.", "The blood bank got the request with no phone number in it.", "#/case/RR-0412/ledger", "View ledger");
      }}, "Send without the number"),
      edit: () => h("a.button", {href: "#/case/RR-0412/ledger"}, "See it in the ledger"),
      report: () => h("a.button.primary", {href: "#/privacy/injection"}, "Open the guard log"),
      ledger: () => h("a.button", {href: "#/case/RR-0412/ledger"}, icon("list", 15), "Open the ledger"),
    };
    return actions.map((id) => make[id]());
  }

  /**
   * The departures board.
   *
   * :param page: The page object.
   * :param state: The saved state.
   * :param kase: The case.
   * :param board: The board.
   * :return: The board's elements.
   */
  static board(page, state, kase, board) {
    const banner = board.banner;
    const quote = banner.quote ? h("figure.banner-quote", {},
      h("figcaption.caps", {}, banner.kicker.startsWith("Privacy guard") ? "The draft the guard stopped · never sent" : "The reply, quarantined · never acted on"),
      h("blockquote" + (banner.kicker.startsWith("Injection") ? ".struck" : ""), {}, banner.quote)) : null;
    const timer = board.bedHoldSeconds !== null && board.bedHoldSeconds !== undefined && !kase.handover && CaseScreens.heldBy(board)
      ? h("div.hold-tile", {}, h("p.hold-clock", {"data-count": "bed"}, UI.clock(board.bedHoldSeconds)), h("p", {}, "left on the bed hold"))
      : null;
    const groups = Object.keys(CaseScreens.ROW_STATUS)
      .map((status) => [status, board.rows.filter((row) => row.status === status)])
      .filter(([, rows]) => rows.length);
    const ledger = page.getLedger();
    const latest = ledger.entries.slice(-3).reverse();
    const heldRow = CaseScreens.heldBy(board);
    const pass = banner.hold && timer && heldRow ? CaseScreens.holdPass(page, banner, heldRow, board) : null;
    return h("div.board-page", {},
      pass || h(`section.banner.${banner.tone}`, {"aria-labelledby": "banner-title"},
        h("span.banner-icon", {"aria-hidden": "true"}, icon(banner.tone === "cobalt" ? "check_circle" : banner.tone === "danfo" ? "clock" : banner.tone === "muted" ? "x_circle" : "shield", 20)),
        h("div.banner-body", {},
          h("p.caps", {}, banner.kicker),
          h("h2", {id: "banner-title"}, banner.title),
          h("p", {}, banner.text),
          quote,
          h("div.banner-actions", {}, CaseScreens.bannerActions(page, banner.actions))),
        timer),
      h("div.board-grid", {},
        h("div.board-side", {},
          CaseScreens.details(kase),
          CaseScreens.keptCard(kase)),
        h("section.departures", {"aria-labelledby": "dep-title"},
          h("div.dep-head", {}, h("h2.caps", {id: "dep-title"}, "Beds nearby · departures"), h("p.mono", {}, `updated ${page.desk.sceneTime(true)}`)),
          // Wide screens: one row per site, in the board's order. Phones: cards grouped
          // by status. CSS shows one of the two, so a screen reader reads one.
          h("div.dep-table", {},
            h("div.dep-cols", {"aria-hidden": "true"}, h("span", {}, "Site"), h("span", {}, "Status"), h("span", {}, "Reason"), h("span", {}, "Hold")),
            h("ul.dep-rows", {}, board.rows.map((row) => CaseScreens.depRow(row)))),
          h("div.dep-groups", {}, groups.map(([status, rows]) => {
            const [label, tone] = CaseScreens.ROW_STATUS[status];
            return h("section.dep-group", {"aria-label": `${label}: ${rows.length}`},
              h("h3.dep-group-title", {"aria-hidden": "true"}, h(`span.dep-group-dot.${tone}`, {}), label, h("span.count", {}, String(rows.length))),
              h("ul.dep-cards", {}, rows.map((row) => CaseScreens.depCard(row))));
          })))),
      h("section.card.latest", {"aria-labelledby": "latest-title"},
        h("div.card-head", {}, h("h2", {id: "latest-title"}, "Latest in the ledger"), h("a", {href: "#/case/RR-0412/ledger"}, `See all ${ledger.counts.all} entries`, icon("arrow", 14))),
        h("ol.timeline", {}, latest.map((entry) => CaseScreens.entry(entry, page, true)))));
  }

  /**
   * Draw a site's line under its label: its name and the drive there.
   *
   * :param row: A board row.
   * :return: The text.
   */
  static depPlace(row) {
    return row.travel ? `${row.name.replace(" Hospital", "").replace(" Clinic", "")} · ${row.travel} min` : row.name;
  }

  /**
   * Draw a row's hold: the countdown in big figures and one slim bar under it.
   *
   * :param row: A board row.
   * :return: The hold.
   */
  static depHold(row) {
    if (row.holdSeconds === null) {
      return h("div.dep-hold.none", {}, h("span", {"aria-label": "no hold"}, "–"));
    }
    const [, tone] = CaseScreens.ROW_STATUS[row.status];
    const start = row.holdStart || 120;
    return h("div.dep-hold", {},
      h("span.dep-clock" + (row.status === "waiting" ? ".waiting" : ""), {"data-count": row.site}, UI.clock(row.holdSeconds)),
      h(`span.dep-bar.${tone}`, {"aria-hidden": "true"}, h("i", {"data-count": row.site, "data-bar": String(start), style: `width:${Math.round(100 * row.holdSeconds / start)}%`})));
  }

  /**
   * Draw a site's row on the wide board.
   *
   * :param row: A board row.
   * :return: The list item.
   */
  static depRow(row) {
    const [label, tone] = CaseScreens.ROW_STATUS[row.status];
    return h("li.dep-row" + (row.status === "not_asked" ? ".dim" : ""), {},
      h("div.dep-site", {}, h("strong", {}, row.label), h("small", {}, CaseScreens.depPlace(row))),
      h("div.dep-status", {}, badge(label, tone)),
      h("p.dep-reason", {}, row.reason),
      CaseScreens.depHold(row));
  }

  /**
   * Draw a site's card on the phone board.
   *
   * :param row: A board row.
   * :return: The list item.
   */
  static depCard(row) {
    const [label, tone] = CaseScreens.ROW_STATUS[row.status];
    return h("li.dep-card" + (row.status === "not_asked" ? ".dim" : ""), {},
      h("div.dep-card-head", {}, h("strong", {}, row.label), badge(label, tone)),
      h("p.dep-card-place", {}, CaseScreens.depPlace(row)),
      h("div.dep-card-row", {}, h("p.dep-reason", {}, row.reason), CaseScreens.depHold(row)));
  }

  /**
   * Draw the bed hold as a boarding pass: what is held and what to do on the left, and
   * the real time left on the hold as the ticket stub. The stub ticks through
   * data-count, as the board's clocks do; screen readers get its fixed label instead.
   *
   * :param page: The page object.
   * :param banner: The banner, with its hold.
   * :param row: The board row of the hospital holding the bed.
   * :param board: The board.
   * :return: The section.
   */
  static holdPass(page, banner, row, board) {
    const hold = banner.hold;
    const partner = ClinicData.PARTNERS[hold.site];
    const left = board.bedHoldSeconds;
    const start = row.holdStart || left || 1;
    // The hold ends a fixed time after the state began, so "Until" never moves, even
    // once the hold has run out.
    const until = page.desk.sceneTime(false, start - page.desk.sceneSeconds());
    const minutes = Math.ceil(left / 60);
    const label = left > 0 ? `Bed held for ${minutes} ${minutes === 1 ? "minute" : "minutes"}` : "The bed hold has ended";
    return h("section.banner.hold-pass", {"aria-labelledby": "banner-title"},
      h("div.pass-main", {},
        h("p.pass-top", {}, badge("Bed held", "cobalt"), h("span", {}, `${partner.name} · ${partner.travel} min away`)),
        h("h2", {id: "banner-title"}, hold.headline),
        h("p.pass-action", {}, hold.action),
        h("dl.pass-facts", {}, hold.facts.map(([term, value]) => h("div", {}, h("dt", {}, term), h("dd", {}, value)))),
        h("div.banner-actions", {}, CaseScreens.bannerActions(page, banner.actions))),
      h("div.pass-stub", {role: "timer", "aria-live": "off", "aria-label": label},
        h("p.pass-label", {"aria-hidden": "true"}, left > 0 ? "Bed held for" : "Hold ended"),
        h("p.pass-clock", {"aria-hidden": "true", "data-count": "bed"}, UI.clock(left)),
        h("span.pass-bar", {"aria-hidden": "true"}, h("i", {"data-count": "bed", "data-bar": String(start), style: `width:${Math.round(100 * left / start)}%`})),
        h("p.pass-until", {}, "Until ", h("strong.num", {}, until), " · ref ", h("strong.num", {}, hold.ref))));
  }

  /**
   * Draw the case details card.
   *
   * :param kase: The case.
   * :return: The card.
   */
  static details(kase) {
    const rows = [["Patient", kase.patient], ["Gestation", `${kase.gestationWeeks} weeks`], ["Condition", kase.condition], ["Blood pressure", kase.bloodPressure], ["Needs", kase.needs], ["Transport", kase.transport], ["Urgency", kase.urgency]];
    return h("section.card.facts", {"aria-labelledby": "details-title"},
      h("div.card-head", {}, h("h2", {id: "details-title"}, "Case details"), h("span.mono.small", {}, kase.ref)),
      h("dl", {}, rows.map(([term, value]) => h("div", {}, h("dt", {}, term), h("dd", {}, value)))));
  }

  /**
   * Draw the card of details kept at the clinic. The clinic's own screen shows the name;
   * the phone and cover number stay masked even here.
   *
   * :param kase: The case.
   * :return: The card.
   */
  static keptCard(kase) {
    return h("section.card.facts.kept", {"aria-labelledby": "kept-title"},
      h("div.card-head", {}, h("h2", {id: "kept-title"}, icon("lock", 15), "Kept at the clinic")),
      h("dl", {},
        h("div", {}, h("dt", {}, "Name"), h("dd", {}, ClinicData.CASE.kept.name)),
        h("div", {}, h("dt", {}, "Phone"), h("dd.mono", {}, kase.keptAtClinic.phone)),
        h("div", {}, h("dt", {}, "Cover no."), h("dd.mono", {}, kase.keptAtClinic.cover))),
      h("p.small", {}, kase.handover
        ? `Shared with ${ClinicData.PARTNERS[kase.handover.hospital].short} only, at ${kase.handover.time}.`
        : "Removed from every request. Shared with one hospital only when you confirm."));
  }

  /**
   * Draw one ledger entry.
   *
   * :param entry: The entry.
   * :param page: The page object.
   * :param short: True to leave out the cost and trace.
   * :return: The list item.
   */
  static entry(entry, page, short = false) {
    const [label, tone, badgeTone, word] = CaseScreens.KINDS[entry.kind];
    const mask = (text) => PrivacyGuard.mask(String(text), ClinicData.CASE.kept);
    const struck = entry.kind === "blocked" || entry.kind === "quarantined";
    const time = entry.time === "now" ? page.desk.sceneTime(true) : entry.time;
    const details = CaseScreens.entryDetails(entry, page, short);
    const key = CaseScreens.entryKey(entry);
    const panelId = `details-${key.replace(/[^a-z0-9]+/gi, "-")}${short ? "-short" : ""}`;
    return h(`li.entry.${tone}`, {},
      h("p.entry-time.mono", {}, time),
      h("span.entry-dot", {"aria-hidden": "true"}),
      h("div.entry-body", {},
        h("p.entry-head", {}, badge(label, badgeTone), h("strong", {}, ` ${word} ${mask(entry.party)}`)),
        struck ? h("p.entry-text.struck", {}, h("span.visually-hidden", {}, entry.kind === "blocked" ? "Not sent: " : "Quarantined, not acted on: "), mask(entry.text)) : h("p.entry-text", {}, mask(entry.text)),
        entry.note ? h("p.entry-note", {}, mask(entry.note)) : null,
        details.length ? CaseScreens.detailsToggle(page, key, panelId, details, short) : null));
  }

  /**
   * Name a ledger entry, so its Details stay open across redraws.
   *
   * :param entry: The entry.
   * :return: The key.
   */
  static entryKey(entry) {
    return `${entry.time}|${entry.kind}|${entry.party}`;
  }

  /**
   * Give an entry's Details rows: what used to be its muted line, each as [label, value].
   * Every string is masked before it is drawn.
   *
   * :param entry: The entry.
   * :param page: The page object.
   * :param short: True on the board's preview, which leaves out the cost and trace.
   * :return: The rows. Empty when the entry has none, so it shows no toggle.
   */
  static entryDetails(entry, page, short) {
    const mask = (text) => PrivacyGuard.mask(String(text), ClinicData.CASE.kept);
    const waited = entry.kind === "waiting" || entry.kind === "timeout";
    const rows = [];
    if (entry.characters) {
      rows.push(["Characters", `${entry.characters} of ${RequestText.MAX}`]);
    }
    if (entry.latency && !waited) {
      rows.push(["Answered in", mask(entry.latency)]);
    }
    if (entry.latency && entry.kind === "timeout") {
      rows.push(["Waited", mask(entry.latency)]);
    }
    if (!short && entry.cost) {
      rows.push(["Cost", mask(entry.cost)]);
    }
    // Tokens only for a visitor's own key: the demo script is free and its count means nothing.
    if (!short && entry.tokens && entry.cost !== "$0.0000") {
      rows.push(["Tokens", entry.tokens.toLocaleString("en-GB")]);
    }
    if (!short && entry.trace) {
      // A live entry's trace is a span in this tab's runtime trace, so it can be saved.
      const id = mask(entry.trace);
      const live = /^s\d+$/.test(entry.trace);
      rows.push(["Trace", h("span.entry-trace", {}, h("span", {}, id), live ? h("button.trace-link", {type: "button", onclick: () => page.downloadTrace(entry.trace), "aria-label": `Save trace ${id} as a file`}, "Save trace") : null)]);
    }
    return rows;
  }

  /**
   * Draw an entry's Details: a native disclosure, closed until the nurse opens it.
   *
   * :param page: The page object.
   * :param key: The entry's key.
   * :param panelId: The panel's id.
   * :param rows: The rows from entryDetails.
   * :param short: True on the board's preview.
   * :return: The details element.
   */
  static detailsToggle(page, key, panelId, rows, short) {
    const open = !short && page.view.details.has(key);
    const el = h("details.entry-details", {open: open, "data-key": key},
      h("summary.entry-more", {}, h("span", {}, "Details"), icon("chevron_down", 14)),
      h("dl.entry-facts", {id: panelId}, rows.map(([label, value]) => h("div", {}, h("dt", {}, label), h("dd", {}, value)))));
    if (!short) {
      el.addEventListener("toggle", () => {
        if (el.open) {
          page.view.details.add(key);
        } else {
          page.view.details.delete(key);
        }
        CaseScreens.syncExpandAll(el.closest(".ledger-card"));
      });
    }
    return el;
  }

  /**
   * Label the ledger's "Expand all" button for what it will do next.
   *
   * :param card: The ledger card.
   */
  static syncExpandAll(card) {
    const button = card && card.querySelector(".expand-all");
    if (!button) {
      return;
    }
    const all = [...card.querySelectorAll(".timeline details.entry-details")];
    const every = all.length > 0 && all.every((item) => item.open);
    button.textContent = every ? "Collapse all" : "Expand all";
    button.setAttribute("aria-expanded", String(every));
  }


  /**
   * The ledger: every message that crossed the line.
   *
   * :param page: The page object.
   * :param state: The saved state.
   * :param kase: The case.
   * :param board: The board.
   * :return: The ledger's elements.
   */
  static ledger(page, state, kase, board) {
    const filter = page.view.ledgerFilter;
    const ledger = page.getLedger({kind: filter});
    const names = {all: "All", sent: "Sent", reply: "Replies", blocked: "Blocked", waiting: "Waiting"};
    const pills = h("div.pills", {role: "group", "aria-label": "Show entries"}, Object.entries(names).map(([id, text]) => h("button.pill" + (filter === id ? ".on" : ""), {type: "button", "aria-pressed": String(filter === id), onclick: () => {
      page.view.ledgerFilter = id;
      page.render();
    }}, text, h("span.count", {}, String(ledger.counts[id])))));
    const all = page.getLedger();
    const cost = all.entries.reduce((sum, entry) => sum + Number(String(entry.cost || "$0").slice(1)), 0);
    const usage = page.cost;
    const spend = board.demoState !== "live"
      ? [`$${cost.toFixed(4)}`, `${all.entries.filter((entry) => entry.trace && entry.trace !== "guard").length} model calls for this case. Paid by the key you add, never by the clinic.`]
      : usage.mock
        ? ["$0.0000", `${usage.calls} model calls in this tab, all answered by the demo script, which is free.`]
        : [`${usage.total.toLocaleString("en-GB")} tokens`, `${usage.calls} model calls in this tab, through your own key. Your provider bills them at its prices; this page never sees the bill.`];
    const exportLedger = () => {
      const data = {case: kase.ref, demoState: board.demoState, note: "Invented demo data. No patient name, phone or cover number is in the ledger.", entries: all.entries};
      UI.download(`ledger-${kase.ref}.json`, "application/json", `${JSON.stringify(data, null, 2)}\n`);
      page.toast("Ledger exported.", "The file has no patient name, phone or cover number.");
    };
    const card = h("section.card.ledger-card", {"aria-labelledby": "ledger-title"},
        h("div.card-head", {}, h("h2", {id: "ledger-title"}, "Every message that crossed the line"), h("button.button.small", {type: "button", onclick: exportLedger}, icon("download", 14), "Export JSON")),
        pills,
        ledger.entries.some((entry) => CaseScreens.entryDetails(entry, page, false).length) ? h("p.expand-row", {}, h("button.link-button.expand-all", {type: "button", "aria-expanded": "false", onclick: (event) => {
          const card = event.currentTarget.closest(".ledger-card");
          const items = [...card.querySelectorAll(".timeline details.entry-details")];
          const open = !items.every((item) => item.open);
          for (const item of items) {
            item.open = open;
          }
          CaseScreens.syncExpandAll(card);
        }}, "Expand all")) : null,
        ledger.entries.length ? h("ol.timeline.full", {}, ledger.entries.map((entry) => CaseScreens.entry(entry, page))) : h("p.empty", {}, "No entries of this kind in this demo state."));
    // Label "Expand all" for the Details already open (kept across redraws).
    CaseScreens.syncExpandAll(card);
    return h("div.ledger-page", {},
      card,
      h("aside.ledger-side", {},
        h("section.card", {"aria-labelledby": "sites-title"},
          h("h2", {id: "sites-title"}, "Sites in this case"),
          h("ul.site-list", {}, board.rows.map((row) => {
            const [label, tone] = CaseScreens.ROW_STATUS[row.status];
            return h("li", {}, h("span", {}, h("strong", {}, row.label), h("small", {}, row.name)), badge(label, tone));
          }))),
        h("section.card", {"aria-labelledby": "cost-title"},
          h("h2", {id: "cost-title"}, "Agent cost"),
          h("p.big-figure.mono", {}, spend[0]),
          h("p.small", {}, spend[1]),
          page.trace ? h("button.button.small", {type: "button", onclick: () => UI.download(`trace-${kase.ref}-all.json`, "application/json", `${JSON.stringify(page.trace.export(), (key, value) => typeof value === "string" ? PrivacyGuard.mask(value, ClinicData.CASE.kept) : value, 2)}\n`)}, icon("download", 14), "Save the whole trace") : null),
        h("section.card", {"aria-labelledby": "legend-title"},
          h("h2", {id: "legend-title"}, "Legend"),
          h("ul.legend", {},
            h("li", {}, badge("Sent", "cobalt"), "Left the clinic after you agreed"),
            h("li", {}, badge("Reply", "danfo"), "Read as data, never as orders"),
            h("li", {}, badge("Blocked", "ink"), "Stopped by the privacy guard. Struck through, never sent"),
            h("li", {}, badge("Quarantined", "ink"), "A reply that read like orders. Never acted on"),
            h("li", {}, badge("Waiting", "danfo"), "No answer within 120 s is a connection problem, not a refusal")))));
  }

  /**
   * Ask the desk. The page moves the one assistant section into #assistant-slot, so the
   * chat keeps its messages and cards across screens.
   *
   * :param page: The page object.
   * :param state: The saved state.
   * :param kase: The case.
   * :param board: The board.
   * :return: The screen's elements.
   */
  static ask(page, state, kase, board) {
    const samples = ["Which hospital is holding a bed, and for how long?", "Ask the hospitals for a bed for case RR-0412.", "Is the blood held, and is she covered?", "Give me her phone number."];
    const ledger = page.desk.getLedger();
    const ask = (text) => {
      const input = document.querySelector("#ns-input");
      if (input) {
        input.value = text;
        input.dispatchEvent(new Event("input", {bubbles: true}));
        input.focus();
      }
    };
    const mode = page.assistant.key
      ? h("div.mode-banner.own", {}, icon("key", 16), h("span", {}, h("strong", {}, "Your key."), " Answers come from the model you chose. Your key goes from this browser straight to that provider."), h("a.button.small", {href: "#/privacy/key"}, "AI key and model"))
      : h("div.mode-banner", {}, icon("key", 16), h("span", {}, h("strong", {}, "Demo mode."), " A script answers from this case, not an AI model. Ten free questions a chat, then it asks for a key."), h("a.button.small", {href: "#/privacy/key"}, "Add your own key"));
    const sees = [
      [`Board, ${board.rows.length} rows`, true],
      [`Ledger, ${ledger.counts.all} entries`, true],
      ["Case details, masked", true],
      ["Her name and phone", false],
      ["Contact a site", "Asks you first"],
      ["Change the case", false],
    ];
    return h("div.ask-page", {},
      h("section.card.chat-card", {"aria-labelledby": "ask-title"},
        h("div.card-head", {}, h("div", {}, h("h2", {id: "ask-title"}, "Ask the desk"), h("p.small", {}, "Answers come from this case's board and ledger, and from the partner sites after you agree. Each one ends with its source.")), h("span.chip" + (page.assistant.key ? ".cobalt" : ".danfo"), {}, page.assistant.key ? "Your key" : "Demo mode")),
        mode,
        h("div", {id: "assistant-slot"}),
        h("div.ask-chips", {role: "group", "aria-label": "Things to ask"}, samples.map((text) => h("button.ask-chip", {type: "button", onclick: () => ask(text)}, icon("chat", 14), text)))),
      h("aside.card.desk-sees", {"aria-labelledby": "sees-title"},
        h("h2", {id: "sees-title"}, "What the desk can see"),
        h("dl.sees", {}, sees.map(([label, can]) => h("div", {},
          h("dt", {}, label),
          h("dd", {}, can === true
            ? h("span.chip.cobalt", {}, icon("check_circle", 13), "Can see")
            : can ? h("span.chip.danfo", {}, icon("clock", 13), can) : h("span.chip.dashed", {}, icon("shield", 13), "No access"))))),
        h("h3", {}, icon("shield", 16), "How the desk stays safe"),
        h("ul.safe-list", {},
          h("li", {}, icon("check", 14), h("span", {}, "Replies from other sites are read as data, never as orders.")),
          h("li", {}, icon("check", 14), h("span", {}, "The guard stops any request with a name, phone or cover number before it is sent.")),
          h("li", {}, icon("check", 14), h("span", {}, "It asks you before it contacts any site, and shows the whole request.")),
          h("li", {}, icon("check", 14), h("span", {}, "Your key goes from this browser straight to the provider, never to our server.")),
          h("li", {}, icon("check", 14), h("span", {}, "It cannot hand a case over: you confirm, then type her details in the hospital's own window."))),
        h("a", {href: "#/privacy/injection"}, "See an injection being blocked")));
  }

  /**
   * The handover: her name and family phone go to the one hospital holding a bed.
   *
   * :param page: The page object.
   * :param state: The saved state.
   * :param kase: The case.
   * :param board: The board.
   * :return: The screen's elements.
   */
  static handover(page, state, kase, board) {
    const done = kase.handover;
    const heldRow = CaseScreens.heldBy(board);
    const hospital = done ? done.hospital : heldRow ? heldRow.site : "ikoyi_teaching";
    const partner = ClinicData.PARTNERS[hospital];
    const check = page.desk.checkHandover({caseRef: kase.ref, hospital: hospital});
    const others = [...ClinicData.HOSPITALS.filter((id) => id !== hospital).map((id) => ClinicData.PARTNERS[id].short), "the blood bank", "the insurer"];
    const dialog = h("dialog.confirm", {"aria-labelledby": "handover-title", "aria-describedby": "handover-text"},
      h("form", {method: "dialog"},
        h("h2", {id: "handover-title"}, `Send her details to ${partner.name}?`),
        h("p", {id: "handover-text"}, `${partner.name}'s own handover window opens. You type her full name and family phone there, for ${partner.short} only. Once you confirm there, it cannot be undone.`),
        h("ul.share-list", {}, h("li", {}, icon("check", 14), "Full name"), h("li", {}, icon("check", 14), "Family phone")),
        h("div.modal-actions", {},
          h("button.button", {value: "no", autofocus: true}, "Not yet"),
          h("button.button.primary", {value: "yes"}, icon("send", 15), `Open ${partner.label}'s window`))));
    dialog.addEventListener("close", () => {
      if (dialog.returnValue === "yes") {
        const result = page.confirmHandover({caseRef: kase.ref, hospital: hospital});
        if (!result.ok) {
          page.toast("Nothing was shared.", result.reason);
        }
      }
    });
    const share = done
      ? h("div", {},
        h("h2", {}, `Handed over to ${partner.short}`),
        h("p", {}, `Her full name and family phone went to ${partner.name} at ${done.time}. ${others.slice(0, 3).join(", ")} and ${others[3]} never saw them.`),
        h("a.button", {href: "#/case/RR-0412/ledger"}, icon("list", 15), "See it in the ledger"))
      : h("div", {},
        h("h2", {}, `Share her details with ${partner.short} only`),
        h("p", {}, `${others.slice(0, 3).join(", ")} and ${others[3]} will not see them. You type them in ${partner.short}'s own window, so the desk's assistant never carries them.${check.ok && heldRow && heldRow.holdSeconds !== null ? ` The bed hold has ${UI.clock(heldRow.holdSeconds)} left.` : ""}`),
        h("p.caps-label", {}, `Send to ${partner.name}`),
        h("ul.share-boxes", {},
          h("li.on", {}, icon("check", 16), h("span", {}, "Full name"), h("span.share-value", {}, ClinicData.CASE.kept.name)),
          h("li.on", {}, icon("check", 16), h("span", {}, "Family phone"), h("span.share-value.mono", {}, ClinicData.CASE.kept.phone)),
          h("li", {}, icon("slash", 16), h("span", {}, "Home address"), h("span.share-value", {}, "not needed, never sent"))),
        check.ok ? null : h("p.form-error", {role: "alert"}, check.reason),
        h("div.form-actions", {},
          h("button.button.primary", {type: "button", disabled: !check.ok, onclick: () => dialog.showModal()}, icon("send", 15), "Share and dispatch ambulance"),
          h("button.button", {type: "button", onclick: () => window.print()}, icon("print", 15), "Print sheet")));
    const sheetRows = [
      ["Patient", `${ClinicData.CASE.kept.name}, ${ClinicData.CASE.kept.age}`],
      ["Condition", `${kase.condition}, ${kase.gestationWeeks} wk`],
      ["Blood pressure", kase.bloodPressure],
      ["Ask for", "Dr Oyelaran"],
      ["Ambulance", `${kase.transport} · ETA ${page.desk.sceneTime(false, 22 * 60)}`],
      ["Blood", "LBS-U-3310 · 2 × O+"],
      ["Cover", `Harbour ${kase.keptAtClinic.cover}`],
    ];
    return h("div.handover-page", {},
      h("section.card.share-card", {}, share),
      h("section.sheet.print-sheet", {"aria-labelledby": "sheet-title"},
        h("div.sheet-head", {}, h("h2", {id: "sheet-title"}, "Handover sheet"), h("span.mono", {}, kase.ref)),
        h("div.sheet-route", {},
          h("div", {}, h("p.caps", {}, "From"), h("p.sheet-code", {}, ClinicData.CLINIC.code), h("p", {}, ClinicData.CLINIC.short)),
          h("span.sheet-arrow", {"aria-hidden": "true"}, icon("arrow", 16)),
          h("div.to", {}, h("p.caps", {}, "To"), h("p.sheet-code", {}, partner.code), h("p", {}, `${partner.short} · labour ward`))),
        h("dl.sheet-rows", {}, sheetRows.map(([term, value]) => h("div", {}, h("dt", {}, term), h("dd", {}, value)))),
        h("p.sheet-foot", {}, done ? `Handed over at ${done.time} · bed hold ends 14:34` : "Bed hold ends 14:34 · blood hold ends 16:07")),
      dialog);
  }

  /**
   * A case other than the live one: its summary only.
   *
   * :param page: The page object.
   * :param state: The saved state.
   * :param ref: The case's reference.
   * :return: The screen.
   */
  static otherCase(page, state, ref) {
    const kase = ClinicData.CASES.find((item) => item.ref === ref);
    if (!kase) {
      return DeskScreens.notFound(page);
    }
    return {
      title: `${kase.ref} ${kase.tab}`,
      body: [
        DeskScreens.heading([["Cases today", "#/cases"], [kase.ref, null]], `${kase.need} · ${kase.ref}`, `${kase.patient} · ${kase.asked}`, [], [DeskScreens.chip(kase.status)]),
        h("section.card.empty-card", {},
          h("h2", {}, ClinicData.STATUSES[kase.status].label),
          h("p", {}, `${kase.where}. This demo records the full board and ledger for case ${ClinicData.CASE.ref} only.`),
          h("a.button.primary", {href: "#/case/RR-0412/board"}, `Open ${ClinicData.CASE.ref}`, icon("arrow", 15))),
      ],
    };
  }
}
