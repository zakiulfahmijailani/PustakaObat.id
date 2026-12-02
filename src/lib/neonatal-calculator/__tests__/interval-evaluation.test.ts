import { describe, expect, it } from "vitest";
import { evaluateActualAgainstRegimen, evaluateManualAgainstRegimen } from "../evaluation-engine";
import { buildRegimen } from "../reference-guidelines";

describe("interval & range evaluation (v22)", () => {
  const ppkGent = buildRegimen({
    code: "PPK",
    weightKg: 2,
    doseMinMgPerKg: 5,
    doseMaxMgPerKg: 5,
    intervalMinHours: 24,
    intervalMaxHours: 48,
    text: "5 mg/kg per pemberian, tiap 24-48 jam",
    source: "PPK",
  });

  it("treats 24h, 36h, and 48h as Sesuai inside PPK 24-48 jam range", () => {
    expect(evaluateActualAgainstRegimen(ppkGent, 2, true, 10, 24).frequency.category).toBe("Sesuai");
    expect(evaluateActualAgainstRegimen(ppkGent, 2, true, 10, 36).frequency.category).toBe("Sesuai");
    expect(evaluateActualAgainstRegimen(ppkGent, 2, true, 10, 48).frequency.category).toBe("Sesuai");
  });

  it("classifies shorter intervals as Lebih sering and longer intervals as Lebih jarang", () => {
    const shorter = evaluateActualAgainstRegimen(ppkGent, 2, true, 10, 12);
    expect(shorter.frequency.category).toBe("Lebih sering");
    expect(shorter.frequency.formattedText).toContain("lebih pendek dari 24 jam");

    const longer = evaluateActualAgainstRegimen(ppkGent, 2, true, 10, 72);
    expect(longer.frequency.category).toBe("Lebih jarang");
    expect(longer.frequency.formattedText).toContain("lebih panjang dari 48 jam");
  });

  it("evaluates manual intervals with the same frequency logic (F7)", () => {
    const pnpk = buildRegimen({
      code: "PNPK",
      weightKg: 1.38,
      basis: "harian",
      intervalMinHours: 24,
      intervalMaxHours: 24,
      dailyMinMgPerKg: 15,
      dailyMaxMgPerKg: 20,
      text: "15-20 mg/kg/hari dalam 1 dosis",
      source: "PNPK",
    });
    const manual = evaluateManualAgainstRegimen(pnpk, 1.38, 20, 21, 24, 36);
    expect(manual.frequency.category).toBe("Lebih jarang");
  });
});
