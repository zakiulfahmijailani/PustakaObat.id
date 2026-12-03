import { describe, expect, it } from "vitest";
import { BATCH_RESULT_HEADERS, BATCH_TEMPLATE_COLUMNS, processBatchTable } from "../batch-engine";
import {
  buildBatchResultWorkbook,
  buildBatchTemplateWorkbook,
  readBatchWorkbook,
} from "../batch-workbook";

async function loadWorkbook(buffer: ArrayBuffer) {
  const ExcelJS = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(new Uint8Array(buffer) as unknown as import("exceljs").Buffer);
  return workbook;
}

describe("workbook batch (v22)", () => {
  it("builds template with embedded PustakaObat.id logo and supports fill + re-upload round-trip", async () => {
    const tplBuf = await buildBatchTemplateWorkbook();
    const workbook = await loadWorkbook(tplBuf);

    expect(workbook.worksheets.map((s) => s.name)).toEqual(["Petunjuk", "Data Pasien"]);
    const petunjuk = workbook.getWorksheet("Petunjuk")!;
    expect(petunjuk.getImages().length).toBeGreaterThanOrEqual(1);
    expect(String(petunjuk.getCell("B1").value)).toContain("PustakaObat.id");

    const dataSheet = workbook.getWorksheet("Data Pasien")!;
    expect(dataSheet.getRow(1).values).toEqual([undefined, ...BATCH_TEMPLATE_COLUMNS]);

    // Fill row 4 (after the 2 CONTOH rows) into the branded template and round-trip
    dataSheet.getRow(4).values = [
      "SYN-01",
      "Gentamisin",
      33,
      8,
      1.72,
      0.6,
      2.8,
      "Tidak",
      "Tidak",
      "Tidak",
      8.6,
      12.9,
      24,
      48,
      8.6,
      36,
      0,
    ];
    const filledBuf = await workbook.xlsx.writeBuffer();
    const file = new File([new Uint8Array(filledBuf as ArrayBuffer)], "filled.xlsx", {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const table = await readBatchWorkbook(file);
    const processed = processBatchTable(table);
    expect(processed.processedCount).toBe(1);
    expect(processed.records[0].patientCode).toBe("SYN-01");
  }, 20_000);

  it("builds 6-sheet result workbook with 45 columns starting at A1 and embedded logo", async () => {
    const processed = processBatchTable([
      [...BATCH_TEMPLATE_COLUMNS],
      ["P-001", "Gentamisin", 38, 1, 3.0, "", "", "Tidak", "Tidak", "Tidak", 15, 15, 24, 24, 15, 24, ""],
    ]);
    const workbook = await loadWorkbook(await buildBatchResultWorkbook(processed));

    expect(workbook.worksheets.map((s) => s.name)).toEqual([
      "Hasil per Pasien",
      "Ringkasan Kesesuaian",
      "Analisis Statistik",
      "Interpretasi & Kesimpulan",
      "Peringatan",
      "Keterangan Singkatan",
    ]);

    const ws1 = workbook.getWorksheet("Hasil per Pasien")!;
    expect(ws1.getRow(1).values).toEqual([undefined, ...BATCH_RESULT_HEADERS]);
    expect(ws1.getImages().length).toBeGreaterThanOrEqual(1);
    expect(ws1.getCell("A2").value).toBe("P-001");

    const ws4 = workbook.getWorksheet("Interpretasi & Kesimpulan")!;
    expect(ws4.getImages().length).toBeGreaterThanOrEqual(1);
    expect(String(ws4.getCell("B1").value)).toContain("PustakaObat.id");
  }, 20_000);
});
