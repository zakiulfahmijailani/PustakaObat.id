import { ANTIBIOTICS, INPUT_LIMITS } from "./constants";
import { formatAgeWeeks, formatNumber } from "./formatters";
import { calculateTotalGestationalAgeWeeks } from "./pma";
import type {
  Antibiotic,
  PatientInput,
  RegimenEvaluationInput,
  ValidationIssue,
  ValidationResult,
} from "./types";

export function sanitizePatientLabel(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const sanitized = value
    .replace(/[<>\u0000-\u001F\u007F]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, INPUT_LIMITS.patientLabelMaxLength);
  return sanitized || undefined;
}

/** Parses decimal input accepting both comma and dot; empty returns null, malformed returns NaN. */
export function parseDecimalText(raw: string): number | null {
  const trimmed = raw.trim().replace(",", ".");
  if (trimmed === "") return null;
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(trimmed)) return Number.NaN;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

function finite(value: number): boolean {
  return Number.isFinite(value);
}

export type PatientFormRaw = {
  patientLabel: string;
  antibiotic: string;
  gestationalAgeWeeks: string;
  gestationalAgeDays: string;
  postnatalAgeDays: string;
  currentWeightKg: string;
  renalDataAvailable: boolean;
  serumCreatinineMgDl: string;
  urineOutputMlKgHour: string;
  therapeuticHypothermia: boolean;
  coxInhibitorTherapy: boolean;
  severeSepsisOrHighRiskInfection: boolean;
};

export type EvaluationFormRaw = {
  actualDoseMg: string;
  actualIntervalHours: string;
  hasManual: boolean;
  manualDoseMinMg: string;
  manualDoseMaxMg: string;
  manualIntervalMinHours: string;
  manualIntervalMaxHours: string;
};

/**
 * Validates raw text form inputs for PatientInput, collecting ALL missing and malformed
 * fields together (matching v22 reference `_PengumpulIsian` + `_cek_isian`).
 */
