"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import {
  Calculator,
  CheckCircle2,
  Copy,
  Download,
  FileWarning,
  Info,
  Printer,
  ShieldAlert,
  UserPlus,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { BatchCalculator } from "./BatchCalculator";
import {
  ANTIBIOTICS,
  ANTIBIOTIC_LABELS,
  CALCULATOR_RULE_VERSION,
  CATEGORY_COLORS,
  CLINICAL_DISCLAIMER,
  MARKER_NOTES,
  REASONABLENESS_LIMITS_NOTE,
  REFERENCE_NAMES,
  REFERENCE_ORDER,
  SUPPORTING_WARNING_REFERENCES,
  WARNING_SEVERITY_LABELS,
  calculateRecommendations,
  downloadEvaluationPdf,
  downloadRecommendationPdf,
  evaluateRegimen,
  expandAbbreviationsAcrossSegments,
  formatAgeWeeks,
  formatIndonesianTimestamp,
  formatIntervalHours,
  formatIntervalRange,
  formatNumber,
  formatRange,
  round3,
  validateEvaluationFormRaw,
  validatePatientFormRaw,
  type CalculatorResult,
  type ClinicalWarning,
  type EvaluationCategory,
  type EvaluationFormRaw,
  type EvaluationResult,
  type PatientFormRaw,
  type ReferenceCode,
  type WarningSeverity,
} from "@/lib/neonatal-calculator";

type Tab = "recommendation" | "evaluation" | "batch";

type RecommendationHistoryEntry = {
  patientCode: string;
  antibiotic: string;
  gestationalAge: string;
  postnatalAgeDays: number;
  weightKg: string;
  references: Record<ReferenceCode, { dose: string; frequency: string }>;
};

type EvaluationHistoryEntry = {
  patientCode: string;
  antibiotic: string;
  actualDose: string;
  actualFrequency: string;
  actualDaily: string;
  categories: Record<
    ReferenceCode,
    {
      dose: EvaluationCategory | null;
      frequency: EvaluationCategory | null;
      daily: EvaluationCategory | null;
    }
  >;
};

function formatValidationMessages(issues: readonly { message: string }[]): string {
  const hasCombinedMissing = issues.some((i) => i.message.startsWith("Isian berikut wajib diisi:"));
  const seen = new Set<string>();
  const filtered: string[] = [];
  for (const issue of issues) {
    if (hasCombinedMissing && !issue.message.startsWith("Isian berikut wajib diisi:") && issue.message.endsWith(" wajib diisi.")) {
      continue;
    }
    if (!seen.has(issue.message)) {
      seen.add(issue.message);
      filtered.push(issue.message);
    }
  }
  return filtered.join(" ");
}

function createInitialPatientForm(patientNumber: number): PatientFormRaw {
  return {
    patientLabel: `Pasien ${patientNumber}`,
    antibiotic: "",
    gestationalAgeWeeks: "",
    gestationalAgeDays: "",
    postnatalAgeDays: "",
    currentWeightKg: "",
    renalDataAvailable: false,
    serumCreatinineMgDl: "",
    urineOutputMlKgHour: "",
    therapeuticHypothermia: false,
    coxInhibitorTherapy: false,
    severeSepsisOrHighRiskInfection: false,
  };
}

const initialEvaluationForm: EvaluationFormRaw = {
  actualDoseMg: "",
  actualIntervalHours: "",
  hasManual: false,
  manualDoseMinMg: "",
  manualDoseMaxMg: "",
  manualIntervalMinHours: "",
  manualIntervalMaxHours: "",
};

function alertColors(severity: WarningSeverity): {
  container: string;
  titleColor: string;
} {
  switch (severity) {
    case "bahaya":
      return {
        container: "border-[#b02a37] border-l-[6px] bg-[#f8d7da]",
        titleColor: "text-[#b02a37]",
      };
    case "perhatian":
      return {
        container: "border-[#9a6700] border-l-[6px] bg-[#fff3cd]",
        titleColor: "text-[#9a6700]",
      };
    case "info":
      return {
        container: "border-[#0b5ed7] border-l-[6px] bg-[#e7f1ff]",
        titleColor: "text-[#0b5ed7]",
      };
    case "sesuai":
      return {
        container: "border-[#146c43] border-l-[6px] bg-[#d1e7dd]",
        titleColor: "text-[#146c43]",
      };
  }
}

function WarningBox({ warning }: { warning: ClinicalWarning }) {
  const { container, titleColor } = alertColors(warning.severity);
  return (
    <div className={`rounded-lg border p-3.5 text-sm leading-relaxed ${container}`} role="status">
      <div className={`font-bold ${titleColor}`}>
        {WARNING_SEVERITY_LABELS[warning.severity]}: {warning.title}
      </div>
      {warning.message && (
        <div className="mt-1 whitespace-pre-line text-[#222]">{warning.message}</div>
      )}
    </div>
  );
}

function CategorySpan({ category, text }: { category: EvaluationCategory | null; text: string }) {
  if (!category) return <span>-</span>;
  const color = CATEGORY_COLORS[category] ?? "#6c757d";
  return (
    <span className="font-semibold" style={{ color }}>
      {text}
    </span>
  );
}

function TextInputField({
  id,
  label,
  value,
  onChange,
  placeholder,
  error,
  helper,
  required = false,
  disabled = false,
  maxLength,
  inputMode = "decimal",
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  error?: string;
  helper?: string;
  required?: boolean;
  disabled?: boolean;
  maxLength?: number;
  inputMode?: "text" | "decimal" | "numeric";
}) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-sm font-medium text-text">
        {label} {required && <span className="text-error" aria-hidden="true">*</span>}
      </label>
      <input
        id={id}
        type="text"
        inputMode={inputMode}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        disabled={disabled}
        maxLength={maxLength}
        aria-invalid={Boolean(error)}
        className={`min-h-10 w-full rounded-xl border px-3 py-2 text-sm text-text outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:cursor-not-allowed disabled:bg-surface-2 disabled:text-text-muted ${
          error ? "border-[#b02a37] bg-[#f8d7da]/20" : "border-border bg-background focus-visible:border-primary"
        }`}
      />
      {helper && <p className="text-xs leading-relaxed text-text-muted">{helper}</p>}
    </div>
  );
}

