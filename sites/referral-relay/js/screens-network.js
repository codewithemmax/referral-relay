// The partner network and privacy screens: the judge view, the network directory, the
// clinic's agent card, the guard log, the AI key settings and the consent history.
import { ClinicActions } from "./clinic-actions.js";
import { ClinicData } from "./clinic-data.js";
import { DeskScreens } from "./screens-desk.js";
import { h, icon } from "./ui.js";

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
   * The network directory: the partner sites and their agents.
   *
   * :param page: The page object.
   * :param focus: A partner id to mark, or null.
   * :return: The screen.
   */
  static directory(page, focus) {
    const cards = Object.entries(ClinicData.PARTNERS).map(([id, partner]) => {
      const url = NetworkScreens.url(id);
      return h("article.card.partner" + (id === focus ? ".focus" : ""), {id: `partner-${id}`, "aria-labelledby": `name-${id}`},
        h("div.partner-head", {},
          h("span.partner-badge", {style: `background:${partner.badge}`, "aria-hidden": "true"}, partner.code),
          h("div", {}, h("h2", {id: `name-${id}`}, partner.name), h("p.small", {}, partner.kind))),
        h("p", {}, partner.blurb),
        h("dl.mini", {},
          h("div", {}, h("dt", {}, "Travel"), h("dd", {}, partner.travel ? `${partner.travel} min` : "online")),
          h("div", {}, h("dt", {}, "Now"), h("dd" + (partner.slow ? ".danfo-text" : ""), {}, partner.speed)),
          h("div", {}, h("dt", {}, "Address"), h("dd.mono", {}, url.replace(/^https?:\/\//, "")))),
        h("div.partner-links", {},
          h("a.button.small", {href: url, target: "_blank", rel: "noopener"}, "Open site"),
          h("a.button.small", {href: `${url}/agent-manifest.json`, target: "_blank", rel: "noopener"}, "Agent manifest")));
    });
    return {
      title: focus ? ClinicData.PARTNERS[focus].name : "Network directory",
      body: [
        DeskScreens.heading([["Partner network", null]], "Network directory", "Five partner sites, each with its own agent. The clinic's agent may call these and no others."),
        h("div.partner-grid", {}, cards, h("article.card.partner.ours", {"aria-labelledby": "name-ours"},
          h("div.partner-head", {}, h("span.partner-badge.ours", {"aria-hidden": "true"}, "RR"), h("div", {}, h("h2", {id: "name-ours"}, "Referral Relay"), h("p.small", {}, "This clinic desk"))),
          h("p", {}, "Asks hospitals for a bed, then the blood bank and insurer. Keeps the patient's identity until one hospital is confirmed."),
          h("a.button.small", {href: "#/network/card"}, "Our agent card"))),
      ],
    };
  }

  /**
   * The clinic's agent card: what its agent may do and whom it may call.
   *
   * :param page: The page object.
   * :return: The screen.
   */
  static card(page) {
    const effects = {read: ["Read", "No dialog"], write: ["Write", "Only when you ask"], irreversible: ["Irreversible", "You confirm first"]};
    const actions = ClinicActions.definitions(() => page);
    const live = typeof location !== "undefined" && location.hostname.endsWith(".pages.dev");
    return {
      title: "Our agent card",
      body: [
        DeskScreens.heading([["Partner network", "#/network/directory"], ["Our agent card", null]], "Our agent card", "What the clinic's agent can do on this page, and the only sites it may call."),
        h("div.grid-2.agent-card", {},
          h("section.card", {"aria-labelledby": "actions-title"},
            h("h2", {id: "actions-title"}, "Page actions"),
            h("ul.action-list", {}, actions.map((action) => h("li", {},
              h("div", {}, h("code", {}, `website_${action.name}`), h(`span.chip.${action.effect === "irreversible" ? "danfo" : action.effect === "write" ? "cobalt" : "muted"}`, {}, effects[action.effect][0])),
              h("p.small", {}, action.description),
              h("p.caps-label", {}, effects[action.effect][1]))))),
          h("section.card", {"aria-labelledby": "peers-title"},
            h("h2", {id: "peers-title"}, "Partner sites it may call"),
            h("p.small", {}, "Peer policy: closed. Any site not on this list is refused."),
            h("ul.peer-list", {}, Object.entries(ClinicData.PARTNERS).map(([id, partner]) => h("li", {}, h("strong", {}, partner.name), h("span.mono.small", {}, live ? partner.live : partner.dev)))),
            h("h2", {}, "What never leaves"),
            h("p", {}, "Name, phone, address and cover number. Requests are 140 characters or fewer, built from known words only. Her name and family phone go to one hospital, only when you confirm the handover."))),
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
          h("div.card-head", {}, h("h2", {}, h("span.chip.dashed", {}, icon("shield", 13), item.label), ` ${item.to}`), h("span.mono.small", {}, item.time)),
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
