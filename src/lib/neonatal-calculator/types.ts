export type Antibiotic = "gentamisin" | "amikasin" | "vankomisin";

export type ReferenceCode = "PPK" | "PNPK" | "IDAI" | "ANMF";

export type PatientInput = {
  patientLabel?: string;
  antibiotic: Antibiotic;
  gestationalAgeWeeks: number;
  gestationalAgeDays?: number;
  postnatalAgeDays: number;
  currentWeightKg: number;
  renalDataAvailable: boolean;
  serumCreatinineMgDl?: number;
  urineOutputMlKgHour?: number;
  therapeuticHypothermia: boolean;
  coxInhibitorTherapy: boolean;
  severeSepsisOrHighRiskInfection: boolean;
};

export type RegimenBasis = "pemberian" | "harian";

export type ReferenceRegimen = {
  code: ReferenceCode;
  name: string;
  available: boolean;
  unavailableReason: string;
  doseMinMgPerKg: number;
  doseMaxMgPerKg: number;
  doseMinMg: number;
  doseMaxMg: number;
  intervalMinHours: number;
  intervalMaxHours: number;
  dailyMinMgPerKg: number;
  dailyMaxMgPerKg: number;
  basis: RegimenBasis;
  text: string;
  notes: string[];
  source: string;
  marker: "" | "†" | "‡";
};

export type WarningSeverity = "bahaya" | "perhatian" | "info" | "sesuai";

export type ClinicalWarning = {
  code: string;
  severity: WarningSeverity;
  title: string;
  message: string;
};

export type RenalStatus =
  | "data-unavailable"
  | "no-renal-impairment-criteria-met"
  | "renal-impairment-criteria-met";

export type AdditionalReferenceNote = {
  name: string;
  note: string;
};

export type CalculatorResult = {
  input: PatientInput;
  gestationalAgeTotalWeeks: number;
  pmaWeeks: number;
  renalDataAvailable: boolean;
  renalCriteriaMet: string[];
  renalStatus: RenalStatus;
  renalStatusText: string;
  renalRiskFactors: string[];
  references: Record<ReferenceCode, ReferenceRegimen>;
  patientWarnings: ClinicalWarning[];
  recommendationWarnings: ClinicalWarning[];
  renalNotes: string[];
  additionalReferenceNotes: AdditionalReferenceNote[];
  calculatorRuleVersion: string;
};

export type ValidationIssue = {
  field: string;
  message: string;
};

export type ValidationResult<T> =
  | { success: true; data: T }
  | { success: false; issues: ValidationIssue[] };

export type EvaluationCategory =
  | "Sesuai"
  | "Di atas rentang"
  | "Di bawah rentang"
  | "Lebih sering"
  | "Lebih jarang"
  | "Tidak dapat dinilai";

export type MeasureEvaluation = {
  category: EvaluationCategory | null;
  difference: number | null;
  percent: number | null;
  unit: string;
  deviation: number | null;
  reason: string;
  referenceInterval?: [number, number];
  actualInterval?: number | [number, number];
  value?: number;
  formattedText: string;
};

export type RegimenEvaluationInput = {
  actualDoseMg: number;
  actualIntervalHours: number;
  hasManual: boolean;
  manualDoseMinMg: number | null;
  manualDoseMaxMg: number | null;
  manualIntervalMinHours: number | null;
  manualIntervalMaxHours: number | null;
};

export type ReferenceEvaluationTarget = {
  code: ReferenceCode;
  name: string;
  dose: MeasureEvaluation;
  frequency: MeasureEvaluation;
  daily: MeasureEvaluation;
  manualDose?: MeasureEvaluation;
  manualFrequency?: MeasureEvaluation;
};

export type ExtremeDoseCheck = "atas" | "bawah" | null;

export type EvaluationResult = {
  input: RegimenEvaluationInput;
  actualDoseMgPerKg: number;
  actualDailyMgPerKg: number;
  extremeCheck: ExtremeDoseCheck;
  extremeWarningMessage: string | null;
  summarySeverity: WarningSeverity;
  summaryTitle: string;
  targets: Record<ReferenceCode, ReferenceEvaluationTarget>;
};