function PatientFormFields({
  prefix,
  form,
  errorFields,
  onUpdate,
}: {
  prefix: "rec" | "eval";
  form: PatientFormRaw;
  errorFields: Set<string>;
  onUpdate: (updater: (prev: PatientFormRaw) => PatientFormRaw) => void;
}) {
  const isVanco = form.antibiotic === "vankomisin";
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-base font-semibold text-text">Data Pasien</h2>
        <p className="text-xs text-text-muted">
          Demi kerahasiaan, isi kode pasien tanpa nama atau nomor rekam medis.
        </p>
      </div>

      <TextInputField
        id={`${prefix}-patient-label`}
        label="Kode pasien"
        value={form.patientLabel}
        onChange={(v) => onUpdate((c) => ({ ...c, patientLabel: v }))}
        maxLength={60}
        inputMode="text"
        error={errorFields.has("patientLabel") ? "err" : undefined}
      />

      <div className="space-y-1">
        <label htmlFor={`${prefix}-antibiotic`} className="block text-sm font-medium text-text">
          Antibiotik <span className="text-error">*</span>
        </label>
        <select
          id={`${prefix}-antibiotic`}
          value={form.antibiotic}
          onChange={(e) => {
            const nextAb = e.target.value;
            onUpdate((c) => ({
              ...c,
              antibiotic: nextAb,
              severeSepsisOrHighRiskInfection:
                nextAb === "vankomisin" ? c.severeSepsisOrHighRiskInfection : false,
            }));
          }}
          aria-invalid={errorFields.has("antibiotic")}
          className={`min-h-10 w-full rounded-xl border px-3 text-sm text-text outline-none focus-visible:ring-2 focus-visible:ring-primary/30 ${
            errorFields.has("antibiotic")
              ? "border-[#b02a37] bg-[#f8d7da]/20"
              : "border-border bg-background focus-visible:border-primary"
          }`}
        >
          <option value="">-- pilih antibiotik --</option>
          {ANTIBIOTICS.map((ab) => (
            <option key={ab} value={ab}>
              {ANTIBIOTIC_LABELS[ab]}
            </option>
          ))}
        </select>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <TextInputField
          id={`${prefix}-ga`}
          label="Usia gestasi saat lahir (minggu)"
          placeholder="wajib, minggu lengkap, mis. 32"
          required
          inputMode="numeric"
          value={form.gestationalAgeWeeks}
          onChange={(v) => onUpdate((c) => ({ ...c, gestationalAgeWeeks: v }))}
          error={errorFields.has("gestationalAgeWeeks") ? "err" : undefined}
        />
        <TextInputField
          id={`${prefix}-ga-days`}
          label="Usia gestasi saat lahir (tambahan hari)"
          placeholder="opsional, 0-6, mis. 4 (kosong = 0)"
          inputMode="numeric"
          value={form.gestationalAgeDays}
          onChange={(v) => onUpdate((c) => ({ ...c, gestationalAgeDays: v }))}
          error={errorFields.has("gestationalAgeDays") ? "err" : undefined}
        />
        <TextInputField
          id={`${prefix}-pna`}
          label="Usia pascalahir (hari; hari lahir = 0)"
          placeholder="wajib, 0-28, mis. 3"
          required
          inputMode="numeric"
          value={form.postnatalAgeDays}
          onChange={(v) => onUpdate((c) => ({ ...c, postnatalAgeDays: v }))}
          error={errorFields.has("postnatalAgeDays") ? "err" : undefined}
        />
        <TextInputField
          id={`${prefix}-weight`}
          label="Berat badan saat ini (kg)"
          placeholder="wajib, dalam kilogram, mis. 1,72"
          required
          value={form.currentWeightKg}
          onChange={(v) => onUpdate((c) => ({ ...c, currentWeightKg: v }))}
          error={errorFields.has("currentWeightKg") ? "err" : undefined}
        />
      </div>

      <div className="space-y-3 rounded-xl border border-border p-3.5">
        <p className="text-sm font-semibold text-text">Data tambahan (opsional, isi bila relevan)</p>

        <label className="flex cursor-pointer items-start gap-2.5 text-sm text-text">
          <input
            id={`${prefix}-renal-available`}
            type="checkbox"
            className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
            checked={form.renalDataAvailable}
            onChange={(e) => {
              const checked = e.target.checked;
              onUpdate((c) => ({
                ...c,
                renalDataAvailable: checked,
                serumCreatinineMgDl: checked ? c.serumCreatinineMgDl : "",
                urineOutputMlKgHour: checked ? c.urineOutputMlKgHour : "",
              }));
            }}
          />
          <span>Data fungsi ginjal tersedia (bila tidak dicentang, gangguan ginjal tidak dapat dinilai)</span>
        </label>

        <div className="grid gap-3 sm:grid-cols-2">
          <TextInputField
            id={`${prefix}-scr`}
            label="Kreatinin serum (mg/dL)"
            placeholder="wajib bila dicentang, mis. 0,6 (µmol/L ÷ 88,4)"
            required={form.renalDataAvailable}
            disabled={!form.renalDataAvailable}
            value={form.serumCreatinineMgDl}
            onChange={(v) => onUpdate((c) => ({ ...c, serumCreatinineMgDl: v }))}
            error={errorFields.has("serumCreatinineMgDl") ? "err" : undefined}
          />
          <TextInputField
            id={`${prefix}-uop`}
            label="Produksi urin (mL/kg/jam)"
            placeholder="opsional, mis. 2,0"
            disabled={!form.renalDataAvailable}
            value={form.urineOutputMlKgHour}
            onChange={(v) => onUpdate((c) => ({ ...c, urineOutputMlKgHour: v }))}
            error={errorFields.has("urineOutputMlKgHour") ? "err" : undefined}
          />
        </div>

        <label className="flex cursor-pointer items-start gap-2.5 text-sm text-text">
          <input
            id={`${prefix}-hypothermia`}
            type="checkbox"
            className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
            checked={form.therapeuticHypothermia}
            onChange={(e) => onUpdate((c) => ({ ...c, therapeuticHypothermia: e.target.checked }))}
          />
          <span>
            Hipotermia terapeutik (pada ensefalopati hipoksik-iskemik)
          </span>
        </label>

        <label className="flex cursor-pointer items-start gap-2.5 text-sm text-text">
          <input
            id={`${prefix}-cox`}
            type="checkbox"
            className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
            checked={form.coxInhibitorTherapy}
            onChange={(e) => onUpdate((c) => ({ ...c, coxInhibitorTherapy: e.target.checked }))}
          />
          <span>
            Sedang mendapat indometasin / ibuprofen (penghambat siklooksigenase)
          </span>
        </label>

        <label
          className={`flex cursor-pointer items-start gap-2.5 text-sm ${
            !isVanco && form.antibiotic !== "" ? "text-text-muted" : "text-text"
          }`}
        >
          <input
            id={`${prefix}-sepsis-berat`}
            type="checkbox"
            className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
            disabled={form.antibiotic !== "" && !isVanco}
            checked={form.severeSepsisOrHighRiskInfection}
            onChange={(e) =>
              onUpdate((c) => ({ ...c, severeSepsisOrHighRiskInfection: e.target.checked }))
            }
          />
          <span>
            Khusus vankomisin: dugaan sepsis berat (termasuk Staphylococcus aureus resisten metisilin), infeksi tulang, meningitis, atau endokarditis
          </span>
        </label>
      </div>

      <p className="text-xs leading-relaxed text-text-muted">{REASONABLENESS_LIMITS_NOTE}</p>
    </div>
  );
}

