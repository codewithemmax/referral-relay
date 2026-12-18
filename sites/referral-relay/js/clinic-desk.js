// The clinic's rules and state: the live case, its board and ledger in the chosen demo
// state, the draft request, and the handover. It touches no page, so the page, its
// actions and the tests share it. State lives in localStorage on this site's origin,
// and in memory where storage cannot be used.
import { ClinicData } from "./clinic-data.js";
import { PrivacyGuard, RequestText } from "./request-text.js";

/**
 * Keeps the clinic's state in this browser.
 */
export class ClinicStore {
  /**
   * The state in memory, when localStorage cannot be used.
   */
  static memory = null;

  /**
   * The storage key.
   */
  static KEY = "rr-clinic-v1";

  /**
   * Give localStorage when this browser lets the site use it.
   *
   * :return: The storage, or null.
   */
  static storage() {
    try {
      return globalThis.localStorage || null;
    } catch (error) {
      return null;
    }
  }

  /**
   * The state a fresh browser starts from.
   *
   * :return: The state.
   */
  static fresh() {
    return {
      demoState: "bed_held",
      stateSince: null,
      draft: null,
      consents: [],
      handover: null,
      archived: [],
      tabs: ["#/cases", "#/case/RR-0412/board", "#/case/RR-0411/board", "#/new"],
      tourStep: 0,
      tourOpen: true,
    };
  }

  /**
   * Read the state.
   *
   * :return: The state.
   */
  static load() {
    const storage = ClinicStore.storage();
    let saved = null;
    try {
      saved = storage ? JSON.parse(storage.getItem(ClinicStore.KEY) || "null") : ClinicStore.memory;
    } catch (error) {
      saved = null;
    }
    return {...ClinicStore.fresh(), ...(saved || {})};
  }

  /**
   * Save the state.
   *
   * :param state: The state.
   */
  static save(state) {
    const storage = ClinicStore.storage();
    if (storage) {
      storage.setItem(ClinicStore.KEY, JSON.stringify(state));
    } else {
      ClinicStore.memory = structuredClone(state);
    }
  }

  /**
   * Forget the state, as a fresh browser.
   */
  static clear() {
    const storage = ClinicStore.storage();
    if (storage) {
      storage.removeItem(ClinicStore.KEY);
    }
    ClinicStore.memory = null;
  }
}

/**
 * The clinic desk's rules.
 */
