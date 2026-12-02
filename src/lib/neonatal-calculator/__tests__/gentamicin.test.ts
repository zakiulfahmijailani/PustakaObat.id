import { describe, expect, it } from "vitest";
import { calculateRecommendations } from "../recommendation-engine";
import { patient } from "./fixtures";

function gent(overrides = {}) {
  return calculateRecommendations(patient({ antibiotic: "gentamisin", ...overrides }));
}

describe("gentamicin rules across 4 independent references (v22)", () => {
  it("computes PPK (5 mg/kg tiap 24-48 jam; daily 2.5-5) and PNPK (5-7.5 mg/kg/hari in 1 dose)", () => {
    const res = gent({ gestationalAgeWeeks: 33, postnatalAgeDays: 8, currentWeightKg: 1.72 });
    expect(res.references.PPK).toMatchObject({
      doseMinMgPerKg: 5,
      doseMaxMgPerKg: 5,
      doseMinMg: 8.6,
      doseMaxMg: 8.6,
      intervalMinHours: 24,
      intervalMaxHours: 48,
      dailyMinMgPerKg: 2.5,
      dailyMaxMgPerKg: 5,
      basis: "pemberian",
    });
    expect(res.references.PNPK).toMatchObject({
      doseMinMgPerKg: 5,
      doseMaxMgPerKg: 7.5,
      intervalMinHours: 24,
      intervalMaxHours: 24,
      dailyMinMgPerKg: 5,
      dailyMaxMgPerKg: 7.5,
      basis: "harian",
    });
  });

  it.each([
    [{ currentWeightKg: 1.0, postnatalAgeDays: 7 }, 48],
    [{ currentWeightKg: 1.0, postnatalAgeDays: 8 }, 36],
    [{ currentWeightKg: 1.19, postnatalAgeDays: 28 }, 36],
    [{ currentWeightKg: 1.2, postnatalAgeDays: 7 }, 36],
    [{ currentWeightKg: 1.2, postnatalAgeDays: 8 }, 24],
    [{ currentWeightKg: 3.0, postnatalAgeDays: 0 }, 36],
  ])("matches IDAI 2013 weight & day-7 boundary %#", (override, hours) => {
    const idai = gent(override).references.IDAI;
    expect(idai.intervalMinHours).toBe(hours);
    expect(idai.intervalMaxHours).toBe(hours);
    expect(idai.doseMinMgPerKg).toBe(5);
  });

  it.each([
    [{ gestationalAgeWeeks: 29, postnatalAgeDays: 6 }, 48],
    [{ gestationalAgeWeeks: 30, postnatalAgeDays: 0 }, 36],
    [{ gestationalAgeWeeks: 34, postnatalAgeDays: 6 }, 36],
    [{ gestationalAgeWeeks: 35, postnatalAgeDays: 0 }, 24],
  ])("matches ANMF 2024 PMA boundary %#", (override, hours) => {
    expect(gent(override).references.ANMF.intervalMinHours).toBe(hours);
  });

  it("forces ANMF hypothermia interval to 36h regardless of PMA (S10)", () => {
    expect(
      gent({ gestationalAgeWeeks: 27, postnatalAgeDays: 2, currentWeightKg: 0.9, therapeuticHypothermia: true })
        .references.ANMF.intervalMinHours,
    ).toBe(36);
    expect(
      gent({ gestationalAgeWeeks: 39, postnatalAgeDays: 2, currentWeightKg: 3.2, therapeuticHypothermia: true })
        .references.ANMF.intervalMinHours,
    ).toBe(36);
  });

  it("keeps 36h on hypothermia + COX inhibitor and includes combination note (S11)", () => {
    const anmf = gent({
      gestationalAgeWeeks: 39,
      postnatalAgeDays: 2,
      currentWeightKg: 3.2,
      therapeuticHypothermia: true,
      coxInhibitorTherapy: true,
    }).references.ANMF;
    expect(anmf.intervalMinHours).toBe(36);
    expect(anmf.notes.join(" ")).toContain("tidak memuat aturan untuk kombinasi");
  });

  it("adds 12h for COX inhibitor without hypothermia", () => {
    expect(
      gent({ gestationalAgeWeeks: 34, postnatalAgeDays: 0, currentWeightKg: 2.0, coxInhibitorTherapy: true })
        .references.ANMF.intervalMinHours,
    ).toBe(48);
  });
});
