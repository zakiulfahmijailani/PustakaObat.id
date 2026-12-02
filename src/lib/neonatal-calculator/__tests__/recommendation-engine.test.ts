import { describe, expect, it } from "vitest";
import { CALCULATOR_RULE_VERSION } from "../constants";
import { checkExtremeDose, evaluateRegimen } from "../evaluation-engine";
import { calculateRecommendations } from "../recommendation-engine";
import { patient } from "./fixtures";

describe("recommendation and evaluation engine (v22)", () => {
  it("returns four independent references and rule version 2026.12.01", () => {
    const result = calculateRecommendations(patient());
    expect(Object.keys(result.references)).toEqual(["PPK", "PNPK", "IDAI", "ANMF"]);
    expect(result.calculatorRuleVersion).toBe(CALCULATOR_RULE_VERSION);
    expect(CALCULATOR_RULE_VERSION).toBe("2026.12.01");
  });

  it("evaluates three separate measures without tolerance (F1-F7)", () => {
    const gent = calculateRecommendations(
      patient({ gestationalAgeWeeks: 33, postnatalAgeDays: 8, currentWeightKg: 1.72 }),
    );
    const ev = evaluateRegimen(gent, {
      actualDoseMg: 8.6,
      actualIntervalHours: 36,
      hasManual: false,
      manualDoseMinMg: null,
      manualDoseMaxMg: null,
      manualIntervalMinHours: null,
      manualIntervalMaxHours: null,
    });
    expect(ev.targets.PPK.dose.category).toBe("Sesuai");
    expect(ev.targets.PPK.frequency.category).toBe("Sesuai");
    expect(ev.targets.PPK.daily.category).toBe("Sesuai");
    expect(ev.targets.PNPK.dose.category).toBe("Sesuai");
    expect(ev.targets.PNPK.frequency.category).toBe("Lebih jarang");
    expect(ev.targets.PNPK.frequency.formattedText).toBe(
      "Lebih jarang (-0,333 dosis/hari; -33,3%; interval 36 jam lebih panjang dari 24 jam)",
    );
    expect(ev.targets.PNPK.daily.category).toBe("Di bawah rentang");
  });

  it("applies zero tolerance on single-value references and detects extreme doses", () => {
    const gent = calculateRecommendations(
      patient({ gestationalAgeWeeks: 33, postnatalAgeDays: 8, currentWeightKg: 1.72 }),
    );
    const ev = evaluateRegimen(gent, {
      actualDoseMg: 9,
      actualIntervalHours: 24,
      hasManual: false,
      manualDoseMinMg: null,
      manualDoseMaxMg: null,
      manualIntervalMinHours: null,
      manualIntervalMaxHours: null,
    });
    expect(ev.targets.ANMF.dose.formattedText).toBe("Di atas rentang (+0,4 mg; +4,7%)");

    const vanc = calculateRecommendations(
      patient({ antibiotic: "vankomisin", gestationalAgeWeeks: 38, postnatalAgeDays: 5, currentWeightKg: 3 }),
    );
    expect(checkExtremeDose(vanc, 100)).toBe("atas");
    expect(checkExtremeDose(vanc, 45)).toBeNull();
    expect(checkExtremeDose(vanc, 20)).toBe("bawah");
  });

  it("marks all 12 actual cells Tidak dapat dinilai on renal impairment while still evaluating manual calculation", () => {
    const res = calculateRecommendations(
      patient({ antibiotic: "gentamisin", gestationalAgeWeeks: 38, postnatalAgeDays: 5, currentWeightKg: 3, serumCreatinineMgDl: 1.2, urineOutputMlKgHour: 2 }),
    );
    const ev = evaluateRegimen(res, {
      actualDoseMg: 15,
      actualIntervalHours: 24,
      hasManual: true,
      manualDoseMinMg: 15,
      manualDoseMaxMg: 15,
      manualIntervalMinHours: 24,
      manualIntervalMaxHours: 48,
    });
    for (const code of ["PPK", "PNPK", "IDAI", "ANMF"] as const) {
      expect(ev.targets[code].dose.category).toBe("Tidak dapat dinilai");
      expect(ev.targets[code].frequency.category).toBe("Tidak dapat dinilai");
      expect(ev.targets[code].daily.category).toBe("Tidak dapat dinilai");
      expect(ev.targets[code].manualDose?.category).toBe("Sesuai");
    }
  });
});
