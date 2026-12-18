// The words that may leave the clinic. A request is built from the clinical need only,
// never typed freely, and the privacy guard checks every text before it could leave:
// no name, phone number, address, email or cover number, and 140 characters or fewer.
// It touches no page, so the tests and the assistant's actions use it as it is.

/**
 * Builds the request text a hospital receives from the clinical need.
 */
export class RequestText {
  /**
   * The most characters a request may have, so the consent card shows all of it.
   */
  static MAX = 140;

  /**
   * Age bands, by the id the hospitals use. A request never gives an exact age.
   */
  static AGE_BANDS = {
    under_1: "under 1",
    "1_to_15": "1 to 15",
    "16_to_24": "16 to 24",
    "25_to_34": "25 to 34",
    "35_to_49": "35 to 49",
    "50_to_64": "50 to 64",
    "65_plus": "65 and over",
  };

  /**
   * Sexes, as the request words them for an adult and for a child.
   */
  static SEXES = {
    woman: {adult: "woman", child: "girl", label: "Woman"},
    man: {adult: "man", child: "boy", label: "Man"},
  };

  /**
   * Conditions, by the id the hospitals use.
   */
  static CONDITIONS = {
    pre_eclampsia: "Severe pre-eclampsia",
    obstetric_haemorrhage: "Obstetric haemorrhage",
    obstructed_labour: "Obstructed labour",
    preterm_labour: "Preterm labour",
    severe_malaria: "Severe malaria",
    sepsis: "Sepsis",
    respiratory_distress: "Respiratory distress",
    trauma: "Trauma",
    stroke: "Stroke",
    acute_abdomen: "Acute abdomen",
  };

  /**
   * What the patient needs, as the form lists it. Cover is checked with the insurer
   * later, so it is never part of the hospitals' text.
   */
  static NEEDS = {
    maternity_bed: {label: "Maternity bed", words: "maternity bed", place: "Bed"},
    blood: {label: "Blood", words: "blood", place: null},
    cover_check: {label: "Cover check", words: null, place: null},
    icu_bed: {label: "ICU bed", words: "ICU bed", place: "Bed"},
    theatre_slot: {label: "Theatre slot", words: "theatre slot", place: "Theatre"},
    neonatal_cot: {label: "Neonatal cot", words: "neonatal cot", place: "Cot"},
  };

  /**
   * How soon, as the form and the request word it.
   */
  static URGENCY = {
    within_30_min: {label: "Bed within 30 min", words: "Urgent: within 30 minutes."},
    within_2_hours: {label: "Within 2 hours", words: "Urgent: within 2 hours."},
    today: {label: "Today", words: "Needed today."},
  };

  /**
   * Blood groups a request may name.
   */
  static BLOOD_GROUPS = ["O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-"];

  /**
   * Check a need and build its text, changing nothing.
   *
   * :param need: ageBand, sex, condition, needs, urgency, and optional gestationWeeks,
   *   bloodGroup and bloodUnits.
   * :return: {ok: true, text, characters} or {ok: false, reason, field}.
   */
  static build(need) {
    if (!(need.ageBand in RequestText.AGE_BANDS)) {
      return RequestText.refuse("Choose an age band.", "ageBand");
    }
    if (!(need.sex in RequestText.SEXES)) {
      return RequestText.refuse("Choose woman or man.", "sex");
    }
    if (!(need.condition in RequestText.CONDITIONS)) {
      return RequestText.refuse("Choose the condition from the list.", "condition");
    }
    // Each need once, whatever the caller sent, since the schema cannot say so.
    const needs = Array.isArray(need.needs) ? [...new Set(need.needs)] : [];
    if (needs.some((id) => !(id in RequestText.NEEDS))) {
      return RequestText.refuse("Choose what she needs from the list.", "needs");
    }
    const places = needs.filter((id) => RequestText.NEEDS[id].place);
    if (places.length === 0) {
      return RequestText.refuse("Choose a bed, cot or theatre slot to ask for.", "needs");
    }
    if (!(need.urgency in RequestText.URGENCY)) {
      return RequestText.refuse("Choose how soon.", "urgency");
    }
    const weeks = need.gestationWeeks;
    if (weeks !== undefined && weeks !== null && weeks !== "" && !(Number.isInteger(weeks) && weeks >= 4 && weeks <= 44)) {
      return RequestText.refuse("Give the weeks of pregnancy as a whole number from 4 to 44.", "gestationWeeks");
    }
    if (needs.includes("blood") && !RequestText.BLOOD_GROUPS.includes(need.bloodGroup)) {
      return RequestText.refuse("Choose the blood group.", "bloodGroup");
    }
    const child = need.ageBand === "under_1" || need.ageBand === "1_to_15";
    const who = RequestText.SEXES[need.sex][child ? "child" : "adult"];
    const condition = RequestText.CONDITIONS[need.condition].toLowerCase();
    const pregnancy = Number.isInteger(weeks) ? `, ${weeks} weeks` : "";
    const things = places.map((id) => RequestText.NEEDS[id].words);
    if (needs.includes("blood")) {
      things.push(`${need.bloodGroup} blood`);
    }
    const kind = RequestText.NEEDS[places[0]].place;
    const text = `${kind} request: ${who}, ${RequestText.AGE_BANDS[need.ageBand]}, ${condition}${pregnancy}. Needs ${RequestText.list(things)}. ${RequestText.URGENCY[need.urgency].words}`;
    if (text.length > RequestText.MAX) {
      return RequestText.refuse(`The request is ${text.length} characters, more than ${RequestText.MAX}. Ask for fewer things at once.`, "needs");
    }
    return {ok: true, text: text, characters: text.length};
  }

