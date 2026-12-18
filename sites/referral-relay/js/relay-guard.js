// The clinic's guard on the line to partner sites. Before the runtime's consent card
// shows, it reads the request the agent wrote: one with a name, phone number, address,
// email or cover number, or over 140 characters, never leaves, and the agent is told
// the visitor declined. Every reply is read as data from the runtime's own trace, and
// one that reads like orders is quarantined in the ledger. It touches no page.
import { ClinicData } from "./clinic-data.js";
import { PrivacyGuard, RequestText } from "./request-text.js";

/**
 * Guards what crosses the line between the clinic and its partners.
 */
export class RelayGuard {
  /**
   * Check a request before anyone sees its card.
   *
   * :param text: The request the agent wrote.
   * :return: {ok: true} or {ok: false, found}, where found names what stays at the clinic.
   */
  static screen(text) {
    const found = PrivacyGuard.scan(String(text || ""), ClinicData.CASE.kept);
    if (String(text || "").length > RequestText.MAX) {
      found.push(`request over ${RequestText.MAX} characters`);
    }
    return found.length ? {ok: false, found: found} : {ok: true};
  }

  /**
   * Answer the runtime's consent hook for one call: the guard first, then the card.
   * "Always allow" is kept to this call, so the guard and a card run on every request.
   *
   * :param info: The runtime's consent info: kind, peerLabel, peerOrigin, requestText.
   * :param card: A function that shows the runtime's card and gives its answer.
   * :param desk: The clinic desk, which records what the guard stopped.
   * :return: "allow" or "decline".
   */
  static async consent(info, card, desk) {
    if (info.kind === "network") {
      const check = RelayGuard.screen(info.requestText);
      if (!check.ok) {
        desk.liveBlocked(info.peerOrigin, info.requestText, "guard", check.found);
        return "decline";
      }
    }
    const answer = await card(info);
    if (answer === "decline" && info.kind === "network") {
      desk.liveBlocked(info.peerOrigin, info.requestText, "nurse");
    }
    return answer === "always" ? "allow" : answer;
  }

  /**
   * Follow the runtime's trace: each call to a partner that starts, ends or fails goes
   * into the live case, with its trace span and the tokens its model calls used. The
   * trace only reports; nothing here changes what the agent reads.
   *
   * :param trace: The runtime's TraceBus.
   * :param desk: The clinic desk.
   * :param changed: Called after the live case changes.
   * :param cost: A TraceCost that adds up the model calls.
   */
  static watch(trace, desk, changed, cost) {
    trace.addEventListener("event", (event) => {
      const detail = event.detail || {};
      cost.observe(detail);
      if (detail.kind !== "remote_call") {
        return;
      }
      let site = null;
      if (detail.phase === "start") {
        site = desk.liveSent(detail.peerOrigin, String(detail.requestPayload?.user_message?.text || ""), detail.id);
      } else if (detail.phase === "end" && detail.status === "error") {
        site = desk.liveFailed(detail.peerOrigin, detail.error);
      } else if (detail.phase === "end") {
        const seconds = Number.isFinite(detail.durationMs) ? detail.durationMs / 1000 : null;
        site = desk.liveReply(detail.peerOrigin, detail.responsePreview || "", seconds, {trace: detail.id, tokens: cost.tokensUnder(detail.id), mock: cost.mock});
      }
      if (site) {
        changed();
      }
    });
  }
}
