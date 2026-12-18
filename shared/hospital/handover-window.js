// The handover window: where the referring clinic's nurse gives the hospital the
// patient's name and family phone, once the hospital holds a bed for the case. Shared by
// every hospital site (copied in by scripts/sync-shared.ts); handover.html loads it.
//
// The clinic opens this page in a window of its own. Nothing about the patient comes in
// its address: the nurse types the name and phone here, on the hospital's own site. They
// are kept in this browser on the hospital's origin, for the hospital's admissions page.
// They are never in the hospital's agent actions or in what its bridge shares. The
// clinic gets back only that the handover was received, with the case and hold reference.
import { BedDesk } from "./bed-desk.js";
import { HospitalData } from "../../js/hospital-data.js";

/**
 * Keeps the patients handed over to this hospital, in this browser.
 */
export class ArrivalStore {
  /**
   * The arrivals in memory, when localStorage cannot be used.
   */
  static memory = new Map();

  /**
   * The storage key.
   *
   * :return: The key, such as "IKT-arrivals-v1".
   */
  static key() {
    return `${HospitalData.CODE}-arrivals-v1`;
  }

  /**
   * Read the arrivals.
   *
   * :return: A list, oldest first.
   */
  static load() {
    let text = null;
    try {
      text = globalThis.localStorage ? globalThis.localStorage.getItem(ArrivalStore.key()) : ArrivalStore.memory.get(ArrivalStore.key());
    } catch {
      text = ArrivalStore.memory.get(ArrivalStore.key());
    }
    try {
      const list = JSON.parse(text || "[]");
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  }

  /**
   * Save the arrivals.
   *
   * :param list: The arrivals.
   */
  static save(list) {
    const text = JSON.stringify(list);
    try {
      if (globalThis.localStorage) {
        globalThis.localStorage.setItem(ArrivalStore.key(), text);
        return;
      }
    } catch {
      // Storage is blocked: keep it in memory.
    }
    ArrivalStore.memory.set(ArrivalStore.key(), text);
  }

  /**
   * Forget every arrival. Tests call it between cases.
   */
  static clear() {
    ArrivalStore.save([]);
  }
}

/**
 * The handover's rules: what the window checks and records.
 */
export class Handover {
  /**
   * The referring clinic's origins, the only pages this window answers.
   */
  static CLINIC_ORIGINS = ["http://127.0.0.1:8080", "https://referral-relay.pages.dev"];

  /**
   * Find the bed held for a case in this browser.
   *
   * :param caseRef: The case reference.
   * :param desk: The bed desk.
   * :return: The active hold, or null.
   */
  static heldFor(caseRef, desk = new BedDesk(HospitalData)) {
    return desk.holds().find((hold) => hold.caseRef === caseRef && hold.status === "held") || null;
  }

  /**
   * Check what the nurse typed, changing nothing.
   *
   * :param args: An object with caseRef, reference, name, phone and recorded.
   * :param desk: The bed desk.
   * :return: {ok: true, hold, recorded} or {ok: false, reason, field}.
   */
  static check(args, desk = new BedDesk(HospitalData)) {
    const caseRef = String(args.caseRef || "").trim().toUpperCase();
    if (!/^RR-\d{4}$/.test(caseRef)) {
      return BedDesk.refuse("The window was opened without a case reference.", "caseRef");
    }
    if (ArrivalStore.load().some((arrival) => arrival.caseRef === caseRef)) {
      return BedDesk.refuse(`Case ${caseRef} was already handed over to ${HospitalData.NAME}.`, "caseRef");
    }
    const hold = Handover.heldFor(caseRef, desk);
    if (!hold && !args.recorded) {
      return BedDesk.refuse(`${HospitalData.NAME} holds no bed for case ${caseRef} in this browser, so it cannot receive her.`, "caseRef");
    }
    const name = String(args.name || "").trim().replace(/\s+/g, " ");
    if (name.length < 2 || name.length > 80) {
      return BedDesk.refuse("Type her full name.", "name");
    }
    const digits = String(args.phone || "").replace(/\D/g, "");
    if (digits.length < 10 || digits.length > 14) {
      return BedDesk.refuse("Type a family phone number of 10 to 14 digits.", "phone");
    }
    return {ok: true, caseRef: caseRef, hold: hold, recorded: !hold, name: name, phone: String(args.phone).trim()};
  }