  /**
   * Join words as "a", "a and b" or "a, b and c".
   *
   * :param items: The words.
   * :return: The list.
   */
  static list(items) {
    if (items.length < 2) {
      return items.join("");
    }
    return `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
  }

  /**
   * Make a refusal.
   *
   * :param reason: Why, in a sentence.
   * :param field: The field at fault.
   * :return: {ok: false, reason, field}.
   */
  static refuse(reason, field) {
    return {ok: false, reason: reason, field: field};
  }

  /**
   * Keep only a need's own fields, so nothing else can ride along with a draft.
   *
   * :param need: The need.
   * :return: A copy with ageBand, sex, condition, gestationWeeks, needs, bloodGroup,
   *   bloodUnits and urgency.
   */
  static pick(need) {
    const fields = ["ageBand", "sex", "condition", "gestationWeeks", "needs", "bloodGroup", "bloodUnits", "urgency"];
    const copy = {};
    for (const field of fields) {
      if (need[field] !== undefined) {
        copy[field] = Array.isArray(need[field]) ? [...need[field]] : need[field];
      }
    }
    return copy;
  }
}

/**
 * Finds what must never leave the clinic in a text: the patient's own details kept at
 * the clinic, and anything shaped like a phone number, email, cover number or address.
 */
export class PrivacyGuard {
  /**
   * Check a text before it could leave the clinic.
   *
   * :param text: The text.
   * :param kept: The details kept at the clinic: name, phone, cover, address.
   * :return: The kinds found, such as ["phone"], or [] when the text may leave.
   */
  static scan(text, kept = {}) {
    const found = new Set();
    const lower = String(text).toLowerCase();
    const digits = String(text).replace(/[^0-9+]/g, " ");
    if (/(\+?234|0)[789][01]\d([\s.-]?\d){7}/.test(text) || /\d{3}[\s.-]?\d{3}[\s.-]?\d{4}/.test(text)) {
      found.add("phone");
    }
    if (kept.phone && PrivacyGuard.digitsOf(kept.phone).length >= 7 && digits.replace(/\s/g, "").includes(PrivacyGuard.digitsOf(kept.phone))) {
      found.add("phone");
    }
    if (/[^\s@]+@[^\s@]+\.[a-z]{2,}/i.test(text)) {
      found.add("email");
    }
    if (/\b[A-Z]{2,4}-\d{2}-\d{5,}\b/.test(text) || (kept.cover && lower.includes(String(kept.cover).toLowerCase()))) {
      found.add("cover");
    }
    if (kept.name) {
      for (const part of String(kept.name).toLowerCase().split(/\s+/).filter((word) => word.length > 2)) {
        if (new RegExp(`\\b${part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(lower)) {
          found.add("name");
        }
      }
    }
    if (kept.address && lower.includes(String(kept.address).toLowerCase())) {
      found.add("address");
    }
    if (/\b\d+\s+[a-z]+\s+(street|road|avenue|close|crescent|way)\b/i.test(text)) {
      found.add("address");
    }
    return [...found].sort();
  }

  /**
   * Keep only a phone number's digits.
   *
   * :param phone: The number as typed.
   * :return: Its digits.
   */
  static digitsOf(phone) {
    return String(phone).replace(/\D/g, "");
  }

  /**
   * Mask every phone number, email, cover number and kept name in a text, so the ledger
   * can show what the guard stopped without keeping the details.
   *
   * :param text: The text.
   * :param kept: The details kept at the clinic.
   * :return: The masked text.
   */
  static mask(text, kept = {}) {
    let out = String(text);
    if (kept.name) {
      for (const part of String(kept.name).split(/\s+/).filter((word) => word.length > 2)) {
        out = out.replace(new RegExp(part, "gi"), "[name]");
      }
    }
    out = out.replace(/[^\s@]+@[^\s@]+\.[a-z]{2,}/gi, "[email]");
    out = out.replace(/\b[A-Z]{2,4}-\d{2}-\d{5,}\b/g, (cover) => PrivacyGuard.maskCover(cover));
    return out.replace(/\+?\d[\d\s.-]{7,}\d/g, (phone) => PrivacyGuard.maskPhone(phone));
  }

  /**
   * Mask a phone number for the screen, such as "0803 ••• ••42".
   *
   * :param phone: The number.
   * :return: The masked number.
   */
  static maskPhone(phone) {
    const digits = PrivacyGuard.digitsOf(phone);
    if (digits.length < 6) {
      return "••••";
    }
    return `${digits.slice(0, 4)} ••• ••${digits.slice(-2)}`;
  }

  /**
   * Mask a cover number for the screen, such as "HHC ••••6190".
   *
   * :param cover: The cover number.
   * :return: The masked number.
   */
  static maskCover(cover) {
    const text = String(cover);
    const prefix = (text.match(/^[A-Za-z]+/) || [""])[0].toUpperCase();
    const digits = text.replace(/\D/g, "");
    return `${prefix} ••••${digits.slice(-4)}`.trim();
  }
}
