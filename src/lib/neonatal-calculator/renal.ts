import { RENAL_THRESHOLDS } from "./constants";
import { formatNumber } from "./formatters";
import type { PatientInput, RenalStatus } from "./types";

/**
 * UNC (2023) Table 1 renal impairment criteria assessable from a single measurement:
 * - Neonates (<=44 weeks): SCr >= 1 mg/dL
 * - Neonates: SCr >= 0.5 mg/dL AND urine output < 1 mL/kg/hour
 * - All ages (S7 in v22): urine output < 0.5 mL/kg/hour
 */
export function getMetRenalCriteria(
  serumCreatinineMgDl?: number,
  urineOutputMlKgHour?: number,
): string[] {
  const criteria: string[] = [];
  if (
    serumCreatinineMgDl !== undefined &&
    serumCreatinineMgDl >= RENAL_THRESHOLDS.serumCreatinineHighMgDl
  ) {
    criteria.push("kreatinin serum (SCr) ≥1 mg/dL");
  }
  if (
    serumCreatinineMgDl !== undefined &&
    urineOutputMlKgHour !== undefined &&
    serumCreatinineMgDl >= RENAL_THRESHOLDS.serumCreatinineWithLowUrineOutputMgDl &&
    urineOutputMlKgHour < RENAL_THRESHOLDS.lowUrineOutputMlKgHour
  ) {
    criteria.push("SCr ≥0,5 mg/dL dengan produksi urin <1 mL/kg/jam");
  }
  if (
    urineOutputMlKgHour !== undefined &&
    urineOutputMlKgHour < RENAL_THRESHOLDS.veryLowUrineOutputMlKgHour
  ) {
    criteria.push("produksi urin <0,5 mL/kg/jam");
  }
  return criteria;
}

export function hasRenalImpairmentCriteria(
  serumCreatinineMgDl?: number,
  urineOutputMlKgHour?: number,
): boolean {
  return getMetRenalCriteria(serumCreatinineMgDl, urineOutputMlKgHour).length > 0;
}

export function determineRenalStatus(input: PatientInput): RenalStatus {
  const scr = input.renalDataAvailable ? input.serumCreatinineMgDl : undefined;
  const uop = input.renalDataAvailable ? input.urineOutputMlKgHour : undefined;
  if (hasRenalImpairmentCriteria(scr, uop)) {
    return "renal-impairment-criteria-met";
  }
  if (scr === undefined) {
    return "data-unavailable";
  }
  return "no-renal-impairment-criteria-met";
}

export function formatRenalStatusText(
  scr: number | undefined,
  uop: number | undefined,
  criteriaMet: string[],
): string {
  if (scr === undefined) {
    return "Tidak diisi (gangguan ginjal tidak dapat dinilai)";
  }
  const uopText = uop !== undefined ? `${formatNumber(uop)} mL/kg/jam` : "tidak diisi";
  const prefix = `SCr ${formatNumber(scr)} mg/dL; produksi urin ${uopText}: `;
  return (
    prefix +
    (criteriaMet.length > 0
      ? "memenuhi kriteria gangguan ginjal UNC"
      : "tidak memenuhi kriteria gangguan ginjal UNC")
  );
}

/**
 * Source-attributed renal risk factors (S9 in v22):
 * Jetton et al. 2017 (GA <29 weeks), Koralkar et al. 2011 (weight <1.5 kg),
 * ANMF (hypothermia, COX inhibitor), UNC/ANMF (vancomycin).
 */
export function getRenalRiskFactors(
  input: PatientInput,
  totalGestationalAgeWeeks: number,
): string[] {
  const factors: string[] = [];
  if (totalGestationalAgeWeeks < 29) {
    factors.push(
      "usia gestasi <29 minggu (gangguan ginjal akut terjadi pada 48% bayi usia gestasi 22 sampai <29 minggu; Jetton dkk., 2017)",
    );
  }
  if (input.currentWeightKg < 1.5) {
    factors.push(
      "berat <1,5 kg (gangguan ginjal akut terjadi pada 18% bayi berat lahir sangat rendah; Koralkar dkk., 2011)",
    );
  }
  if (input.therapeuticHypothermia) {
    factors.push("hipotermia terapeutik (ANMF meminta pemantauan kadar obat lebih awal)");
  }
  if (input.coxInhibitorTherapy) {
    factors.push(
      "indometasin/ibuprofen (ANMF memperpanjang interval aminoglikosida; UNC menyebut NSAID sebagai obat nefrotoksik)",
    );
  }
  if (input.antibiotic === "vankomisin") {
    factors.push("vankomisin (ANMF dan UNC: obat nefrotoksik)");
  }
  return factors;
}