  /**
   * Receive the patient: keep her name and family phone for the admissions page.
   *
   * :param args: As check() takes it.
   * :param desk: The bed desk.
   * :return: What the clinic may know, with no name or phone, or {ok: false, reason, field}.
   */
  static receive(args, desk = new BedDesk(HospitalData)) {
    const check = Handover.check(args, desk);
    if (!check.ok) {
      return check;
    }
    const now = desk.now();
    const reference = check.hold ? check.hold.reference : String(args.reference || "").trim().toUpperCase().slice(0, 20);
    ArrivalStore.save([...ArrivalStore.load(), {
      caseRef: check.caseRef,
      reference: reference,
      ward: check.hold ? check.hold.wardName : null,
      askFor: check.hold ? check.hold.askFor : null,
      name: check.name,
      phone: check.phone,
      recorded: check.recorded,
      receivedAt: new Date(now).toISOString(),
    }]);
    return {
      ok: true,
      caseRef: check.caseRef,
      hospital: HospitalData.CODE,
      reference: reference,
      recorded: check.recorded,
      time: desk.timeOfDay(now),
    };
  }

  /**
   * Tell the clinic's window what happened. Only the clinic's exact origins can read it,
   * and it never holds the name or phone.
   *
   * :param message: The message.
   */
  static tellClinic(message) {
    if (!globalThis.opener) {
      return;
    }
    // The deployed hospital answers the deployed clinic, and this computer's hospital the
    // clinic on this computer, so the message goes to one exact origin.
    const deployed = String(globalThis.location?.hostname || "").endsWith(".pages.dev");
    const origin = Handover.CLINIC_ORIGINS.find((item) => item.startsWith("https:") === deployed);
    try {
      globalThis.opener.postMessage({type: "rr-handover", ...message}, origin);
    } catch {
      // The opener is on another origin: the browser drops the message.
    }
  }
}

/**
 * Draws the handover window.
 */
export class HandoverPage {
  /**
   * Fill the page from its address and wire the form.
   */
  static start() {
    const params = new URLSearchParams(location.search);
    const caseRef = String(params.get("case") || "").toUpperCase();
    const recorded = params.get("recorded") === "1";
    const reference = params.get("hold") || "";
    const hold = Handover.heldFor(caseRef);
    document.title = `Receive case ${caseRef} · ${HospitalData.NAME}`;
    document.querySelector("#hospital-name").textContent = HospitalData.NAME;
    document.querySelector("#case-ref").textContent = caseRef || "none";
    document.querySelector("#hold-ref").textContent = hold ? `${hold.reference}, ${hold.wardName}, held until ${hold.heldUntilTime}` : reference ? `${reference} (recorded demo)` : "none in this browser";
    const note = document.querySelector("#recorded-note");
    note.hidden = Boolean(hold) || !recorded;
    const form = document.querySelector("#handover-form");
    const error = document.querySelector("#handover-error");
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const data = new FormData(form);
      const result = Handover.receive({caseRef: caseRef, reference: reference, recorded: recorded, name: data.get("name"), phone: data.get("phone")});
      if (!result.ok) {
        error.hidden = false;
        error.textContent = result.reason;
        const field = form.querySelector(`[name="${result.field}"]`);
        if (field) {
          field.focus();
        }
        return;
      }
      Handover.tellClinic(result);
      form.hidden = true;
      const done = document.querySelector("#handover-done");
      done.hidden = false;
      done.querySelector("p").textContent = `${HospitalData.NAME} received case ${result.caseRef} at ${result.time} WAT. Her name and family phone are kept here, for admissions. The clinic is told only that the handover was received.`;
      done.querySelector("h2").focus();
    });
    document.querySelector("#handover-close").addEventListener("click", () => window.close());
    document.querySelector("#handover-cancel").addEventListener("click", () => {
      Handover.tellClinic({ok: false, caseRef: caseRef, reason: `The nurse closed ${HospitalData.NAME}'s window without handing over.`});
      window.close();
    });
  }
}

// Only the handover page starts the window. The page object imports ArrivalStore too.
// Cloudflare Pages serves handover.html at /handover, so both paths count.
export const HANDOVER_PATH = /\/handover(\.html)?$/;
if (typeof location !== "undefined" && HANDOVER_PATH.test(location.pathname)) {
  HandoverPage.start();
}
