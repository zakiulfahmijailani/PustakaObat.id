import { describe, expect, it } from "vitest";
import {
  expandAbbreviationsAcrossSegments,
  formatAgeWeeks,
  formatNumber,
  formatPercent,
  replaceUnsupportedPdfGlyphs,
} from "../formatters";

describe("display formatting (v22)", () => {
  it("formats integers without decimals and up to 3 decimals with Indonesian comma", () => {
    expect(formatNumber(1)).toBe("1");
    expect(formatNumber(1.2)).toBe("1,2");
    expect(formatNumber(10.725)).toBe("10,725");
    expect(formatNumber(1.2344)).toBe("1,234");
    expect(formatNumber(1.2346)).toBe("1,235");
  });

  it("formats percentages with 1 decimal or 2 decimals when below 0.1%", () => {
    expect(formatPercent(66.666)).toBe("66,7%");
    expect(formatPercent(0.05)).toBe("0,05%");
  });

  it("formats gestational and postmenstrual age in weeks and days", () => {
    expect(formatAgeWeeks(27)).toBe("27 minggu");
    expect(formatAgeWeeks(29 + 6 / 7)).toBe("29 minggu 6 hari");
    expect(formatAgeWeeks(34 + 1 / 7)).toBe("34 minggu 1 hari");
  });

  it("replaces unsupported PDF symbols while keeping † and ‡ intact", () => {
    const replaced = replaceUnsupportedPdfGlyphs("★ ≥1 ≤0,5 −1 † ‡");
    expect(replaced).toBe("• >=1 <=0,5 -1 † ‡");
  });

  it("expands abbreviations only on first occurrence and lists only used abbreviations", () => {
    const { segments, used } = expandAbbreviationsAcrossSegments([
      "PPK memakai data SCr dan ANMF.",
      "Catatan kedua ANMF.",
    ]);
    expect(segments[0]).toContain("Panduan Praktik Klinik (PPK)");
    expect(segments[0]).toContain("kreatinin serum (SCr)");
    expect(segments[0]).toContain("Australasian Neonatal Medicines Formulary (ANMF)");
    expect(segments[1]).toBe("Catatan kedua ANMF.");
    expect(used.map((u) => u.abbr)).toEqual(["ANMF", "PPK", "SCr"]);
  });
});
