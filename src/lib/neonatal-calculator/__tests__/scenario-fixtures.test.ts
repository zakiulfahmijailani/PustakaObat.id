import { describe, expect, it } from "vitest";
import { calculateRecommendations } from "../recommendation-engine";
import { patient } from "./fixtures";
import {
  HISTORICAL_V20_GENTAMICIN_SNAPSHOT,
  HISTORICAL_V20_RULE_VERSION,
  HISTORICAL_V20_VANCOMYCIN_RENAL_SNAPSHOT,
} from "./historical-v20-fixtures";

describe("v22 scenario fixtures (and preserved v20 historical baseline reference)", () => {
  it("preserves historical v20 baseline snapshot for traceability", () => {
    expect(HISTORICAL_V20_RULE_VERSION).toBe("2026.07.13-production-2");
    expect(HISTORICAL_V20_GENTAMICIN_SNAPSHOT.institutionalPrimary.interval.allowedHours).toEqual([24, 48]);
    expect(HISTORICAL_V20_VANCOMYCIN_RENAL_SNAPSHOT.institutionalPrimary.dose.minMgPerKg).toBe(10);
  });

  it("computes the four independent v22 references for gentamicin", () => {
    const res = calculateRecommendations(patient());
    expect(res.pmaWeeks).toBeCloseTo(32 + 5 / 7, 9);
    expect(res.renalStatus).toBe("no-renal-impairment-criteria-met");
    expect(res.references.PPK).toMatchObject({
      doseMinMg: 7.5,
      doseMaxMg: 7.5,
      intervalMinHours: 24,
      intervalMaxHours: 48,
    });
    expect(res.references.PNPK).toMatchObject({
      doseMinMg: 7.5,
      doseMaxMg: 11.25,
      intervalMinHours: 24,
      intervalMaxHours: 24,
    });
    expect(res.references.IDAI).toMatchObject({
      doseMinMg: 7.5,
      intervalMinHours: 36,
    });
    expect(res.references.ANMF).toMatchObject({
      doseMinMg: 7.5,
      intervalMinHours: 36,
    });
  });
});
