// Harbour Health Cover's rules: what each plan covers, where, and on what terms. The page,
// its actions and the shared reads all use this one class. It touches no page.
import { DeskTime } from "../shared/desk/hold-store.js";
import { CoverData } from "./cover-data.js";

/**
 * The insurer's cover rules.
 */
export class CoverDesk {
  /**
   * What check_cover does, for the page's action and the shared one alike.
   */
  static COVER_DESCRIPTION = `Check whether one ${CoverData.NAME} plan pays for one kind of care at one hospital, and on what terms. Give only the plan id, the hospital id and the kind of care: never a name, phone number, address, birth date or member number. It reads only. cover is covered, emergency_only (outside the plan's network: the first ${CoverData.EMERGENCY_HOURS} hours of emergency care only) or not_covered, with the co-payment, the yearly limit and whether pre-authorisation is needed. It says what the plan covers, not whether one person's membership is active.`;

  /**
   * Give check_cover's arguments: three ids and nothing that names a person.
   *
   * :return: The JSON schema.
   */
  static coverSchema() {
    return {
      type: "object",
      additionalProperties: false,
      required: ["plan", "hospital", "careType"],
      properties: {
        plan: {
          type: "string",
          enum: CoverData.planIds(),
          description: "The plan id, such as harbour_family.",
        },
        hospital: {
          type: "string",
          enum: Object.keys(CoverData.HOSPITALS),
          description: "The hospital id, such as ikoyi_teaching.",
        },
        careType: {
          type: "string",
          enum: Object.keys(CoverData.CARE_TYPES),
          description: "The kind of care, such as maternity or blood_transfusion.",
        },
      },
    };
  }

  /**
   * The clock, in milliseconds. Tests replace it to pin the time.
   */
  static clock = Date.now;

  /**
   * Give the time now, in milliseconds.
   *
   * :return: The time.
   */
  now() {
    return CoverDesk.clock();
  }

  /**
   * Format a time of day in Lagos, such as "16:30".
   *
   * :param ms: The time in milliseconds.
   * :return: The time of day.
   */
  timeOfDay(ms) {
    return DeskTime.timeOfDay(ms, CoverData.TIME_ZONE);
  }

  /**
   * Give a date in Lagos, with its weekday.
   *
   * :param ms: The time in milliseconds.
   * :return: An object with iso and text.
   */
  dateOf(ms) {
    return DeskTime.dateOf(ms, CoverData.TIME_ZONE);
  }

  /**
   * Write an amount in naira, such as "₦1,500,000".
   *
   * :param amount: The amount.
   * :return: The text.
   */
  static naira(amount) {
    return `₦${amount.toLocaleString("en-NG")}`;
  }

  /**
   * List the plans as plain data, with readable terms.
   *
   * :return: Copies of the plans.
   */
  plans() {
    return CoverData.PLANS.map((plan) => ({
      id: plan.id,
      name: plan.name,
      summary: plan.summary,
      yearlyLimit: plan.yearlyLimit,
      yearlyLimitText: `${CoverDesk.naira(plan.yearlyLimit)} a year`,
      copayPercent: plan.copayPercent,
      careTypes: [...plan.careTypes],
      hospitals: [...plan.hospitals],
    }));
  }

  /**
   * Check a plan's cover for one kind of care at one hospital. It reads only: nothing is
   * booked, claimed or kept.
   *
   * :param args: An object with plan, hospital and careType.
   * :return: The answer, or {ok: false, reason, field} for an unknown id.
   */
  checkCover(args) {
    const plan = CoverData.plan(args.plan);
    if (!plan) {
      return CoverDesk.refuse(`${CoverData.NAME} has no plan ${args.plan}. Its plans are ${CoverData.PLANS.map((item) => item.name).join(", ")}.`, "plan");
    }
    if (!(args.hospital in CoverData.HOSPITALS)) {
      return CoverDesk.refuse(`${CoverData.NAME} does not know the hospital ${args.hospital}.`, "hospital");
    }
    if (!(args.careType in CoverData.CARE_TYPES)) {
      return CoverDesk.refuse(`${CoverData.NAME} does not know the kind of care ${args.careType}.`, "careType");
    }
    const hospitalName = CoverData.HOSPITALS[args.hospital];
    const careName = CoverData.CARE_TYPES[args.careType];
    const answer = {
      ok: true,
      insurer: CoverData.NAME,
      plan: plan.id,
      planName: plan.name,
      hospital: args.hospital,
      hospitalName: hospitalName,
      careType: args.careType,
      careName: careName,
    };
    if (!plan.careTypes.includes(args.careType)) {
      return {
        ...answer,
        cover: "not_covered",
        summary: `${plan.name} does not cover ${careName.toLowerCase()} at any hospital.`,
      };
    }
    const preauth = CoverData.PREAUTH_CARE.includes(args.careType);
    const terms = {
      copayPercent: plan.copayPercent,
      yearlyLimitText: `${CoverDesk.naira(plan.yearlyLimit)} a year`,
      preauthorisation: preauth ? `Needed within ${CoverData.EMERGENCY_HOURS} hours of admission. The hospital asks for it, quoting the case reference.` : "Not needed.",
    };
    if (!plan.hospitals.includes(args.hospital)) {
      return {
        ...answer,
        cover: "emergency_only",
        ...terms,
        summary: `${hospitalName} is outside ${plan.name}'s network. The plan pays for the first ${CoverData.EMERGENCY_HOURS} hours of emergency care there, then nothing.`,
      };
    }
    const copay = plan.copayPercent ? `; the patient pays ${plan.copayPercent}% of the bill` : ", with no co-payment";
    return {
      ...answer,
      cover: "covered",
      ...terms,
      summary: `${plan.name} covers ${careName.toLowerCase()} at ${hospitalName}, up to ${terms.yearlyLimitText}${copay}.${preauth ? " Pre-authorisation is needed." : ""}`,
    };
  }

  /**
   * Make a refusal.
   *
   * :param reason: Why, in a sentence.
   * :param field: The argument at fault.
   * :return: {ok: false, reason, field}.
   */
  static refuse(reason, field) {
    return {ok: false, reason: reason, field: field};
  }
}
