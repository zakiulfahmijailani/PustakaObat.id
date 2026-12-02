import { describe, expect, it } from "vitest";
import { calculateRecommendations } from "../recommendation-engine";
import { patient } from "./fixtures";

function vanc(overrides = {}) {
  return calculateRecommendations(patient({ antibiotic: "vankomisin", ...overrides }));
}

describe("vancomycin rules across 4 independent references (v22: S2, S3, S6)", () => {
  it("uses PPK Syok Sepsis 2023 (†) for PPK and general child dose (‡) for PNPK", () => {
    const res = vanc({ gestationalAgeWeeks: 38, postnatalAgeDays: 5, currentWeightKg: 3.0 });
    expect(res.references.PPK).toMatchObject({
      doseMinMgPerKg: 10,
      doseMaxMgPerKg: 20,
      intervalMinHours: 6,
      intervalMaxHours: 8,
      dailyMinMgPerKg: 40,
      dailyMaxMgPerKg: 60,
      basis: "harian",
      marker: "†",
    });
    expect(res.references.PPK.source).toContain("Syok Sepsis");
    expect(res.references.PNPK).toMatchObject({
      doseMinMgPerKg: 10,
      doseMaxMgPerKg: 20,
      intervalMinHours: 6,
      intervalMaxHours: 8,
      dailyMinMgPerKg: 40,
      dailyMaxMgPerKg: 60,
      basis: "harian",
      marker: "‡",
    });
  });

  it.each([
    [{ currentWeightKg: 1.19, postnatalAgeDays: 3 }, [15, 15, 24, 24]],
    [{ currentWeightKg: 1.2, postnatalAgeDays: 7 }, [10, 15, 12, 18]],
    [{ currentWeightKg: 1.2, postnatalAgeDays: 8 }, [10, 15, 8, 12]],
    [{ currentWeightKg: 2.0, postnatalAgeDays: 3 }, [10, 15, 12, 18]],
    [{ currentWeightKg: 2.01, postnatalAgeDays: 7 }, [10, 15, 8, 12]],
    [{ currentWeightKg: 2.01, postnatalAgeDays: 8 }, [10, 15, 6, 8]],
  ])("matches IDAI 2013 weight & day-7 boundary %#", (override, expected) => {
    const idai = vanc(override).references.IDAI;
    expect([
      idai.doseMinMgPerKg,
      idai.doseMaxMgPerKg,
      idai.intervalMinHours,
      idai.intervalMaxHours,
    ]).toEqual(expected);
  });

  it.each([
    [{ gestationalAgeWeeks: 26, postnatalAgeDays: 2 }, 18],
    [{ gestationalAgeWeeks: 26, postnatalAgeDays: 3 }, 12],
    [{ gestationalAgeWeeks: 30, postnatalAgeDays: 14 }, 12],
    [{ gestationalAgeWeeks: 30, postnatalAgeDays: 15 }, 8],
    [{ gestationalAgeWeeks: 37, postnatalAgeDays: 7 }, 12],
    [{ gestationalAgeWeeks: 37, postnatalAgeDays: 8 }, 8],
    [{ gestationalAgeWeeks: 43, postnatalAgeDays: 14 }, 6],
  ])("matches ANMF 2024 PMA/PNA boundary %#", (override, hours) => {
    expect(vanc(override).references.ANMF.intervalMinHours).toBe(hours);
  });

  it("keeps all 4 regimens visible and adds renal notes on renal impairment (S6)", () => {
    const res = vanc({ gestationalAgeWeeks: 26, postnatalAgeDays: 2, currentWeightKg: 0.74, serumCreatinineMgDl: 1.1, urineOutputMlKgHour: 1.8 });
    expect(res.renalCriteriaMet.length).toBeGreaterThan(0);
    expect(res.references.PPK.available).toBe(true);
    expect(res.references.ANMF.available).toBe(true);
    expect(res.renalNotes.join(" ")).toContain("dosis TUNGGAL 10 mg/kg");
    const titlesAndMsgs = res.patientWarnings.map((w) => w.title + w.message).join(" ");
    expect(titlesAndMsgs).toContain("72 jam pertama");
    expect(titlesAndMsgs).toContain("Evans dkk., 2023");
  });
});
