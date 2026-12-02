import { NUMERIC_EPSILON, REFERENCE_ORDER } from "./constants";
import { formatMeasureText, formatNumber, round3 } from "./formatters";
import type {
  CalculatorResult,
  EvaluationCategory,
  EvaluationResult,
  ExtremeDoseCheck,
  MeasureEvaluation,
  ReferenceCode,
  ReferenceEvaluationTarget,
  ReferenceRegimen,
  RegimenEvaluationInput,
  WarningSeverity,
} from "./types";
import { validateRegimenEvaluationInput } from "./validation";

const RENAL_UNABLE_REASON =
  "kriteria gangguan ginjal terpenuhi; rujukan meminta penyesuaian dari kadar obat";

function diffAndPercent(value: number, boundary: number): [number, number] {
  const diff = value - boundary;
  const pct = boundary ? (diff / boundary) * 100 : 0;
  return [diff, pct];
}

export function evaluateRange(
  nmin: number | null,
  nmax: number | null,
  rmin: number | null,
  rmax: number | null,
): { category: EvaluationCategory | null; difference: number | null; percent: number | null } {
  if (nmin === null || nmax === null || rmin === null || rmax === null) {
    return { category: null, difference: null, percent: null };
  }
  if (nmax > rmax + NUMERIC_EPSILON) {
    const [d, p] = diffAndPercent(nmax, rmax);
    return { category: "Di atas rentang", difference: d, percent: p };
  }
  if (nmin < rmin - NUMERIC_EPSILON) {
    const [d, p] = diffAndPercent(nmin, rmin);
    return { category: "Di bawah rentang", difference: d, percent: p };
  }
  return { category: "Sesuai", difference: 0, percent: 0 };
}

export function computeDeviation(
  nmin: number | null,
  nmax: number | null,
  rmin: number | null,
  rmax: number | null,
): number | null {
  if (nmin === null || nmax === null || rmin === null || rmax === null) return null;
  if (nmax > rmax + NUMERIC_EPSILON) return nmax - rmax;
  if (nmin < rmin - NUMERIC_EPSILON) return nmin - rmin;
  return 0;
}

function unavailableMeasure(reason: string): MeasureEvaluation {
  const base: MeasureEvaluation = {
    category: "Tidak dapat dinilai",
    difference: null,
    percent: null,
    unit: "",
    deviation: null,
    reason,
    formattedText: "",
  };
  base.formattedText = formatMeasureText(base);
  return base;
}

export function evaluateActualAgainstRegimen(
  reg: ReferenceRegimen,
  weightKg: number,
  noRenalCriteriaMet: boolean,
  actualDoseMg: number,
  actualIntervalHours: number,
): { dose: MeasureEvaluation; frequency: MeasureEvaluation; daily: MeasureEvaluation } {
  if (!reg.available || !noRenalCriteriaMet) {
    const reason = !reg.available ? reg.unavailableReason : RENAL_UNABLE_REASON;
    return {
      dose: unavailableMeasure(reason),
      frequency: unavailableMeasure(reason),
      daily: unavailableMeasure(reason),
    };
  }

  const dosePerKg = actualDoseMg / weightKg;
  const doseCmp = evaluateRange(
    actualDoseMg,
    actualDoseMg,
    reg.doseMinMgPerKg * weightKg,
    reg.doseMaxMgPerKg * weightKg,
  );
  const doseEval: MeasureEvaluation = {
    category: doseCmp.category,
    difference: doseCmp.difference,
    percent: doseCmp.percent,
    unit: "mg",
    deviation: computeDeviation(dosePerKg, dosePerKg, reg.doseMinMgPerKg, reg.doseMaxMgPerKg),
    reason: "",
    formattedText: "",
  };
  doseEval.formattedText = formatMeasureText(doseEval);

  const freqActual = 24 / actualIntervalHours;
  const freqMin = 24 / reg.intervalMaxHours;
  const freqMax = 24 / reg.intervalMinHours;
  const freqCmp = evaluateRange(freqActual, freqActual, freqMin, freqMax);
  const freqCategory: EvaluationCategory | null =
    freqCmp.category === "Di atas rentang"
      ? "Lebih sering"
      : freqCmp.category === "Di bawah rentang"
        ? "Lebih jarang"
        : freqCmp.category;
  const freqEval: MeasureEvaluation = {
    category: freqCategory,
    difference: freqCmp.difference,
    percent: freqCmp.percent,
    unit: "dosis/hari",
    deviation: computeDeviation(freqActual, freqActual, freqMin, freqMax),
    reason: "",
    referenceInterval: [reg.intervalMinHours, reg.intervalMaxHours],
    actualInterval: actualIntervalHours,
    formattedText: "",
  };
  freqEval.formattedText = formatMeasureText(freqEval);

  const dailyActual = (dosePerKg * 24) / actualIntervalHours;
  const dailyCmp = evaluateRange(dailyActual, dailyActual, reg.dailyMinMgPerKg, reg.dailyMaxMgPerKg);
  const dailyEval: MeasureEvaluation = {
    category: dailyCmp.category,
    difference: dailyCmp.difference,
    percent: dailyCmp.percent,
    unit: "mg/kg/hari",
    deviation: computeDeviation(dailyActual, dailyActual, reg.dailyMinMgPerKg, reg.dailyMaxMgPerKg),
    reason: "",
    value: dailyActual,
    formattedText: "",
  };
  dailyEval.formattedText = formatMeasureText(dailyEval);

  return { dose: doseEval, frequency: freqEval, daily: dailyEval };
}

