import { describe, expect, it } from "vitest";
import {
  determineRenalStatus,
  formatRenalStatusText,
  getMetRenalCriteria,
  getRenalRiskFactors,
  hasRenalImpairmentCriteria,
} from "../renal";
import { patient } from "./fixtures";

describe("UNC 2023 renal criteria and risk factors (v22: S3, S6, S7, S8, S9)", () => {
  it("matches SCr >= 1.0 mg/dL (boundary)", () => {
    expect(hasRenalImpairmentCriteria(1.0, undefined)).toBe(true);
    expect(hasRenalImpairmentCriteria(0.99, undefined)).toBe(false);
  });

  it("matches SCr >= 0.5 and UOP < 1.0 (both sides of boundary)", () => {
    expect(hasRenalImpairmentCriteria(0.5, 0.999)).toBe(true);
    expect(hasRenalImpairmentCriteria(0.5, 1.0)).toBe(false);
    expect(hasRenalImpairmentCriteria(0.49, 0.9)).toBe(false);
  });

  it("matches UOP < 0.5 alone regardless of SCr (S7)", () => {
    expect(hasRenalImpairmentCriteria(0.4, 0.4)).toBe(true);
    expect(hasRenalImpairmentCriteria(0.4, 0.499)).toBe(true);
    expect(hasRenalImpairmentCriteria(0.4, 0.5)).toBe(false);
    expect(hasRenalImpairmentCriteria(undefined, 0.4)).toBe(true);
  });

  it("collects all met criteria simultaneously", () => {
    const met = getMetRenalCriteria(1.2, 0.3);
    expect(met).toHaveLength(3);
  });

  it("never assumes normal when renal data is unavailable (S8)", () => {
    const status = determineRenalStatus(
      patient({ renalDataAvailable: false, serumCreatinineMgDl: undefined, urineOutputMlKgHour: undefined }),
    );
    expect(status).toBe("data-unavailable");
    expect(formatRenalStatusText(undefined, undefined, [])).toBe(
      "Tidak diisi (gangguan ginjal tidak dapat dinilai)",
    );
  });

  it("lists all five source-attributed renal risk factors (S9)", () => {
    const factors = getRenalRiskFactors(
      patient({
        antibiotic: "vankomisin",
        gestationalAgeWeeks: 28,
        currentWeightKg: 1.49,
        therapeuticHypothermia: true,
        coxInhibitorTherapy: true,
      }),
      28,
    );
    const joined = factors.join(" ");
    expect(factors).toHaveLength(5);
    expect(joined).toContain("Jetton dkk., 2017");
    expect(joined).toContain("Koralkar dkk., 2011");
    expect(joined).toContain("hipotermia");
    expect(joined).toContain("indometasin/ibuprofen");
    expect(joined).toContain("vankomisin");
  });
});
