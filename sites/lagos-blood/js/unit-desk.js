// The blood service's rules: what is free, holding units for a case, and releasing them.
// The page, its actions, the shared read and the partner window all use this one class.
// It touches no page, so the bridge frame and the partner window can load it.
import { DeskTime, HoldStore } from "../shared/desk/hold-store.js";
import { BloodData } from "./blood-data.js";

// The tests import the store from here.
export { HoldStore };

/**
 * The blood service's stock rules.
 */
export class UnitDesk {
  /**
   * The clock, in milliseconds. Tests replace it to pin the time.
   */
  static clock = Date.now;

  /**
   * Create a desk on this browser's saved holds.
   */
  constructor() {
    this.store = new HoldStore(`${BloodData.CODE}-holds-v1`, BloodData.FIRST_REFERENCE);
  }

  /**
   * Give the time now, in milliseconds.
   *
   * :return: The time.
   */
  now() {
    return UnitDesk.clock();
  }

  /**
   * Format a time of day in Lagos, such as "16:30".
   *
   * :param ms: The time in milliseconds.
   * :return: The time of day.
   */
  timeOfDay(ms) {
    return DeskTime.timeOfDay(ms, BloodData.TIME_ZONE);
  }

  /**
   * Give a date in Lagos, as the actions take it and with its weekday.
   *
   * :param ms: The time in milliseconds.
   * :return: An object with iso and text.
   */
  dateOf(ms) {
    return DeskTime.dateOf(ms, BloodData.TIME_ZONE);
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
      let status = Date.parse(hold.heldUntil) > now ? "held" : "expired";
      if (hold.releasedAt) {
        status = "released";
      }
      list.push({
        ...hold,
        status: status,
        heldUntilTime: `${this.timeOfDay(Date.parse(hold.heldUntil))} WAT`,
      });
    }
    return list.reverse();
  }

  /**
   * Give a number of units in words, such as "1 unit" or "2 units".
   *
   * :param count: The number of units.
   * :return: The words.
   */
  static unitsText(count) {
    return `${count} ${count === 1 ? "unit" : "units"}`;
  }

  /**
   * Count the units of one group held now.
   *
   * :param group: The blood group.
   * :return: The units held.
   */
  heldOf(group) {
    let units = 0;
    for (const hold of this.holds()) {
      if (hold.bloodGroup === group && hold.status === "held") {
        units += hold.units;
      }
    }
    return units;
  }

  /**
   * Give each group's units now: on the shelf, held for cases, and free to hold.
   *
   * :return: A list of groups as plain data.
   */
  stock() {
    const list = [];
    for (const group of BloodData.groups()) {
      const held = this.heldOf(group);
      list.push({
        group: group,
        onShelf: BloodData.STOCK[group],
        held: held,
        free: Math.max(0, BloodData.STOCK[group] - held),
      });
    }
    return list;
  }

  /**
   * Check a request to hold units, changing nothing.
   *
   * :param request: The caseRef, bloodGroup, units, forHospital and neededInMinutes.
   * :return: {ok: true} or {ok: false, reason, field}.
   */
  checkHold(request) {
    const caseRef = String(request.caseRef || "").trim();
    if (!/^RR-\d{4}$/.test(caseRef)) {
      return UnitDesk.refuse("Give the clinic's case reference as RR- and four digits, such as RR-0412.", "caseRef");
    }
    if (!(request.bloodGroup in BloodData.STOCK)) {
      return UnitDesk.refuse(`This service does not know the blood group ${request.bloodGroup}.`, "bloodGroup");
    }
    if (!(request.forHospital in BloodData.HOSPITALS)) {
      return UnitDesk.refuse(`This service does not supply ${request.forHospital}.`, "forHospital");
    }
    if (!Number.isInteger(request.units) || request.units < 1) {
      return UnitDesk.refuse("Give how many units to hold, 1 or more.", "units");
    }
    if (request.units > BloodData.MAX_UNITS) {
      return UnitDesk.refuse(`We hold at most ${BloodData.MAX_UNITS} units for one case. Call the issue desk for more.`, "units");
    }
    if (!Number.isInteger(request.neededInMinutes) || request.neededInMinutes < 1) {
      return UnitDesk.refuse("Give the minutes until the hospital needs the units.", "neededInMinutes");
    }
    if (request.neededInMinutes > BloodData.MAX_NEEDED_MINUTES) {
      return UnitDesk.refuse(`We hold units only for a hospital that needs them within ${BloodData.MAX_NEEDED_MINUTES} minutes.`, "neededInMinutes");
    }
    for (const hold of this.holds()) {
      if (hold.caseRef === caseRef && hold.status === "held") {
        return UnitDesk.refuse(`Case ${caseRef} already holds ${UnitDesk.unitsText(hold.units)} of ${hold.bloodGroup} here, reference ${hold.reference}, until ${hold.heldUntilTime}.`, "caseRef");
      }
    }
    const free = BloodData.STOCK[request.bloodGroup] - this.heldOf(request.bloodGroup);
    if (free < request.units) {
      const have = free > 0 ? `only ${UnitDesk.unitsText(free)}` : "none";
      return UnitDesk.refuse(`We have ${have} of ${request.bloodGroup} free, not ${request.units}.`, "units");
    }
    return {ok: true};
  }

  /**
   * Hold units for a case, after the duty officer accepts.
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
      reference: `${BloodData.CODE}-U-${saved.next}`,
      caseRef: String(request.caseRef).trim(),
      bloodGroup: request.bloodGroup,
      units: request.units,
      forHospital: request.forHospital,
      forHospitalName: BloodData.HOSPITALS[request.forHospital],
      neededInMinutes: request.neededInMinutes,
      heldAt: new Date(now).toISOString(),
      heldUntil: new Date(now + BloodData.HOLD_MINUTES * 60000).toISOString(),
      releasedAt: null,
    };
    saved.holds.push(hold);
    saved.next += 1;
    this.store.save(saved);
    return {
      ok: true,
      ...hold,
      status: "held",
      heldUntilTime: `${this.timeOfDay(now + BloodData.HOLD_MINUTES * 60000)} WAT`,
      holdMinutes: BloodData.HOLD_MINUTES,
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
    const hold = this.holds().find((item) => item.reference === reference);
    if (!hold) {
      return UnitDesk.refuse(`This browser has no hold ${reference || "with that reference"} at ${BloodData.NAME}.`, "reference");
    }
    if (hold.status === "released") {
      return UnitDesk.refuse(`Hold ${reference} was already released at ${this.timeOfDay(Date.parse(hold.releasedAt))} WAT.`, "reference");
    }
    if (hold.status === "expired") {
      return UnitDesk.refuse(`Hold ${reference} ran out at ${hold.heldUntilTime}. The units are already back in stock.`, "reference");
    }
    return {ok: true, hold: hold};
  }

  /**
   * Release held units back to stock.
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
      caseRef: check.hold.caseRef,
      bloodGroup: check.hold.bloodGroup,
      units: check.hold.units,
      status: "released",
      releasedAt: new Date(now).toISOString(),
      releasedAtTime: `${this.timeOfDay(now)} WAT`,
    };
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
