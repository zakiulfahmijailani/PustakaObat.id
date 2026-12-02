import { describe, expect, it } from "vitest";
import { calculateRecommendations } from "../recommendation-engine";
import { patient } from "./fixtures";

function amik(overrides = {}) {
  return calculateRecommendations(patient({ antibiotic: "amikasin", ...overrides }));
}

describe("amikacin rules across 4 independent references (v22)", () => {
  it("computes PPK (15 mg/kg tiap 24 jam) and PNPK (15-20 mg/kg/hari in 1 dose)", () => {
    const res = amik({ gestationalAgeWeeks: 30, postnatalAgeDays: 4, currentWeightKg: 1.38 });
    expect(res.references.PPK).toMatchObject({
      doseMinMgPerKg: 15,
      doseMaxMgPerKg: 15,
      intervalMinHours: 24,
      dailyMinMgPerKg: 15,
    });
    expect(res.references.PNPK).toMatchObject({
      doseMinMgPerKg: 15,
      doseMaxMgPerKg: 20,
      intervalMinHours: 24,
      dailyMinMgPerKg: 15,
      dailyMaxMgPerKg: 20,
    });
  });

  it.each([
    [{ gestationalAgeWeeks: 27, postnatalAgeDays: 6 }, 36],
    [{ gestationalAgeWeeks: 28, postnatalAgeDays: 0 }, 24],
    [{ gestationalAgeWeeks: 29, postnatalAgeDays: 6 }, 24],
    [{ gestationalAgeWeeks: 30, postnatalAgeDays: 0 }, 18],
    [{ gestationalAgeWeeks: 35, postnatalAgeDays: 6 }, 18],
    [{ gestationalAgeWeeks: 36, postnatalAgeDays: 0 }, 12],
    [{ gestationalAgeWeeks: 37, postnatalAgeDays: 7 }, 12],
    [{ gestationalAgeWeeks: 37, postnatalAgeDays: 8 }, 8],
    [{ gestationalAgeWeeks: 36, postnatalAgeDays: 6 }, 12],
    [{ gestationalAgeWeeks: 36, postnatalAgeDays: 10 }, 8],
  ])("matches IDAI 2013 corrected age boundary %#", (override, hours) => {
    const idai = amik(override).references.IDAI;
    expect(idai.doseMinMgPerKg).toBe(7.5);
    expect(idai.intervalMinHours).toBe(hours);
  });

  it.each([
    [{ gestationalAgeWeeks: 28, postnatalAgeDays: 7 }, 14, 48],
    [{ gestationalAgeWeeks: 28, postnatalAgeDays: 8 }, 12, 36],
    [{ gestationalAgeWeeks: 30, postnatalAgeDays: 4 }, 12, 36],
    [{ gestationalAgeWeeks: 33, postnatalAgeDays: 8 }, 12, 24],
    [{ gestationalAgeWeeks: 35, postnatalAgeDays: 0 }, 12, 24],
  ])("matches ANMF 2024 PMA/PNA boundary %#", (override, mgPerKg, hours) => {
    const anmf = amik(override).references.ANMF;
    expect(anmf.doseMinMgPerKg).toBe(mgPerKg);
    expect(anmf.intervalMinHours).toBe(hours);
  });

  it("adds 12h once when hypothermia and/or COX inhibitor active (S11)", () => {
    expect(
      amik({ gestationalAgeWeeks: 39, postnatalAgeDays: 1, therapeuticHypothermia: true }).references.ANMF
        .intervalMinHours,
    ).toBe(36);
    expect(
      amik({ gestationalAgeWeeks: 39, postnatalAgeDays: 1, coxInhibitorTherapy: true }).references.ANMF
        .intervalMinHours,
    ).toBe(36);
    expect(
      amik({
        gestationalAgeWeeks: 39,
        postnatalAgeDays: 1,
        therapeuticHypothermia: true,
        coxInhibitorTherapy: true,
      }).references.ANMF.intervalMinHours,
    ).toBe(36);
  });
});
