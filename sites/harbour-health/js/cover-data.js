// Harbour Health Cover's invented plans, network and desk facts. All of it is made up for
// the Referral Relay demo: no real insurer, plan, price or person.

/**
 * The insurer's data. The page, its actions and the shared reads all read it from here.
 */
export class CoverData {
  /**
   * The insurer's name, as the page and every answer give it.
   */
  static NAME = "Harbour Health Cover";

  /**
   * The insurer's short code.
   */
  static CODE = "HHC";

  /**
   * The time zone for dates and times of day.
   */
  static TIME_ZONE = "Africa/Lagos";

  /**
   * Hours from admission in which every plan pays for emergency care at any hospital
   * here, even outside the plan's network.
   */
  static EMERGENCY_HOURS = 24;

  /**
   * The kinds of care a check asks about, by id. The ids match the hospitals' wards, with
   * a blood transfusion added.
   */
  static CARE_TYPES = {
    maternity: "Maternity admission",
    obstetric_hdu: "Obstetric high dependency",
    paediatric: "Children's admission",
    adult_icu: "Adult intensive care",
    general_medical: "Medical admission",
    surgical: "Surgical admission",
    blood_transfusion: "Blood transfusion",
  };

  /**
   * The care that needs pre-authorisation before the plan pays.
   */
  static PREAUTH_CARE = ["obstetric_hdu", "adult_icu", "surgical"];

  /**
   * The hospitals in the demo network, by the id the clinic uses for them.
   */
  static HOSPITALS = {
    ikoyi_teaching: "Ikoyi Teaching Hospital",
    mainland_general: "Mainland General Hospital",
    lekki_specialist: "Lekki Specialist Clinic",
  };

  /**
   * The plans. Each lists the care it covers and the hospitals in its network.
   */
  static PLANS = [
    {
      id: "harbour_basic",
      name: "Harbour Basic",
      yearlyLimit: 1500000,
      copayPercent: 20,
      careTypes: ["paediatric", "general_medical", "surgical", "blood_transfusion"],
      hospitals: ["ikoyi_teaching", "mainland_general"],
      summary: "Hospital care for adults and children, without maternity or intensive care.",
    },
    {
      id: "harbour_family",
      name: "Harbour Family",
      yearlyLimit: 4000000,
      copayPercent: 10,
      careTypes: ["maternity", "obstetric_hdu", "paediatric", "general_medical", "surgical", "blood_transfusion"],
      hospitals: ["ikoyi_teaching", "mainland_general", "lekki_specialist"],
      summary: "The whole family's hospital care, with maternity, at every network hospital.",
    },
    {
      id: "harbour_maternity_plus",
      name: "Harbour Maternity Plus",
      yearlyLimit: 3000000,
      copayPercent: 0,
      careTypes: ["maternity", "obstetric_hdu", "paediatric", "blood_transfusion"],
      hospitals: ["ikoyi_teaching", "lekki_specialist"],
      summary: "Pregnancy, birth and the newborn's first year, with no co-payment.",
    },
  ];

  /**
   * The cover desk's facts, the same for the page and for partners.
   */
  static DESK = {
    hours: "Cover desk open all day, every day, for hospitals and clinics.",
    how: "Partner clinics' assistants check cover through this site with the plan, the hospital and the kind of care. The answer says what the plan covers.",
    preauth: "Pre-authorisation, where a plan needs it, is asked for by the hospital within 24 hours of admission, quoting the clinic's case reference.",
    privacy: "A check carries no name, phone number, address, birth date or member number. It does not say whether one person's membership is active: the hospital confirms that at admission.",
  };

  /**
   * Give the plan ids.
   *
   * :return: The ids, in the page's order.
   */
  static planIds() {
    return CoverData.PLANS.map((plan) => plan.id);
  }

  /**
   * Find a plan by id.
   *
   * :param id: The plan id.
   * :return: The plan, or undefined.
   */
  static plan(id) {
    return CoverData.PLANS.find((plan) => plan.id === id);
  }
}
