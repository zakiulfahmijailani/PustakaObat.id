import { anmfRegimen } from "./anmf-guidelines";
import {
  ADDITIONAL_REFERENCE_NOTES,
  CALCULATOR_RULE_VERSION,
  MISSING_SCR_TEXT,
  NUMERIC_EPSILON,
  REFERENCE_ORDER,
  RENAL_CRITERIA_TEXT,
  RENAL_IMPAIRMENT_NOTES,
  WARNING_SEVERITY_ORDER,
} from "./constants";
import { formatIntervalRange, formatNumber, formatRange } from "./formatters";
import { calculatePmaWeeks, calculateTotalGestationalAgeWeeks } from "./pma";
import { idaiRegimen, pnpkRegimen, ppkRegimen } from "./reference-guidelines";
import {
  determineRenalStatus,
  formatRenalStatusText,
  getMetRenalCriteria,
  getRenalRiskFactors,
} from "./renal";
import type {
  CalculatorResult,
  ClinicalWarning,
  PatientInput,
  ReferenceCode,
  ReferenceRegimen,
} from "./types";
import { validatePatientInput } from "./validation";

function sortWarnings(warnings: ClinicalWarning[]): ClinicalWarning[] {
  return [...warnings].sort(
    (a, b) => WARNING_SEVERITY_ORDER[a.severity] - WARNING_SEVERITY_ORDER[b.severity],
  );
}

function buildPatientWarnings(params: {
  input: PatientInput;
  totalGaWeeks: number;
  renalDataAvailable: boolean;
  renalCriteriaMet: string[];
  renalRiskFactors: string[];
}): ClinicalWarning[] {
  const { input, totalGaWeeks, renalDataAvailable, renalCriteriaMet, renalRiskFactors } = params;
  const warnings: ClinicalWarning[] = [];

  if (renalCriteriaMet.length > 0) {
    warnings.push({
      code: "RENAL_IMPAIRMENT_CRITERIA_MET",
      severity: "bahaya",
      title: "Kemungkinan gangguan fungsi ginjal",
      message:
        `Kriteria gangguan ginjal UNC (2023) terpenuhi: ${renalCriteriaMet.join("; ")}. ${RENAL_CRITERIA_TEXT} ` +
        "Semua rujukan meminta penyesuaian pada gangguan ginjal yang ditentukan dari kadar obat atau klirens kreatinin, sehingga " +
        "regimen di tabel adalah regimen standar dan kesesuaian pemberian tidak dapat dinilai. Catatan setiap rujukan ada di bawah tabel.",
    });
  }

  if (!renalDataAvailable) {
    if (renalRiskFactors.length > 0) {
      warnings.push({
        code: "RENAL_DATA_UNAVAILABLE_RISK",
        severity: "bahaya",
        title: "Data fungsi ginjal tidak diisi pada pasien dengan faktor risiko gangguan ginjal",
        message: `${MISSING_SCR_TEXT}\nFaktor risiko pada pasien ini: ${renalRiskFactors.join("; ")}.`,
      });
    } else {
      warnings.push({
        code: "RENAL_DATA_UNAVAILABLE",
        severity: "perhatian",
        title: "Data fungsi ginjal tidak diisi",
        message: MISSING_SCR_TEXT,
      });
    }
  }

  const scr = input.renalDataAvailable ? input.serumCreatinineMgDl : undefined;
  const uop = input.renalDataAvailable ? input.urineOutputMlKgHour : undefined;

  if (scr !== undefined && uop === undefined && scr >= 0.5 && scr < 1.0) {
    warnings.push({
      code: "RENAL_URINE_OUTPUT_MISSING",
      severity: "perhatian",
      title: "Produksi urin tidak diisi",
      message:
        `Kreatinin serum ${formatNumber(scr)} mg/dL berada pada rentang 0,5 sampai <1 mg/dL. Menurut UNC (2023), nilai ini menandakan ` +
        "gangguan ginjal bila produksi urin <1 mL/kg/jam. Karena produksi urin tidak diisi, kriteria tersebut tidak dapat dinilai.",
    });
  }

  if (renalCriteriaMet.length > 0 && scr !== undefined && scr >= 0.5 && input.postnatalAgeDays <= 3) {
    warnings.push({
      code: "MATERNAL_SCR_72H",
      severity: "perhatian",
      title: "Kreatinin serum pada 72 jam pertama kehidupan",
      message:
        "Pada 72 jam pertama kehidupan, kreatinin serum bayi masih mencerminkan kadar kreatinin ibu (Evans dkk., 2023), sehingga nilai tinggi " +
        "belum tentu menandakan gangguan ginjal bayi. Nilai tren kreatinin serum dan produksi urin bersama DPJP.",
    });
  }

  if (input.therapeuticHypothermia && totalGaWeeks < 35) {
    warnings.push({
      code: "HYPOTHERMIA_GA_UNDER_35",
      severity: "perhatian",
      title: "Periksa isian hipotermia terapeutik",
      message:
        "Uji klinis yang menjadi dasar hipotermia terapeutik melibatkan bayi dengan usia gestasi ≥35-36 minggu " +
        "(AAP Committee on Fetus and Newborn; Papile dkk., 2014). Pasien ini lahir pada usia gestasi <35 minggu; pastikan isian ini benar.",
    });
  }

  return sortWarnings(warnings);
}

