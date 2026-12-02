import {
  ANTIBIOTIC_LABELS,
  MAX_POSTNATAL_AGE_DAYS,
  MARKER_NOTES,
  MARKER_NOT_NEONATE,
  MARKER_PPK_SYOK,
  REFERENCE_NAMES,
  REFERENCE_ORDER,
  WARNING_SEVERITY_LABELS,
  WARNING_SEVERITY_ORDER,
} from "./constants";
import {
  checkExtremeDose,
  evaluateActualAgainstRegimen,
  evaluateManualAgainstRegimen,
  formatExtremeDoseAboveText,
  formatExtremeDoseBelowText,
} from "./evaluation-engine";
import {
  formatAgeWeeks,
  formatIntervalHours,
  formatIntervalRange,
  formatNumber,
  formatRange,
  round3,
} from "./formatters";
import { calculateTotalGestationalAgeWeeks } from "./pma";
import { buildRecommendationsFromSafeInput } from "./recommendation-engine";
import {
  buildCompactSummaryRows,
  buildBatchInterpretations,
  computeBatchStatistics,
  type BatchRecord,
  type BatchStatistics,
  type CompactSummaryRow,
  type InterpretationSection,
} from "./statistics";
import type { Antibiotic, CalculatorResult, MeasureEvaluation, PatientInput } from "./types";

export const BATCH_SHEET_NAME = "Data Pasien";
export const BATCH_MAX_ROWS = 1_000;

export const BATCH_TEMPLATE_COLUMNS = [
  "kode_pasien",
  "antibiotik",
  "usia_gestasi_lahir_minggu",
  "usia_pascalahir_hari",
  "berat_badan_kg",
  "kreatinin_serum_mg_dl",
  "produksi_urin_ml_kg_jam",
  "hipotermia_terapeutik",
  "terapi_cox_inhibitor",
  "sepsis_berat",
  "dosis_manual_min_mg",
  "dosis_manual_max_mg",
  "frekuensi_manual_min_jam",
  "frekuensi_manual_max_jam",
  "dosis_aktual_mg",
  "frekuensi_aktual_jam",
  "usia_gestasi_lahir_hari",
] as const;

export type BatchTemplateColumn = (typeof BATCH_TEMPLATE_COLUMNS)[number];

export const BATCH_TEMPLATE_EXAMPLES: ReadonlyArray<ReadonlyArray<string | number>> = [
  ["CONTOH-hapus baris ini", "Gentamisin", 32, 3, 1.5, "", "", "Tidak", "Tidak", "Tidak", 7.5, 11.25, 24, 48, 10, 24, 4],
  ["CONTOH-hapus baris ini", "Vankomisin", 30, 5, 1.2, 0.4, 2.0, "Tidak", "Tidak", "Ya", 15, 18, 12, 12, 18, 12, ""],
];