export function validatePatientFormRaw(raw: PatientFormRaw): ValidationResult<PatientInput> {
  const missing: Array<{ field: string; label: string }> = [];
  const malformed: Array<{ field: string; message: string }> = [];
  const rangeIssues: ValidationIssue[] = [];

  if (!ANTIBIOTICS.includes(raw.antibiotic as Antibiotic)) {
    missing.push({ field: "antibiotic", label: "Antibiotik" });
  }

  const readField = (
    text: string,
    field: string,
    label: string,
    required: boolean,
    integerOnly: boolean,
  ): number | undefined => {
    const val = parseDecimalText(text);
    if (val === null) {
      if (required) missing.push({ field, label });
      return undefined;
    }
    if (!Number.isFinite(val)) {
      malformed.push({ field, message: `${label} ("${text}" bukan angka)` });
      return undefined;
    }
    if (integerOnly) {
      if (Math.abs(val - Math.round(val)) > 1e-9) {
        malformed.push({ field, message: `${label} harus bilangan bulat` });
        return undefined;
      }
      return Math.round(val);
    }
    return val;
  };

  const gaWeeks = readField(
    raw.gestationalAgeWeeks,
    "gestationalAgeWeeks",
    "Usia gestasi saat lahir (minggu)",
    true,
    true,
  );
  const gaDays = readField(
    raw.gestationalAgeDays,
    "gestationalAgeDays",
    "Usia gestasi saat lahir (tambahan hari)",
    false,
    true,
  );
  const pnaDays = readField(
    raw.postnatalAgeDays,
    "postnatalAgeDays",
    "Usia pascalahir",
    true,
    true,
  );
  const weightKg = readField(raw.currentWeightKg, "currentWeightKg", "Berat badan", true, false);
  const scr = raw.renalDataAvailable
    ? readField(
        raw.serumCreatinineMgDl,
        "serumCreatinineMgDl",
        "Kreatinin serum (karena 'Data fungsi ginjal tersedia' dicentang)",
        true,
        false,
      )
    : undefined;
  const uop = raw.renalDataAvailable
    ? readField(raw.urineOutputMlKgHour, "urineOutputMlKgHour", "Produksi urin", false, false)
    : undefined;

  const issues: ValidationIssue[] = [];
  if (missing.length > 0) {
    issues.push({
      field: missing[0].field,
      message: `Isian berikut wajib diisi: ${missing.map((m) => m.label).join(", ")}.`,
    });
    for (const m of missing.slice(1)) {
      issues.push({ field: m.field, message: `${m.label} wajib diisi.` });
    }
  }
  if (malformed.length > 0) {
    issues.push({
      field: malformed[0].field,
      message: `Isian berikut belum benar: ${malformed.map((m) => m.message).join("; ")}.`,
    });
    for (const m of malformed.slice(1)) {
      issues.push({ field: m.field, message: m.message });
    }
  }

  if (gaDays !== undefined && (gaDays < 0 || gaDays > 6)) {
    rangeIssues.push({
      field: "gestationalAgeDays",
      message: "Tambahan hari pada usia gestasi harus 0-6 (7 hari = 1 minggu).",
    });
  }
  if (gaWeeks !== undefined && (gaDays === undefined || (gaDays >= 0 && gaDays <= 6))) {
    const gaTotal = calculateTotalGestationalAgeWeeks(gaWeeks, gaDays ?? 0);
    if (gaTotal < INPUT_LIMITS.gestationalAgeWeeks.min || gaTotal > INPUT_LIMITS.gestationalAgeWeeks.max) {
      rangeIssues.push({
        field: "gestationalAgeWeeks",
        message: `Usia gestasi saat lahir ${formatAgeWeeks(gaTotal)} di luar rentang yang dapat dihitung (22-43 minggu). Periksa kembali isian.`,
      });
    }
  }
  if (
    pnaDays !== undefined &&
    (pnaDays < INPUT_LIMITS.postnatalAgeDays.min || pnaDays > INPUT_LIMITS.postnatalAgeDays.max)
  ) {
    rangeIssues.push({
      field: "postnatalAgeDays",
      message:
        "Usia pascalahir di luar cakupan kalkulator (0-28 hari). Gunakan pedoman dosis bayi di atas 28 hari.",
    });
  }
  if (
    weightKg !== undefined &&
    (weightKg < INPUT_LIMITS.currentWeightKg.min || weightKg > INPUT_LIMITS.currentWeightKg.max)
  ) {
    const hint =
      weightKg >= 300
        ? " Tampaknya berat diisi dalam gram; isi dalam kilogram (mis. 1720 g = 1,72 kg)."
        : " Periksa kembali isian.";
    rangeIssues.push({
      field: "currentWeightKg",
      message: `Berat badan ${formatNumber(weightKg)} kg di luar rentang yang dapat dihitung (0,3-10 kg).${hint}`,
    });
  }
  if (
    scr !== undefined &&
    (scr < INPUT_LIMITS.serumCreatinineMgDl.min || scr > INPUT_LIMITS.serumCreatinineMgDl.max)
  ) {
    const hint =
      scr > 10
        ? " Tampaknya kreatinin diisi dalam µmol/L; bagi dengan 88,4 untuk mendapatkan mg/dL."
        : " Periksa kembali isian.";
    rangeIssues.push({
      field: "serumCreatinineMgDl",
      message: `Kreatinin serum ${formatNumber(scr)} mg/dL di luar rentang yang dapat dihitung (0-10 mg/dL).${hint}`,
    });
  }
  if (
    uop !== undefined &&
    (uop < INPUT_LIMITS.urineOutputMlKgHour.min || uop > INPUT_LIMITS.urineOutputMlKgHour.max)
  ) {
    rangeIssues.push({
      field: "urineOutputMlKgHour",
      message: `Produksi urin ${formatNumber(uop)} mL/kg/jam di luar rentang yang dapat dihitung (0-10 mL/kg/jam). Periksa kembali isian.`,
    });
  }

  const allIssues = [...issues, ...rangeIssues];
  if (allIssues.length > 0) {
    return { success: false, issues: allIssues };
  }

  return {
    success: true,
    data: {
      patientLabel: sanitizePatientLabel(raw.patientLabel),
      antibiotic: raw.antibiotic as Antibiotic,
      gestationalAgeWeeks: gaWeeks!,
      gestationalAgeDays: gaDays ?? 0,
      postnatalAgeDays: pnaDays!,
      currentWeightKg: weightKg!,
      renalDataAvailable: raw.renalDataAvailable,
      serumCreatinineMgDl: scr,
      urineOutputMlKgHour: uop,
      therapeuticHypothermia: raw.therapeuticHypothermia,
      coxInhibitorTherapy: raw.coxInhibitorTherapy,
      severeSepsisOrHighRiskInfection:
        raw.antibiotic === "vankomisin" ? raw.severeSepsisOrHighRiskInfection : false,
    },
  };
}

