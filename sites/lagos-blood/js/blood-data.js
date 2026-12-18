// Lagos Blood Service's invented data. Nothing here describes a real blood service.
// The page, its actions and the bridge all read this one object, so no fact is copied.

/**
 * The blood service's stock, the hospitals it supplies and its terms.
 */
export class BloodData {
  /**
   * The service's name, as the page and the partner window show it.
   */
  static NAME = "Lagos Blood Service";

  /**
   * The short code at the start of each hold reference, such as LBS-U-3310.
   */
  static CODE = "LBS";

  /**
   * The number of the first hold reference the service gives.
   */
  static FIRST_REFERENCE = 3310;

  /**
   * The time zone the service works in. Lagos has no daylight saving.
   */
  static TIME_ZONE = "Africa/Lagos";

  /**
   * How long units stay held for a case, in minutes.
   */
  static HOLD_MINUTES = 120;

  /**
   * The most units one case may hold.
   */
  static MAX_UNITS = 6;

  /**
   * The latest a hospital may need the units, in minutes from now.
   */
  static MAX_NEEDED_MINUTES = 180;

  /**
   * Units on the shelf, by group, before holds. Cross-matched and ready to issue.
   */
  static STOCK = {"O+": 14, "O-": 3, "A+": 9, "A-": 2, "B+": 7, "B-": 1, "AB+": 3, "AB-": 0};

  /**
   * The hospitals the service issues to, by the id the clinic uses for them.
   */
  static HOSPITALS = {
    ikoyi_teaching: "Ikoyi Teaching Hospital",
    mainland_general: "Mainland General Hospital",
    lekki_specialist: "Lekki Specialist Clinic",
  };

  /**
   * The reasons the duty officer may give for a decline, by id.
   */
  static DECLINE_REASONS = {
    low_stock: "Stock is needed for another emergency",
    no_courier: "No courier free to deliver in time",
    not_supplied: "We do not supply this hospital tonight",
  };

  /**
   * The service's facts the page shows, the same for the page and for partners.
   */
  static DESK = {
    hours: "Issue desk open all day, every day.",
    how: "Partner clinics' assistants ask for units through this site. The duty officer accepts or declines each request in this site's own window.",
    holds: "Units are held for two hours for the named hospital, which collects them, or a courier delivers them, with the hold reference.",
    privacy: "A request carries no name, phone number, address or insurance number. The hospital cross-matches the patient when the units arrive.",
  };

  /**
   * The blood groups, in the order the page shows them.
   *
   * :return: The groups.
   */
  static groups() {
    return Object.keys(BloodData.STOCK);
  }
}