export function evaluateManualAgainstRegimen(
  reg: ReferenceRegimen,
  weightKg: number,
  manualDoseMinMg: number,
  manualDoseMaxMg: number,
  manualIntervalMinHours: number,
  manualIntervalMaxHours: number,
): { dose: MeasureEvaluation; frequency: MeasureEvaluation } {
  if (!reg.available) {
    return {
      dose: unavailableMeasure(reg.unavailableReason),
      frequency: unavailableMeasure(reg.unavailableReason),
    };
  }

  const doseCmp = evaluateRange(
    manualDoseMinMg,
    manualDoseMaxMg,
    reg.doseMinMgPerKg * weightKg,
    reg.doseMaxMgPerKg * weightKg,
  );
  const doseEval: MeasureEvaluation = {
    category: doseCmp.category,
    difference: doseCmp.difference,
    percent: doseCmp.percent,
    unit: "mg",
    deviation: computeDeviation(
      manualDoseMinMg / weightKg,
      manualDoseMaxMg / weightKg,
      reg.doseMinMgPerKg,
      reg.doseMaxMgPerKg,
    ),
    reason: "",
    formattedText: "",
  };
  doseEval.formattedText = formatMeasureText(doseEval);

  const fminM = 24 / manualIntervalMaxHours;
  const fmaxM = 24 / manualIntervalMinHours;
  const fmin = 24 / reg.intervalMaxHours;
  const fmax = 24 / reg.intervalMinHours;
  const freqCmp = evaluateRange(fminM, fmaxM, fmin, fmax);
  const freqCategory: EvaluationCategory | null =
    freqCmp.category === "Di atas rentang"
      ? "Lebih sering"
      : freqCmp.category === "Di bawah rentang"
        ? "Lebih jarang"
        : freqCmp.category;
  const freqEval: MeasureEvaluation = {
    category: freqCategory,
    difference: freqCmp.difference,
    percent: freqCmp.percent,
    unit: "dosis/hari",
    deviation: computeDeviation(fminM, fmaxM, fmin, fmax),
    reason: "",
    referenceInterval: [reg.intervalMinHours, reg.intervalMaxHours],
    actualInterval: [manualIntervalMinHours, manualIntervalMaxHours],
    formattedText: "",
  };
  freqEval.formattedText = formatMeasureText(freqEval);

  return { dose: doseEval, frequency: freqEval };
}

export function checkExtremeDose(
  result: CalculatorResult,
  actualDoseMg: number,
): ExtremeDoseCheck {
  const regs = REFERENCE_ORDER.map((k) => result.references[k]).filter((r) => r.available);
  if (regs.length === 0 || !Number.isFinite(actualDoseMg)) return null;
  if (regs.every((r) => actualDoseMg > r.doseMaxMg + NUMERIC_EPSILON)) return "atas";
  if (regs.every((r) => actualDoseMg < r.doseMinMg - NUMERIC_EPSILON)) return "bawah";
  return null;
}

