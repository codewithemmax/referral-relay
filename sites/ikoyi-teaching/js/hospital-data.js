// Ikoyi Teaching Hospital's invented data. Nothing here describes a real hospital.
// The page, its actions and the bridge all read this one object, so no fact is copied.

/**
 * The hospital's wards, beds and referral terms.
 */
export class HospitalData {
  /**
   * The hospital's name, as the page and the partner window show it.
   */
  static NAME = "Ikoyi Teaching Hospital";

  /**
   * The short code at the start of each hold reference, such as IKT-H-4821.
   */
  static CODE = "IKT";

  /**
   * The number of the first hold reference this hospital gives.
   */
  static FIRST_REFERENCE = 4821;

  /**
   * The time zone the hospital works in. Lagos has no daylight saving.
   */
  static TIME_ZONE = "Africa/Lagos";

  /**
   * How long a bed stays held for a referral, in minutes.
   */
  static HOLD_MINUTES = 30;

  /**
   * The longest journey a hold may wait for, in minutes.
   */
  static MAX_ARRIVAL_MINUTES = 90;

  /**
   * Units of blood on hand, by group. A hospital takes no patient who may need a group it
   * has none of.
   */
  static BLOOD_ON_HAND = {"O+": 4, "O-": 1, "A+": 3, "A-": 0, "B+": 2, "B-": 0, "AB+": 1, "AB-": 0};

  /**
   * Each ward: its id, its name, the beds the board counts as free before holds, all its
   * beds, who a referral asks for on arrival, the fewest weeks of pregnancy it takes (for
   * an obstetric ward) and the conditions it takes.
   */
  static WARDS = [
    {
      id: "maternity",
      name: "Maternity (labour ward)",
      free: 2,
      total: 24,
      askFor: "Dr Oyelaran at the labour ward",
      minGestationWeeks: 24,
      note: "Takes pregnancies from 24 weeks. Obstetric theatre on the same floor.",
      conditions: ["pre_eclampsia", "obstetric_haemorrhage", "obstructed_labour", "preterm_labour"],
    },
    {
      id: "obstetric_hdu",
      name: "Obstetric high dependency",
      free: 1,
      total: 6,
      askFor: "the obstetric HDU charge nurse",
      minGestationWeeks: 24,
      note: "For mothers who need one-to-one monitoring.",
      conditions: ["pre_eclampsia", "obstetric_haemorrhage"],
    },
    {
      id: "paediatric",
      name: "Paediatric ward",
      free: 3,
      total: 20,
      askFor: "the paediatric registrar on call",
      note: "Children under 16.",
      conditions: ["severe_malaria", "sepsis", "respiratory_distress", "trauma"],
    },
    {
      id: "adult_icu",
      name: "Adult intensive care",
      free: 0,
      total: 8,
      askFor: "the ICU registrar",
      note: "Full today. Ask again in an hour.",
      conditions: ["sepsis", "respiratory_distress", "trauma", "stroke"],
    },
    {
      id: "general_medical",
      name: "General medical",
      free: 4,
      total: 40,
      askFor: "the medical registrar on call",
      note: "Adults 16 and over.",
      conditions: ["severe_malaria", "sepsis", "stroke", "respiratory_distress"],
    },
    {
      id: "surgical",
      name: "Surgical",
      free: 2,
      total: 30,
      askFor: "the surgical registrar on call",
      note: "Theatre list runs until 22:00.",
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
    hours: "Open all day, every day.",
    how: "Partner clinics' assistants ask for a bed through this site. A bed manager accepts or declines each request in this site's own window.",
    holds: "An accepted bed is held for 30 minutes. A held bed is released if the patient does not arrive.",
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