function RecommendationTableAndNotes({
  result,
  showAdditionalRefs,
}: {
  result: CalculatorResult;
  showAdditionalRefs: boolean;
}) {
  const markersUsed = REFERENCE_ORDER.map((c) => result.references[c].marker).filter(
    (m, i, arr): m is "†" | "‡" => Boolean(m) && arr.indexOf(m) === i,
  );

  // Build prose segments for abbreviation expansion & contextual abbreviation legend
  const rawSegments: string[] = [];
  for (const code of REFERENCE_ORDER) {
    const reg = result.references[code];
    const markerNote = reg.marker ? MARKER_NOTES[reg.marker] : "";
    const notes = reg.notes.filter((n) => !markerNote || !n.startsWith(markerNote));
    rawSegments.push(...notes);
  }
  rawSegments.push(...result.renalNotes);
  if (showAdditionalRefs) {
    for (const item of result.additionalReferenceNotes) {
      rawSegments.push(`${item.name}: ${item.note}`);
    }
  }
  const { segments: expandedSegments, used: usedFromNotes } =
    expandAbbreviationsAcrossSegments(rawSegments);

  // Also scan full text of warnings/headers/sources for contextual abbreviation legend
  const allReportText = [
    "PMA SCr DPJP",
    result.renalStatusText,
    ...result.recommendationWarnings.flatMap((w) => [w.title, w.message]),
    ...REFERENCE_ORDER.flatMap((c) => [
      result.references[c].name,
      result.references[c].text,
      result.references[c].source,
    ]),
    ...markersUsed.map((m) => MARKER_NOTES[m]),
    ...SUPPORTING_WARNING_REFERENCES,
    ...rawSegments,
  ].join(" ");
  const { used } = expandAbbreviationsAcrossSegments([allReportText]);
  const legendItems = used.length > 0 ? used : usedFromNotes;

  let segOffset = 0;
  const takeSegments = (count: number) => {
    const slice = expandedSegments.slice(segOffset, segOffset + count);
    segOffset += count;
    return slice;
  };

  return (
    <div className="space-y-4">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[660px] border-collapse text-left text-sm">
          <thead>
            <tr className="bg-[#e9ecef] text-text">
              <th className="border border-[#ccc] px-3 py-2">Rujukan</th>
              <th className="border border-[#ccc] px-3 py-2">Dosis per pemberian</th>
              <th className="border border-[#ccc] px-3 py-2">Frekuensi</th>
              <th className="border border-[#ccc] px-3 py-2">Dosis harian</th>
              <th className="border border-[#ccc] px-3 py-2">Bunyi rujukan</th>
            </tr>
          </thead>
          <tbody>
            {REFERENCE_ORDER.map((code) => {
              const reg = result.references[code];
              return (
                <tr key={code} className="align-top">
                  <td className="border border-[#ccc] px-3 py-2 font-bold">
                    {reg.name}
                    {reg.marker ? ` ${reg.marker}` : ""}
                  </td>
                  <td className="border border-[#ccc] px-3 py-2">
                    <div className="font-bold">
                      {formatRange(reg.doseMinMg, reg.doseMaxMg, "mg")}
                    </div>
                    <div className="text-xs text-[#777]">
                      ({formatRange(reg.doseMinMgPerKg, reg.doseMaxMgPerKg, "mg/kg")}
                      {reg.basis === "harian" ? ", diturunkan dari dosis harian" : ""})
                    </div>
                  </td>
                  <td className="border border-[#ccc] px-3 py-2">
                    {formatIntervalRange(reg.intervalMinHours, reg.intervalMaxHours)}
                  </td>
                  <td className="border border-[#ccc] px-3 py-2">
                    <div>{formatRange(reg.dailyMinMgPerKg, reg.dailyMaxMgPerKg, "mg/kg/hari")}</div>
                    {reg.basis === "pemberian" && (
                      <div className="text-xs text-[#777]">
                        (diturunkan dari dosis dan interval)
                      </div>
                    )}
                  </td>
                  <td className="border border-[#ccc] px-3 py-2">{reg.text}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="space-y-1 text-xs leading-relaxed text-[#666]">
        {markersUsed.map((m) => (
          <p key={m}>
            <strong>{m}</strong> {MARKER_NOTES[m]}
          </p>
        ))}
        <p>
          Setiap rujukan dinilai sendiri-sendiri, tanpa menggabungkan dosis dari satu rujukan dengan interval dari rujukan lain. Angka yang tidak ditulis langsung oleh rujukan (dosis per pemberian dari dosis harian, atau dosis harian dari dosis dan interval) diberi keterangan diturunkan.
        </p>
        <p>
          PPK dan PNPK tidak membedakan usia gestasi atau usia pascalahir. Formularium IDAI menyesuaikan menurut berat badan, usia pascalahir, atau usia koreksi; ANMF menurut usia pascamenstruasi dan usia pascalahir.
        </p>
      </div>

      <div className="space-y-2">
        <h4 className="text-sm font-semibold text-text">Catatan rujukan</h4>
        {REFERENCE_ORDER.map((code) => {
          const reg = result.references[code];
          const markerNote = reg.marker ? MARKER_NOTES[reg.marker] : "";
          const count = reg.notes.filter((n) => !markerNote || !n.startsWith(markerNote)).length;
          if (count === 0) return null;
          const expanded = takeSegments(count);
          return (
            <div key={code} className="text-sm">
              <p className="font-semibold text-text">{reg.name}:</p>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-text-muted">
                {expanded.map((note, idx) => (
                  <li key={idx}>{note}</li>
                ))}
              </ul>
            </div>
          );
        })}
        {result.renalNotes.length > 0 && (
          <div className="text-sm">
            <p className="font-semibold text-text">Gangguan ginjal (catatan rujukan):</p>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-text-muted">
              {takeSegments(result.renalNotes.length).map((note, idx) => (
                <li key={idx}>{note}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {showAdditionalRefs && (
        <div className="rounded-lg border-l-4 border-[#6c757d] bg-[#f4f4f4] p-3.5 text-sm">
          <div className="font-semibold text-text">
            Catatan Referensi Tambahan{" "}
            <span className="text-xs font-normal text-[#777]">(tidak dipakai sebagai pembanding)</span>
          </div>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-text-muted">
            {takeSegments(result.additionalReferenceNotes.length).map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="rounded-lg border-l-4 border-[#6c757d] bg-[#f8f9fa] p-3 text-xs leading-relaxed text-[#444]">
        <div className="font-semibold text-text">Rujukan</div>
        <ul className="mt-1.5 list-disc space-y-1 pl-5">
          {REFERENCE_ORDER.map((code) => {
            const reg = result.references[code];
            return (
              <li key={code}>
                <strong>
                  {reg.name}
                  {reg.marker ? ` ${reg.marker}` : ""}:
                </strong>{" "}
                {reg.source}.
              </li>
            );
          })}
          <li>
            <strong>Cara penilaian:</strong> pemberian dinilai Sesuai bila berada di dalam rentang yang tertulis di rujukan, tanpa toleransi; rujukan bernilai tunggal dinilai terhadap nilai itu. Ketidaksesuaian dengan rujukan tidak selalu berarti kesalahan peresepan; fungsi ginjal, kadar obat, dan kondisi klinis tidak dinilai.
          </li>
          <li>
            <strong>Peringatan tambahan:</strong> {SUPPORTING_WARNING_REFERENCES.join(" ")}
          </li>
        </ul>
      </div>

      <div className="text-xs text-[#444]">
        <strong>Arti warna:</strong>{" "}
        <span className="font-bold text-[#b02a37]">■ PERINGATAN</span> (merah) perlu diperiksa atau ditindaklanjuti segera ·{" "}
        <span className="font-bold text-[#9a6700]">■ PERHATIAN</span> (kuning) perlu dipertimbangkan ·{" "}
        <span className="font-bold text-[#0b5ed7]">■ INFORMASI</span> (biru) informasi ·{" "}
        <span className="font-bold text-[#146c43]">■ SESUAI</span> (hijau) sesuai rujukan
      </div>

      {legendItems.length > 0 && (
        <div className="rounded-md border border-[#dee2e6] bg-[#f8f9fa] p-2.5 text-xs text-[#444]">
          <strong>Keterangan singkatan:</strong>{" "}
          {legendItems.map((u, idx) => (
            <span key={u.abbr}>
              {idx > 0 ? "; " : ""}
              <strong>{u.abbr}</strong> = {u.expansion}
              {u.note ? ` (${u.note})` : ""}
            </span>
          ))}
          . Frekuensi ditulis sebagai &quot;tiap X jam&quot; (interval antardosis).
        </div>
      )}

      <div className="border-t border-border pt-2 text-xs text-text-muted print-hide">
        <p>{CLINICAL_DISCLAIMER}</p>
        <p className="mt-1">Versi aturan {result.calculatorRuleVersion}</p>
      </div>
    </div>
  );
}

export function NeonatalCalculator({ initialMode = "recommendation" }: { initialMode?: Tab }) {
  const [tab, setTab] = useState<Tab>(initialMode);

  // Independent state for Rekomendasi Dosis
  const [recHistory, setRecHistory] = useState<RecommendationHistoryEntry[]>([]);
  const [recForm, setRecForm] = useState<PatientFormRaw>(() => createInitialPatientForm(1));
  const [recErrorMsg, setRecErrorMsg] = useState<string | null>(null);
  const [recErrorFields, setRecErrorFields] = useState<Set<string>>(new Set());
  const [recInfoMsg, setRecInfoMsg] = useState<string | null>(null);
  const [recResult, setRecResult] = useState<CalculatorResult | null>(null);

  // Independent state for Evaluasi Pemberian
  const [evalHistory, setEvalHistory] = useState<EvaluationHistoryEntry[]>([]);
  const [evalPatientForm, setEvalPatientForm] = useState<PatientFormRaw>(() =>
    createInitialPatientForm(1),
  );
  const [evalInputForm, setEvalInputForm] = useState<EvaluationFormRaw>(initialEvaluationForm);
  const [evalErrorMsg, setEvalErrorMsg] = useState<string | null>(null);
  const [evalErrorFields, setEvalErrorFields] = useState<Set<string>>(new Set());
  const [evalInfoMsg, setEvalInfoMsg] = useState<string | null>(null);
  const [evalPatientResult, setEvalPatientResult] = useState<CalculatorResult | null>(null);
  const [evalResult, setEvalResult] = useState<EvaluationResult | null>(null);

  const [generatedAt, setGeneratedAt] = useState<string | null>(null);

  const recResultRef = useRef<HTMLDivElement>(null);
  const evalResultRef = useRef<HTMLDivElement>(null);
  const recommendationTabRef = useRef<HTMLButtonElement>(null);
  const evaluationTabRef = useRef<HTMLButtonElement>(null);
  const batchTabRef = useRef<HTMLButtonElement>(null);

  const selectTab = (nextTab: Tab, focus = false) => {
    setTab(nextTab);
    if (focus) {
      const target =
        nextTab === "recommendation"
          ? recommendationTabRef
          : nextTab === "evaluation"
            ? evaluationTabRef
            : batchTabRef;
      window.requestAnimationFrame(() => target.current?.focus());
    }
  };

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      const order: Tab[] = ["recommendation", "evaluation", "batch"];
      const direction = event.key === "ArrowRight" ? 1 : -1;
      const nextIndex = (order.indexOf(tab) + direction + order.length) % order.length;
      selectTab(order[nextIndex], true);
    } else if (event.key === "Home") {
      event.preventDefault();
      selectTab("recommendation", true);
    } else if (event.key === "End") {
      event.preventDefault();
      selectTab("batch", true);
    }
  };

  const runRecommendation = (): CalculatorResult | null => {
    setRecInfoMsg(null);
    const validated = validatePatientFormRaw(recForm);
    if (!validated.success) {
      setRecErrorFields(new Set(validated.issues.map((i) => i.field)));
      setRecErrorMsg(formatValidationMessages(validated.issues));
      setRecResult(null);
      return null;
    }
    setRecErrorFields(new Set());
    setRecErrorMsg(null);
    const calc = calculateRecommendations(validated.data);
    setRecResult(calc);
    setRecHistory((prev) => [
      ...prev,
      {
        patientCode: calc.input.patientLabel || "-",
        antibiotic: ANTIBIOTIC_LABELS[calc.input.antibiotic],
        gestationalAge: formatAgeWeeks(calc.gestationalAgeTotalWeeks),
        postnatalAgeDays: calc.input.postnatalAgeDays,
        weightKg: formatNumber(calc.input.currentWeightKg),
        references: {
          PPK: {
            dose: `${formatRange(calc.references.PPK.doseMinMg, calc.references.PPK.doseMaxMg, "mg")}${calc.references.PPK.marker ? ` ${calc.references.PPK.marker}` : ""}`,
            frequency: formatIntervalRange(
              calc.references.PPK.intervalMinHours,
              calc.references.PPK.intervalMaxHours,
            ),
          },
          PNPK: {
            dose: `${formatRange(calc.references.PNPK.doseMinMg, calc.references.PNPK.doseMaxMg, "mg")}${calc.references.PNPK.marker ? ` ${calc.references.PNPK.marker}` : ""}`,
            frequency: formatIntervalRange(
              calc.references.PNPK.intervalMinHours,
              calc.references.PNPK.intervalMaxHours,
            ),
          },
          IDAI: {
            dose: formatRange(calc.references.IDAI.doseMinMg, calc.references.IDAI.doseMaxMg, "mg"),
            frequency: formatIntervalRange(
              calc.references.IDAI.intervalMinHours,
              calc.references.IDAI.intervalMaxHours,
            ),
          },
          ANMF: {
            dose: formatRange(calc.references.ANMF.doseMinMg, calc.references.ANMF.doseMaxMg, "mg"),
            frequency: formatIntervalRange(
              calc.references.ANMF.intervalMinHours,
              calc.references.ANMF.intervalMaxHours,
            ),
          },
        },
      },
    ]);
    return calc;
  };

  const handleRecNewPatient = () => {
    setRecForm(createInitialPatientForm(recHistory.length + 1));
    setRecResult(null);
    setRecErrorMsg(null);
    setRecErrorFields(new Set());
    setRecInfoMsg(
      "Isi data pasien berikutnya, lalu klik Hitung Rekomendasi Dosis. Ringkasan pasien sebelumnya tetap tersimpan pada Riwayat di bawah.",
    );
  };

  const handleRecPdf = () => {
    setRecInfoMsg(null);
    const validated = validatePatientFormRaw(recForm);
    if (!validated.success) {
      setRecErrorFields(new Set(validated.issues.map((i) => i.field)));
      setRecErrorMsg(formatValidationMessages(validated.issues));
      return;
    }
    setRecErrorFields(new Set());
    setRecErrorMsg(null);
    const calc = calculateRecommendations(validated.data);
    setRecResult(calc);
    downloadRecommendationPdf(calc);
  };

  const runEvaluation = (): { calc: CalculatorResult; evalRes: EvaluationResult } | null => {
    setEvalInfoMsg(null);
    const vPatient = validatePatientFormRaw(evalPatientForm);
    const vEval = validateEvaluationFormRaw(evalInputForm);

    if (!vPatient.success || !vEval.success) {
      const fields = new Set<string>();
      const msgs: string[] = [];
      if (!vPatient.success) {
        vPatient.issues.forEach((i) => fields.add(i.field));
        msgs.push(formatValidationMessages(vPatient.issues));
      }
      if (!vEval.success) {
        vEval.issues.forEach((i) => fields.add(i.field));
        msgs.push(formatValidationMessages(vEval.issues));
      }
      setEvalErrorFields(fields);
      setEvalErrorMsg(msgs.join("\n"));
      setEvalPatientResult(null);
      setEvalResult(null);
      return null;
    }

    setEvalErrorFields(new Set());
    setEvalErrorMsg(null);
    const calc = calculateRecommendations(vPatient.data);
    const evalRes = evaluateRegimen(calc, vEval.data);
    setEvalPatientResult(calc);
    setEvalResult(evalRes);
    setEvalHistory((prev) => [
      ...prev,
      {
        patientCode: calc.input.patientLabel || "-",
        antibiotic: ANTIBIOTIC_LABELS[calc.input.antibiotic],
        actualDose: `${formatNumber(evalRes.input.actualDoseMg)} mg`,
        actualFrequency: formatIntervalHours(evalRes.input.actualIntervalHours),
        actualDaily: `${formatNumber(round3(evalRes.actualDailyMgPerKg))} mg/kg/hari`,
        categories: {
          PPK: {
            dose: evalRes.targets.PPK.dose.category,
            frequency: evalRes.targets.PPK.frequency.category,
            daily: evalRes.targets.PPK.daily.category,
          },
          PNPK: {
            dose: evalRes.targets.PNPK.dose.category,
            frequency: evalRes.targets.PNPK.frequency.category,
            daily: evalRes.targets.PNPK.daily.category,
          },
          IDAI: {
            dose: evalRes.targets.IDAI.dose.category,
            frequency: evalRes.targets.IDAI.frequency.category,
            daily: evalRes.targets.IDAI.daily.category,
          },
          ANMF: {
            dose: evalRes.targets.ANMF.dose.category,
            frequency: evalRes.targets.ANMF.frequency.category,
            daily: evalRes.targets.ANMF.daily.category,
          },
        },
      },
    ]);
    return { calc, evalRes };
  };

  const handleEvalNewPatient = () => {
    setEvalPatientForm(createInitialPatientForm(evalHistory.length + 1));
    setEvalInputForm(initialEvaluationForm);
    setEvalPatientResult(null);
    setEvalResult(null);
    setEvalErrorMsg(null);
    setEvalErrorFields(new Set());
    setEvalInfoMsg(
      "Isi data pasien berikutnya beserta dosis dan frekuensi yang diberikan, lalu klik Evaluasi Pemberian. Ringkasan pasien sebelumnya tetap tersimpan pada Riwayat di bawah.",
    );
  };

  const handleCopyFromRecommendation = () => {
    setEvalPatientForm({ ...recForm });
    setEvalPatientResult(null);
    setEvalResult(null);
    setEvalErrorMsg(null);
    setEvalErrorFields(new Set());
    setEvalInfoMsg(
      "Data pasien disalin dari bagian Rekomendasi Dosis. Periksa kembali data pasien, isi dosis dan frekuensi yang diberikan, lalu klik Evaluasi Pemberian.",
    );
  };

  const handleEvalPdf = () => {
    setEvalInfoMsg(null);
    const vPatient = validatePatientFormRaw(evalPatientForm);
    const vEval = validateEvaluationFormRaw(evalInputForm);
    if (!vPatient.success || !vEval.success) {
      const fields = new Set<string>();
      const msgs: string[] = [];
      if (!vPatient.success) {
        vPatient.issues.forEach((i) => fields.add(i.field));
        msgs.push(formatValidationMessages(vPatient.issues));
      }
      if (!vEval.success) {
        vEval.issues.forEach((i) => fields.add(i.field));
        msgs.push(formatValidationMessages(vEval.issues));
      }
      setEvalErrorFields(fields);
      setEvalErrorMsg(msgs.join("\n"));
      return;
    }
    setEvalErrorFields(new Set());
    setEvalErrorMsg(null);
    const calc = calculateRecommendations(vPatient.data);
    const evalRes = evaluateRegimen(calc, vEval.data);
    setEvalPatientResult(calc);
    setEvalResult(evalRes);
    downloadEvaluationPdf(calc, evalRes);
  };

  const printReport = () => {
    setGeneratedAt(formatIndonesianTimestamp());
    window.requestAnimationFrame(() => window.print());
  };

  return (
    <div className="container max-w-7xl pb-16 print-container">
      <header className="mb-6 print-hide">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-primary/10 p-2.5 text-primary">
            <Calculator size={24} aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-primary">
              Alat Bantu Keputusan Klinis Antibiotik Neonatus
            </p>
            <h1 className="text-3xl font-semibold text-text md:text-4xl">
              Kalkulator Antibiotik Neonatus
            </h1>
          </div>
        </div>
        <p className="mt-2 text-sm text-text-muted">
          Versi aturan <strong>{CALCULATOR_RULE_VERSION}</strong> · Cakupan: neonatus{" "}
          <strong>usia pascalahir 0–28 hari</strong> · Membandingkan empat rujukan secara terpisah (PPK RSUP Dr. M. Djamil, PNPK 2021, Formularium IDAI 2013, ANMF 2024). Data hanya tersimpan di memori halaman ini dan tidak dikirim keluar.
        </p>
      </header>

      <div
        className="mb-6 flex items-start gap-3 rounded-2xl border-2 border-warning/40 bg-warning/10 p-4 text-sm leading-relaxed text-text print-hide"
        role="note"
      >
        <ShieldAlert size={22} className="mt-0.5 shrink-0 text-warning" aria-hidden="true" />
        <div>
          <strong className="block text-warning">Batasan keselamatan klinis</strong>
          {CLINICAL_DISCLAIMER} Gentamisin, amikasin, dan vankomisin adalah antibiotik indeks terapi sempit. Alat ini belum divalidasi secara klinis atau regulatoris.
        </div>
      </div>

      <div
        className="mb-6 grid gap-2 rounded-2xl border border-border bg-surface p-1.5 sm:grid-cols-3 print-hide"
        role="tablist"
        aria-label="Mode kalkulator"
      >
        <button
          ref={recommendationTabRef}
          id="recommendation-tab"
          type="button"
          role="tab"
          tabIndex={tab === "recommendation" ? 0 : -1}
          aria-selected={tab === "recommendation"}
          aria-controls="recommendation-panel"
          onKeyDown={handleTabKeyDown}
          onClick={() => selectTab("recommendation")}
          className={`min-h-11 flex-1 rounded-xl px-4 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
            tab === "recommendation" ? "bg-primary text-white" : "text-text-muted hover:bg-surface-2"
          }`}
        >
          Rekomendasi Dosis
        </button>
        <button
          ref={evaluationTabRef}
          id="evaluation-tab"
          type="button"
          role="tab"
          tabIndex={tab === "evaluation" ? 0 : -1}
          aria-selected={tab === "evaluation"}
          aria-controls="evaluation-panel"
          onKeyDown={handleTabKeyDown}
          onClick={() => selectTab("evaluation")}
          className={`min-h-11 flex-1 rounded-xl px-4 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
            tab === "evaluation" ? "bg-primary text-white" : "text-text-muted hover:bg-surface-2"
          }`}
        >
          Evaluasi Pemberian
        </button>
        <button
          ref={batchTabRef}
          id="batch-tab"
          type="button"
          role="tab"
          tabIndex={tab === "batch" ? 0 : -1}
          aria-selected={tab === "batch"}
          aria-controls="batch-panel"
          onKeyDown={handleTabKeyDown}
          onClick={() => selectTab("batch")}
          className={`min-h-11 flex-1 rounded-xl px-4 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
            tab === "batch" ? "bg-primary text-white" : "text-text-muted hover:bg-surface-2"
          }`}
        >
          Evaluasi Batch
        </button>
      </div>

      {/* =================================================================== */}
      {/* TAB 1: REKOMENDASI DOSIS                                            */}
      {/* =================================================================== */}
      <section
        id="recommendation-panel"
        role="tabpanel"
        aria-labelledby="recommendation-tab"
        hidden={tab !== "recommendation"}
        className={tab === "recommendation" ? "print-active" : "print-hide"}
      >
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.4fr)]">
          <div className="min-w-0 rounded-2xl border border-border bg-surface p-5 print-hide">
            <PatientFormFields
              prefix="rec"
              form={recForm}
              errorFields={recErrorFields}
              onUpdate={(fn) => {
                setRecForm(fn);
                setRecErrorMsg(null);
                setRecErrorFields(new Set());
              }}
            />

            <div className="mt-5 flex flex-wrap gap-2.5">
              <Button
                type="button"
                onClick={() => {
                  const calc = runRecommendation();
                  if (calc) {
                    window.requestAnimationFrame(() =>
                      recResultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }),
                    );
                  }
                }}
                className="min-h-11 rounded-xl"
              >
                <Calculator size={17} />
                Hitung Rekomendasi Dosis
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={handleRecNewPatient}
                className="min-h-11 rounded-xl"
              >
                <UserPlus size={17} />
                Pasien Baru
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={handleRecPdf}
                className="min-h-11 rounded-xl"
              >
                <Download size={17} />
                Unduh PDF Rekomendasi Dosis
              </Button>
            </div>
          </div>

          <div ref={recResultRef} className="min-w-0 space-y-4 scroll-mt-24">
            {recErrorMsg && (
              <WarningBox
                warning={{
                  code: "REC_VALIDATION",
                  severity: "bahaya",
                  title: "Data tidak dapat dihitung",
                  message: recErrorMsg,
                }}
              />
            )}
            {recInfoMsg && (
              <WarningBox
                warning={{
                  code: "REC_INFO",
                  severity: "info",
                  title: "Formulir siap untuk pasien baru",
                  message: recInfoMsg,
                }}
              />
            )}

            {!recResult ? (
              <div className="flex min-h-64 items-center justify-center rounded-2xl border border-dashed border-border bg-surface p-8 text-center print-hide">
                <div>
                  <FileWarning className="mx-auto text-text-muted" aria-hidden="true" />
                  <h2 className="mt-3 text-lg font-semibold text-text">Belum ada hasil rekomendasi</h2>
                  <p className="mt-2 max-w-md text-sm text-text-muted">
                    Isi data pasien wajib lalu klik Hitung Rekomendasi Dosis. Angka desimal dapat memakai koma atau titik.
                  </p>
                </div>
              </div>
            ) : (
              <div className="min-w-0 space-y-4 rounded-2xl border border-border bg-surface p-5" aria-live="polite">
                {/* Print-only PustakaObat.id header */}
                <div className="hidden items-center justify-between border-b border-border pb-3 print:flex">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/brand-logo.png" alt="PustakaObat.id — Pustaka Obat Indonesia" className="h-9 w-auto" />
                  <div className="text-right text-xs text-text-muted">
                    <p className="font-semibold text-text">Laporan Rekomendasi Dosis — PustakaObat.id</p>
                    <p>Dibuat: {generatedAt ?? formatIndonesianTimestamp()} · Versi aturan {CALCULATOR_RULE_VERSION}</p>
                  </div>
                </div>

                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    {recResult.input.patientLabel && (
                      <div className="text-sm font-semibold text-[#0d6efd]">
                        Kode pasien: {recResult.input.patientLabel}
                      </div>
                    )}
                    <h3 className="text-lg font-bold text-text">
                      Rekomendasi Dosis {ANTIBIOTIC_LABELS[recResult.input.antibiotic]} — usia gestasi lahir{" "}
                      {formatAgeWeeks(recResult.gestationalAgeTotalWeeks)}, usia pascalahir{" "}
                      {recResult.input.postnatalAgeDays} hari, PMA {formatAgeWeeks(recResult.pmaWeeks)}, berat{" "}
                      {formatNumber(recResult.input.currentWeightKg)} kg
                    </h3>
                    <p className="mt-1 text-sm text-[#555]">
                      Fungsi ginjal: {recResult.renalStatusText}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2 print-hide">
                    <Button type="button" variant="outline" onClick={handleRecPdf}>
                      <Download size={16} />
                      Unduh PDF Rekomendasi Dosis
                    </Button>
                    <Button type="button" variant="outline" onClick={printReport}>
                      <Printer size={16} />
                      Cetak / Simpan sebagai PDF
                    </Button>
                  </div>
                </div>

                {recResult.recommendationWarnings.map((w) => (
                  <WarningBox key={w.code} warning={w} />
                ))}

                <RecommendationTableAndNotes result={recResult} showAdditionalRefs={true} />
              </div>
            )}

            {/* Riwayat Rekomendasi */}
            <div className="rounded-2xl border border-border bg-surface p-4 print-hide">
              <h3 className="text-sm font-semibold text-text">
                Riwayat rekomendasi pada sesi ini ({recHistory.length} pasien)
              </h3>
              <p className="text-xs text-text-muted">
                Ringkasan tetap tersimpan selama halaman tidak dimuat ulang.
              </p>
              {recHistory.length === 0 ? (
                <p className="mt-2 text-xs text-text-muted">Belum ada perhitungan pada sesi ini.</p>
              ) : (
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full min-w-[820px] border-collapse text-left text-xs">
                    <thead>
                      <tr className="bg-[#e9ecef]">
                        <th className="border border-[#ccc] px-2 py-1.5">Kode pasien</th>
                        <th className="border border-[#ccc] px-2 py-1.5">Antibiotik</th>
                        <th className="border border-[#ccc] px-2 py-1.5">Usia gestasi saat lahir</th>
                        <th className="border border-[#ccc] px-2 py-1.5">Usia pascalahir (hari)</th>
                        <th className="border border-[#ccc] px-2 py-1.5">Berat badan (kg)</th>
                        {REFERENCE_ORDER.flatMap((c) => [
                          <th key={`${c}-d`} className="border border-[#ccc] px-2 py-1.5">
                            {REFERENCE_NAMES[c]}: dosis
                          </th>,
                          <th key={`${c}-f`} className="border border-[#ccc] px-2 py-1.5">
                            {REFERENCE_NAMES[c]}: frekuensi
                          </th>,
                        ])}
                      </tr>
                    </thead>
                    <tbody>
                      {recHistory.map((item, idx) => (
                        <tr key={idx}>
                          <td className="border border-[#ccc] px-2 py-1.5">{item.patientCode}</td>
                          <td className="border border-[#ccc] px-2 py-1.5">{item.antibiotic}</td>
                          <td className="border border-[#ccc] px-2 py-1.5">{item.gestationalAge}</td>
                          <td className="border border-[#ccc] px-2 py-1.5">{item.postnatalAgeDays}</td>
                          <td className="border border-[#ccc] px-2 py-1.5">{item.weightKg}</td>
                          {REFERENCE_ORDER.flatMap((c) => [
                            <td key={`${c}-d`} className="border border-[#ccc] px-2 py-1.5">
                              {item.references[c].dose}
                            </td>,
                            <td key={`${c}-f`} className="border border-[#ccc] px-2 py-1.5">
                              {item.references[c].frequency}
                            </td>,
                          ])}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* =================================================================== */}
      {/* TAB 2: EVALUASI PEMBERIAN (MANDIRI)                                 */}
      {/* =================================================================== */}
      <section
        id="evaluation-panel"
        role="tabpanel"
        aria-labelledby="evaluation-tab"
        hidden={tab !== "evaluation"}
        className={tab === "evaluation" ? "print-active" : "print-hide"}
      >
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,0.88fr)_minmax(0,1.4fr)]">
          <div className="min-w-0 space-y-4 rounded-2xl border border-border bg-surface p-5 print-hide">
            <div className="rounded-xl border border-info/25 bg-info/5 p-3 text-xs leading-relaxed text-text-muted">
              Bagian ini dapat dipakai <strong>tanpa</strong> mengisi bagian Rekomendasi Dosis. Bila pasien yang sama sudah diisi di Rekomendasi Dosis, klik tombol salin di bawah.
              <Button
                type="button"
                variant="outline"
                onClick={handleCopyFromRecommendation}
                className="mt-2.5 min-h-10 w-full justify-center text-xs"
              >
                <Copy size={15} />
                Salin data pasien dari Rekomendasi Dosis
              </Button>
            </div>

            <PatientFormFields
              prefix="eval"
              form={evalPatientForm}
              errorFields={evalErrorFields}
              onUpdate={(fn) => {
                setEvalPatientForm(fn);
                setEvalErrorMsg(null);
                setEvalErrorFields(new Set());
              }}
            />

            <div className="space-y-3 border-t border-border pt-4">
              <p className="text-sm font-semibold text-text">
                Dosis &amp; Frekuensi Aktual yang Sudah Diberikan ke Pasien (wajib)
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <TextInputField
                  id="eval-actual-dose"
                  label="Dosis aktual per pemberian (mg)"
                  placeholder="wajib, mis. 9"
                  required
                  value={evalInputForm.actualDoseMg}
                  onChange={(v) => {
                    setEvalInputForm((c) => ({ ...c, actualDoseMg: v }));
                    setEvalErrorMsg(null);
                    setEvalErrorFields(new Set());
                  }}
                  error={evalErrorFields.has("actualDoseMg") ? "err" : undefined}
                />
                <TextInputField
                  id="eval-actual-interval"
                  label="Frekuensi aktual (diberikan setiap ... jam)"
                  placeholder="wajib, mis. 24 (sekali sehari) atau 36"
                  required
                  inputMode="numeric"
                  value={evalInputForm.actualIntervalHours}
                  onChange={(v) => {
                    setEvalInputForm((c) => ({ ...c, actualIntervalHours: v }));
                    setEvalErrorMsg(null);
                    setEvalErrorFields(new Set());
                  }}
                  error={evalErrorFields.has("actualIntervalHours") ? "err" : undefined}
                />
              </div>
            </div>

            <div className="space-y-3 rounded-xl border border-border p-3.5">
              <label className="flex cursor-pointer items-start gap-2.5 text-sm font-medium text-text">
                <input
                  id="eval-has-manual"
                  type="checkbox"
                  className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
                  checked={evalInputForm.hasManual}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setEvalInputForm((c) => ({
                      ...c,
                      hasManual: checked,
                      manualDoseMinMg: checked ? c.manualDoseMinMg : "",
                      manualDoseMaxMg: checked ? c.manualDoseMaxMg : "",
                      manualIntervalMinHours: checked ? c.manualIntervalMinHours : "",
                      manualIntervalMaxHours: checked ? c.manualIntervalMaxHours : "",
                    }));
                    setEvalErrorMsg(null);
                    setEvalErrorFields(new Set());
                  }}
                />
                <span>Saya punya hasil hitung manual sebagai pembanding (opsional)</span>
              </label>
              <p className="text-xs text-text-muted">
                Bila hasil hitungan satu nilai, isi batas bawah = batas atas (begitu pula frekuensi).
              </p>

              <div className="grid gap-3 sm:grid-cols-2">
                <TextInputField
                  id="eval-manual-dose-min"
                  label="Dosis manual per pemberian (batas bawah, mg)"
                  placeholder="mis. 8,6"
                  disabled={!evalInputForm.hasManual}
                  value={evalInputForm.manualDoseMinMg}
                  onChange={(v) => setEvalInputForm((c) => ({ ...c, manualDoseMinMg: v }))}
                  error={evalErrorFields.has("manualDoseMinMg") ? "err" : undefined}
                />
                <TextInputField
                  id="eval-manual-dose-max"
                  label="Dosis manual per pemberian (batas atas, mg)"
                  placeholder="mis. 12,9"
                  disabled={!evalInputForm.hasManual}
                  value={evalInputForm.manualDoseMaxMg}
                  onChange={(v) => setEvalInputForm((c) => ({ ...c, manualDoseMaxMg: v }))}
                  error={evalErrorFields.has("manualDoseMaxMg") ? "err" : undefined}
                />
                <TextInputField
                  id="eval-manual-freq-min"
                  label="Frekuensi manual paling sering (setiap ... jam)"
                  placeholder="mis. 24"
                  inputMode="numeric"
                  disabled={!evalInputForm.hasManual}
                  value={evalInputForm.manualIntervalMinHours}
                  onChange={(v) =>
                    setEvalInputForm((c) => ({ ...c, manualIntervalMinHours: v }))
                  }
                  error={evalErrorFields.has("manualIntervalMinHours") ? "err" : undefined}
                />
                <TextInputField
                  id="eval-manual-freq-max"
                  label="Frekuensi manual paling jarang (setiap ... jam)"
                  placeholder="mis. 48"
                  inputMode="numeric"
                  disabled={!evalInputForm.hasManual}
                  value={evalInputForm.manualIntervalMaxHours}
                  onChange={(v) =>
                    setEvalInputForm((c) => ({ ...c, manualIntervalMaxHours: v }))
                  }
                  error={evalErrorFields.has("manualIntervalMaxHours") ? "err" : undefined}
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2.5">
              <Button
                type="button"
                onClick={() => {
                  const ok = runEvaluation();
                  if (ok) {
                    window.requestAnimationFrame(() =>
                      evalResultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }),
                    );
                  }
                }}
                className="min-h-11 rounded-xl"
              >
                <CheckCircle2 size={17} />
                Evaluasi Pemberian
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={handleEvalNewPatient}
                className="min-h-11 rounded-xl"
              >
                <UserPlus size={17} />
                Pasien Baru
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={handleEvalPdf}
                className="min-h-11 rounded-xl"
              >
                <Download size={17} />
                Unduh PDF Evaluasi Pemberian
              </Button>
            </div>
          </div>

          <div ref={evalResultRef} className="min-w-0 space-y-4 scroll-mt-24">
            {evalErrorMsg && (
              <WarningBox
                warning={{
                  code: "EVAL_VALIDATION",
                  severity: "bahaya",
                  title: "Data tidak dapat dihitung",
                  message: evalErrorMsg,
                }}
              />
            )}
            {evalInfoMsg && (
              <WarningBox
                warning={{
                  code: "EVAL_INFO",
                  severity: "info",
                  title: evalInfoMsg.startsWith("Data pasien disalin")
                    ? "Data pasien disalin dari bagian Rekomendasi Dosis"
                    : "Formulir siap untuk pasien baru",
                  message: evalInfoMsg,
                }}
              />
            )}

            {!evalPatientResult || !evalResult ? (
              <div className="flex min-h-64 items-center justify-center rounded-2xl border border-dashed border-border bg-surface p-8 text-center print-hide">
                <div>
                  <FileWarning className="mx-auto text-text-muted" aria-hidden="true" />
                  <h2 className="mt-3 text-lg font-semibold text-text">Belum ada hasil evaluasi</h2>
                  <p className="mt-2 max-w-md text-sm text-text-muted">
                    Isi data pasien dan pemberian aktual pada formulir di samping (atau salin data pasien dari Rekomendasi Dosis), lalu klik Evaluasi Pemberian.
                  </p>
                </div>
              </div>
            ) : (
              <div className="min-w-0 space-y-4 rounded-2xl border border-border bg-surface p-5" aria-live="polite">
                {/* Print-only PustakaObat.id header */}
                <div className="hidden items-center justify-between border-b border-border pb-3 print:flex">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/brand-logo.png" alt="PustakaObat.id — Pustaka Obat Indonesia" className="h-9 w-auto" />
                  <div className="text-right text-xs text-text-muted">
                    <p className="font-semibold text-text">Laporan Evaluasi Pemberian — PustakaObat.id</p>
                    <p>Dibuat: {generatedAt ?? formatIndonesianTimestamp()} · Versi aturan {CALCULATOR_RULE_VERSION}</p>
                  </div>
                </div>

                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    {evalPatientResult.input.patientLabel && (
                      <div className="text-sm font-semibold text-[#0d6efd]">
                        Kode pasien: {evalPatientResult.input.patientLabel}
                      </div>
                    )}
                    <h3 className="text-lg font-bold text-text">
                      Evaluasi Pemberian {ANTIBIOTIC_LABELS[evalPatientResult.input.antibiotic]} — usia gestasi lahir{" "}
                      {formatAgeWeeks(evalPatientResult.gestationalAgeTotalWeeks)}, usia pascalahir{" "}
                      {evalPatientResult.input.postnatalAgeDays} hari, PMA{" "}
                      {formatAgeWeeks(evalPatientResult.pmaWeeks)}, berat{" "}
                      {formatNumber(evalPatientResult.input.currentWeightKg)} kg
                    </h3>
                    <p className="mt-1 text-sm text-[#555]">
                      Fungsi ginjal: {evalPatientResult.renalStatusText}.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2 print-hide">
                    <Button type="button" variant="outline" onClick={handleEvalPdf}>
                      <Download size={16} />
                      Unduh PDF Evaluasi Pemberian
                    </Button>
                    <Button type="button" variant="outline" onClick={printReport}>
                      <Printer size={16} />
                      Cetak / Simpan sebagai PDF
                    </Button>
                  </div>
                </div>

                {/* Extreme dose + Summary box */}
                {evalPatientResult.renalCriteriaMet.length > 0 ? (
                  <>
                    {evalResult.extremeCheck === "atas" && evalResult.extremeWarningMessage && (
                      <WarningBox
                        warning={{
                          code: "EXTREME_ABOVE",
                          severity: "bahaya",
                          title: "Dosis di atas rentang semua rujukan",
                          message: evalResult.extremeWarningMessage,
                        }}
                      />
                    )}
                    <WarningBox
                      warning={{
                        code: "EVAL_SUMMARY_RENAL",
                        severity: "info",
                        title: evalResult.summaryTitle,
                        message:
                          "Semua rujukan meminta penyesuaian dari kadar obat pada gangguan ginjal. Lihat kotak peringatan dan catatan rujukan.",
                      }}
                    />
                  </>
                ) : (
                  <div
                    className={`rounded-lg border p-3.5 text-sm leading-relaxed ${
                      alertColors(evalResult.summarySeverity).container
                    }`}
                  >
                    <div className={`font-bold ${alertColors(evalResult.summarySeverity).titleColor}`}>
                      {WARNING_SEVERITY_LABELS[evalResult.summarySeverity]}: {evalResult.summaryTitle}
                    </div>
                    {evalResult.extremeCheck === "atas" && evalResult.extremeWarningMessage && (
                      <p className="mt-1 text-[#222]">{evalResult.extremeWarningMessage}</p>
                    )}
                    <ul className="mt-1.5 list-disc space-y-1 pl-5 text-[#222]">
                      {REFERENCE_ORDER.map((c) => {
                        const reg = evalPatientResult.references[c];
                        const t = evalResult.targets[c];
                        return (
                          <li key={c}>
                            <strong>
                              {reg.name}
                              {reg.marker ? ` ${reg.marker}` : ""}:
                            </strong>{" "}
                            dosis per pemberian{" "}
                            <CategorySpan category={t.dose.category} text={t.dose.formattedText} />;{" "}
                            frekuensi{" "}
                            <CategorySpan
                              category={t.frequency.category}
                              text={t.frequency.formattedText}
                            />
                            ; dosis harian{" "}
                            <CategorySpan category={t.daily.category} text={t.daily.formattedText} />
                          </li>
                        );
                      })}
                    </ul>
                    {evalResult.summarySeverity !== "sesuai" && (
                      <p className="mt-1.5 text-xs text-[#222]">
                        Ketidaksesuaian dengan rujukan tidak selalu berarti kesalahan peresepan; fungsi ginjal, kadar obat, dan kondisi klinis tidak dinilai.
                      </p>
                    )}
                  </div>
                )}

                {/* Patient clinical warnings */}
                {evalPatientResult.patientWarnings.map((w) => (
                  <WarningBox key={w.code} warning={w} />
                ))}

                {/* Opening actual regimen summary */}
                <p className="text-sm text-text">
                  Pemberian aktual: <strong>{formatNumber(evalResult.input.actualDoseMg)} mg</strong> (
                  {formatNumber(round3(evalResult.actualDoseMgPerKg))} mg/kg){" "}
                  {formatIntervalHours(evalResult.input.actualIntervalHours)} ={" "}
                  <strong>
                    {formatNumber(round3(evalResult.actualDailyMgPerKg))} mg/kg/hari
                  </strong>
                  .
                  {evalResult.input.hasManual &&
                  evalResult.input.manualDoseMinMg !== null &&
                  evalResult.input.manualDoseMaxMg !== null &&
                  evalResult.input.manualIntervalMinHours !== null &&
                  evalResult.input.manualIntervalMaxHours !== null
                    ? ` Hitung manual: ${formatRange(
                        evalResult.input.manualDoseMinMg,
                        evalResult.input.manualDoseMaxMg,
                        "mg",
                      )}, ${formatIntervalRange(
                        evalResult.input.manualIntervalMinHours,
                        evalResult.input.manualIntervalMaxHours,
                      )}.`
                    : ""}
                </p>

                {/* Evaluation table */}
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[740px] border-collapse text-left text-xs">
                    <thead>
                      <tr className="bg-[#e9ecef]">
                        <th className="border border-[#ccc] px-2.5 py-2">Rujukan</th>
                        <th className="border border-[#ccc] px-2.5 py-2">Regimen rujukan</th>
                        <th className="border border-[#ccc] px-2.5 py-2">Dosis aktual terhadap rujukan</th>
                        <th className="border border-[#ccc] px-2.5 py-2">Frekuensi aktual terhadap rujukan</th>
                        <th className="border border-[#ccc] px-2.5 py-2">Dosis harian aktual terhadap rujukan</th>
                        {evalResult.input.hasManual && (
                          <>
                            <th className="border border-[#ccc] px-2.5 py-2">Dosis hitung manual terhadap rujukan</th>
                            <th className="border border-[#ccc] px-2.5 py-2">Frekuensi hitung manual terhadap rujukan</th>
                          </>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {REFERENCE_ORDER.map((code) => {
                        const reg = evalPatientResult.references[code];
                        const t = evalResult.targets[code];
                        return (
                          <tr key={code} className="align-top">
                            <td className="border border-[#ccc] px-2.5 py-2 font-bold">
                              {reg.name}
                              {reg.marker ? ` ${reg.marker}` : ""}
                            </td>
                            <td className="border border-[#ccc] px-2.5 py-2">
                              <div>
                                {formatRange(reg.doseMinMg, reg.doseMaxMg, "mg")} (
                                {formatRange(reg.doseMinMgPerKg, reg.doseMaxMgPerKg, "mg/kg")})
                              </div>
                              <div>
                                {formatIntervalRange(reg.intervalMinHours, reg.intervalMaxHours)}
                              </div>
                              <div>
                                {formatRange(reg.dailyMinMgPerKg, reg.dailyMaxMgPerKg, "mg/kg/hari")}
                              </div>
                            </td>
                            <td className="border border-[#ccc] px-2.5 py-2">
                              <CategorySpan category={t.dose.category} text={t.dose.formattedText} />
                            </td>
                            <td className="border border-[#ccc] px-2.5 py-2">
                              <CategorySpan
                                category={t.frequency.category}
                                text={t.frequency.formattedText}
                              />
                            </td>
                            <td className="border border-[#ccc] px-2.5 py-2">
                              <CategorySpan category={t.daily.category} text={t.daily.formattedText} />
                            </td>
                            {evalResult.input.hasManual && t.manualDose && t.manualFrequency && (
                              <>
                                <td className="border border-[#ccc] px-2.5 py-2">
                                  <CategorySpan
                                    category={t.manualDose.category}
                                    text={t.manualDose.formattedText}
                                  />
                                </td>
                                <td className="border border-[#ccc] px-2.5 py-2">
                                  <CategorySpan
                                    category={t.manualFrequency.category}
                                    text={t.manualFrequency.formattedText}
                                  />
                                </td>
                              </>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <p className="text-xs leading-relaxed text-[#666]">
                  {!evalResult.input.hasManual &&
                    "Hitung manual tidak diisi, sehingga kolom hitung manual tidak ditampilkan. "}
                  Kategori dosis dan dosis harian: <strong>Sesuai</strong> (di dalam rentang rujukan) ·{" "}
                  <strong>Di atas rentang</strong> · <strong>Di bawah rentang</strong>; selisih ditulis dalam mg (atau mg/kg/hari) dan % terhadap batas yang dilewati. Kategori frekuensi dihitung sebagai dosis/hari (24 ÷ interval): <strong>Lebih sering</strong> (interval lebih pendek dari rujukan) · <strong>Lebih jarang</strong> (interval lebih panjang); selisih dalam dosis/hari dan %, beserta selisih interval dalam jam. <strong>Tidak dapat dinilai</strong>: rujukan tidak mengatur keadaan ini atau kriteria gangguan ginjal terpenuhi. Tanpa toleransi. Sebagian rujukan berupa rentang dan sebagian berupa nilai tunggal; selisih sekecil apa pun dari nilai tunggal langsung dinilai di atas atau di bawah rentang.
                </p>

                <RecommendationTableAndNotes result={evalPatientResult} showAdditionalRefs={false} />
              </div>
            )}

            {/* Riwayat Evaluasi */}
            <div className="rounded-2xl border border-border bg-surface p-4 print-hide">
              <h3 className="text-sm font-semibold text-text">
                Riwayat evaluasi pada sesi ini ({evalHistory.length} pasien)
              </h3>
              <p className="text-xs text-text-muted">
                Ringkasan tetap tersimpan selama halaman tidak dimuat ulang.
              </p>
              {evalHistory.length === 0 ? (
                <p className="mt-2 text-xs text-text-muted">Belum ada evaluasi pada sesi ini.</p>
              ) : (
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full min-w-[980px] border-collapse text-left text-xs">
                    <thead>
                      <tr className="bg-[#e9ecef]">
                        <th className="border border-[#ccc] px-2 py-1.5">Kode pasien</th>
                        <th className="border border-[#ccc] px-2 py-1.5">Antibiotik</th>
                        <th className="border border-[#ccc] px-2 py-1.5">Dosis aktual</th>
                        <th className="border border-[#ccc] px-2 py-1.5">Frekuensi aktual</th>
                        <th className="border border-[#ccc] px-2 py-1.5">Dosis harian aktual</th>
                        {REFERENCE_ORDER.flatMap((c) => {
                          const rName = REFERENCE_NAMES[c];
                          return [
                            <th key={`${c}-d`} className="border border-[#ccc] px-2 py-1.5">
                              {rName}: dosis per pemberian
                            </th>,
                            <th key={`${c}-f`} className="border border-[#ccc] px-2 py-1.5">
                              {rName}: frekuensi
                            </th>,
                            <th key={`${c}-h`} className="border border-[#ccc] px-2 py-1.5">
                              {rName}: dosis harian
                            </th>,
                          ];
                        })}
                      </tr>
                    </thead>
                    <tbody>
                      {evalHistory.map((item, idx) => (
                        <tr key={idx}>
                          <td className="border border-[#ccc] px-2 py-1.5">{item.patientCode}</td>
                          <td className="border border-[#ccc] px-2 py-1.5">{item.antibiotic}</td>
                          <td className="border border-[#ccc] px-2 py-1.5">{item.actualDose}</td>
                          <td className="border border-[#ccc] px-2 py-1.5">{item.actualFrequency}</td>
                          <td className="border border-[#ccc] px-2 py-1.5">{item.actualDaily}</td>
                          {REFERENCE_ORDER.flatMap((c) => [
                            <td key={`${c}-d`} className="border border-[#ccc] px-2 py-1.5">
                              <CategorySpan
                                category={item.categories[c].dose}
                                text={item.categories[c].dose ?? "-"}
                              />
                            </td>,
                            <td key={`${c}-f`} className="border border-[#ccc] px-2 py-1.5">
                              <CategorySpan
                                category={item.categories[c].frequency}
                                text={item.categories[c].frequency ?? "-"}
                              />
                            </td>,
                            <td key={`${c}-h`} className="border border-[#ccc] px-2 py-1.5">
                              <CategorySpan
                                category={item.categories[c].daily}
                                text={item.categories[c].daily ?? "-"}
                              />
                            </td>,
                          ])}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* =================================================================== */}
      {/* TAB 3: EVALUASI BATCH                                               */}
      {/* =================================================================== */}
      <section
        id="batch-panel"
        role="tabpanel"
        aria-labelledby="batch-tab"
        hidden={tab !== "batch"}
        className={tab === "batch" ? "print-active" : "print-hide"}
      >
        <BatchCalculator onPrintReport={printReport} />
      </section>

      <footer className="mt-8 rounded-2xl border border-info/20 bg-info/5 p-4 text-xs leading-relaxed text-text-muted print-always print-break-inside-avoid">
        <div className="flex items-start gap-2">
          <Info size={16} className="mt-0.5 shrink-0 text-info" aria-hidden="true" />
          <div>
            <strong className="text-text">Versi aturan {CALCULATOR_RULE_VERSION}.</strong>{" "}
            {CLINICAL_DISCLAIMER} Kalkulator ini belum divalidasi secara klinis atau regulatoris.
          </div>
        </div>
      </footer>
    </div>
  );
}