export function validateEvaluationFormRaw(
  raw: EvaluationFormRaw,
): ValidationResult<RegimenEvaluationInput> {
  const missing: Array<{ field: string; label: string }> = [];
  const malformed: Array<{ field: string; message: string }> = [];
  const rangeIssues: ValidationIssue[] = [];

  const readField = (
    text: string,
    field: string,
    label: string,
    integerOnly: boolean,
  ): number | null => {
    const val = parseDecimalText(text);
    if (val === null) {
      missing.push({ field, label });
      return null;
    }
    if (!Number.isFinite(val)) {
      malformed.push({ field, message: `${label} ("${text}" bukan angka)` });
      return null;
    }
    if (integerOnly) {
      if (Math.abs(val - Math.round(val)) > 1e-9) {
        malformed.push({ field, message: `${label} harus bilangan bulat` });
        return null;
      }
      return Math.round(val);
    }
    return val;
  };

  const actualDoseMg = readField(raw.actualDoseMg, "actualDoseMg", "Dosis aktual", false);
  const actualIntervalHours = readField(
    raw.actualIntervalHours,
    "actualIntervalHours",
    "Frekuensi aktual (setiap ... jam)",
    true,
  );

  let manualDoseMinMg: number | null = null;
  let manualDoseMaxMg: number | null = null;
  let manualIntervalMinHours: number | null = null;
  let manualIntervalMaxHours: number | null = null;

  if (raw.hasManual) {
    manualDoseMinMg = readField(
      raw.manualDoseMinMg,
      "manualDoseMinMg",
      "Dosis manual batas bawah",
      false,
    );
    manualDoseMaxMg = readField(
      raw.manualDoseMaxMg,
      "manualDoseMaxMg",
      "Dosis manual batas atas",
      false,
    );
    manualIntervalMinHours = readField(
      raw.manualIntervalMinHours,
      "manualIntervalMinHours",
      "Frekuensi manual paling sering (setiap ... jam)",
      true,
    );
    manualIntervalMaxHours = readField(
      raw.manualIntervalMaxHours,
      "manualIntervalMaxHours",
      "Frekuensi manual paling jarang (setiap ... jam)",
      true,
    );
  }

  const issues: ValidationIssue[] = [];
  if (missing.length > 0) {
    issues.push({
      field: missing[0].field,
      message: `Isian berikut wajib diisi: ${missing.map((m) => m.label).join(", ")}.`,
    });
    for (const m of missing.slice(1)) {
      issues.push({ field: m.field, message: `${m.label} wajib diisi.` });
    }
  }
  if (malformed.length > 0) {
    issues.push({
      field: malformed[0].field,
      message: `Isian berikut belum benar: ${malformed.map((m) => m.message).join("; ")}.`,
    });
    for (const m of malformed.slice(1)) {
      issues.push({ field: m.field, message: m.message });
    }
  }

  if (actualDoseMg !== null && actualDoseMg <= 0) {
    rangeIssues.push({
      field: "actualDoseMg",
      message: "Dosis aktual harus lebih dari 0 mg.",
    });
  }
  if (
    actualIntervalHours !== null &&
    (actualIntervalHours < INPUT_LIMITS.intervalHours.min ||
      actualIntervalHours > INPUT_LIMITS.intervalHours.max)
  ) {
    rangeIssues.push({
      field: "actualIntervalHours",
      message: "Frekuensi aktual: isi jarak antardosis 1-96 jam (mis. 24 untuk sekali sehari).",
    });
  }
  if (raw.hasManual) {
    if (
      (manualDoseMinMg !== null && manualDoseMinMg <= 0) ||
      (manualDoseMaxMg !== null && manualDoseMaxMg <= 0)
    ) {
      rangeIssues.push({
        field: manualDoseMinMg !== null && manualDoseMinMg <= 0 ? "manualDoseMinMg" : "manualDoseMaxMg",
        message: "Dosis manual harus lebih dari 0 mg (atau hilangkan centang hitung manual).",
      });
    } else if (
      manualDoseMinMg !== null &&
      manualDoseMaxMg !== null &&
      manualDoseMinMg > manualDoseMaxMg
    ) {
      rangeIssues.push({
        field: "manualDoseMaxMg",
        message: "Dosis manual batas bawah tidak boleh lebih besar dari batas atas.",
      });
    }

    if (
      (manualIntervalMinHours !== null &&
        (manualIntervalMinHours < 1 || manualIntervalMinHours > 96)) ||
      (manualIntervalMaxHours !== null &&
        (manualIntervalMaxHours < 1 || manualIntervalMaxHours > 96))
    ) {
      rangeIssues.push({
        field: "manualIntervalMinHours",
        message: "Frekuensi manual harus 1-96 jam.",
      });
    } else if (
      manualIntervalMinHours !== null &&
      manualIntervalMaxHours !== null &&
      manualIntervalMinHours > manualIntervalMaxHours
    ) {
      rangeIssues.push({
        field: "manualIntervalMaxHours",
        message:
          "Frekuensi manual 'paling sering' (jam) tidak boleh lebih besar dari 'paling jarang' (jam).",
      });
    }
  }

  const allIssues = [...issues, ...rangeIssues];
  if (allIssues.length > 0) {
    return { success: false, issues: allIssues };
  }

  return {
    success: true,
    data: {
      actualDoseMg: actualDoseMg!,
      actualIntervalHours: actualIntervalHours!,
      hasManual: raw.hasManual,
      manualDoseMinMg,
      manualDoseMaxMg,
      manualIntervalMinHours,
      manualIntervalMaxHours,
    },
  };
}

