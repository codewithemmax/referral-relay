// The hospitals' handover window: the nurse types the name and family phone on the
// hospital's own site, and the clinic gets back only that it was received.
import { beforeEach, expect, test } from "bun:test";
import { BedDesk } from "../sites/ikoyi-teaching/shared/hospital/bed-desk.js";
import { ArrivalStore, HANDOVER_PATH, Handover } from "../sites/ikoyi-teaching/shared/hospital/handover-window.js";
import { readFileSync } from "node:fs";
import { HospitalData } from "../sites/ikoyi-teaching/js/hospital-data.js";

const desk = new BedDesk(HospitalData);
const hold = {caseRef: "RR-0412", ward: "maternity", condition: "pre_eclampsia", ageBand: "25_to_34", gestationWeeks: 34, arrivalMinutes: 25, bloodGroup: "O+"};
const details = {caseRef: "RR-0412", name: "Adaeze Okafor", phone: "0803 555 0142"};

beforeEach(() => {
  desk.store.clear();
  ArrivalStore.clear();
});

test("no handover without a bed held for the case", () => {
  expect(Handover.receive(details, desk)).toMatchObject({ok: false, field: "caseRef"});
});

test("a held bed lets the nurse hand over, and the clinic hears no name or phone", () => {
  const placed = desk.placeHold(hold);
  expect(placed.ok).toBe(true);
  const result = Handover.receive(details, desk);
  expect(result).toMatchObject({ok: true, caseRef: "RR-0412", hospital: "IKT", reference: placed.reference, recorded: false});
  expect(JSON.stringify(result)).not.toContain("Adaeze");
  expect(JSON.stringify(result)).not.toContain("0142");
  expect(ArrivalStore.load()[0]).toMatchObject({name: "Adaeze Okafor", reference: placed.reference});
  expect(Handover.receive(details, desk).reason).toContain("already");
});

test("the hospital's agent never reads the arrivals", () => {
  desk.placeHold(hold);
  Handover.receive(details, desk);
  expect(JSON.stringify(desk.holds())).not.toContain("Adaeze");
});

test("the recorded demo may hand over with no real hold", () => {
  const result = Handover.receive({...details, recorded: true, reference: "IKT-H-4821"}, desk);
  expect(result).toMatchObject({ok: true, recorded: true, reference: "IKT-H-4821"});
});

test("the details are checked", () => {
  desk.placeHold(hold);
  expect(Handover.check({...details, name: "A"}, desk)).toMatchObject({ok: false, field: "name"});
  expect(Handover.check({...details, phone: "123"}, desk)).toMatchObject({ok: false, field: "phone"});
  expect(Handover.check({...details, caseRef: "x"}, desk)).toMatchObject({ok: false, field: "caseRef"});
});

test("only the clinic's exact origins are told", () => {
  expect(Handover.CLINIC_ORIGINS).toEqual(["http://127.0.0.1:8080", "https://referral-relay.pages.dev"]);
});

test("the handover window starts at /handover too, as Cloudflare Pages serves it", () => {
  expect(HANDOVER_PATH.test("/handover.html")).toBe(true);
  expect(HANDOVER_PATH.test("/handover")).toBe(true);
  expect(HANDOVER_PATH.test("/index.html")).toBe(false);
});

test("a handover form can never put her details in a URL, even without its script", () => {
  for (const id of ["ikoyi-teaching", "mainland-general", "lekki-specialist"]) {
    const html = readFileSync(`sites/${id}/handover.html`, "utf8");
    const form = html.match(/<form id="handover-form"[^>]*>/)?.[0] || "";
    expect(form).toContain('method="dialog"');
    expect(form).not.toContain("action=");
  }
});