function buildRecommendationWarnings(
  patientWarnings: ClinicalWarning[],
  references: Record<ReferenceCode, ReferenceRegimen>,
): ClinicalWarning[] {
  const warnings = [...patientWarnings];
  const regs = REFERENCE_ORDER.map((k) => references[k]).filter((r) => r.available);
  if (regs.length > 0) {
    const loInterval = Math.max(...regs.map((r) => r.intervalMinHours));
    const hiInterval = Math.min(...regs.map((r) => r.intervalMaxHours));
    const loDose = Math.max(...regs.map((r) => r.doseMinMgPerKg));
    const hiDose = Math.min(...regs.map((r) => r.doseMaxMgPerKg));
    const diffs: string[] = [];

    if (loDose > hiDose + NUMERIC_EPSILON) {
      diffs.push(
        `dosis per pemberian (${regs
          .map((r) => `${r.name} ${formatRange(r.doseMinMgPerKg, r.doseMaxMgPerKg, "mg/kg")}`)
          .join("; ")})`,
      );
    }
    if (loInterval > hiInterval) {
      diffs.push(
        `interval (${regs
          .map((r) => `${r.name} ${formatIntervalRange(r.intervalMinHours, r.intervalMaxHours)}`)
          .join("; ")})`,
      );
    }
    if (diffs.length > 0) {
      warnings.push({
        code: "REFERENCE_REGIMEN_DISAGREEMENT",
        severity: "info",
        title: "Rujukan memberi regimen yang berbeda untuk pasien ini",
        message: `Tidak ada satu regimen yang sesuai dengan keempat rujukan sekaligus untuk ${diffs.join(" dan ")}.`,
      });
    }
  }
  return sortWarnings(warnings);
}

/**
 * Computes independent regimen recommendations across PPK, PNPK, IDAI 2013, and ANMF 2024.
 * Mirrors v22 reference `bangun_rekomendasi`.
 */
export function buildRecommendationsFromSafeInput(
  safeInput: PatientInput,
  options?: { allowUncheckedUopWithoutScr?: boolean },
): CalculatorResult {
  const totalGaWeeks = calculateTotalGestationalAgeWeeks(
    safeInput.gestationalAgeWeeks,
    safeInput.gestationalAgeDays ?? 0,
  );
  const pmaWeeks = calculatePmaWeeks(
    safeInput.gestationalAgeWeeks,
    safeInput.postnatalAgeDays,
    safeInput.gestationalAgeDays ?? 0,
  );

  const references: Record<ReferenceCode, ReferenceRegimen> = {
    PPK: ppkRegimen(safeInput.antibiotic, safeInput.currentWeightKg),
    PNPK: pnpkRegimen(safeInput.antibiotic, safeInput.currentWeightKg),
    IDAI: idaiRegimen(
      safeInput.antibiotic,
      pmaWeeks,
      safeInput.postnatalAgeDays,
      safeInput.currentWeightKg,
    ),
    ANMF: anmfRegimen(safeInput, pmaWeeks),
  };

  const scr =
    safeInput.renalDataAvailable || options?.allowUncheckedUopWithoutScr
      ? safeInput.serumCreatinineMgDl
      : undefined;
  const uop =
    safeInput.renalDataAvailable || options?.allowUncheckedUopWithoutScr
      ? safeInput.urineOutputMlKgHour
      : undefined;

  const renalCriteriaMet = getMetRenalCriteria(scr, uop);
  const renalDataAvailable = scr !== undefined;
  const renalStatus = determineRenalStatus({
    ...safeInput,
    renalDataAvailable,
    serumCreatinineMgDl: scr,
    urineOutputMlKgHour: uop,
  });
  const renalStatusText = formatRenalStatusText(scr, uop, renalCriteriaMet);
  const renalRiskFactors = getRenalRiskFactors(safeInput, totalGaWeeks);

  const patientWarnings = buildPatientWarnings({
    input: safeInput,
    totalGaWeeks,
    renalDataAvailable,
    renalCriteriaMet,
    renalRiskFactors,
  });
  const recommendationWarnings = buildRecommendationWarnings(patientWarnings, references);

  return {
    input: safeInput,
    gestationalAgeTotalWeeks: totalGaWeeks,
    pmaWeeks,
    renalDataAvailable,
    renalCriteriaMet,
    renalStatus,
    renalStatusText,
    renalRiskFactors,
    references,
    patientWarnings,
    recommendationWarnings,
    renalNotes: renalCriteriaMet.length > 0 ? [...RENAL_IMPAIRMENT_NOTES[safeInput.antibiotic]] : [],
    additionalReferenceNotes: [...ADDITIONAL_REFERENCE_NOTES[safeInput.antibiotic]],
    calculatorRuleVersion: CALCULATOR_RULE_VERSION,
  };
}

export function calculateRecommendations(input: PatientInput): CalculatorResult {
  const validated = validatePatientInput(input);
  if (!validated.success) {
    throw new Error(validated.issues.map((issue) => issue.message).join(" "));
  }
  return buildRecommendationsFromSafeInput(validated.data);
}
