import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  BATCH_RESULT_HEADERS,
  FORBIDDEN_TERMS,
  batchProcessFromSheet,
  resolveV22ParityFixtures,
} from "./parity-helpers";
import {
  buildBatchResultWorkbook,
} from "../batch-workbook";
import {
  buildBatchSummaryPdf,
  buildEvaluationPdf,
  buildRecommendationPdf,
} from "../pdf-report";
import { calculateRecommendations } from "../recommendation-engine";
import { evaluateRegimen } from "../evaluation-engine";
import { formatMeasureText } from "../formatters";
import { patient } from "./fixtures";

describe("v22 display check cases (a)-(f), T35-T40, PDF & Excel parity", () => {
  it("case (a): ANMF hypothermia gentamisin always 36h even at PMA <30w (IDAI is 48h per notebook & spec)", () => {
    const res = calculateRecommendations(
      patient({
        antibiotic: "gentamisin",
        gestationalAgeWeeks: 27,
        gestationalAgeDays: 0,
        postnatalAgeDays: 2,
        currentWeightKg: 0.9,
        renalDataAvailable: false,
        serumCreatinineMgDl: undefined,
        urineOutputMlKgHour: undefined,
        therapeuticHypothermia: true,
        coxInhibitorTherapy: false,
      }),
    );
    expect(res.pmaWeeks).toBeCloseTo(27 + 2 / 7, 9);
    expect(res.references.ANMF.doseMinMg).toBeCloseTo(4.5, 9);
    expect(res.references.ANMF.intervalMinHours).toBe(36);
    expect(res.references.IDAI.doseMinMg).toBeCloseTo(4.5, 9);
    // Note: Instruksi v22.docx table (a) mistakenly wrote "36 jam" for IDAI; notebook v22 & Spesifikasi §3.3 confirm 48h for <1.2 kg, PNA <=7d.
    expect(res.references.IDAI.intervalMinHours).toBe(48);
  });

  it("case (b) / T38: Vankomisin PPK † normal renal, all 4 references Sesuai", () => {
    const res = calculateRecommendations(
      patient({
        antibiotic: "vankomisin",
        gestationalAgeWeeks: 38,
        postnatalAgeDays: 8,
        currentWeightKg: 2.5,
        renalDataAvailable: true,
        serumCreatinineMgDl: 0.5,
        urineOutputMlKgHour: 2,
      }),
    );
    expect(res.renalStatus).toBe("no-renal-impairment-criteria-met");
    expect(res.references.PPK.marker).toBe("†");
    expect(res.references.PPK.doseMinMg).toBe(25);
    expect(res.references.PPK.doseMaxMg).toBe(50);
    const ev = evaluateRegimen(res, {
      actualDoseMg: 37.5,
      actualIntervalHours: 8,
      hasManual: false,
      manualDoseMinMg: null,
      manualDoseMaxMg: null,
      manualIntervalMinHours: null,
      manualIntervalMaxHours: null,
    });
    expect(ev.summarySeverity).toBe("sesuai");
    for (const ref of ["PPK", "PNPK", "IDAI", "ANMF"] as const) {
      expect(ev.targets[ref].dose.category).toBe("Sesuai");
      expect(ev.targets[ref].frequency.category).toBe("Sesuai");
      expect(ev.targets[ref].daily.category).toBe("Sesuai");
    }
  });

  it("case (c) / T36: Vankomisin PNPK ‡ + extreme dose 100 mg above all 4 references", () => {
    const res = calculateRecommendations(
      patient({
        antibiotic: "vankomisin",
        gestationalAgeWeeks: 39,
        postnatalAgeDays: 5,
        currentWeightKg: 3,
        renalDataAvailable: false,
        serumCreatinineMgDl: undefined,
        urineOutputMlKgHour: undefined,
      }),
    );
    expect(res.references.PNPK.marker).toBe("‡");
    expect(res.references.PPK.marker).toBe("†");
    const ev = evaluateRegimen(res, {
      actualDoseMg: 100,
      actualIntervalHours: 8,
      hasManual: false,
      manualDoseMinMg: null,
      manualDoseMaxMg: null,
      manualIntervalMinHours: null,
      manualIntervalMaxHours: null,
    });
    expect(ev.extremeCheck).toBe("atas");
    expect(ev.summarySeverity).toBe("bahaya");
    expect(ev.summaryTitle).toBe("Dosis di atas rentang semua rujukan");
    expect(ev.targets.PPK.dose.formattedText).toBe("Di atas rentang (+40 mg; +66,7%)");
    expect(ev.targets.PNPK.dose.formattedText).toBe("Di atas rentang (+40 mg; +66,7%)");
    expect(ev.targets.IDAI.dose.formattedText).toBe("Di atas rentang (+55 mg; +122,2%)");
    expect(ev.targets.ANMF.dose.formattedText).toBe("Di atas rentang (+55 mg; +122,2%)");
    expect(ev.targets.PPK.frequency.category).toBe("Sesuai");
    expect(ev.targets.PNPK.frequency.category).toBe("Sesuai");
    expect(ev.targets.ANMF.frequency.category).toBe("Lebih sering");
    expect(ev.targets.ANMF.daily.formattedText).toBe("Di atas rentang (+70 mg/kg/hari; +233,3%)");
  });

  it("case (d) / T35: Renal impairment via UOP < 0.5 makes all 12 categories Tidak dapat dinilai", () => {
    const res = calculateRecommendations(
      patient({
        antibiotic: "gentamisin",
        gestationalAgeWeeks: 38,
        postnatalAgeDays: 5,
        currentWeightKg: 3,
        renalDataAvailable: true,
        serumCreatinineMgDl: 0.4,
        urineOutputMlKgHour: 0.4,
      }),
    );
    expect(res.renalCriteriaMet).toContain("produksi urin <0,5 mL/kg/jam");
    expect(res.patientWarnings[0].severity).toBe("bahaya");
    expect(res.patientWarnings[0].title).toBe("Kemungkinan gangguan fungsi ginjal");
    const ev = evaluateRegimen(res, {
      actualDoseMg: 15,
      actualIntervalHours: 24,
      hasManual: false,
      manualDoseMinMg: null,
      manualDoseMaxMg: null,
      manualIntervalMinHours: null,
      manualIntervalMaxHours: null,
    });
    expect(ev.summarySeverity).toBe("info");
    for (const ref of ["PPK", "PNPK", "IDAI", "ANMF"] as const) {
      expect(ev.targets[ref].dose.category).toBe("Tidak dapat dinilai");
      expect(ev.targets[ref].frequency.category).toBe("Tidak dapat dinilai");
      expect(ev.targets[ref].daily.category).toBe("Tidak dapat dinilai");
    }
  });

  it("case (e) / T37: Amikasin mixed categories and day-7 boundary (S13)", () => {
    const res = calculateRecommendations(
      patient({
        antibiotic: "amikasin",
        gestationalAgeWeeks: 37,
        postnatalAgeDays: 7,
        currentWeightKg: 2.8,
        renalDataAvailable: false,
        serumCreatinineMgDl: undefined,
        urineOutputMlKgHour: undefined,
      }),
    );
    const ev = evaluateRegimen(res, {
      actualDoseMg: 21,
      actualIntervalHours: 12,
      hasManual: false,
      manualDoseMinMg: null,
      manualDoseMaxMg: null,
      manualIntervalMinHours: null,
      manualIntervalMaxHours: null,
    });
    expect(ev.targets.IDAI.dose.category).toBe("Sesuai");
    expect(ev.targets.PPK.dose.formattedText).toBe("Di bawah rentang (-21 mg; -50,0%)");
    expect(ev.targets.PNPK.dose.formattedText).toBe("Di bawah rentang (-21 mg; -50,0%)");
    expect(ev.targets.ANMF.dose.formattedText).toBe("Di bawah rentang (-12,6 mg; -37,5%)");
    expect(ev.targets.IDAI.frequency.category).toBe("Sesuai");
    expect(ev.targets.PPK.frequency.category).toBe("Lebih sering");
    expect(ev.targets.PNPK.frequency.category).toBe("Lebih sering");
    expect(ev.targets.ANMF.frequency.category).toBe("Lebih sering");
    expect(ev.targets.PPK.daily.category).toBe("Sesuai");
    expect(ev.targets.PNPK.daily.category).toBe("Sesuai");
    expect(ev.targets.IDAI.daily.category).toBe("Sesuai");
    expect(ev.targets.ANMF.daily.formattedText).toBe("Di atas rentang (+3 mg/kg/hari; +25,0%)");
  });

  it("case (f) / T40: Gentamisin + COX inhibitor gives ANMF 48h (36h base + 12h) and identical manual categories", () => {
    const res = calculateRecommendations(
      patient({
        antibiotic: "gentamisin",
        gestationalAgeWeeks: 30,
        postnatalAgeDays: 8,
        currentWeightKg: 1.1,
        renalDataAvailable: false,
        serumCreatinineMgDl: undefined,
        urineOutputMlKgHour: undefined,
        coxInhibitorTherapy: true,
      }),
    );
    expect(res.references.ANMF.intervalMinHours).toBe(48);
    const ev = evaluateRegimen(res, {
      actualDoseMg: 5.5,
      actualIntervalHours: 36,
      hasManual: true,
      manualDoseMinMg: 5.5,
      manualDoseMaxMg: 5.5,
      manualIntervalMinHours: 36,
      manualIntervalMaxHours: 36,
    });
    expect(ev.targets.ANMF.frequency.category).toBe("Lebih sering");
    expect(ev.targets.ANMF.daily.formattedText).toBe("Di atas rentang (+0,833 mg/kg/hari; +33,3%)");
    expect(ev.targets.PNPK.frequency.category).toBe("Lebih jarang");
    expect(ev.targets.PNPK.daily.formattedText).toBe("Di bawah rentang (-1,667 mg/kg/hari; -33,3%)");
    expect(ev.targets.PPK.dose.category).toBe("Sesuai");
    expect(ev.targets.PPK.frequency.category).toBe("Sesuai");
    expect(ev.targets.PPK.daily.category).toBe("Sesuai");
    expect(ev.targets.IDAI.dose.category).toBe("Sesuai");
    expect(ev.targets.IDAI.frequency.category).toBe("Sesuai");
    expect(ev.targets.IDAI.daily.category).toBe("Sesuai");
    expect(ev.targets.ANMF.manualFrequency?.category).toBe("Lebih sering");
    expect(ev.targets.PNPK.manualFrequency?.category).toBe("Lebih jarang");
  });

  it("generates valid PDF binaries with embedded JPEG logo, PustakaObat.id name, and safe WinAnsi glyphs", () => {
    const res = calculateRecommendations(
      patient({
        antibiotic: "vankomisin",
        gestationalAgeWeeks: 39,
        postnatalAgeDays: 5,
        currentWeightKg: 3,
        renalDataAvailable: false,
        serumCreatinineMgDl: undefined,
        urineOutputMlKgHour: undefined,
      }),
    );
    const ev = evaluateRegimen(res, {
      actualDoseMg: 100,
      actualIntervalHours: 8,
      hasManual: true,
      manualDoseMinMg: 45,
      manualDoseMaxMg: 60,
      manualIntervalMinHours: 8,
      manualIntervalMaxHours: 12,
    });

    for (const pdfBytes of [buildRecommendationPdf(res), buildEvaluationPdf(res, ev)]) {
      const latin1 = Buffer.from(pdfBytes).toString("latin1");
      expect(latin1.startsWith("%PDF-1.4")).toBe(true);
      expect(latin1.trimEnd().endsWith("%%EOF")).toBe(true);
      expect(latin1).toContain("/Subtype /Image");
      expect(latin1).toContain("/Filter /DCTDecode");
      // Hex-encoded WinAnsi strings contain PustakaObat.id and † (0x86) and ‡ (0x87)
      const brandHex = Buffer.from("PustakaObat.id", "latin1").toString("hex");
      expect(latin1).toContain(brandHex);
      expect(latin1).toContain("86"); // †
      expect(latin1).toContain("87"); // ‡
      // No unsupported Unicode glyphs in PDF streams
      expect(latin1).not.toContain("≥");
      expect(latin1).not.toContain("≤");
      expect(latin1).not.toContain("★");
    }
  });

  it("achieves 100% parity with uji_web_1 & uji_web_2 Diharapkan + SciPy stats (fails in strict mode, skips cleanly when optional files missing)", async (ctx) => {
    const resolved = resolveV22ParityFixtures();
    if (!resolved.inputPath || !resolved.expectedPath) {
      if (resolved.strict) {
        throw new Error(`NEONATAL_V22_STRICT=1: ${resolved.skipReason}`);
      }
      console.warn(`[SKIP v22-parity] ${resolved.skipReason}`);
      ctx.skip();
      return;
    }

    const ExcelJS = await import("exceljs");
    const wbIn = new ExcelJS.Workbook();
    await wbIn.xlsx.readFile(resolved.inputPath);
    const wsIn = wbIn.getWorksheet("Data Pasien")!;
    const table: unknown[][] = [];
    for (let r = 1; r <= wsIn.actualRowCount; r += 1) {
      const rowVals: unknown[] = [];
      for (let c = 1; c <= 17; c += 1) {
        rowVals.push(wsIn.getCell(r, c).value);
      }
      table.push(rowVals);
    }

    const batch = batchProcessFromSheet(table);
    expect(batch.processedCount).toBe(36);
    expect(batch.skippedCount).toBe(4);
    expect(batch.skippedWarnings).toHaveLength(4);
    expect(batch.skippedWarnings[0]).toContain("Baris 32 (T31)");
    expect(batch.skippedWarnings[0].toLowerCase()).toContain("usia pascalahir 29");
    expect(batch.skippedWarnings[1]).toContain("Baris 33 (T32)");
    expect(batch.skippedWarnings[1].toLowerCase()).toContain("1720");
    expect(batch.skippedWarnings[1].toLowerCase()).toContain("gram");
    expect(batch.skippedWarnings[2]).toContain("Baris 34 (T33)");
    expect(batch.skippedWarnings[2].toLowerCase()).toContain("usia gestasi");
    expect(batch.skippedWarnings[2]).toContain("0-6");
    expect(batch.skippedWarnings[3]).toContain("Baris 35 (T34)");
    expect(batch.skippedWarnings[3]).toContain("Gentamycin");
    expect(batch.skippedWarnings[3].toLowerCase()).toContain("tidak dikenali");

    const wbExp = new ExcelJS.Workbook();
    await wbExp.xlsx.readFile(resolved.expectedPath);
    const wsExp = wbExp.getWorksheet("Diharapkan")!;
    const expHeaders = Array.from({ length: 45 }, (_, i) => String(wsExp.getCell(1, i + 1).value));
    expect(expHeaders).toHaveLength(45);
    expect([...BATCH_RESULT_HEADERS]).toEqual(expHeaders);

    // Explicitly compare all 45 columns across all 36 processed rows = 1,620 cells
    let comparedCells = 0;
    expect(batch.records).toHaveLength(36);
    for (let r = 0; r < batch.records.length; r += 1) {
      const rec = batch.records[r];
      for (let c = 0; c < 45; c += 1) {
        const hdr = expHeaders[c];
        const expectedVal = wsExp.getCell(r + 2, c + 1).value;
        const actualVal = rec.cells[hdr];
        if (typeof expectedVal === "number") {
          expect(Number(actualVal)).toBeCloseTo(expectedVal, 9);
        } else {
          expect(String(actualVal ?? "").trim()).toBe(String(expectedVal ?? "").trim());
        }
        comparedCells += 1;
      }
    }
    expect(comparedCells).toBe(1620);

    // Cross-check T31-T34 presence and expected reason semantics on comparator's Dilewati sheet
    const wsSkipped = wbExp.worksheets.find((s) => s.name.toLowerCase().includes("dilewati"));
    expect(wsSkipped).toBeDefined();
    if (wsSkipped) {
      const skippedCodes = Array.from({ length: 4 }, (_, idx) => String(wsSkipped.getCell(idx + 2, 1).value).trim());
      expect(skippedCodes).toEqual(["T31", "T32", "T33", "T34"]);
    }

    // Verify statistical test outputs against regenerated notebook SciPy oracle
    const gentFreqPnpk = batch.statistics.deviations.find(
      (d) => d.antibiotic === "Gentamisin" && d.metric === "frekuensi" && d.reference === "PNPK",
    )!;
    expect(gentFreqPnpk.testName).toBe("Wilcoxon signed-rank");
    expect(gentFreqPnpk.pValue!).toBeCloseTo(0.03125, 4);

    const gentFreqAnmf = batch.statistics.deviations.find(
      (d) => d.antibiotic === "Gentamisin" && d.metric === "frekuensi" && d.reference === "ANMF",
    )!;
    expect(gentFreqAnmf.testName).toBe("Uji t satu sampel");
    expect(gentFreqAnmf.normalityW!).toBeCloseTo(0.8837, 3);
    expect(gentFreqAnmf.normalityP!).toBeCloseTo(0.08, 3);
    expect(gentFreqAnmf.statistic!).toBeCloseTo(2.379, 2);
    expect(gentFreqAnmf.pValue!).toBeCloseTo(0.0348, 3);

    const amikDailyAnmf = batch.statistics.deviations.find(
      (d) => d.antibiotic === "Amikasin" && d.metric === "harian" && d.reference === "ANMF",
    )!;
    expect(amikDailyAnmf.testName).toBe("Uji t satu sampel");
    expect(amikDailyAnmf.pValue!).toBeCloseTo(0.0036, 3);

    const mcAllFreqPnpk = batch.statistics.mcnemar.find(
      (m) => m.group === "Keseluruhan" && m.metric === "frekuensi" && m.reference === "PNPK",
    )!;
    expect(mcAllFreqPnpk.pValue!).toBeCloseTo(0.03125, 4);

    // Check generated Excel workbook & batch PDF contain zero forbidden terms and valid logo
    const outXlsxBuf = await buildBatchResultWorkbook(batch);
    const wbOut = new ExcelJS.Workbook();
    await wbOut.xlsx.load(new Uint8Array(outXlsxBuf) as unknown as import("exceljs").Buffer);
    const allCellsText: string[] = [];
    wbOut.worksheets.forEach((sh) => {
      sh.eachRow((row) => {
        row.eachCell((cell) => {
          if (cell.value !== null && cell.value !== undefined) allCellsText.push(String(cell.value));
        });
      });
    });
    const fullExcelText = allCellsText.join(" ");
    for (const term of FORBIDDEN_TERMS) {
      expect(fullExcelText).not.toContain(term);
    }

      const batchPdf = buildBatchSummaryPdf(batch);
      const pdfLatin1 = Buffer.from(batchPdf).toString("latin1");
      expect(pdfLatin1.startsWith("%PDF-1.4")).toBe(true);
      expect(pdfLatin1).toContain("/Filter /DCTDecode");
      expect(
        formatMeasureText({
          category: "Sesuai",
          difference: 0,
          percent: 0,
          unit: "",
          deviation: 0,
          reason: "",
          formattedText: "",
        }),
      ).toBe("Sesuai");
    },
    20_000,
  );

  it("enforces clean clinical UI copy without dev-process phrasing or appended checkbox suffixes", () => {
    const neonatalUi = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/neonatal-calculator/NeonatalCalculator.tsx"),
      "utf8",
    );
    const batchUi = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/neonatal-calculator/BatchCalculator.tsx"),
      "utf8",
    );
    const constantsSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/lib/neonatal-calculator/constants.ts"),
      "utf8",
    );

    // Exact shortened condition labels remain present for both patient tabs
    expect(neonatalUi).toContain("Hipotermia terapeutik (pada ensefalopati hipoksik-iskemik)");
    expect(neonatalUi).toContain("Sedang mendapat indometasin / ibuprofen (penghambat siklooksigenase)");
    expect(neonatalUi).toContain(
      "Khusus vankomisin: dugaan sepsis berat (termasuk Staphylococcus aureus resisten metisilin), infeksi tulang, meningitis, atau endokarditis",
    );

    // Removed explanatory '-- ...' suffixes and implementation wording must stay absent
    for (const unwanted of [
      "-- mengubah interval",
      "-- memperpanjang interval",
      "-- hanya menambah",
      "-- demi kerahasiaan",
      "Semua kolom kosong sejak awal",
      "kolom Hitung Manual tidak ditampilkan.\n",
      "Usia gestasi saat lahir -- minggu",
      "Usia gestasi saat lahir -- tambahan hari",
      "Frekuensi aktual -- diberikan",
      "Dosis manual per pemberian -- ",
      "Frekuensi manual -- ",
    ]) {
      expect(neonatalUi).not.toContain(unwanted);
    }

    for (const unwantedBatch of ["Excel 6 sheet", "45 kolom"]) {
      expect(batchUi).not.toContain(unwantedBatch);
    }

    const jsxStrings = [neonatalUi, batchUi, constantsSrc].join("\n");
    for (const term of FORBIDDEN_TERMS) {
      expect(jsxStrings).not.toContain(term);
    }
  });
});