export const BATCH_TEMPLATE_INSTRUCTIONS: ReadonlyArray<readonly [BatchTemplateColumn, string]> = [
  ["kode_pasien", "WAJIB. Kode pasien unik tanpa nama, nomor rekam medis, atau tanggal lahir (mis. Pasien 1). Baris yang kode pasiennya diawali kata 'CONTOH' diabaikan otomatis."],
  ["antibiotik", "WAJIB. Gentamisin, Amikasin, atau Vankomisin. Huruf besar/kecil tidak berpengaruh, tetapi ejaan harus persis (mis. 'Gentamycin' tidak dikenali dan barisnya dilewati)."],
  ["usia_gestasi_lahir_minggu", "WAJIB. Usia gestasi saat lahir dalam minggu LENGKAP (bilangan bulat). Contoh 32 minggu 4 hari: isi 32 di kolom ini dan 4 di kolom usia_gestasi_lahir_hari. Rentang 22-43 minggu."],
  ["usia_pascalahir_hari", "WAJIB. Usia pascalahir dalam hari (bilangan bulat 0-28; hari lahir = 0). Baris di atas 28 hari dilewati."],
  ["berat_badan_kg", "WAJIB. Berat badan saat pemberian dalam KILOGRAM (0,3-10 kg; mis. 1,72 untuk 1720 gram)."],
  ["kreatinin_serum_mg_dl", "OPSIONAL. Kreatinin serum dalam mg/dL (nilai dalam µmol/L dibagi 88,4). Bila kosong, gangguan ginjal tidak dapat dinilai dan hal ini ditandai pada hasil."],
  ["produksi_urin_ml_kg_jam", "OPSIONAL. Produksi urin dalam mL/kg/jam. Dipakai untuk kriteria gangguan ginjal UNC: <0,5 mL/kg/jam, atau <1 mL/kg/jam bersama kreatinin serum ≥0,5 mg/dL."],
  ["hipotermia_terapeutik", "OPSIONAL. Ya atau Tidak (kosong = Tidak). Mengubah interval ANMF gentamisin dan amikasin, dan menambah catatan pemantauan kadar vankomisin. Rujukan lain tidak mengatur hipotermia."],
  ["terapi_cox_inhibitor", "OPSIONAL. Ya atau Tidak (kosong = Tidak): sedang mendapat indometasin atau ibuprofen. Memperpanjang interval ANMF gentamisin dan amikasin 12 jam. Rujukan lain tidak mengatur hal ini."],
  ["sepsis_berat", "OPSIONAL, khusus vankomisin. Ya atau Tidak (kosong = Tidak): dugaan sepsis berat (termasuk MRSA), infeksi tulang, meningitis, atau endokarditis. Hanya menambah catatan dosis muatan ANMF; tidak mengubah angka."],
  ["dosis_manual_min_mg", "OPSIONAL (hitung manual). Dosis per pemberian, batas bawah (mg). Keempat kolom hitung manual diisi semua atau dikosongkan semua. Hasil hitung manual dibandingkan dengan keempat rujukan."],
  ["dosis_manual_max_mg", "OPSIONAL (hitung manual). Dosis per pemberian, batas atas (mg). Bila hasil hitungan satu nilai, isi sama dengan batas bawah."],
  ["frekuensi_manual_min_jam", "OPSIONAL (hitung manual). Frekuensi paling sering, ditulis sebagai interval terpendek dalam jam (setiap ... jam, mis. 24)."],
  ["frekuensi_manual_max_jam", "OPSIONAL (hitung manual). Frekuensi paling jarang, ditulis sebagai interval terpanjang dalam jam (mis. 48). Bila satu nilai, isi sama dengan kolom sebelumnya."],
  ["dosis_aktual_mg", "Untuk evaluasi. Dosis per pemberian yang benar-benar diberikan (mg). Diisi bersama frekuensi_aktual_jam; bila keduanya kosong, baris hanya menghasilkan rekomendasi."],
  ["frekuensi_aktual_jam", "Untuk evaluasi. Frekuensi yang benar-benar diberikan: setiap ... jam (bilangan bulat 1-96, mis. 24)."],
  ["usia_gestasi_lahir_hari", "OPSIONAL. Tambahan hari usia gestasi saat lahir (bilangan bulat 0-6; kosong = 0)."],
];

export const BATCH_BASIC_HEADERS = [
  "Kode Pasien",
  "Antibiotik",
  "Usia Gestasi saat Lahir",
  "Usia Pascalahir (hari)",
  "Usia Pascamenstruasi (PMA)",
  "Berat Badan (kg)",
  "Fungsi Ginjal",
  "Dosis Aktual (mg)",
  "Dosis Aktual (mg/kg per pemberian)",
  "Frekuensi Aktual",
  "Dosis Harian Aktual (mg/kg/hari)",
  "Dosis Hitung Manual (mg)",
  "Frekuensi Hitung Manual",
] as const;

export const BATCH_RECOMMENDATION_HEADERS: readonly string[] = REFERENCE_ORDER.flatMap((code) => {
  const name = REFERENCE_NAMES[code];
  return [`Dosis ${name} (mg)`, `Frekuensi ${name}`, `Dosis Harian ${name} (mg/kg/hari)`];
});

export const BATCH_CATEGORY_HEADERS: readonly string[] = [
  ...REFERENCE_ORDER.flatMap((code) => {
    const name = REFERENCE_NAMES[code];
    return [
      `Dosis Aktual terhadap ${name}`,
      `Frekuensi Aktual terhadap ${name}`,
      `Dosis Harian Aktual terhadap ${name}`,
    ];
  }),
  ...REFERENCE_ORDER.flatMap((code) => {
    const name = REFERENCE_NAMES[code];
    return [`Dosis Manual terhadap ${name}`, `Frekuensi Manual terhadap ${name}`];
  }),
];

