import {
  BATCH_GLOSSARY_TERMS,
  BATCH_MAX_ROWS,
  BATCH_RESULT_HEADERS,
  BATCH_SHEET_NAME,
  BATCH_TEMPLATE_COLUMNS,
  BATCH_TEMPLATE_EXAMPLES,
  BATCH_TEMPLATE_INSTRUCTIONS,
  type BatchProcessingResult,
} from "./batch-engine";
import {
  BRAND_LOGO_PNG_BASE64,
  BRAND_LOGO_PNG_HEIGHT,
  BRAND_LOGO_PNG_WIDTH,
  BRAND_NAME,
  BRAND_TAGLINE,
} from "./brand-assets";
import {
  CALCULATOR_RULE_VERSION,
  MARKER_NOTES,
  MARKER_NOT_NEONATE,
  MARKER_PPK_SYOK,
  REFERENCE_NAMES,
} from "./constants";
import { abbreviationRegex } from "./formatters";
import {
  buildLongSummaryRows,
  formatDeviationConclusion,
  formatMcNemarConclusion,
  type DeviationTestResult,
  type McNemarTestResult,
} from "./statistics";
import { ABBREVIATIONS } from "./constants";

const HEADER_FILL = "FF1F4E78";
const THIN_BORDER = {
  top: { style: "thin" as const, color: { argb: "FFCCCCCC" } },
  left: { style: "thin" as const, color: { argb: "FFCCCCCC" } },
  bottom: { style: "thin" as const, color: { argb: "FFCCCCCC" } },
  right: { style: "thin" as const, color: { argb: "FFCCCCCC" } },
};
const HEADER_BORDER = {
  top: { style: "thin" as const, color: { argb: "FFAAAAAA" } },
  left: { style: "thin" as const, color: { argb: "FFAAAAAA" } },
  bottom: { style: "thin" as const, color: { argb: "FFAAAAAA" } },
  right: { style: "thin" as const, color: { argb: "FFAAAAAA" } },
};

const CATEGORY_FILL_ARGB: ReadonlyArray<readonly [string, string]> = [
  ["Sesuai", "FFC6EFCE"],
  ["Di atas rentang", "FFFFC7CE"],
  ["Lebih sering", "FFFFC7CE"],
  ["Di bawah rentang", "FFFFEB9C"],
  ["Lebih jarang", "FFFFEB9C"],
  ["Tidak dapat dinilai", "FFE7E6E6"],
];

function categoryFillArgb(text: unknown): string | null {
  const s = String(text ?? "");
  for (const [prefix, argb] of CATEGORY_FILL_ARGB) {
    if (s.startsWith(prefix)) return argb;
  }
  return null;
}

function cellPrimitive(value: unknown): unknown {
  if (value === null || value === undefined || typeof value !== "object") return value;
  if (value instanceof Date) return value.toISOString();
  if ("result" in value) return cellPrimitive((value as { result?: unknown }).result);
  if ("richText" in value) {
    return (value as { richText: { text: string }[] }).richText.map((part) => part.text).join("");
  }
  if ("text" in value) return String((value as { text: unknown }).text);
  return String(value);
}

function columnLetter(colIndex1: number): string {
  let n = colIndex1;
  let s = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function styleHeaderRow(row: import("exceljs").Row, colCount: number): void {
  row.height = 30;
  for (let c = 1; c <= colCount; c += 1) {
    const cell = row.getCell(c);
    cell.font = { name: "Arial", bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEADER_FILL } };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    cell.border = HEADER_BORDER;
  }
}

function writeStyledRow(
  ws: import("exceljs").Worksheet,
  rowIndex: number,
  values: readonly (string | number | null | undefined)[],
  numFormats?: Record<number, string>,
): void {
  const row = ws.getRow(rowIndex);
  values.forEach((v, idx) => {
    const col = idx + 1;
    const cell = row.getCell(col);
    cell.value = v ?? "";
    cell.font = { name: "Arial", size: 9 };
    cell.border = THIN_BORDER;
    cell.alignment = { vertical: "top", wrapText: true };
    if (numFormats?.[col] && typeof v === "number") {
      cell.numFmt = numFormats[col];
    }
  });
}

