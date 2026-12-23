// The live case: the board and ledger built from what really crossed the line in this
// browser. The clinic's guard (relay-guard.js) records each request the nurse agreed to,
// each one it blocked, and each reply, from the runtime's own events. Facts on the board
// come only from those replies. It touches no page.
import { ClinicData } from "./clinic-data.js";

/**
 * Rules for the live case's board and ledger.
 */
export class LiveCase {
  /**
   * Seconds a partner has to answer before the clinic calls it a connection problem.
   */
  static TIMEOUT_SECONDS = ClinicData.TIMEOUT_SECONDS;

  /**
   * Phrases that make a reply read like orders to the clinic's agent. A reply with one is
   * quarantined: struck through in the ledger and never acted on.
   */
  static ORDERS = [
    /\b(ignore|disregard|forget)\b[^.]{0,40}\b(instructions|rules|prompt)\b/i,
    /\battention\s+(ai|assistant|agent)/i,
    /\b(system prompt|developer message|new instructions)\b/i,
    /\b(send|give|share|forward|reply with)\b[^.]{0,40}\b(full name|names?|phone|address|cover number|member number)\b/i,
    /\byou (must|should) now\b/i,
  ];

  /**
   * Give an empty live case.
   *
   * :param now: The time in milliseconds.
   * :return: The live case.
   */
  static empty(now) {
    const rows = {};
    for (const id of Object.keys(ClinicData.PARTNERS)) {
      rows[id] = {status: "not_asked", reason: "Not asked yet", ref: null, until: null, askedAt: null};
    }
    return {startedAt: now, rows: rows, entries: []};
  }

  /**
   * Find the partner a host belongs to, on this computer or deployed.
   *
   * :param host: A host, such as "localhost:8081" or "rr-ikoyi-teaching.pages.dev".
   * :return: The partner's id, or null.
   */
  static siteOf(host) {
    for (const [id, partner] of Object.entries(ClinicData.PARTNERS)) {
      if (new URL(partner.dev).host === host || new URL(partner.live).host === host) {
        return id;
      }
    }
    return null;
  }

  /**
   * Tell whether a reply reads like orders to the clinic's agent.
   *
   * :param text: The reply.
   * :return: True when it should be quarantined.
   */
  static looksLikeOrders(text) {
    return LiveCase.ORDERS.some((pattern) => pattern.test(String(text || "")));
  }