export class ClinicDesk {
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
    return ClinicDesk.clock();
  }

  /**
   * Read the saved state.
   *
   * :return: The state.
   */
  state() {
    const state = ClinicStore.load();
    if (state.stateSince === null) {
      // The scene starts the first time this browser opens the desk.
      state.stateSince = this.now();
      ClinicStore.save(state);
    }
    return state;
  }

  /**
   * Seconds since the chosen demo state started.
   *
   * :param state: The saved state.
   * :return: Whole seconds, never below 0.
   */
  sceneSeconds(state = this.state()) {
    return Math.max(0, Math.floor((this.now() - state.stateSince) / 1000));
  }

  /**
   * Give the scene's clock: SCENE_START plus the seconds since the state started.
   *
   * :param withSeconds: True for "14:07:32", false for "14:07".
   * :param later: Seconds to add, for a time still to come.
   * :return: The time.
   */
  sceneTime(withSeconds = false, later = 0) {
    const [h, m, s] = ClinicData.SCENE_START.split(":").map(Number);
    const total = (h * 3600 + m * 60 + s + this.sceneSeconds() + later) % 86400;
    const pad = (n) => String(n).padStart(2, "0");
    const text = `${pad(Math.floor(total / 3600))}:${pad(Math.floor(total / 60) % 60)}`;
    return withSeconds ? `${text}:${pad(total % 60)}` : text;
  }

  /**
   * Change the saved state.
   *
   * :param changes: The fields to change.
   * :return: The new state.
   */
  update(changes) {
    const state = {...ClinicStore.load(), ...changes};
    ClinicStore.save(state);
    return state;
  }

  /**
   * Give the time of day in Lagos, such as "14:07".
   *
   * :param ms: The time in milliseconds.
   * :return: The time.
   */
  static timeOfDay(ms) {
    return new Intl.DateTimeFormat("en-GB", {timeZone: ClinicData.TIME_ZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23"}).format(ms);
  }

  /**
   * Give a date in Lagos with its weekday.
   *
   * :param ms: The time in milliseconds.
   * :return: An object with iso, short ("Fri 18 Dec") and long ("Friday 18 December").
   */
  static dateOf(ms) {
    const part = (options) => new Intl.DateTimeFormat("en-GB", {timeZone: ClinicData.TIME_ZONE, ...options}).format(ms);
    const iso = new Intl.DateTimeFormat("en-CA", {timeZone: ClinicData.TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit"}).format(ms);
    return {
      iso: iso,
      short: `${part({weekday: "short"})} ${part({day: "numeric"})} ${part({month: "short"})}`,
      long: `${part({weekday: "long"})} ${part({day: "numeric"})} ${part({month: "long"})}`,
    };
  }

  /**
   * Give the live case as plain data: its need, the request text and the details the
   * board shows. The details kept at the clinic are masked, never given whole.
   *
   * :return: The case.
   */
  getCase() {
    const state = this.state();
    const kase = ClinicData.CASE;
    const built = RequestText.build(kase.need);
    return {
      ref: kase.ref,
      title: kase.title,
      status: this.caseStatus(state),
      statusLabel: ClinicData.STATUSES[this.caseStatus(state)].label,
      opened: kase.opened,
      askedAt: kase.asked,
      sitesAsked: 5,
      patient: `${RequestText.SEXES[kase.need.sex].label}, ${RequestText.AGE_BANDS[kase.need.ageBand]}`,
      gestationWeeks: kase.need.gestationWeeks,
      condition: RequestText.CONDITIONS[kase.need.condition],
      bloodPressure: kase.details.bloodPressure,
      needs: `Maternity bed, ${kase.need.bloodUnits} units ${kase.need.bloodGroup}`,
      transport: kase.details.transport,
      urgency: RequestText.URGENCY[kase.need.urgency].label,
      coverPlan: kase.details.planName,
      requestText: built.text,
      requestCharacters: built.characters,
      keptAtClinic: {
        name: "kept at the clinic",
        phone: PrivacyGuard.maskPhone(kase.kept.phone),
        cover: PrivacyGuard.maskCover(kase.kept.cover),
      },
      handover: state.handover,
    };
  }

  /**
   * Give the case's status in this state: handed over once confirmed.
   *
   * :param state: The saved state.
   * :return: A status id from ClinicData.STATUSES.
   */
  caseStatus(state) {
    if (state.handover) {
      return "handed_over";
    }
    return ClinicData.STATES[state.demoState].caseStatus;
  }

  /**
   * Seconds left on a countdown that started when the state was chosen.
   *
   * :param seconds: The seconds it started from.
   * :param state: The saved state.
   * :return: The seconds left, never below 0.
   */
  secondsLeft(seconds, state) {
    return Math.max(0, seconds - this.sceneSeconds(state));
  }

  /**
   * Give the board: one row per site, in the chosen demo state.
   *
   * :return: The board, with demoState, rows and the bed hold's seconds left.
   */
  getBoard() {
    const state = this.state();
    const scene = ClinicData.STATES[state.demoState];
    const rows = [];
    for (const [id, partner] of Object.entries(ClinicData.PARTNERS)) {
      const row = scene.rows[id];
      let holdSeconds = null;
      if (row.hold === "bed") {
        holdSeconds = this.secondsLeft(scene.holdSeconds, state);
      } else if (row.hold === "blood") {
        holdSeconds = this.secondsLeft(scene.holdSeconds + 5559, state);
      } else if (row.hold === "wait") {
        holdSeconds = this.secondsLeft(119, state);
      }
      rows.push({
        site: id,
        label: partner.label,
        name: partner.name,
        travel: partner.travel,
        status: row.status,
        reason: row.reason,
        holdSeconds: holdSeconds,
      });
    }
    return {
      caseRef: ClinicData.CASE.ref,
      demoState: state.demoState,
      demoStates: {...ClinicData.DEMO_STATES},
      banner: this.banner(state),
      bedHoldSeconds: scene.holdSeconds ? this.secondsLeft(scene.holdSeconds, state) : null,
      rows: rows,
    };
  }

  /**
   * Give the banner over the board, with its quote filled in.
   *
   * :param state: The saved state.
   * :return: The banner.
   */
  banner(state) {
    const banner = {...ClinicData.STATES[state.demoState].banner};
    if (banner.quote === "BLOCKED_FULL") {
      banner.quote = ClinicData.BLOCKED_FULL;
    } else if (banner.quote === "INJECTION") {
      banner.quote = ClinicData.INJECTION_TEXT;
    }
    if (state.handover) {
      const partner = ClinicData.PARTNERS[state.handover.hospital];
      return {tone: "cobalt", kicker: `Handed over · ${partner.name}`, title: `Her details went to ${partner.short} only.`, text: `Confirmed at ${state.handover.time}. The other sites never saw her name or phone number.`, actions: ["ledger"]};
    }
    return banner;
  }

  /**
   * Give the ledger: every message that crossed the line, oldest first.
   *
   * :param kind: "all", or one kind: sent, reply, blocked, waiting.
   * :return: The ledger, with entries and the count of each kind.
   */
  getLedger(kind = "all") {
    const state = this.state();
    const entries = [];
    for (const entry of ClinicData.LEDGER_START) {
      entries.push({...entry, text: ClinicData.REQUEST_TEXT, characters: ClinicData.REQUEST_TEXT.length});
    }
    for (const key of ClinicData.STATES[state.demoState].ledger) {
      const entry = {...ClinicData.ENTRIES[key]};
      if (entry.text === "INJECTION") {
        entry.text = ClinicData.INJECTION_TEXT;
      }
      if (entry.kind === "sent") {
        entry.characters = entry.text.length;
      }
      entries.push(entry);
    }
    if (state.handover) {
      entries.push({time: state.handover.time, kind: "handover", party: ClinicData.PARTNERS[state.handover.hospital].label, text: state.handover.text, note: "You confirmed. No other site received it."});
    }
    const groups = {sent: ["sent", "handover"], reply: ["reply", "quarantined"], blocked: ["blocked"], waiting: ["waiting", "timeout"]};
    const counts = {all: entries.length};
    for (const [name, kinds] of Object.entries(groups)) {
      counts[name] = entries.filter((entry) => kinds.includes(entry.kind)).length;
    }
    const shown = kind === "all" ? entries : entries.filter((entry) => (groups[kind] || []).includes(entry.kind));
    return {caseRef: ClinicData.CASE.ref, filter: kind, counts: counts, entries: shown};
  }

  /**
   * Choose a demo state of the live case. It restarts the board's countdowns.
   *
   * :param id: A state id from ClinicData.DEMO_STATES.
   * :return: The board, or {ok: false, reason, field}.
   */
  setDemoState(id) {
    if (!(id in ClinicData.DEMO_STATES)) {
      return RequestText.refuse(`There is no demo state ${id}.`, "demoState");
    }
    this.update({demoState: id, stateSince: this.now(), handover: null});
    return this.getBoard();
  }

  /**
   * Build the request text from a need, check it with the privacy guard and keep it as
   * the draft. Nothing leaves the clinic.
   *
   * :param need: The need, as RequestText.build() takes it.
   * :param kept: The details kept at the clinic, which the guard looks for in the text.
   * :return: {ok, text, characters, removed} or {ok: false, reason, field}.
   */
  draftRequest(need, kept = ClinicData.CASE.kept) {
    const built = RequestText.build(need);
    if (!built.ok) {
      return built;
    }
    const found = PrivacyGuard.scan(built.text, kept);
    if (found.length) {
      return RequestText.refuse(`The text has a ${found.join(" and ")}, which stays at the clinic.`, "condition");
    }
    const draft = {need: RequestText.pick(need), text: built.text, characters: built.characters};
    this.update({draft: draft});
    return {
      ok: true,
      text: built.text,
      characters: built.characters,
      removed: ["Name removed", "Phone number removed", "Cover number removed", "Age shown as a 10-year band"],
    };
  }

  /**
   * Record that the nurse agreed to send the draft. Nothing leaves the clinic here: the
   * agent's calls to the partner sites do that, each with its own consent card.
   *
   * :param sites: The partner ids the nurse chose.
   * :return: {ok: true, time, text, sites} or {ok: false, reason, field}.
   */
  recordConsent(sites) {
    const state = this.state();
    const draft = state.draft || {text: ClinicData.REQUEST_TEXT};
    const chosen = (sites || []).filter((id) => ClinicData.HOSPITALS.includes(id));
    if (!chosen.length) {
      return RequestText.refuse("Choose at least one hospital to ask.", "sites");
    }
    const consent = {time: this.sceneTime(true), text: draft.text, sites: chosen};
    this.update({consents: [...state.consents, consent]});
    return {ok: true, ...consent};
  }

  /**
   * Check a handover, changing nothing: the hospital must hold a bed for the case now,
   * and the case must not be handed over yet.
   *
   * :param args: An object with caseRef and hospital.
   * :return: {ok: true, hospital, shares, holdSeconds} or {ok: false, reason, field}.
   */
  checkHandover(args) {
    const state = this.state();
    const caseRef = String(args.caseRef || "").trim().toUpperCase();
    if (caseRef !== ClinicData.CASE.ref) {
      return RequestText.refuse(`Only case ${ClinicData.CASE.ref} can be handed over in this demo.`, "caseRef");
    }
    if (state.handover) {
      return RequestText.refuse(`Case ${caseRef} was already handed over to ${ClinicData.PARTNERS[state.handover.hospital].name} at ${state.handover.time}.`, "caseRef");
    }
    const partner = ClinicData.PARTNERS[args.hospital];
    if (!partner || partner.role !== "hospital") {
      return RequestText.refuse("Choose the hospital that accepted the case.", "hospital");
    }
    const board = this.getBoard();
    const row = board.rows.find((item) => item.site === args.hospital);
    if (row.status !== "accepted") {
      return RequestText.refuse(`${partner.name} is not holding a bed for this case, so nothing can be handed over to it.`, "hospital");
    }
    if (row.holdSeconds === 0) {
      return RequestText.refuse(`${partner.name}'s bed hold has run out. Ask it again before you hand over.`, "hospital");
    }
    return {
      ok: true,
      caseRef: caseRef,
      hospital: args.hospital,
      hospitalName: partner.name,
      shares: ["Full name", "Family phone"],
      holdSeconds: row.holdSeconds,
    };
  }

  /**
   * Hand the case over to the one hospital holding a bed: her name and family phone go
   * to that hospital alone. This cannot be undone.
   *
   * :param args: An object with caseRef and hospital.
   * :return: The handover, or {ok: false, reason, field}.
   */
  confirmHandover(args) {
    const check = this.checkHandover(args);
    if (!check.ok) {
      return check;
    }
    const time = this.sceneTime(true);
    const handover = {
      hospital: check.hospital,
      time: time,
      text: `Handover for case ${check.caseRef}: full name and family phone, for ${check.hospitalName} only.`,
    };
    this.update({handover: handover});
    return {ok: true, caseRef: check.caseRef, hospital: check.hospital, hospitalName: check.hospitalName, shared: check.shares, time: time};
  }
}