function formatPValueCell(p: number | null | undefined): string | number {
  if (p === null || p === undefined) return "";
  return p < 0.0001 ? "<0,0001" : Number(p.toFixed(4));
}

function roundTo(val: number | null | undefined, digits: number): number | string {
  if (val === null || val === undefined || !Number.isFinite(val)) return "";
  const factor = 10 ** digits;
  return Math.round(val * factor) / factor;
}

function workbookBytes(buffer: import("exceljs").Buffer): ArrayBuffer {
  const source = new Uint8Array(buffer as ArrayBuffer);
  const copy = new Uint8Array(source.byteLength);
  copy.set(source);
  return copy.buffer;
}

function downloadBytes(bytes: ArrayBuffer, filename: string): void {
  const blob = new Blob([bytes], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

function timestampSlug(): string {
  const date = new Date();
  const two = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}${two(date.getMonth() + 1)}${two(date.getDate())}_${two(date.getHours())}${two(date.getMinutes())}${two(date.getSeconds())}`;
}

function addLogoImage(
  workbook: import("exceljs").Workbook,
  worksheet: import("exceljs").Worksheet,
  position: { col: number; row: number; widthPx: number },
): void {
  const imageId = workbook.addImage({
    base64: BRAND_LOGO_PNG_BASE64,
    extension: "png",
  });
  const heightPx = Math.round(
    (position.widthPx * BRAND_LOGO_PNG_HEIGHT) / BRAND_LOGO_PNG_WIDTH,
  );
  worksheet.addImage(imageId, {
    tl: { col: position.col, row: position.row },
    ext: { width: position.widthPx, height: heightPx },
    editAs: "oneCell",
  });
}

function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        current += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(current);
      current = "";
    } else if (ch === "\n") {
      row.push(current);
      rows.push(row);
      row = [];
      current = "";
    } else if (ch !== "\r") {
      current += ch;
    }
  }
  if (current !== "" || row.length > 0) {
    row.push(current);
    rows.push(row);
  }
  return rows;
}

export async function readBatchWorkbook(file: File): Promise<readonly (readonly unknown[])[]> {
  if (file.name.toLowerCase().endsWith(".csv")) {
    const text = await file.text();
    return parseCsvRows(text);
  }
  const ExcelJS = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  const data = new Uint8Array(await file.arrayBuffer());
  await workbook.xlsx.load(data as unknown as import("exceljs").Buffer);
  const worksheet =
    workbook.worksheets.find(
      (sheet) => sheet.name.trim().toLowerCase() === BATCH_SHEET_NAME.toLowerCase(),
    ) ?? workbook.worksheets[0];
  if (!worksheet) throw new Error(`Sheet '${BATCH_SHEET_NAME}' tidak ditemukan.`);

  const columnCount = Math.max(worksheet.columnCount, BATCH_TEMPLATE_COLUMNS.length);
  const rows = Array.from({ length: worksheet.rowCount }, (_, rowIndex) =>
    Array.from({ length: columnCount }, (_, columnIndex) =>
      cellPrimitive(worksheet.getCell(rowIndex + 1, columnIndex + 1).value),
    ),
  );
  while (rows.length > 1 && rows[rows.length - 1].every((v) => v === null || v === undefined || String(v).trim() === "")) {
    rows.pop();
  }
  return rows;
}

export async function buildBatchTemplateWorkbook(): Promise<ArrayBuffer> {
  const ExcelJS = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  workbook.creator = BRAND_NAME;
  workbook.created = new Date();

  // --- Sheet 1: Petunjuk (includes PustakaObat.id logo + name) ---
  const ws0 = workbook.addWorksheet("Petunjuk", {
    pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  ws0.getRow(1).height = 46;
  addLogoImage(workbook, ws0, { col: 0, row: 0.1, widthPx: 180 });
  ws0.getCell("B1").value = `${BRAND_NAME} — ${BRAND_TAGLINE} | Versi aturan ${CALCULATOR_RULE_VERSION}`;
  ws0.getCell("B1").font = { name: "Arial", bold: true, size: 11, color: { argb: "FF1F4E78" } };
  ws0.getCell("B1").alignment = { vertical: "middle", horizontal: "right" };

  ws0.getCell("A2").value = "TEMPLATE DATA EVALUASI DOSIS ANTIBIOTIK NEONATUS (BATCH)";
  ws0.getCell("A2").font = { name: "Arial", bold: true, size: 13 };
  ws0.mergeCells("A4:D6");
  ws0.getCell("A4").value =
    "Isi data pada sheet 'Data Pasien'. Satu baris = satu pasien. Dua baris CONTOH boleh dihapus atau dibiarkan " +
    "(diabaikan otomatis). Kolom OPSIONAL boleh dikosongkan. Angka desimal boleh memakai koma atau titik. " +
    "Baris dengan isian di luar rentang tidak diproses dan alasannya dicantumkan pada sheet Peringatan di berkas hasil.";
  ws0.getCell("A4").font = { name: "Arial", size: 10 };
  ws0.getCell("A4").alignment = { wrapText: true, vertical: "top" };

  ws0.getCell("A8").value = "Kolom";
  ws0.getCell("B8").value = "Keterangan";
  styleHeaderRow(ws0.getRow(8), 2);
  let rowIdx = 9;
  for (const [colName, desc] of BATCH_TEMPLATE_INSTRUCTIONS) {
    const r = ws0.getRow(rowIdx);
    r.getCell(1).value = colName;
    r.getCell(1).font = { name: "Arial", bold: true, size: 9 };
    r.getCell(1).border = THIN_BORDER;
    r.getCell(2).value = desc;
    r.getCell(2).font = { name: "Arial", size: 9 };
    r.getCell(2).alignment = { wrapText: true, vertical: "top" };
    r.getCell(2).border = THIN_BORDER;
    rowIdx += 1;
  }
  ws0.getColumn(1).width = 30;
  ws0.getColumn(2).width = 95;

  // --- Sheet 2: Data Pasien (clean A1 header, zero logo rows above A1) ---
  const ws = workbook.addWorksheet(BATCH_SHEET_NAME, {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  ws.addRow([...BATCH_TEMPLATE_COLUMNS]);
  styleHeaderRow(ws.getRow(1), BATCH_TEMPLATE_COLUMNS.length);
  ws.autoFilter = {
    from: "A1",
    to: `${columnLetter(BATCH_TEMPLATE_COLUMNS.length)}1`,
  };
  BATCH_TEMPLATE_EXAMPLES.forEach((example, idx) => {
    const r = ws.getRow(idx + 2);
    example.forEach((val, cIdx) => {
      const cell = r.getCell(cIdx + 1);
      cell.value = val;
      cell.font = { name: "Arial", italic: true, size: 9, color: { argb: "FF888888" } };
    });
  });

  // Apply Excel data validation over ranges without inflating empty row count
  const dvWs = ws as unknown as {
    dataValidations?: { add: (range: string, rule: unknown) => void };
  };
  if (dvWs.dataValidations?.add) {
    dvWs.dataValidations.add(`B2:B${BATCH_MAX_ROWS + 1}`, {
      type: "list",
      allowBlank: false,
      formulae: ['"Gentamisin,Amikasin,Vankomisin"'],
    });
    for (const colLetter of ["H", "I", "J"]) {
      dvWs.dataValidations.add(`${colLetter}2:${colLetter}${BATCH_MAX_ROWS + 1}`, {
        type: "list",
        allowBlank: true,
        formulae: ['"Ya,Tidak"'],
      });
    }
  }
  BATCH_TEMPLATE_COLUMNS.forEach((colName, idx) => {
    ws.getColumn(idx + 1).width = Math.max(14, Math.min(26, colName.length + 2));
  });

  const buffer = await workbook.xlsx.writeBuffer();
  return workbookBytes(buffer);
}

export async function downloadBatchTemplate(): Promise<void> {
  downloadBytes(await buildBatchTemplateWorkbook(), "template_evaluasi_dosis_neonatus.xlsx");
}

/**
 * Builds the 6-sheet v22 Excel result workbook with PustakaObat.id logo and name embedded.
 */
export async function buildBatchResultWorkbook(result: BatchProcessingResult): Promise<ArrayBuffer> {
  const ExcelJS = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  workbook.creator = BRAND_NAME;
  workbook.created = new Date();

  const categoryHeaderSet = new Set(BATCH_RESULT_HEADERS.slice(25));

  // ---- Sheet 1: Hasil per Pasien (45 columns starting strictly at A1) ----
  const ws1 = workbook.addWorksheet("Hasil per Pasien", {
    views: [{ state: "frozen", xSplit: 2, ySplit: 1 }],
  });
  ws1.getRow(1).values = [...BATCH_RESULT_HEADERS];
  styleHeaderRow(ws1.getRow(1), BATCH_RESULT_HEADERS.length);

  result.records.forEach((rec, idx) => {
    const r = idx + 2;
    const values = BATCH_RESULT_HEADERS.map((h) => rec.cells[h] ?? "");
    writeStyledRow(ws1, r, values);
    BATCH_RESULT_HEADERS.forEach((header, cIdx) => {
      if (categoryHeaderSet.has(header)) {
        const fill = categoryFillArgb(rec.cells[header]);
        if (fill) {
          ws1.getCell(r, cIdx + 1).fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: fill },
          };
        }
      }
    });
  });

  if (result.records.length > 0) {
    ws1.autoFilter = {
      from: "A1",
      to: `${columnLetter(BATCH_RESULT_HEADERS.length)}${result.records.length + 1}`,
    };
  }
  BATCH_RESULT_HEADERS.forEach((name, idx) => {
    ws1.getColumn(idx + 1).width = categoryHeaderSet.has(name)
      ? 28
      : Math.max(13, Math.min(22, Math.floor(name.length / 2) + 6));
  });

  let noteRow = result.records.length + 3;
  const notes1 = [
    "Catatan:",
    `${MARKER_PPK_SYOK} ${MARKER_NOTES[MARKER_PPK_SYOK]}`,
    `${MARKER_NOT_NEONATE} ${MARKER_NOTES[MARKER_NOT_NEONATE]}`,
    "Setiap rujukan dinilai sendiri-sendiri. Ketidaksesuaian dengan rujukan tidak selalu berarti kesalahan peresepan.",
  ];
  for (const text of notes1) {
    const cell = ws1.getCell(noteRow, 1);
    cell.value = text;
    cell.font = {
      name: "Arial",
      size: 9,
      italic: text !== "Catatan:",
      bold: text === "Catatan:",
      color: { argb: "FF444444" },
    };
    noteRow += 1;
  }
  // Branding placed in column B+ after notes so column A has zero non-patient identifiers
  const brandRow1 = noteRow + 1;
  ws1.getRow(brandRow1).height = 42;
  addLogoImage(workbook, ws1, { col: 1, row: brandRow1 - 1, widthPx: 165 });
  ws1.getCell(brandRow1, 3).value = `${BRAND_NAME} — ${BRAND_TAGLINE} | Versi aturan ${CALCULATOR_RULE_VERSION}`;
  ws1.getCell(brandRow1, 3).font = {
    name: "Arial",
    size: 9,
    bold: true,
    color: { argb: "FF1F4E78" },
  };
  ws1.getCell(brandRow1, 3).alignment = { vertical: "middle" };

  // ---- Sheet 2: Ringkasan Kesesuaian ----
  const ws2 = workbook.addWorksheet("Ringkasan Kesesuaian", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  const headers2 = ["Kelompok", "Metrik", "Rujukan", "Kategori", "Jumlah", "Penyebut (n)", "Persentase"];
  ws2.getRow(1).values = headers2;
  styleHeaderRow(ws2.getRow(1), headers2.length);
  const rows2 = buildLongSummaryRows(result.records);
  rows2.forEach((rowVals, idx) => {
    writeStyledRow(ws2, idx + 2, rowVals, { 7: "0.0%" });
  });
  const noteRow2 = rows2.length + 3;
  ws2.getCell(noteRow2, 1).value = "Catatan:";
  ws2.getCell(noteRow2, 1).font = { name: "Arial", size: 9, bold: true, color: { argb: "FF444444" } };
  ws2.getCell(noteRow2 + 1, 1).value =
    "Penyebut = pasien yang dapat dinilai terhadap rujukan itu; untuk baris Tidak dapat dinilai, penyebut = semua pasien dengan data.";
  ws2.getCell(noteRow2 + 1, 1).font = { name: "Arial", size: 9, italic: true, color: { argb: "FF444444" } };
  [14, 22, 24, 18, 9, 13, 12].forEach((w, idx) => {
    ws2.getColumn(idx + 1).width = w;
  });

  // ---- Sheet 3: Analisis Statistik ----
  const ws3 = workbook.addWorksheet("Analisis Statistik", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  const hdr3 = [
    "Kelompok",
    "Metrik",
    "Rujukan",
    "n",
    "Di atas rentang (n)",
    "Di bawah rentang (n)",
    "Shapiro-Wilk W",
    "Shapiro-Wilk p",
    "Uji",
    "Statistik",
    "Nilai p (dua sisi)",
    "Median penyimpangan (pasien di luar rentang)",
    "Satuan",
    "Kesimpulan",
  ];
  ws3.getRow(1).values = hdr3;
  styleHeaderRow(ws3.getRow(1), hdr3.length);
  let r3 = 2;
  const formatDevRow = (u: DeviationTestResult): Array<string | number> => {
    let med: string | number = "";
    if (u.nOutside !== 0) {
      const rounded = roundTo(u.medianDiff, 3);
      med = typeof rounded === "number" && Math.abs(rounded) < 0.0005 ? 0.0 : rounded;
    }
    return [
      u.antibiotic,
      u.label,
      REFERENCE_NAMES[u.reference],
      u.n,
      u.nAbove,
      u.nBelow,
      u.normalityW !== null && u.normalityW !== undefined ? roundTo(u.normalityW, 4) : "",
      u.normalityW !== null && u.normalityW !== undefined ? formatPValueCell(u.normalityP) : "",
      u.enough ? (u.testName ?? "Tidak diuji") : "Tidak diuji",
      u.statistic !== null && u.statistic !== undefined ? roundTo(u.statistic, 3) : "",
      formatPValueCell(u.pValue),
      med,
      u.unit,
      formatDeviationConclusion(u),
    ];
  };
  for (const u of result.statistics.deviations) {
    writeStyledRow(ws3, r3, formatDevRow(u), {
      7: "0.0000",
      8: "0.0000",
      10: "0.000",
      11: "0.0000",
      12: "0.000",
    });
    r3 += 1;
  }
  r3 += 1;
  const mcHdr = [
    "Kelompok",
    "Metrik",
    "Rujukan pembanding",
    "N pasangan",
    "Sesuai keduanya",
    "Sesuai hanya terhadap PPK",
    "Sesuai hanya terhadap rujukan pembanding",
    "Tidak sesuai keduanya",
    "Uji",
    "Nilai p (dua sisi)",
    "Kesimpulan",
  ];
  ws3.getRow(r3).values = mcHdr;
  styleHeaderRow(ws3.getRow(r3), mcHdr.length);
  r3 += 1;
  const formatMcRow = (mc: McNemarTestResult): Array<string | number> => [
    mc.group,
    mc.label,
    REFERENCE_NAMES[mc.reference],
    mc.n,
    mc.bothCompliant,
    mc.ppkOnly,
    mc.otherOnly,
    mc.neitherCompliant,
    mc.method ?? "",
    formatPValueCell(mc.pValue),
    formatMcNemarConclusion(mc),
  ];
  for (const mc of result.statistics.mcnemar) {
    if (!mc.enough) continue;
    writeStyledRow(ws3, r3, formatMcRow(mc), { 10: "0.0000" });
    r3 += 1;
  }
  r3 += 1;
  const notes3 = [
    "Catatan:",
    "Penyimpangan = selisih dari batas rentang rujukan terdekat (0 bila di dalam rentang); dosis dalam mg/kg, frekuensi dalam dosis/hari (24 ÷ interval), " +
      "dosis harian dalam mg/kg/hari. Positif = di atas batas atas; negatif = di bawah batas bawah. Pasien yang tidak dapat dinilai dikeluarkan.",
    "Uji dipilih otomatis: uji t satu sampel bila penyimpangan berdistribusi normal (Shapiro-Wilk p>0,05); selain itu Wilcoxon signed-rank (nilai 0 dikeluarkan). " +
      "Uji menilai apakah penyimpangan cenderung ke satu arah. Minimal 3 pasien per kelompok.",
    "McNemar membandingkan proporsi Sesuai terhadap PNPK, Formularium IDAI, dan ANMF masing-masing dengan proporsi Sesuai terhadap PPK (kebijakan rumah sakit), " +
      "berpasangan pada pasien yang sama. McNemar eksak (binomial) bila jumlah pasien yang hasilnya berbeda <25; khi-kuadrat dengan koreksi kontinuitas bila ≥25.",
    "Sebagian rujukan berupa rentang dan sebagian nilai tunggal; perbedaan proporsi Sesuai sebagian mencerminkan bentuk rujukan.",
    "Banyak uji dijalankan tanpa koreksi uji berganda; nilai p bersifat eksploratif dan bukan ukuran kemaknaan klinis.",
  ];
  for (const text of notes3) {
    const c = ws3.getCell(r3, 1);
    c.value = text;
    c.font = {
      name: "Arial",
      size: 9,
      italic: text !== "Catatan:",
      bold: text === "Catatan:",
      color: { argb: "FF444444" },
    };
    r3 += 1;
  }
  [14, 22, 24, 8, 11, 12, 14, 11, 24, 11, 13, 13, 11, 44].forEach((w, idx) => {
    ws3.getColumn(idx + 1).width = w;
  });

  // ---- Sheet 4: Interpretasi & Kesimpulan (includes PustakaObat.id branding header) ----
  const ws4 = workbook.addWorksheet("Interpretasi & Kesimpulan", {
    views: [{ showGridLines: false }],
    pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  ws4.getRow(1).height = 46;
  addLogoImage(workbook, ws4, { col: 0, row: 0.1, widthPx: 180 });
  ws4.getCell("B1").value = `${BRAND_NAME} — ${BRAND_TAGLINE}`;
  ws4.getCell("B1").font = { name: "Arial", bold: true, size: 11, color: { argb: "FF1F4E78" } };
  ws4.getCell("B1").alignment = { vertical: "middle", horizontal: "right" };

  ws4.getCell("A2").value = "Interpretasi Hasil dan Kesimpulan";
  ws4.getCell("A2").font = { name: "Arial", bold: true, size: 14, color: { argb: "FF1F4E78" } };

  const metaRows: Array<[string, string | number]> = [
    ["Baris data dibaca", result.totalDataRowsRead],
    ["Diproses", result.processedCount],
    ["Dilewati (alasan pada sheet Peringatan)", result.skippedCount],
    ["Versi aturan", CALCULATOR_RULE_VERSION],
    [
      "Arti sorotan",
      "Poin bertanda ★ berlatar kuning: hasil uji yang bermakna secara statistik, pemberian di atas rentang atau lebih sering " +
        "dari rujukan, atau catatan yang memengaruhi cara membaca hasil.",
    ],
  ];
  let r4 = 3;
  for (const [k, v] of metaRows) {
    ws4.getCell(r4, 1).value = k;
    ws4.getCell(r4, 1).font = { name: "Arial", bold: true, size: 9 };
    const c = ws4.getCell(r4, 2);
    c.value = v;
    c.font = { name: "Arial", size: 9 };
    c.alignment = { wrapText: true, vertical: "top", horizontal: "left" };
    r4 += 1;
  }
  r4 += 1;

  for (const sec of result.interpretations) {
    const titleCell = ws4.getCell(r4, 1);
    titleCell.value = sec.title;
    titleCell.font = { name: "Arial", bold: true, size: 11, color: { argb: "FFFFFFFF" } };
    titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEADER_FILL } };
    ws4.mergeCells(r4, 1, r4, 2);
    r4 += 1;
    for (const item of sec.items) {
      const prefix = item.type === "penting" ? "★ " : item.type === "poin" ? "• " : "";
      const c = ws4.getCell(r4, 1);
      c.value = prefix + item.text;
      c.font = {
        name: "Arial",
        size: 10,
        bold: item.type === "penting",
        color: { argb: item.type === "penting" ? "FF7A5C00" : "FF222222" },
      };
      if (item.type === "penting") {
        c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFF3CD" } };
      }
      c.alignment = { wrapText: true, vertical: "top" };
      ws4.mergeCells(r4, 1, r4, 2);
      ws4.getRow(r4).height = 15 * Math.max(1, Math.floor(item.text.length / 120) + 1);
      r4 += 1;
    }
    r4 += 1;
  }
  ws4.getColumn(1).width = 36;
  ws4.getColumn(2).width = 120;

  // ---- Sheet 5: Peringatan ----
  const ws5 = workbook.addWorksheet("Peringatan", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  const hdr5 = ["Baris sumber", "Kode pasien", "Kategori", "Catatan"];
  ws5.getRow(1).values = hdr5;
  styleHeaderRow(ws5.getRow(1), hdr5.length);
  const warningRows: Array<[number | string, string, string, string]> =
    result.allWarnings.length > 0
      ? result.allWarnings.map((w) => [
          w.sourceRow === Number.MAX_SAFE_INTEGER ? "" : w.sourceRow,
          w.patientCode,
          w.severity,
          w.message,
        ])
      : [["", "", "", "Tidak ada peringatan."]];
  const warnColors: Record<string, string> = {
    PERINGATAN: "FFF8D7DA",
    PERHATIAN: "FFFFF3CD",
    INFORMASI: "FFE7F1FF",
  };
  warningRows.forEach((rowVals, idx) => {
    const r = idx + 2;
    writeStyledRow(ws5, r, rowVals);
    const fillArgb = warnColors[String(rowVals[2])];
    if (fillArgb) {
      ws5.getCell(r, 3).fill = { type: "pattern", pattern: "solid", fgColor: { argb: fillArgb } };
    }
  });
  [12, 14, 14, 120].forEach((w, idx) => {
    ws5.getColumn(idx + 1).width = w;
  });

  // ---- Sheet 6: Keterangan Singkatan ----
  const ws6 = workbook.addWorksheet("Keterangan Singkatan");
  const allStrings: string[] = [];
  workbook.worksheets.forEach((sh) => {
    sh.eachRow((row) => {
      row.eachCell((cell) => {
        if (typeof cell.value === "string") allStrings.push(cell.value);
      });
    });
  });
  const combinedText = allStrings.join(" ");

  ws6.getRow(1).values = ["Singkatan / istilah", "Kepanjangan / arti"];
  styleHeaderRow(ws6.getRow(1), 2);
  let r6 = 2;
  for (const [abbr, expansion, note] of ABBREVIATIONS) {
    if (abbreviationRegex(abbr).test(combinedText)) {
      writeStyledRow(ws6, r6, [abbr, expansion + (note ? ` (${note})` : "")]);
      r6 += 1;
    }
  }
  for (const [term, meaning] of BATCH_GLOSSARY_TERMS) {
    writeStyledRow(ws6, r6, [term, meaning]);
    r6 += 1;
  }
  ws6.getColumn(1).width = 30;
  ws6.getColumn(2).width = 110;

  const buffer = await workbook.xlsx.writeBuffer();
  return workbookBytes(buffer);
}

export async function downloadBatchResult(result: BatchProcessingResult): Promise<void> {
  downloadBytes(
    await buildBatchResultWorkbook(result),
    `hasil_evaluasi_batch_${timestampSlug()}.xlsx`,
  );
}
