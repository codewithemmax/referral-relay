// A hospital's bed rules: what is free, holding a bed for a referral, and releasing it.
// Shared by every hospital site (copied in by scripts/sync-shared.ts). Each site gives its
// own data, js/hospital-data.js. The page, its actions, the shared read and the partner
// window all use this one class. It touches no page, so the bridge frame and the partner
// window can load it.

/**
 * Keeps the holds this browser knows about. In a browser they live in localStorage on
 * this site's origin, so the page and the partner window share them. Under Node, and
 * where storage is blocked, they live in memory for the life of the process.
 */
export class HoldStore {
  /**
   * The holds kept in memory, by storage key, when localStorage cannot be used.
   */
  static memory = new Map();

  /**
   * Create a store for one hospital.
   *
   * :param key: The storage key, such as "IKT-holds-v1".
   * :param first: The number of the first hold reference.
   */
  constructor(key, first = 4821) {
    this.key = key;
    this.first = first;
  }

  /**
   * Give localStorage when this browser lets the site use it.
   *
   * :return: The storage, or null.
   */
  static storage() {
    try {
      const storage = globalThis.localStorage;
      if (storage && typeof storage.getItem === "function") {
        return storage;
      }
    } catch {
      // A browser that blocks storage throws on access.
    }
    return null;
  }

  /**
   * Read the saved holds and the next reference number.
   *
   * :return: An object with holds (a list) and next (a number).
   */
  load() {
    const storage = HoldStore.storage();
    let text = null;
    if (storage) {
      try {
        text = storage.getItem(this.key);
      } catch {
        text = null;
      }
    } else {
      text = HoldStore.memory.get(this.key) || null;
    }
    if (!text) {
      return {holds: [], next: this.first};
    }
    try {
      const saved = JSON.parse(text);
      return {
        holds: Array.isArray(saved.holds) ? saved.holds : [],
        next: Number.isInteger(saved.next) ? saved.next : this.first,
      };
    } catch {
      return {holds: [], next: this.first};
    }
  }

  /**
   * Save the holds and the next reference number.
   *
   * :param data: An object with holds and next.
   */
  save(data) {
    const text = JSON.stringify(data);
    const storage = HoldStore.storage();
    if (storage) {
      storage.setItem(this.key, text);
    } else {
      HoldStore.memory.set(this.key, text);
    }
  }

  /**
   * Forget every hold. Tests call it between cases.
   */
  clear() {
    this.save({holds: [], next: this.first});
  }
}

/**
 * The hospital's bed rules.
 */
export class BedDesk {
  /**
   * The clock, in milliseconds. Tests replace it to pin the time.
   */
  static clock = Date.now;

  /**
   * The blood groups a referral may name.
   */
  static BLOOD_GROUPS = ["O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-"];

  /**
   * Create a desk on this browser's saved holds.
   *
   * :param data: The hospital's data class, from its js/hospital-data.js.
   */
  constructor(data) {
    this.data = data;
    this.store = new HoldStore(`${data.CODE}-holds-v1`, data.FIRST_REFERENCE);
  }

  /**
   * Give the units of blood on hand for each group.
   *
   * :return: A copy of the hospital's stock, by group.
   */
  bloodOnHand() {
    return {...this.data.BLOOD_ON_HAND};
  }

  /**
   * Give the time now, in milliseconds.
   *
   * :return: The time.
   */
  now() {
    return BedDesk.clock();
  }