export function validatePatientInput(input: PatientInput): ValidationResult<PatientInput> {
  const issues: ValidationIssue[] = [];
  if (!ANTIBIOTICS.includes(input.antibiotic)) {
    issues.push({ field: "antibiotic", message: "Antibiotik tidak didukung." });
  }
  const gaDays = input.gestationalAgeDays ?? 0;
  if (!finite(gaDays) || !Number.isInteger(gaDays) || gaDays < 0 || gaDays > 6) {
    issues.push({
      field: "gestationalAgeDays",
      message: "Tambahan hari pada usia gestasi harus 0-6 (7 hari = 1 minggu).",
    });
  }
  const gaTotal = calculateTotalGestationalAgeWeeks(input.gestationalAgeWeeks, gaDays);
  if (
    !finite(input.gestationalAgeWeeks) ||
    !Number.isInteger(input.gestationalAgeWeeks) ||
    gaTotal < INPUT_LIMITS.gestationalAgeWeeks.min ||
    gaTotal > INPUT_LIMITS.gestationalAgeWeeks.max
  ) {
    issues.push({
      field: "gestationalAgeWeeks",
      message: "Usia gestasi saat lahir harus bilangan bulat dengan total 22-43 minggu.",
    });
  }
  if (
    !finite(input.postnatalAgeDays) ||
    !Number.isInteger(input.postnatalAgeDays) ||
    input.postnatalAgeDays < INPUT_LIMITS.postnatalAgeDays.min ||
    input.postnatalAgeDays > INPUT_LIMITS.postnatalAgeDays.max
  ) {
    issues.push({
      field: "postnatalAgeDays",
      message:
        "Usia pascalahir di luar cakupan kalkulator (0-28 hari). Gunakan pedoman dosis bayi di atas 28 hari.",
    });
  }
  if (
    !finite(input.currentWeightKg) ||
    input.currentWeightKg < INPUT_LIMITS.currentWeightKg.min ||
    input.currentWeightKg > INPUT_LIMITS.currentWeightKg.max
  ) {
    issues.push({
      field: "currentWeightKg",
      message: "Berat badan harus 0,3-10 kg.",
    });
  }
  if (input.patientLabel && input.patientLabel.length > INPUT_LIMITS.patientLabelMaxLength) {
    issues.push({
      field: "patientLabel",
      message: `Kode pasien maksimal ${INPUT_LIMITS.patientLabelMaxLength} karakter.`,
    });
  }
  if (!input.renalDataAvailable) {
    if (input.serumCreatinineMgDl !== undefined || input.urineOutputMlKgHour !== undefined) {
      issues.push({
        field: "renalDataAvailable",
        message: "Data ginjal harus dikosongkan ketika dinyatakan tidak tersedia.",
      });
    }
  } else if (input.serumCreatinineMgDl === undefined) {
    issues.push({
      field: "serumCreatinineMgDl",
      message: "Kreatinin serum wajib diisi ketika data fungsi ginjal tersedia.",
    });
  }
  if (
    input.serumCreatinineMgDl !== undefined &&
    (!finite(input.serumCreatinineMgDl) ||
      input.serumCreatinineMgDl < INPUT_LIMITS.serumCreatinineMgDl.min ||
      input.serumCreatinineMgDl > INPUT_LIMITS.serumCreatinineMgDl.max)
  ) {
    issues.push({ field: "serumCreatinineMgDl", message: "Kreatinin serum harus 0-10 mg/dL." });
  }
  if (
    input.urineOutputMlKgHour !== undefined &&
    (!finite(input.urineOutputMlKgHour) ||
      input.urineOutputMlKgHour < INPUT_LIMITS.urineOutputMlKgHour.min ||
      input.urineOutputMlKgHour > INPUT_LIMITS.urineOutputMlKgHour.max)
  ) {
    issues.push({ field: "urineOutputMlKgHour", message: "Produksi urin harus 0-10 mL/kg/jam." });
  }

  if (issues.length > 0) return { success: false, issues };
  return {
    success: true,
    data: {
      ...input,
      gestationalAgeDays: gaDays,
      patientLabel: sanitizePatientLabel(input.patientLabel),
      severeSepsisOrHighRiskInfection:
        input.antibiotic === "vankomisin" ? input.severeSepsisOrHighRiskInfection : false,
    },
  };
}

