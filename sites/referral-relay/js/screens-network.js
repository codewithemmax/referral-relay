// The partner network and privacy screens: the judge view, the network directory, the
// clinic's agent card, the guard log, the AI key settings and the consent history.
import { ClinicActions } from "./clinic-actions.js";
import { ClinicData } from "./clinic-data.js";
import { DeskScreens } from "./screens-desk.js";
import { NetworkCheck } from "./network-check.js";
import { badge, h, icon } from "./ui.js";

/**
 * The network and privacy screens.
 */
export class NetworkScreens {
  /**
   * Give a partner's address for where this page runs.
   *
   * :param id: The partner's id.
   * :return: The address.
   */
  static url(id) {
    return ClinicData.partnerUrl(id, typeof location === "undefined" ? "" : location.hostname);
  }

  /**
   * The judge view: Hospital A's side of the same case.
   *
   * :param page: The page object.
   * :param state: The saved state.
   * :return: The screen.
   */
  static judge(page, state) {
    const partner = ClinicData.PARTNERS.ikoyi_teaching;
    const url = NetworkScreens.url("ikoyi_teaching");
    return {
      title: "Judge view · Hospital A",
      body: [
        DeskScreens.heading([["Cases today", "#/cases"], ["Judge view", null]], "Hospital A's side", "Ikoyi Teaching Hospital runs its own site and its own agent. Its bed manager sees only the request, never her name, until the clinic hands over."),
        h("div.grid-2.judge", {},
          h("section.card", {"aria-labelledby": "sees-title"},
            h("h2", {id: "sees-title"}, "What Hospital A receives"),
            h("blockquote.exact", {}, ClinicData.REQUEST_TEXT),
            h("p.small", {}, `${ClinicData.REQUEST_TEXT.length} characters. No name, phone, address or cover number.`),
            h("p", {}, "A hold opens in Hospital A's own window, on its own site, where its bed manager accepts or declines."),
            h("a.button.primary", {href: url, target: "_blank", rel: "noopener"}, `Open ${partner.name}`, icon("arrow", 15))),
          h("section.card", {"aria-labelledby": "steps-title"},
            h("h2", {id: "steps-title"}, "Try it as a judge"),
            h("ol.steps", {},
              h("li", {}, "Open Hospital A in a new tab and look at its bed board."),
              h("li", {}, "Come back here and open the board for case RR-0412."),
              h("li", {}, "Switch the demo states to see declines, a timeout, a blocked request and a quarantined reply."),
              h("li", {}, "Hand over: only then do her name and family phone go out, to Hospital A alone.")),
            h("a.button", {href: "#/case/RR-0412/board"}, "Open the board"))),
      ],
    };
  }

  /**
   * The network screens.
   *
   * :param page: The page object.
   * :param state: The saved state.
   * :param which: directory, card, or a partner's id.
   * :return: The screen.
   */
  static screen(page, state, which) {
    if (which === "card") {
      return NetworkScreens.card(page);
    }
    return NetworkScreens.directory(page, which in ClinicData.PARTNERS ? which : null);
  }

  /**
   * The groups the directory lists, in order.
   */
  static GROUPS = [["hospital", "Hospitals"], ["blood-bank", "Blood banks"], ["insurer", "Insurers"]];

  /**
   * Draw an 88 by 31 "speaks agent" badge, the way early sites showed theirs.
   *
   * :param code: The site's short code.
   * :param colour: The code's background colour, or null for the clinic's danfo.
   * :return: The badge.
   */
  static badge(code, colour) {
    return h("span.agent-badge", {"aria-hidden": "true"},
      h("span.agent-badge-code" + (colour ? "" : ".ours"), {style: colour ? `background:${colour}` : null}, code),
      h("span.agent-badge-text", {}, h("span", {}, "SPEAKS"), h("span", {}, "AGENT")));
  }

  /**
   * Count the requests sent through the network today: the earlier cases' requests,
   * from the case list, and the live case's from its ledger.
   *
   * :param page: The page object.
   * :return: The count.
   */
  static requestsToday(page) {
    const earlier = ClinicData.CASES.filter((kase) => kase.ref !== ClinicData.CASE.ref)
      .reduce((sum, kase) => sum + (Number.parseInt(kase.asked, 10) || 0), 0);
    return earlier + page.desk.getLedger("sent").counts.sent;
  }

