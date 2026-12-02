import { describe, expect, it } from "vitest";
import {
  BATCH_RESULT_HEADERS,
  BATCH_TEMPLATE_COLUMNS,
  processBatchTable,
} from "../batch-engine";

describe("processBatchTable (v22)", () => {
  it("processes valid rows and skips invalid rows with Excel row numbers and reasons (H1-H6)", () => {
    const result = processBatchTable([
      [...BATCH_TEMPLATE_COLUMNS],
      ["CONTOH-hapus", "Gentamisin", 32, 3, 1.5, "", "", "Tidak", "Tidak", "Tidak", 7.5, 11.25, 24, 48, 10, 24, 4],
      ["V1", "Gentamisin", 33, 8, 1.72, "", "", "Tidak", "Tidak", "Tidak", 8.6, 12.9, 24, 48, 8.6, 36, ""],
      ["V2", "Gentamycin", 33, 8, 1.72, "", "", "", "", "", "", "", "", "", 8.6, 36, ""],
      ["V3", "Vankomisin", 38, 5, 3.0, 0.4, 2, "", "", "", "", "", "", "", 100, 8, ""],
      ["V4", "Amikasin", 30, 4, 1.38, 1.2, "", "", "", "", "", "", "", "", 21, 24, ""],
      ["V5", "Amikasin", 30.5, 4, 1.38, "", "", "", "", "", "", "", "", "", 21, 24, ""],
      ["V6", "Gentamisin", 28, 2, 1.0, "", "", "Ya", "", "", "", "", "", "", 5, 48, ""],
    ]);

    expect(BATCH_RESULT_HEADERS).toHaveLength(45);
    expect(result.ignoredExampleRows).toBe(1);
    expect(result.processedCount).toBe(4);
    expect(result.skippedCount).toBe(2);
    expect(result.skippedWarnings[0]).toContain("Baris 4 (V2):");

    const byCode = Object.fromEntries(result.records.map((r) => [r.patientCode, r]));
    expect(byCode["V3"].warnings.some((w) => w.label === "PERINGATAN" && w.text.includes("di atas rentang semua rujukan"))).toBe(true);
    expect(String(byCode["V4"].cells["Dosis Aktual terhadap ANMF 2024"])).toMatch(/^Tidak dapat dinilai/);
    expect(byCode["V6"].cells["Frekuensi ANMF 2024"]).toBe("tiap 36 jam");
    expect(String(byCode["V6"].cells["Frekuensi Aktual terhadap ANMF 2024"])).toMatch(/^Lebih jarang/);
    expect(byCode["V6"].cells["Frekuensi Aktual terhadap Formularium IDAI 2013"]).toBe("Sesuai");
    expect(String(byCode["V3"].cells["Dosis PPK RSUP Dr. M. Djamil (mg)"]).endsWith("†")).toBe(true);
    expect(String(byCode["V3"].cells["Dosis PNPK 2021 (mg)"]).endsWith("‡")).toBe(true);
    expect(result.interpretations.map((s) => s.title.slice(0, 2))).toEqual(["1.", "2.", "3.", "4.", "5.", "6."]);
  });

  it("supports recommendation-only rows when actual dose and interval are both omitted", () => {
    const result = processBatchTable([
      [...BATCH_TEMPLATE_COLUMNS],
      ["R1", "Gentamisin", 32, 3, 1.5, "", "", "Tidak", "Tidak", "Tidak", "", "", "", "", "", "", 4],
    ]);
    expect(result.processedCount).toBe(1);
    expect(result.records[0].cells["Dosis Aktual (mg)"]).toBe("-");
    expect(result.records[0].cells["Dosis PPK RSUP Dr. M. Djamil (mg)"]).toBe("7,5 mg");
  });
});
