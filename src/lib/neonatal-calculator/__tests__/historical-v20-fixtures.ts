/**
 * Historical v20 / pre-v22 snapshot fixtures preserved for audit traceability.
 *
 * Prior to v22 (rule version 2026.12.01), the calculator grouped recommendations into three
 * combined/comparator buckets (`institutionalPrimary`, `institutionalAgeComparator`, `anmf2024`),
 * used discrete `[24, 48]` intervals for institutional gentamicin, used UNC 2023 as the routine
 * vancomycin comparator, and replaced vancomycin recommendations with a single 10 mg/kg dose on
 * renal impairment. In v22, those were replaced by four independent references (PPK, PNPK 2021,
 * Formularium IDAI 2013, ANMF 2024), three evaluation measures (dose, frequency, daily dose),
 * and full UNC Tabel 1 renal criteria including urine output < 0.5 mL/kg/hour.
 */
export const HISTORICAL_V20_RULE_VERSION = "2026.07.13-production-2";

export const HISTORICAL_V20_GENTAMICIN_SNAPSHOT = {
  pmaWeeks: 32 + 5 / 7,
  renalStatus: "no-renal-impairment-criteria-met",
  institutionalPrimary: {
    id: "GENT-INST-PRIMARY",
    label: "Pedoman Institusi / RS — Utama",
    dose: { minMgPerKg: 5, maxMgPerKg: 7.5, minTotalMg: 7.5, maxTotalMg: 11.25 },
    interval: { kind: "discrete", allowedHours: [24, 48] },
  },
  anmf: {
    dose: { minMgPerKg: 5, maxMgPerKg: 5, minTotalMg: 7.5, maxTotalMg: 7.5 },
    interval: { kind: "single", hours: 36 },
  },
} as const;

export const HISTORICAL_V20_VANCOMYCIN_RENAL_SNAPSHOT = {
  renalStatus: "renal-impairment-criteria-met",
  institutionalPrimary: {
    dose: { minMgPerKg: 10, maxMgPerKg: 10, minTotalMg: 18, maxTotalMg: 18 },
    interval: { kind: "single-dose-only" },
    eligibleForRegimenEvaluation: false,
  },
} as const;