export function formatExtremeDoseAboveText(
  result: CalculatorResult,
  actualDoseMg: number,
): string {
  const regs = REFERENCE_ORDER.map((k) => result.references[k]).filter((r) => r.available);
  const highest = regs.reduce((best, r) => (r.doseMaxMg > best.doseMaxMg ? r : best), regs[0]);
  const pct = ((actualDoseMg - highest.doseMaxMg) / highest.doseMaxMg) * 100;
  return (
    `Dosis di atas rentang semua rujukan: dosis aktual ${formatNumber(round3(actualDoseMg))} mg (` +
    `${formatNumber(round3(actualDoseMg / result.input.currentWeightKg))} mg/kg) lebih besar dari batas atas tertinggi ` +
    `di antara keempat rujukan (${formatNumber(round3(highest.doseMaxMg))} mg, ${highest.name}; ` +
    `selisih +${pct.toFixed(1).replace(".", ",")}%). Pastikan dosis ini disengaja; bila selisihnya besar, ` +
    "periksa kemungkinan salah satuan, konsentrasi, transkripsi, atau dosis muatan."
  );
}

export function formatExtremeDoseBelowText(
  result: CalculatorResult,
  actualDoseMg: number,
): string {
  return (
    `Dosis di bawah rentang semua rujukan (${formatNumber(actualDoseMg)} mg; ` +
    `${formatNumber(round3(actualDoseMg / result.input.currentWeightKg))} mg/kg). Periksa kembali isian dosis.`
  );
}

export function evaluateRegimen(
  result: CalculatorResult,
  input: RegimenEvaluationInput,
): EvaluationResult {
  const validated = validateRegimenEvaluationInput(input);
  if (!validated.success) {
    throw new Error(validated.issues.map((i) => i.message).join(" "));
  }
  const safe = validated.data;
  const noRenalCriteriaMet = result.renalCriteriaMet.length === 0;
  const weightKg = result.input.currentWeightKg;

  const targets = {} as Record<ReferenceCode, ReferenceEvaluationTarget>;
  for (const code of REFERENCE_ORDER) {
    const reg = result.references[code];
    const actual = evaluateActualAgainstRegimen(
      reg,
      weightKg,
      noRenalCriteriaMet,
      safe.actualDoseMg,
      safe.actualIntervalHours,
    );
    const manual =
      safe.hasManual &&
      safe.manualDoseMinMg !== null &&
      safe.manualDoseMaxMg !== null &&
      safe.manualIntervalMinHours !== null &&
      safe.manualIntervalMaxHours !== null
        ? evaluateManualAgainstRegimen(
            reg,
            weightKg,
            safe.manualDoseMinMg,
            safe.manualDoseMaxMg,
            safe.manualIntervalMinHours,
            safe.manualIntervalMaxHours,
          )
        : undefined;

    targets[code] = {
      code,
      name: reg.name,
      dose: actual.dose,
      frequency: actual.frequency,
      daily: actual.daily,
      ...(manual ? { manualDose: manual.dose, manualFrequency: manual.frequency } : {}),
    };
  }

  const extremeCheck = checkExtremeDose(result, safe.actualDoseMg);
  const extremeWarningMessage =
    extremeCheck === "atas"
      ? formatExtremeDoseAboveText(result, safe.actualDoseMg)
      : extremeCheck === "bawah"
        ? formatExtremeDoseBelowText(result, safe.actualDoseMg)
        : null;

  const allCategories = REFERENCE_ORDER.flatMap((code) => [
    targets[code].dose.category,
    targets[code].frequency.category,
    targets[code].daily.category,
  ]);

  let summarySeverity: WarningSeverity;
  let summaryTitle: string;

  if (!noRenalCriteriaMet) {
    summarySeverity = "info";
    summaryTitle = "Kesesuaian tidak dapat dinilai karena kriteria gangguan ginjal terpenuhi";
  } else if (extremeCheck === "atas") {
    summarySeverity = "bahaya";
    summaryTitle = "Dosis di atas rentang semua rujukan";
  } else if (allCategories.every((c) => c === "Sesuai")) {
    summarySeverity = "sesuai";
    summaryTitle = "Pemberian aktual sesuai dengan keempat rujukan";
  } else if (extremeCheck === "bawah") {
    summarySeverity = "perhatian";
    summaryTitle = "Dosis di bawah rentang semua rujukan";
  } else {
    summarySeverity = "perhatian";
    summaryTitle = "Pemberian aktual tidak sesuai dengan sebagian rujukan";
  }

  return {
    input: safe,
    actualDoseMgPerKg: safe.actualDoseMg / weightKg,
    actualDailyMgPerKg: ((safe.actualDoseMg / weightKg) * 24) / safe.actualIntervalHours,
    extremeCheck,
    extremeWarningMessage,
    summarySeverity,
    summaryTitle,
    targets,
  };
}