export const BATCH_RESULT_HEADERS: readonly string[] = [
  ...BATCH_BASIC_HEADERS,
  ...BATCH_RECOMMENDATION_HEADERS,
  ...BATCH_CATEGORY_HEADERS,
];

export const BATCH_GLOSSARY_TERMS: ReadonlyArray<readonly [string, string]> = [
  ["Sesuai", "Di dalam rentang yang tertulis di rujukan (tanpa toleransi). Rujukan bernilai tunggal dinilai terhadap nilai itu."],
  ["Di atas rentang / Di bawah rentang", "Dosis per pemberian atau dosis harian di atas batas atas / di bawah batas bawah rujukan; selisih ditulis dalam mg (atau mg/kg/hari) dan % terhadap batas yang dilewati."],
  ["Lebih sering / Lebih jarang", "Frekuensi lebih sering (interval lebih pendek) / lebih jarang (interval lebih panjang) dari rujukan; selisih dalam dosis/hari (24 ÷ interval) dan %, beserta selisih interval dalam jam."],
  ["Tidak dapat dinilai", "Rujukan tidak mengatur keadaan ini, atau kriteria gangguan ginjal UNC terpenuhi (semua rujukan meminta penyesuaian dari kadar obat)."],
  ["Dosis harian", "Dosis per pemberian × 24 ÷ interval (mg/kg/hari). Untuk rujukan yang menulis dosis per hari, dosis per pemberian diturunkan sebaliknya."],
  ["Frekuensi", "Ditulis 'tiap X jam' (interval antardosis)."],
  ["Penyimpangan", "Selisih dari batas rentang rujukan terdekat (0 bila di dalam rentang); positif = di atas batas atas, negatif = di bawah batas bawah."],
  ["n, p, W", "n = jumlah pasien; p = nilai p uji dua sisi (bermakna bila p<0,05); W = statistik uji normalitas Shapiro-Wilk."],
  [MARKER_PPK_SYOK, MARKER_NOTES[MARKER_PPK_SYOK]],
  [MARKER_NOT_NEONATE, MARKER_NOTES[MARKER_NOT_NEONATE]],
];

export type BatchWarningItem = {
  sourceRow: number;
  patientCode: string;
  severity: "PERINGATAN" | "PERHATIAN" | "INFORMASI";
  message: string;
};

export type BatchProcessingResult = {
  records: BatchRecord[];
  skippedWarnings: string[];
  allWarnings: BatchWarningItem[];
  statistics: BatchStatistics;
  compactSummary: CompactSummaryRow[];
  interpretations: InterpretationSection[];
  totalDataRowsRead: number;
  ignoredExampleRows: number;
  processedCount: number;
  skippedCount: number;
  resultsByCode: Record<string, CalculatorResult>;
};

function textValue(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

function parseOptionalNumber(value: unknown): { ok: true; value: number | null } | { ok: false } {
  if (value === null || value === undefined) return { ok: true, value: null };
  if (typeof value === "number") {
    return Number.isFinite(value) ? { ok: true, value } : { ok: true, value: null };
  }
  const s = String(value).trim().replace(",", ".");
  if (s === "" || s.toLowerCase() === "nan" || s.toLowerCase() === "none") {
    return { ok: true, value: null };
  }
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(s)) return { ok: false };
  const n = Number(s);
  return Number.isFinite(n) ? { ok: true, value: n } : { ok: false };
}

function isTrueFlag(value: unknown): boolean {
  const s = textValue(value).toLowerCase();
  return s === "ya" || s === "yes" || s === "y" || s === "true" || s === "1" || s === "benar";
}

function isValidIntervalHours(value: number | null): value is number {
  return value !== null && Math.abs(value - Math.round(value)) <= 1e-9 && value >= 1 && value <= 96;
}

function getColumnValue(
  row: readonly unknown[],
  headerMap: ReadonlyMap<string, number>,
  col: string,
): unknown {
  const idx = headerMap.get(col);
  return idx === undefined ? undefined : row[idx];
}