  /**
   * Format a time of day in the hospital's time zone, such as "15:02".
   *
   * :param ms: The time in milliseconds.
   * :return: The time of day.
   */
  timeOfDay(ms) {
    return new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone: this.data.TIME_ZONE,
    }).format(new Date(ms));
  }

  /**
   * Give today's date in the hospital's time zone, as the actions take it and with its
   * weekday.
   *
   * :param ms: The time in milliseconds.
   * :return: An object with iso, such as "2026-12-18", and text, such as "Fri, 18 Dec 2026".
   */
  dateOf(ms) {
    const date = new Date(ms);
    const parts = {};
    const format = new Intl.DateTimeFormat("en-GB", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      timeZone: this.data.TIME_ZONE,
    });
    for (const part of format.formatToParts(date)) {
      parts[part.type] = part.value;
    }
    const text = new Intl.DateTimeFormat("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: this.data.TIME_ZONE,
    }).format(date);
    return {
      iso: `${parts.year}-${parts.month}-${parts.day}`,
      text: text.replace(/^(\w+) /, "$1, "),
    };
  }

  /**
   * Give a hold's status at a time.
   *
   * :param hold: The saved hold.
   * :param ms: The time in milliseconds.
   * :return: "held", "released" or "expired".
   */
  static statusOf(hold, ms) {
    if (hold.releasedAt) {
      return "released";
    }
    return Date.parse(hold.heldUntil) > ms ? "held" : "expired";
  }

  /**
   * List the saved holds with their status now, newest first.
   *
   * :return: Copies of the holds, each with status and the times of day.
   */
  holds() {
    const now = this.now();
    const list = [];
    for (const hold of this.store.load().holds) {
      list.push({
        ...hold,
        status: BedDesk.statusOf(hold, now),
        heldUntilTime: `${this.timeOfDay(Date.parse(hold.heldUntil))} WAT`,
      });
    }
    return list.reverse();
  }

  /**
   * Count the beds held now in one ward.
   *
   * :param wardId: The ward id.
   * :return: The number of active holds.
   */
  heldIn(wardId) {
    let count = 0;
    for (const hold of this.holds()) {
      if (hold.ward === wardId && hold.status === "held") {
        count += 1;
      }
    }
    return count;
  }

  /**
   * Give each ward's beds now: free after holds, held for referrals, and all beds.
   *
   * :return: A list of wards as plain data.
   */
  availability() {
    const wards = [];
    for (const ward of this.data.WARDS) {
      const held = this.heldIn(ward.id);
      wards.push({
        id: ward.id,
        name: ward.name,
        freeBeds: Math.max(0, ward.free - held),
        heldForReferrals: held,
        totalBeds: ward.total,
        takes: ward.conditions.map(this.conditionName.bind(this)),
        conditionIds: [...ward.conditions],
        minGestationWeeks: ward.minGestationWeeks ?? null,
        note: ward.note,
      });
    }
    return wards;
  }

  /**
   * Give a condition's name.
   *
   * :param id: The condition id.
   * :return: The name the page shows.
   */
  conditionName(id) {
    return this.data.CONDITIONS[id] || id;
  }

  /**
   * Check a referral's request for a bed, changing nothing.
   *
   * :param request: The ward, condition, ageBand, arrivalMinutes, caseRef, for an
   *   obstetric ward gestationWeeks, and optionally the bloodGroup the patient may need.
   * :return: {ok: true, ward} or {ok: false, reason, field}.
   */
  checkHold(request) {
    const caseRef = String(request.caseRef || "").trim();
    if (!/^RR-\d{4}$/.test(caseRef)) {
      return BedDesk.refuse("Give the clinic's case reference as RR- and four digits, such as RR-0412.", "caseRef");
    }
    const ward = this.data.ward(request.ward);
    if (!ward) {
      return BedDesk.refuse(`This hospital has no ward called ${request.ward}.`, "ward");
    }
    if (!(request.condition in this.data.CONDITIONS)) {
      return BedDesk.refuse(`This hospital does not know the condition ${request.condition}.`, "condition");
    }
    if (!(request.ageBand in this.data.AGE_BANDS)) {
      return BedDesk.refuse(`This hospital does not know the age band ${request.ageBand}.`, "ageBand");
    }
    if (!ward.conditions.includes(request.condition)) {
      return BedDesk.refuse(`${ward.name} does not take ${this.conditionName(request.condition).toLowerCase()}. It takes ${ward.conditions.map(this.conditionName.bind(this)).join(", ").toLowerCase()}.`, "condition");
    }
    if (ward.minGestationWeeks) {
      if (!Number.isInteger(request.gestationWeeks)) {
        return BedDesk.refuse(`Give the weeks of pregnancy for ${ward.name}.`, "gestationWeeks");
      }
      if (request.gestationWeeks < ward.minGestationWeeks) {
        return BedDesk.refuse(`${ward.name} takes pregnancies from ${ward.minGestationWeeks} weeks.`, "gestationWeeks");
      }
    }
    if (!Number.isInteger(request.arrivalMinutes) || request.arrivalMinutes < 1) {
      return BedDesk.refuse("Give the minutes until the patient arrives.", "arrivalMinutes");
    }
    if (request.arrivalMinutes > this.data.MAX_ARRIVAL_MINUTES) {
      return BedDesk.refuse(`We hold a bed only for a patient arriving within ${this.data.MAX_ARRIVAL_MINUTES} minutes.`, "arrivalMinutes");
    }
    if (request.bloodGroup !== undefined) {
      if (!BedDesk.BLOOD_GROUPS.includes(request.bloodGroup)) {
        return BedDesk.refuse(`This hospital does not know the blood group ${request.bloodGroup}.`, "bloodGroup");
      }
      if (!this.data.BLOOD_ON_HAND[request.bloodGroup]) {
        return BedDesk.refuse(`${this.data.NAME} has no ${request.bloodGroup} blood on hand, so it cannot take a patient who may need it.`, "bloodGroup");
      }
    }
    for (const hold of this.holds()) {
      if (hold.caseRef === caseRef && hold.status === "held") {
        return BedDesk.refuse(`Case ${caseRef} already holds bed ${hold.reference} here until ${hold.heldUntilTime}.`, "caseRef");
      }
    }
    if (ward.free - this.heldIn(ward.id) <= 0) {
      return BedDesk.refuse(`No bed is free in ${ward.name} right now.`, "ward");
    }
    return {ok: true, ward: ward};
  }

  /**
   * Hold a bed for a referral, after the bed manager accepts it.
   *
   * :param request: The request, as checkHold() takes it.
   * :return: The hold, or {ok: false, reason, field} when the check refuses it.
   */
  placeHold(request) {
    const check = this.checkHold(request);
    if (!check.ok) {
      return check;
    }
    const now = this.now();
    const saved = this.store.load();
    const hold = {
      reference: `${this.data.CODE}-H-${saved.next}`,
      ward: check.ward.id,
      wardName: check.ward.name,
      caseRef: String(request.caseRef).trim(),
      condition: request.condition,
      conditionName: this.conditionName(request.condition),
      ageBand: request.ageBand,
      gestationWeeks: check.ward.minGestationWeeks ? request.gestationWeeks : null,
      bloodGroup: request.bloodGroup ?? null,
      arrivalMinutes: request.arrivalMinutes,
      askFor: check.ward.askFor,
      heldAt: new Date(now).toISOString(),
      heldUntil: new Date(now + this.data.HOLD_MINUTES * 60000).toISOString(),
      releasedAt: null,
    };
    saved.holds.push(hold);
    saved.next += 1;
    this.store.save(saved);
    return {
      ok: true,
      ...hold,
      status: "held",
      heldUntilTime: `${this.timeOfDay(now + this.data.HOLD_MINUTES * 60000)} WAT`,
      holdMinutes: this.data.HOLD_MINUTES,
    };
  }

  /**
   * Check that a hold can be released, changing nothing.
   *
   * :param args: An object with reference.
   * :return: {ok: true, hold} or {ok: false, reason, field}.
   */
  checkRelease(args) {
    const reference = String(args.reference || "").trim().toUpperCase();
    const hold = this.holds().find(BedDesk.hasReference.bind(null, reference));
    if (!hold) {
      return BedDesk.refuse(`This browser has no hold ${reference || "with that reference"} at ${this.data.NAME}.`, "reference");
    }
    if (hold.status === "released") {
      return BedDesk.refuse(`Hold ${reference} was already released at ${this.timeOfDay(Date.parse(hold.releasedAt))} WAT.`, "reference");
    }
    if (hold.status === "expired") {
      return BedDesk.refuse(`Hold ${reference} ran out at ${hold.heldUntilTime}. The bed is already free.`, "reference");
    }
    return {ok: true, hold: hold};
  }

  /**
   * Release a held bed, so the ward counts it as free again.
   *
   * :param args: An object with reference.
   * :return: The released hold, or {ok: false, reason, field}.
   */
  releaseHold(args) {
    const check = this.checkRelease(args);
    if (!check.ok) {
      return check;
    }
    const saved = this.store.load();
    const now = this.now();
    for (const hold of saved.holds) {
      if (hold.reference === check.hold.reference) {
        hold.releasedAt = new Date(now).toISOString();
      }
    }
    this.store.save(saved);
    return {
      ok: true,
      reference: check.hold.reference,
      ward: check.hold.ward,
      wardName: check.hold.wardName,
      caseRef: check.hold.caseRef,
      status: "released",
      releasedAt: new Date(now).toISOString(),
      releasedAtTime: `${this.timeOfDay(now)} WAT`,
    };
  }

  /**
   * Tell whether a hold has this reference.
   *
   * :param reference: The reference to look for.
   * :param hold: The hold.
   * :return: True when they match.
   */
  static hasReference(reference, hold) {
    return hold.reference === reference;
  }

  /**
   * Make a refusal.
   *
   * :param reason: What the visitor reads.
   * :param field: The argument it is about.
   * :return: {ok: false, reason, field}.
   */
  static refuse(reason, field) {
    return {ok: false, reason: reason, field: field};
  }
}