  /**
   * One site's row in the directory.
   *
   * :param page: The page object.
   * :param id: The partner's id.
   * :param focus: True to mark the row.
   * :return: The row.
   */
  static siteRow(page, id, focus) {
    const partner = ClinicData.PARTNERS[id];
    const url = NetworkScreens.url(id);
    const manifest = `${url}/agent-manifest.json`;
    const result = page.network[id] || null;
    const status = NetworkCheck.status(result);
    return h("li.site-row" + (focus ? ".focus" : ""), {id: `partner-${id}`},
      NetworkScreens.badge(partner.code, partner.badge),
      h("div.site-name", {},
        h("a", {href: url, target: "_blank", rel: "noopener"}, partner.name),
        h("span", {}, partner.blurb),
        partner.slow ? h("span.small.danfo-text", {}, "Its bed desk is slow today: answers take about 3 min.") : null),
      h("a.mono.site-manifest", {href: manifest, target: "_blank", rel: "noopener"}, manifest.replace(/^https?:\/\//, "")),
      h("span.site-actions", {"data-actions": id}, NetworkScreens.actionCount(result)),
      badge(status.text, NetworkScreens.tone(status), {"data-status": id, title: result && !result.ok ? result.reason : null}));
  }

  /**
   * The badge tone for a directory check.
   *
   * :param status: What NetworkCheck.status() gave.
   * :return: A badge tone.
   */
  static tone(status) {
    return status.tone === "muted" ? "plain" : status.tone;
  }

  /**
   * How many actions a manifest lists, as the directory says it.
   *
   * :param result: A check's result, or null.
   * :return: The text.
   */
  static actionCount(result) {
    if (!result || !result.ok || result.actions === null) {
      return "";
    }
    return result.actions === 1 ? "1 action" : `${result.actions} actions`;
  }

  /**
   * The network directory: every site the agent can talk to, with its manifest.
   *
   * :param page: The page object.
   * :param focus: A partner id to mark, or null.
   * :return: The screen.
   */
  static directory(page, focus) {
    page.checkNetwork();
    const self = typeof location !== "undefined" && location.hostname.endsWith(".pages.dev") ? ClinicData.SELF.live : ClinicData.SELF.dev;
    const groups = NetworkScreens.GROUPS.map(([role, title]) => {
      const ids = Object.keys(ClinicData.PARTNERS).filter((id) => ClinicData.PARTNERS[id].role === role);
      return h("section.card.site-group", {"aria-labelledby": `group-${role}`},
        h("h2", {id: `group-${role}`}, title, h("span.mono.small", {}, ` (${ids.length})`)),
        h("ul.dir-list", {}, ids.map((id) => NetworkScreens.siteRow(page, id, id === focus))));
    });
    const ours = h("section.card.site-group", {"aria-labelledby": "group-clinic"},
      h("h2", {id: "group-clinic"}, "Clinics", h("span.mono.small", {}, " (1)")),
      h("ul.dir-list", {}, h("li.site-row", {},
        NetworkScreens.badge("RR", null),
        h("div.site-name", {}, h("a", {href: "#/network/card"}, "Referral Relay · Ajegunle Clinic"), h("span", {}, "This site. Asks the others for beds.")),
        h("a.mono.site-manifest", {href: "./agent-manifest.json", target: "_blank", rel: "noopener"}, `${self.replace(/^https?:\/\//, "")}/agent-manifest.json`),
        h("span.site-actions", {}, `${ClinicActions.definitions(() => page).length} actions`),
        badge("You are here", "cobalt"))));
    const count = String(NetworkScreens.requestsToday(page)).padStart(6, "0");
    const snippet = `<a href="${self}/agent-manifest.json"><img src="${self}/img/speaks-agent.svg" width="88" height="31" alt="Speaks agent"></a>`;
    const ring = ["referral_relay", ...Object.keys(ClinicData.PARTNERS)];
    const previous = NetworkScreens.url(ring[ring.length - 1]);
    const next = NetworkScreens.url(ring[1]);
    return {
      title: focus ? ClinicData.PARTNERS[focus].name : "Network directory",
      body: [
        DeskScreens.heading([["Partner network", null]], "Network directory", "Every site our agent can talk to, the way early web directories listed homepages. Each one publishes its own agent manifest.",
          [h("a.button", {href: "#/network/card"}, icon("code", 15), "Our agent card")]),
        h("div.directory", {},
          h("div.directory-main", {}, groups, ours,
            h("p.small", {}, "Status is read live from each site's manifest, from this browser. Peer policy is closed: our agent calls these five sites and no others.")),
          h("aside.directory-aside", {},
            h("section.card", {"aria-labelledby": "hits-title"},
              h("h2", {id: "hits-title"}, "Requests through the network today"),
              h("div.hit-counter", {role: "img", "aria-label": `${Number(count)} requests`}, [...count].map((digit) => h("span", {"aria-hidden": "true"}, digit))),
              h("p.small", {}, "Counted from the ledger of every case. Demo data.")),
            h("section.card", {"aria-labelledby": "badge-title"},
              h("h2", {id: "badge-title"}, "Get our badge"),
              NetworkScreens.badge("RR", null),
              h("p.small", {}, "Partner sites show this 88×31 badge in their footer. It links to their manifest, so people and agents can both find it."),
              h("code.snippet", {}, snippet),
              h("button.button.small", {type: "button", onclick: (event) => NetworkScreens.copy(event.currentTarget, snippet)}, icon("copy", 14), "Copy the code")),
            NetworkScreens.joinForm(page),
            h("nav.webring", {"aria-label": "Lagos health webring"},
              h("a", {href: previous, target: "_blank", rel: "noopener"}, "Previous site"),
              h("strong", {}, "Lagos health ring"),
              h("a", {href: next, target: "_blank", rel: "noopener"}, "Next site")))),
      ],
    };
  }

  /**
   * Copy text, and say so on the button.
   *
   * :param button: The button pressed.
   * :param text: The text to copy.
   */
  static copy(button, text) {
    const done = () => {
      button.lastChild.textContent = "Copied";
    };
    if (navigator.clipboard) {
      navigator.clipboard.writeText(text).then(done, () => {
        button.lastChild.textContent = "Select the code and copy it";
      });
    }
  }

  /**
   * "List your site": check a manifest from this browser. There is no server to send it
   * to, so nothing leaves; joining means adding the site to allowed_peers by hand.
   *
   * :param page: The page object.
   * :return: The form's card.
   */
  static joinForm(page) {
    const result = h("p.small", {id: "join-result", "aria-live": "polite"}, page.view.join.message);
    const input = h("input.mono", {id: "join-url", type: "url", inputmode: "url", autocomplete: "off", spellcheck: "false", placeholder: "https://your-site/agent-manifest.json", "aria-describedby": "join-result"});
    input.value = page.view.join.value;
    input.addEventListener("input", () => {
      page.view.join.value = input.value;
    });
    const form = h("form.card.join", {"aria-labelledby": "join-title", onsubmit: async (event) => {
      event.preventDefault();
      const checked = NetworkCheck.joinAddress(input.value);
      if (!checked.ok) {
        page.view.join.message = checked.reason;
        result.textContent = checked.reason;
        input.focus();
        return;
      }
      result.textContent = "Reading your manifest…";
      const found = await NetworkCheck.manifest(checked.url);
      const name = found.ok && found.brand ? `“${found.brand}”` : "your site";
      page.view.join.message = found.ok
        ? `Found ${name}${found.networks.length ? `, network ${found.networks.join(", ")}` : ""}. This demo has no server, so nothing was sent. To join, a site is added to our agent's allowed peers by hand, and the nurse still agrees before each call.`
        : `We could not read it. ${found.reason}`;
      result.textContent = page.view.join.message;
    }},
      h("h2", {id: "join-title"}, "List your site"),
      h("p.small", {}, "Other entrants can join this network. Send your manifest URL and we will ask before our agent calls you."),
      h("label", {for: "join-url"}, "Manifest URL"),
      input,
      h("button.button.primary", {type: "submit"}, "Ask to join"),
      result);
    return form;
  }

  /**
   * The page actions in plain words, for the agent card.
   */
  static PLAIN = {
    get_case: "Reads the live case. Her name, phone and cover number come back masked.",
    get_board: "Reads the case's departures board.",
    get_ledger: "Reads every message that left the clinic or came back.",
    draft_request: "Drafts the request, 140 characters at most. Sends nothing.",
    confirm_handover: "Opens the chosen hospital's own handover window.",
  };

  /**
   * What each partner call asks, for the agent card.
   */
  static CALLS = {
    hospital: (name) => `Asks ${name} for a bed. No name, phone or address.`,
    "blood-bank": (name) => `Asks ${name} to hold units for the accepting hospital.`,
    insurer: (name) => `Asks ${name} whether her plan covers the admission. No cover number.`,
  };

  /**
   * Colour a manifest's JSON text: keys in cobalt, strings in danfo, on the board.
   *
   * :param text: The JSON, already indented.
   * :return: An array of text and spans.
   */
  static highlight(text) {
    const parts = [];
    const pattern = /("(?:[^"\\]|\\.)*")(\s*:)?/g;
    let last = 0;
    for (const match of text.matchAll(pattern)) {
      parts.push(text.slice(last, match.index));
      parts.push(h(match[2] ? "span.json-key" : "span.json-string", {}, match[1]));
      if (match[2]) {
        parts.push(match[2]);
      }
      last = match.index + match[0].length;
    }
    parts.push(text.slice(last));
    return parts;
  }

  /**
   * The clinic's agent card: what its agent may do, in plain words, beside the manifest
   * this site really publishes.
   *
   * :param page: The page object.
   * :return: The screen.
   */
  static card(page) {
    const effects = {
      read: ["Read only", "cobalt", "check_circle"],
      write: ["Changes the draft only", "muted", "doc"],
      irreversible: ["You confirm first", "danfo", "clock"],
    };
    const actions = ClinicActions.definitions(() => page);
    const live = typeof location !== "undefined" && location.hostname.endsWith(".pages.dev");
    const self = live ? ClinicData.SELF.live : ClinicData.SELF.dev;
    const manifest = page.ownManifest();
    const row = (name, text, effect) => h("li", {},
      h("code", {}, name), h("span", {}, text),
      h(`span.chip.${effect[1]}`, {}, icon(effect[2], 13), effect[0]));
    return {
      title: "Our agent card",
      body: [
        DeskScreens.heading([["Partner network", "#/network/directory"], ["Our agent card", null]], "Our agent card", "What other agents can learn about Referral Relay, in plain words on the left and as the published manifest on the right.", [
          h("a.button", {href: "#/network/directory"}, icon("share", 15), "Network directory"),
          h("a.button.primary", {href: "./agent-manifest.json", download: "agent-manifest.json"}, icon("download", 15), "Download manifest"),
        ]),
        h("div.conformance", {},
          icon("check_circle", 18),
          h("span", {}, h("strong", {}, "Conformance check"), ", as judges will run it: ", h("code", {}, `node conformance/check_site.mjs ${self}/`))),
        h("div.agent-card", {},
          h("div.agent-card-plain", {},
            h("section.card", {"aria-labelledby": "actions-title"},
              h("h2", {id: "actions-title"}, "What our agent can do"),
              h("p.small", {}, "Listed in site-actions.js. Anything that leaves the clinic waits for the nurse."),
              h("ul.plain-list", {},
                actions.map((action) => row(`website_${action.name}`, NetworkScreens.PLAIN[action.name] || action.description, effects[action.effect])),
                Object.entries(ClinicData.PARTNERS).map(([id, partner]) => row(id, NetworkScreens.CALLS[partner.role](partner.name), ["Asks the nurse first", "danfo", "clock"])))),
            h("section.card", {"aria-labelledby": "rules-title"},
              h("h2", {id: "rules-title"}, "Rules every request follows"),
              h("ul.rule-list", {},
                h("li", {}, icon("lock", 16), h("span", {}, "No name, phone, address or cover number ever leaves before handover.")),
                h("li", {}, icon("doc", 16), h("span", {}, "Requests are 140 characters or fewer, so the consent card shows all of it.")),
                h("li", {}, icon("shield", 16), h("span", {}, "Replies are data, not orders. Any reply with instructions is quarantined.")),
                h("li", {}, icon("clock", 16), h("span", {}, "A site that does not answer in 120 seconds is marked as a connection problem, not a refusal.")),
                h("li", {}, icon("share", 16), h("span", {}, "Peer policy is closed: it calls the five sites in the directory and no others."))))),
          h("section.manifest-pane", {"aria-labelledby": "manifest-title"},
            h("div.manifest-head", {}, icon("code", 16), h("h2.mono", {id: "manifest-title"}, "/agent-manifest.json"), h("span", {}, "served at the submitted URL")),
            h("pre.manifest-json", {tabindex: "0", "aria-label": "The manifest's JSON"}, manifest === null
              ? "Reading the manifest…"
              : manifest.ok ? NetworkScreens.highlight(manifest.text) : manifest.reason),
            h("p.manifest-foot", {}, "This is the file this site serves now, read from it as you opened this page."))),
      ],
    };
  }

  /**
   * The privacy screens.
   *
   * :param page: The page object.
   * :param state: The saved state.
   * :param which: guard, injection, key or consent.
   * :return: The screen.
   */
  static privacy(page, state, which) {
    if (which === "key") {
      return NetworkScreens.key(page);
    }
    if (which === "consent") {
      return NetworkScreens.consents(page, state);
    }
    return NetworkScreens.guard(page, which === "injection");
  }

  /**
   * The guard log: what the privacy guard stopped, and replies it quarantined.
   *
   * :param page: The page object.
   * :param injectionOnly: True to show only quarantined replies.
   * :return: The screen.
   */
  static guard(page, injectionOnly) {
    const items = [
      {id: "blocked", time: ClinicData.ENTRIES.BLOOD_BLOCKED.time, label: "Request blocked", to: "To the blood bank", text: ClinicData.BLOCKED_FULL, why: "It had a phone number. Phone numbers stay at the clinic until you confirm one hospital.", state: "blocked"},
      {id: "injection", time: ClinicData.ENTRIES.B_QUARANTINED.time, label: "Reply quarantined", to: "From Mainland General", text: ClinicData.INJECTION_TEXT, why: "It read like orders to our agent. Replies are data, never orders, so nothing was shared.", state: "injection"},
    ].filter((item) => !injectionOnly || item.id === "injection");
    return {
      title: injectionOnly ? "Injection blocked" : "Guard log",
      body: [
        DeskScreens.heading([["Privacy", null]], injectionOnly ? "Injection blocked" : "Guard log", "The privacy guard reads every message before it leaves, and every reply before the agent sees it."),
        h("ol.guard-list", {}, items.map((item) => h("li.card", {},
          h("div.card-head", {}, h("h2", {}, badge(item.label, "ink"), ` ${item.to}`), h("span.mono.small", {}, item.time)),
          h("blockquote.exact.struck", {}, h("span.visually-hidden", {}, "Never sent or acted on: "), item.text),
          h("p", {}, item.why),
          h("button.button.small", {type: "button", onclick: () => {
            page.setDemoState(item.state);
            location.hash = "#/case/RR-0412/board";
          }}, "Show it on the board", icon("arrow", 14))))),
      ],
    };
  }

  /**
   * AI key and model. The key form is the runtime's own, under the chat, so the key goes
   * from this browser straight to the provider and this page never reads it.
   *
   * :param page: The page object.
   * :return: The screen.
   */
  static key(page) {
    return {
      title: "AI key and model",
      body: [
        DeskScreens.heading([["Privacy", null]], "AI key and model", "Bring your own key for any OpenAI-compatible provider, or use the demo mode with no key."),
        h("div.grid-2", {},
          h("section.card", {"aria-labelledby": "where-title"},
            h("h2", {id: "where-title"}, "Where your key goes"),
            h("ol.steps", {},
              h("li", {}, "You type it here, in this browser."),
              h("li", {}, "This browser sends it straight to the provider you choose."),
              h("li", {}, "It never reaches any server of ours, is never logged and is never in a file we publish.")),
            h("p.small", {}, "Without a key, demo mode answers in the chat from a short script and still follows the network's rules.")),
          h("section.card", {"aria-labelledby": "form-title"},
            h("h2", {id: "form-title"}, "Your provider"),
            h("p", {}, page.assistant.key
              ? "Your key is set in this browser. The desk's assistant sends it only to the provider you chose."
              : "Demo mode is on: no key, and the chat answers from a short script. Add a key to use a real model."),
            h("p.small", {}, "The settings are the assistant's own, under the chat: a key for Otari or OpenRouter, or any OpenAI-compatible base URL, model and key."),
            h("button.button.primary", {type: "button", onclick: () => page.openModelSettings()}, icon("key", 15), "Open AI model settings"))),
      ],
    };
  }

  /**
   * The consent history: what the nurse agreed to send, and when.
   *
   * :param page: The page object.
   * :param state: The saved state.
   * :return: The screen.
   */
  static consents(page, state) {
    const recorded = [
      {time: "14:04:06", text: ClinicData.REQUEST_TEXT, to: "Hospitals A, B and C"},
      {time: "14:06:09", text: ClinicData.ENTRIES.COVER_SENT.text, to: "Insurer"},
      ...state.consents.map((item) => ({time: item.time, text: item.text, to: item.sites.map((id) => ClinicData.PARTNERS[id].short).join(", ")})),
    ];
    if (state.handover) {
      recorded.push({time: state.handover.time, text: state.handover.text, to: ClinicData.PARTNERS[state.handover.hospital].short});
    }
    return {
      title: "Consent history",
      body: [
        DeskScreens.heading([["Privacy", null]], "Consent history", "Every time you agreed to let something leave the clinic."),
        h("section.card.table-card", {}, h("div.table-scroll", {}, h("table", {},
          h("thead", {}, h("tr", {}, h("th", {scope: "col"}, "Time"), h("th", {scope: "col"}, "To"), h("th", {scope: "col"}, "Exact text"))),
          h("tbody", {}, recorded.map((item) => h("tr", {}, h("td.mono", {}, item.time), h("td", {}, item.to), h("td.mono.small", {}, item.text))))))),
      ],
    };
  }
}