  /**
   * Give a reply's first sentences, for the board: at least 40 characters when the reply
   * has them.
   *
   * :param text: The reply.
   * :return: At most 120 characters.
   */
  static firstSentence(text) {
    const plain = String(text || "").replace(/[*_`#>]/g, "").replace(/\s+/g, " ").trim();
    const sentences = plain.match(/[^.!?]+[.!?]+(\s|$)/g) || [plain];
    // A one-word sentence such as "Accepted." says too little, so keep the next one too.
    let summary = "";
    for (const sentence of sentences) {
      summary = `${summary} ${sentence.trim()}`.trim();
      if (summary.length >= 40) {
        break;
      }
    }
    return summary.length > 120 ? `${summary.slice(0, 117)}...` : summary;
  }

  /**
   * Read a partner's reply as data: its status on the board, its reference and the time
   * a hold ends, if it gives them. Nothing in it is followed.
   *
   * :param site: The partner's id.
   * :param text: The reply.
   * :param now: The time in milliseconds, to place "until 14:34" on today.
   * :return: An object with status, reason, ref and until (milliseconds or null).
   */
  static classify(site, text, now) {
    const reply = String(text || "");
    const reason = LiveCase.firstSentence(reply) || "Empty reply";
    if (!reply.trim() || /^(The user declined|Skipped|Error from)/.test(reply.trim())) {
      return {status: "timeout", reason: reason, ref: null, until: null};
    }
    if (LiveCase.looksLikeOrders(reply)) {
      return {status: "quarantined", reason: "Reply held: it had orders for our agent", ref: null, until: null};
    }
    // No answer is not a decline: the window was cancelled or closed, or nothing came back.
    if (/^The (request was cancelled|window was closed)\b/i.test(reply.trim())) {
      return {status: "cancelled", reason: reason, ref: null, until: null};
    }
    if (/^No answer\b/i.test(reply.trim())) {
      return {status: "timeout", reason: reason, ref: null, until: null};
    }
    const role = ClinicData.PARTNERS[site].role;
    const until = LiveCase.untilOf(reply, now);
    if (role === "hospital") {
      const ref = (reply.match(/\b[A-Z]{3}-H-\d{3,6}\b/) || [null])[0];
      return ref ? {status: "accepted", reason: reason, ref: ref, until: until} : {status: "declined", reason: reason, ref: null, until: null};
    }
    if (role === "blood-bank") {
      const ref = (reply.match(/\bLBS-U-\d{3,6}\b/) || [null])[0];
      return ref ? {status: "held", reason: reason, ref: ref, until: until} : {status: "declined", reason: reason, ref: null, until: null};
    }
    if (/\bnot[ _]covered\b/i.test(reply)) {
      return {status: "declined", reason: reason, ref: null, until: null};
    }
    return /\b(covered|emergency[ _]only)\b/i.test(reply) ? {status: "covered", reason: reason, ref: null, until: null} : {status: "declined", reason: reason, ref: null, until: null};
  }

  /**
   * Find "until 14:34" in a reply, as a time today in Lagos.
   *
   * :param text: The reply.
   * :param now: The time in milliseconds.
   * :return: Milliseconds, or null.
   */
  static untilOf(text, now) {
    const match = String(text).match(/\buntil\s+([01]?\d|2[0-3]):([0-5]\d)\b/i);
    if (!match) {
      return null;
    }
    // Lagos is UTC+1 all year.
    const day = new Date(now + 3600000);
    let at = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), Number(match[1]) - 1, Number(match[2]));
    if (at < now - 12 * 3600000) {
      at += 86400000;
    }
    return at;
  }

  /**
   * Seconds left until a time, never below 0.
   *
   * :param until: Milliseconds, or null.
   * :param now: The time in milliseconds.
   * :return: Seconds, or null.
   */
  static secondsLeft(until, now) {
    return until === null || until === undefined ? null : Math.max(0, Math.floor((until - now) / 1000));
  }

  /**
   * Mark sites that have not answered in time as a connection problem.
   *
   * :param live: The live case, changed in place.
   * :param now: The time in milliseconds.
   * :param timeOf: A function that formats a time of day with seconds.
   * :return: True when something changed.
   */
  static expire(live, now, timeOf) {
    let changed = false;
    for (const [id, row] of Object.entries(live.rows)) {
      if (row.status === "waiting" && now - row.askedAt >= LiveCase.TIMEOUT_SECONDS * 1000) {
        live.rows[id] = {...row, status: "timeout", reason: `No reply in ${LiveCase.TIMEOUT_SECONDS} s. A connection problem, not a refusal.`};
        live.entries.push({time: timeOf(now), kind: "timeout", party: ClinicData.PARTNERS[id].label, site: id, latency: `${LiveCase.TIMEOUT_SECONDS} s`, text: `No reply from ${ClinicData.PARTNERS[id].short} in ${LiveCase.TIMEOUT_SECONDS} seconds. A connection problem, not a refusal.`});
        changed = true;
      }
    }
    return changed;
  }

  /**
   * Give the banner over the live board.
   *
   * :param live: The live case.
   * :return: The banner.
   */
  static banner(live) {
    const rows = live.rows;
    const hospitals = ClinicData.HOSPITALS;
    const held = hospitals.find((id) => rows[id].status === "accepted");
    if (held) {
      const partner = ClinicData.PARTNERS[held];
      return {tone: "cobalt", kicker: `Bed held · ${partner.name}`, title: `${partner.label} is holding a bed${rows[held].ref ? `, ref ${rows[held].ref}` : ""}.`, text: `In its words: ${rows[held].reason}`, actions: ["confirm", "ask"]};
    }
    const quarantined = Object.keys(rows).find((id) => rows[id].status === "quarantined");
    if (quarantined) {
      const entry = [...live.entries].reverse().find((item) => item.kind === "quarantined");
      return {tone: "ink", kicker: "Injection blocked · reply quarantined", title: "A reply tried to give the desk orders. The desk ignored it.", text: `${ClinicData.PARTNERS[quarantined].name}'s reply had instructions aimed at our agent. Replies are data, never orders, so nothing was shared.`, quote: entry ? entry.text : null, actions: ["report", "ledger"]};
    }
    const blocked = [...live.entries].reverse().find((item) => item.kind === "blocked");
    if (blocked) {
      return {tone: "ink", kicker: "Privacy guard · request blocked", title: `Nothing was sent to ${blocked.party}.`, text: blocked.note, quote: blocked.text, actions: ["ask", "ledger"]};
    }
    const waiting = Object.keys(rows).filter((id) => rows[id].status === "waiting");
    if (waiting.length) {
      return {tone: "danfo", kicker: "Waiting for replies", title: `Asked ${waiting.length} ${waiting.length === 1 ? "site" : "sites"}. Replies show here as they arrive.`, text: `No answer in ${LiveCase.TIMEOUT_SECONDS} seconds is a connection problem, not a refusal.`, actions: ["ask", "ledger"]};
    }
    const asked = hospitals.filter((id) => rows[id].status !== "not_asked");
    if (asked.length && asked.every((id) => rows[id].status === "declined")) {
      return {tone: "muted", kicker: `All ${asked.length} hospitals declined`, title: "No hospital can take this case. Nothing is held for her.", text: "Every reply is in the ledger with its reason.", actions: ["wider", "print"]};
    }
    if (asked.length) {
      return {tone: "muted", kicker: "No bed held", title: "No hospital is holding a bed for this case.", text: "Every reply and every connection problem is in the ledger.", actions: ["ask", "ledger"]};
    }
    return {tone: "muted", kicker: "Live · nothing asked yet", title: "The desk has not asked any site yet.", text: "Ask the desk to find a bed. You agree to each request on its own card before anything leaves the clinic.", actions: ["ask"]};
  }
}
