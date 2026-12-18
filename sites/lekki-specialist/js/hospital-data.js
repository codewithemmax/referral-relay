// Lekki Specialist Clinic's invented data. Nothing here describes a real clinic. In the
// demo its referral nurse is slow to answer, so the clinic's request times out.
// The page, its actions and the bridge all read this one object, so no fact is copied.

/**
 * The hospital's wards, beds and referral terms.
 */
export class HospitalData {
  /**
   * The hospital's name, as the page and the partner window show it.
   */
  static NAME = "Lekki Specialist Clinic";

  /**
   * The short code at the start of each hold reference, such as IKT-H-4821.
   */
  static CODE = "LSC";

  /**
   * The number of the first hold reference this hospital gives.
   */
  static FIRST_REFERENCE = 6130;

  /**
   * The time zone the hospital works in. Lagos has no daylight saving.
   */
  static TIME_ZONE = "Africa/Lagos";

  /**
   * How long a bed stays held for a referral, in minutes.
   */
  static HOLD_MINUTES = 45;

  /**
   * The longest journey a hold may wait for, in minutes.
   */
  static MAX_ARRIVAL_MINUTES = 120;

  /**
   * Units of blood on hand, by group. A hospital takes no patient who may need a group it
   * has none of.
   */
  static BLOOD_ON_HAND = {"O+": 6, "O-": 2, "A+": 4, "A-": 1, "B+": 3, "B-": 1, "AB+": 2, "AB-": 0};

  /**
   * Each ward: its id, its name, the beds the board counts as free before holds, all its
   * beds, who a referral asks for on arrival, the fewest weeks of pregnancy it takes (for
   * an obstetric ward) and the conditions it takes.
   */
  static WARDS = [
    {
      id: "maternity",
      name: "Maternity suite",
      free: 1,
      total: 10,
      askFor: "Dr Adebayo-Cole, maternity suite",
      minGestationWeeks: 24,
      note: "Private rooms. Obstetric theatre on call all night.",
      conditions: ["pre_eclampsia", "obstetric_haemorrhage", "preterm_labour"],
    },
    {
      id: "obstetric_hdu",
      name: "Maternity high dependency",
      free: 0,
      total: 3,
      askFor: "the maternity HDU nurse",
      minGestationWeeks: 24,
      note: "Full tonight.",
      conditions: ["pre_eclampsia", "obstetric_haemorrhage"],
    },
    {
      id: "paediatric",
      name: "Children's unit",
      free: 2,
      total: 12,
      askFor: "the paediatrician on call",
      note: "Children under 16. A parent may stay.",
      conditions: ["severe_malaria", "sepsis", "respiratory_distress", "trauma"],
    },
    {
      id: "adult_icu",
      name: "Critical care",
      free: 1,
      total: 6,
      askFor: "the critical care consultant",
      note: "One bed free with a ventilator.",
      conditions: ["sepsis", "respiratory_distress", "trauma", "stroke"],
    },
    {
      id: "general_medical",
      name: "Medical",
      free: 3,
      total: 18,
      askFor: "the medical registrar",
      note: "Adults 16 and over.",
      conditions: ["severe_malaria", "sepsis", "stroke"],
    },
    {
      id: "surgical",
      name: "Surgical",
      free: 2,
      total: 14,
      askFor: "the surgical registrar",
      note: "Two theatres, both open until midnight.",
      conditions: ["trauma", "acute_abdomen"],
    },
  ];

  /**
   * The conditions a referral may name, by id, with the words the page shows.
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
   * The age bands a referral may give. A referral never gives a birth date.
   */
  static AGE_BANDS = {
    under_1: "Under 1",
    "1_to_15": "1 to 15",
    "16_to_24": "16 to 24",
    "25_to_34": "25 to 34",
    "35_to_49": "35 to 49",
    "50_to_64": "50 to 64",
    "65_plus": "65 and over",
  };

  /**
   * The reasons the bed manager may give for a decline, by id.
   */
  static DECLINE_REASONS = {
    no_bed: "No bed free after all",
    no_staff: "No specialist free to receive",
    no_blood: "No matching blood on hand",
    wrong_ward: "This ward cannot take this condition",
  };

  /**
   * The referral desk facts the page shows, the same for the page and for partners.
   */
  static REFERRAL_DESK = {
    hours: "Referral nurse on duty all day. Out of hours, the clinic manager answers.",
    how: "Partner clinics' assistants ask for a bed through this site. The referral nurse accepts or declines each request in this site's own window, which can take a while at night.",
    holds: "An accepted bed is held for 45 minutes.",
    privacy: "A request carries no name, phone number, address or insurance number. The sending clinic gives those at handover.",
  };

  /**
   * List the ward ids.
   *
   * :return: The ids, in the order the page shows them.
   */
  static wardIds() {
    return HospitalData.WARDS.map(HospitalData.idOf);
  }

  /**
   * Give an object's id.
   *
   * :param item: An object with an id.
   * :return: Its id.
   */
  static idOf(item) {
    return item.id;
  }

  /**
   * Find a ward by id.
   *
   * :param id: The ward id.
   * :return: The ward, or undefined.
   */
  static ward(id) {
    return HospitalData.WARDS.find(HospitalData.hasId.bind(null, id));
  }

  /**
   * Tell whether an object has this id.
   *
   * :param id: The id to look for.
   * :param item: The object.
   * :return: True when the ids match.
   */
  static hasId(id, item) {
    return item.id === id;
  }
}