export function validateRegimenEvaluationInput(
  input: RegimenEvaluationInput,
): ValidationResult<RegimenEvaluationInput> {
  const issues: ValidationIssue[] = [];
  if (!finite(input.actualDoseMg) || input.actualDoseMg <= 0) {
    issues.push({ field: "actualDoseMg", message: "Dosis aktual harus lebih dari 0 mg." });
  }
  if (
    !finite(input.actualIntervalHours) ||
    !Number.isInteger(input.actualIntervalHours) ||
    input.actualIntervalHours < 1 ||
    input.actualIntervalHours > 96
  ) {
    issues.push({
      field: "actualIntervalHours",
      message: "Frekuensi aktual: isi jarak antardosis 1-96 jam (mis. 24 untuk sekali sehari).",
    });
  }
  if (input.hasManual) {
    const { manualDoseMinMg, manualDoseMaxMg, manualIntervalMinHours, manualIntervalMaxHours } =
      input;
    if (
      manualDoseMinMg === null ||
      manualDoseMaxMg === null ||
      !finite(manualDoseMinMg) ||
      !finite(manualDoseMaxMg) ||
      manualDoseMinMg <= 0 ||
      manualDoseMaxMg <= 0
    ) {
      issues.push({
        field: "manualDoseMinMg",
        message: "Dosis manual harus lebih dari 0 mg (atau hilangkan centang hitung manual).",
      });
    } else if (manualDoseMinMg > manualDoseMaxMg) {
      issues.push({
        field: "manualDoseMaxMg",
        message: "Dosis manual batas bawah tidak boleh lebih besar dari batas atas.",
      });
    }
    if (
      manualIntervalMinHours === null ||
      manualIntervalMaxHours === null ||
      !finite(manualIntervalMinHours) ||
      !finite(manualIntervalMaxHours) ||
      !Number.isInteger(manualIntervalMinHours) ||
      !Number.isInteger(manualIntervalMaxHours) ||
      manualIntervalMinHours < 1 ||
      manualIntervalMinHours > 96 ||
      manualIntervalMaxHours < 1 ||
      manualIntervalMaxHours > 96
    ) {
      issues.push({
        field: "manualIntervalMinHours",
        message: "Frekuensi manual harus 1-96 jam.",
      });
    } else if (manualIntervalMinHours > manualIntervalMaxHours) {
      issues.push({
        field: "manualIntervalMaxHours",
        message:
          "Frekuensi manual 'paling sering' (jam) tidak boleh lebih besar dari 'paling jarang' (jam).",
      });
    }
  }
  return issues.length > 0 ? { success: false, issues } : { success: true, data: input };
}