function normalizeSentenceText(text: string): string {
  return text.replace(/\n/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * Processes an uploaded Excel/CSV table matching v22 reference `proses_dataframe` identically.
 */
export function processBatchTable(table: readonly (readonly unknown[])[]): BatchProcessingResult {
  if (table.length === 0) {
    throw new Error("Sheet 'Data Pasien' kosong.");
  }

  const headers = table[0].map((h) => textValue(h));
  const headerMap = new Map<string, number>();
  headers.forEach((h, i) => {
    if (h && !headerMap.has(h)) headerMap.set(h, i);
  });

  const requiredCols: BatchTemplateColumn[] = [
    "kode_pasien",
    "antibiotik",
    "usia_gestasi_lahir_minggu",
    "usia_pascalahir_hari",
    "berat_badan_kg",
  ];
  for (const col of requiredCols) {
    if (!headerMap.has(col)) {
      throw new Error(`Kolom wajib '${col}' tidak ditemukan.`);
    }
  }

  const dataRows = table.slice(1);
  const nonEmptyCount = dataRows.filter((row) => row.some((v) => textValue(v) !== "")).length;
  if (nonEmptyCount > BATCH_MAX_ROWS) {
    throw new Error(`Maksimal ${BATCH_MAX_ROWS} baris data per file.`);
  }

  const records: BatchRecord[] = [];
  const skippedWarnings: string[] = [];
  const resultsByCode: Record<string, CalculatorResult> = {};
  let ignoredExampleRows = 0;

  dataRows.forEach((row, index) => {
    const sourceRow = index + 2;
    const code = textValue(getColumnValue(row, headerMap, "kode_pasien"));
    if (code === "" || code.toLowerCase().startsWith("contoh") || code.toLowerCase() === "nan") {
      if (code.toLowerCase().startsWith("contoh")) ignoredExampleRows += 1;
      return;
    }

    const skip = (reason: string) => {
      skippedWarnings.push(`Baris ${sourceRow} (${code}): ${reason} - dilewati.`);
    };

    const rawAb = textValue(getColumnValue(row, headerMap, "antibiotik"));
    const abCap = rawAb ? rawAb[0].toUpperCase() + rawAb.slice(1).toLowerCase() : "";
    const abMap: Record<string, Antibiotic> = {
      Gentamisin: "gentamisin",
      Amikasin: "amikasin",
      Vankomisin: "vankomisin",
    };
    const antibiotic = abMap[abCap];
    if (!antibiotic) {
      skip(`antibiotik '${rawAb}' tidak dikenali (pilihan: Gentamisin, Amikasin, Vankomisin)`);
      return;
    }

    const gaParsed = parseOptionalNumber(getColumnValue(row, headerMap, "usia_gestasi_lahir_minggu"));
    const gaDayParsed = parseOptionalNumber(getColumnValue(row, headerMap, "usia_gestasi_lahir_hari"));
    const pnaParsed = parseOptionalNumber(getColumnValue(row, headerMap, "usia_pascalahir_hari"));
    const bbParsed = parseOptionalNumber(getColumnValue(row, headerMap, "berat_badan_kg"));

    const ga = gaParsed.ok ? gaParsed.value : null;
    const gaDay = gaDayParsed.ok ? gaDayParsed.value : null;
    const pnaRaw = pnaParsed.ok ? pnaParsed.value : null;
    const bb = bbParsed.ok ? bbParsed.value : null;

    if (ga === null || pnaRaw === null || bb === null || !gaParsed.ok || !pnaParsed.ok || !bbParsed.ok) {
      skip("usia gestasi, usia pascalahir, atau berat badan belum diisi");
      return;
    }
    if (!gaDayParsed.ok) {
      skip("usia gestasi harus diisi minggu lengkap (bilangan bulat) dan tambahan hari 0-6");
      return;
    }
    if (
      Math.abs(ga - Math.round(ga)) > 1e-9 ||
      (gaDay !== null && (gaDay < 0 || gaDay > 6 || Math.abs(gaDay - Math.round(gaDay)) > 1e-9))
    ) {
      skip("usia gestasi harus diisi minggu lengkap (bilangan bulat) dan tambahan hari 0-6");
      return;
    }
    const gaWeeksInt = Math.round(ga);
    const gaDaysInt = gaDay !== null ? Math.round(gaDay) : 0;
    const gaTotal = calculateTotalGestationalAgeWeeks(gaWeeksInt, gaDaysInt);

    if (Math.abs(pnaRaw - Math.round(pnaRaw)) > 1e-9) {
      skip("usia pascalahir harus bilangan bulat (hari)");
      return;
    }
    const pna = Math.round(pnaRaw);
    if (pna < 0 || pna > MAX_POSTNATAL_AGE_DAYS) {
      skip(`usia pascalahir ${pna} hari di luar cakupan kalkulator (0-28 hari)`);
      return;
    }
    if (gaTotal < 22 || gaTotal > 43) {
      skip(`usia gestasi ${formatAgeWeeks(gaTotal)} di luar rentang 22-43 minggu`);
      return;
    }
    if (bb < 0.3 || bb > 10) {
      const gramHint =
        bb >= 300
          ? "; tampaknya berat diisi dalam gram, isi dalam kilogram (mis. 1720 g = 1,72 kg)"
          : "";
      skip(`berat badan ${formatNumber(bb)} kg di luar rentang 0,3-10 kg${gramHint}`);
      return;
    }

    const scrParsed = parseOptionalNumber(getColumnValue(row, headerMap, "kreatinin_serum_mg_dl"));
    const uopParsed = parseOptionalNumber(getColumnValue(row, headerMap, "produksi_urin_ml_kg_jam"));
    const scr = scrParsed.ok ? scrParsed.value : null;
    const uop = uopParsed.ok ? uopParsed.value : null;

    if (scr !== null && (scr < 0 || scr > 10)) {
      const umolHint = scr > 10 ? "; tampaknya diisi dalam µmol/L, bagi dengan 88,4" : "";
      skip(`kreatinin serum ${formatNumber(scr)} mg/dL di luar rentang 0-10 mg/dL${umolHint}`);
      return;
    }
    if (uop !== null && (uop < 0 || uop > 10)) {
      skip(`produksi urin ${formatNumber(uop)} mL/kg/jam di luar rentang 0-10 mL/kg/jam`);
      return;
    }

    const hipo = isTrueFlag(getColumnValue(row, headerMap, "hipotermia_terapeutik"));
    const cox = isTrueFlag(getColumnValue(row, headerMap, "terapi_cox_inhibitor"));
    const sepsisBerat = isTrueFlag(getColumnValue(row, headerMap, "sepsis_berat"));

    const dmMinP = parseOptionalNumber(getColumnValue(row, headerMap, "dosis_manual_min_mg"));
    const dmMaxP = parseOptionalNumber(getColumnValue(row, headerMap, "dosis_manual_max_mg"));
    const fmMinP = parseOptionalNumber(getColumnValue(row, headerMap, "frekuensi_manual_min_jam"));
    const fmMaxP = parseOptionalNumber(getColumnValue(row, headerMap, "frekuensi_manual_max_jam"));
    const daP = parseOptionalNumber(getColumnValue(row, headerMap, "dosis_aktual_mg"));
    const faP = parseOptionalNumber(getColumnValue(row, headerMap, "frekuensi_aktual_jam"));

    const dmMin = dmMinP.ok ? dmMinP.value : null;
    const dmMax = dmMaxP.ok ? dmMaxP.value : null;
    const fManMin = fmMinP.ok ? fmMinP.value : null;
    const fManMax = fmMaxP.ok ? fmMaxP.value : null;
    const da = daP.ok ? daP.value : null;
    const fAkt = faP.ok ? faP.value : null;

    if ((da === null) !== (fAkt === null)) {
      skip("dosis aktual dan frekuensi aktual harus diisi bersama (atau dikosongkan bersama)");
      return;
    }
    if (da !== null && da <= 0) {
      skip("dosis aktual harus lebih dari 0 mg");
      return;
    }
    if (fAkt !== null && !isValidIntervalHours(fAkt)) {
      skip("frekuensi aktual harus bilangan bulat 1-96 jam (setiap ... jam)");
      return;
    }

    const manualVals = [dmMin, dmMax, fManMin, fManMax];
    if (manualVals.some((v) => v !== null) && manualVals.some((v) => v === null)) {
      skip(
        "hitung manual harus diisi lengkap (dosis batas bawah dan atas, frekuensi paling sering dan paling jarang) atau dikosongkan semua",
      );
      return;
    }
    if (dmMin !== null && dmMax !== null) {
      if (dmMin <= 0 || dmMax <= 0 || dmMin > dmMax) {
        skip("dosis hitung manual harus lebih dari 0 mg dan batas bawah tidak boleh lebih besar dari batas atas");
        return;
      }
      if (!isValidIntervalHours(fManMin) || !isValidIntervalHours(fManMax) || fManMin > fManMax) {
        skip(
          "frekuensi hitung manual harus bilangan bulat 1-96 jam, dan 'paling sering' tidak boleh lebih besar dari 'paling jarang'",
        );
        return;
      }
    }

    const patientInput: PatientInput = {
      patientLabel: code,
      antibiotic,
      gestationalAgeWeeks: gaWeeksInt,
      gestationalAgeDays: gaDaysInt,
      postnatalAgeDays: pna,
      currentWeightKg: bb,
      renalDataAvailable: scr !== null,
      serumCreatinineMgDl: scr ?? undefined,
      urineOutputMlKgHour: uop ?? undefined,
      therapeuticHypothermia: hipo,
      coxInhibitorTherapy: cox,
      severeSepsisOrHighRiskInfection: antibiotic === "vankomisin" ? sepsisBerat : false,
    };

    const result = buildRecommendationsFromSafeInput(patientInput, {
      allowUncheckedUopWithoutScr: true,
    });
    resultsByCode[code] = result;

    const fAktInt = fAkt !== null ? Math.round(fAkt) : null;
    const imMin = fManMin !== null ? Math.round(fManMin) : null;
    const imMax = fManMax !== null ? Math.round(fManMax) : null;
    const hasActual = da !== null && fAktInt !== null;
    const hasManual = dmMin !== null && dmMax !== null && imMin !== null && imMax !== null;
    const noRenalCriteriaMet = result.renalCriteriaMet.length === 0;

    const rowWarnings: Array<{ label: string; text: string }> = result.recommendationWarnings.map(
      (w) => ({
        label: WARNING_SEVERITY_LABELS[w.severity],
        text: normalizeSentenceText(`${w.title}. ${w.message}`),
      }),
    );

    const extremeCheck = hasActual ? checkExtremeDose(result, da) : null;
    if (extremeCheck === "atas" && da !== null) {
      rowWarnings.unshift({
        label: "PERINGATAN",
        text: normalizeSentenceText(formatExtremeDoseAboveText(result, da)),
      });
    } else if (extremeCheck === "bawah" && da !== null) {
      rowWarnings.push({
        label: "PERHATIAN",
        text: normalizeSentenceText(formatExtremeDoseBelowText(result, da)),
      });
    }

    const cells: Record<string, string | number> = {
      "Kode Pasien": code,
      Antibiotik: ANTIBIOTIC_LABELS[antibiotic],
      "Usia Gestasi saat Lahir": formatAgeWeeks(gaTotal),
      "Usia Pascalahir (hari)": pna,
      "Usia Pascamenstruasi (PMA)": formatAgeWeeks(result.pmaWeeks),
      "Berat Badan (kg)": bb,
      "Fungsi Ginjal": result.renalStatusText,
      "Dosis Aktual (mg)": hasActual ? `${formatNumber(da)} mg` : "-",
      "Dosis Aktual (mg/kg per pemberian)": hasActual ? `${formatNumber(round3(da / bb))} mg/kg` : "-",
      "Frekuensi Aktual": hasActual ? formatIntervalHours(fAktInt) : "-",
      "Dosis Harian Aktual (mg/kg/hari)": hasActual
        ? `${formatNumber(round3(((da / bb) * 24) / fAktInt))} mg/kg/hari`
        : "-",
      "Dosis Hitung Manual (mg)": hasManual ? formatRange(dmMin, dmMax, "mg") : "-",
      "Frekuensi Hitung Manual": hasManual ? formatIntervalRange(imMin, imMax) : "-",
    };

    const categories: BatchRecord["categories"] = {};
    const deviations: BatchRecord["deviations"] = {};

    for (const refCode of REFERENCE_ORDER) {
      const reg = result.references[refCode];
      const L = reg.name;
      const markerSuffix = reg.marker ? ` ${reg.marker}` : "";

      cells[`Dosis ${L} (mg)`] = reg.available
        ? formatRange(reg.doseMinMg, reg.doseMaxMg, "mg") + markerSuffix
        : "-";
      cells[`Frekuensi ${L}`] = reg.available
        ? formatIntervalRange(reg.intervalMinHours, reg.intervalMaxHours)
        : "-";
      cells[`Dosis Harian ${L} (mg/kg/hari)`] = reg.available
        ? formatRange(reg.dailyMinMgPerKg, reg.dailyMaxMgPerKg, "mg/kg/hari")
        : "-";

      const actualEval = hasActual
        ? evaluateActualAgainstRegimen(reg, bb, noRenalCriteriaMet, da, fAktInt)
        : null;
      const manualEval = hasManual
        ? evaluateManualAgainstRegimen(reg, bb, dmMin, dmMax, imMin, imMax)
        : null;

      const assignMeasure = (
        metricKey: string,
        headerTitle: string,
        measure: MeasureEvaluation | null,
      ) => {
        cells[`${headerTitle} terhadap ${L}`] = measure ? measure.formattedText : "-";
        categories[`${metricKey}_${refCode}`] = measure?.category ?? "";
        deviations[`${metricKey}_${refCode}`] = measure?.deviation ?? null;
      };

      assignMeasure("dosis", "Dosis Aktual", actualEval?.dose ?? null);
      assignMeasure("frekuensi", "Frekuensi Aktual", actualEval?.frequency ?? null);
      assignMeasure("harian", "Dosis Harian Aktual", actualEval?.daily ?? null);
      assignMeasure("mdosis", "Dosis Manual", manualEval?.dose ?? null);
      assignMeasure("mfrekuensi", "Frekuensi Manual", manualEval?.frequency ?? null);
    }

    records.push({
      sourceRow,
      patientCode: code,
      antibioticLabel: ANTIBIOTIC_LABELS[antibiotic],
      totalGaWeeks: gaTotal,
      warnings: rowWarnings,
      noRenalCriteriaMet,
      extremeCheck,
      cells,
      categories,
      deviations,
    });
  });

  const allWarnings: BatchWarningItem[] = [];
  for (const rec of records) {
    for (const w of rec.warnings) {
      allWarnings.push({
        sourceRow: rec.sourceRow,
        patientCode: rec.patientCode,
        severity: w.label as BatchWarningItem["severity"],
        message: w.text,
      });
    }
  }
  for (const w of skippedWarnings) {
    const match = /^Baris (\d+) \((.*?)\): (.*)$/.exec(w);
    if (match) {
      allWarnings.push({
        sourceRow: Number(match[1]),
        patientCode: match[2],
        severity: "PERINGATAN",
        message: `Baris dilewati: ${match[3].replace(/ - dilewati\.$/, ".")}`,
      });
    } else {
      allWarnings.push({
        sourceRow: Number.MAX_SAFE_INTEGER,
        patientCode: "",
        severity: "PERINGATAN",
        message: w,
      });
    }
  }
  const severityOrder: Record<string, number> = {
    PERINGATAN: WARNING_SEVERITY_ORDER.bahaya,
    PERHATIAN: WARNING_SEVERITY_ORDER.perhatian,
    INFORMASI: WARNING_SEVERITY_ORDER.info,
  };
  allWarnings.sort((a, b) => {
    if (a.sourceRow !== b.sourceRow) return a.sourceRow - b.sourceRow;
    return (severityOrder[a.severity] ?? 9) - (severityOrder[b.severity] ?? 9);
  });

  const statistics = computeBatchStatistics(records);
  const compactSummary = buildCompactSummaryRows(records);
  const interpretations = buildBatchInterpretations(records, statistics);

  return {
    records,
    skippedWarnings,
    allWarnings,
    statistics,
    compactSummary,
    interpretations,
    totalDataRowsRead: records.length + skippedWarnings.length,
    ignoredExampleRows,
    processedCount: records.length,
    skippedCount: skippedWarnings.length,
    resultsByCode,
  };
}
