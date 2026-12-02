import {
  BATCH_GLOSSARY_TERMS,
  type BatchProcessingResult,
} from "./batch-engine";
import {
  BRAND_LOGO_JPEG_BASE64,
  BRAND_LOGO_JPEG_HEIGHT,
  BRAND_LOGO_JPEG_WIDTH,
  BRAND_NAME,
  BRAND_TAGLINE,
} from "./brand-assets";
import {
  ANTIBIOTIC_LABELS,
  CALCULATOR_RULE_VERSION,
  CATEGORY_COLORS,
  MARKER_NOTES,
  PDF_CLINICAL_DISCLAIMER,
  REFERENCE_NAMES,
  REFERENCE_ORDER,
  SUPPORTING_WARNING_REFERENCES,
  WARNING_SEVERITY_LABELS,
} from "./constants";
import {
  expandAbbreviationsAcrossSegments,
  formatAgeWeeks,
  formatIndonesianTimestamp,
  formatIntervalHours,
  formatIntervalRange,
  formatNumber,
  formatRange,
  replaceUnsupportedPdfGlyphs,
  round3,
} from "./formatters";
import {
  formatDeviationConclusion,
  formatMcNemarConclusion,
  formatPValueHtmlSafe,
} from "./statistics";
import type {
  CalculatorResult,
  EvaluationCategory,
  EvaluationResult,
  WarningSeverity,
} from "./types";

// ============================================================================
// Minimal Pure-TypeScript PDF 1.4 Engine (WinAnsi + Embedded JPEG Logo)
// ============================================================================

const PAGE_W = 841.89; // A4 landscape width (pt)
const PAGE_H = 595.28; // A4 landscape height (pt)
const MARGIN = 34;
const CONTENT_W = PAGE_W - 2 * MARGIN;
const BOTTOM_Y = 36;

type RGB = readonly [number, number, number];

function hexToRgb(hex: string): RGB {
  const h = hex.replace("#", "");
  const n = parseInt(h, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

const COLOR_TEXT = hexToRgb("#222222");
const COLOR_MUTED = hexToRgb("#555555");
const COLOR_PRIMARY = hexToRgb("#0F766E");
const COLOR_BORDER = hexToRgb("#999999");
const COLOR_TH_BG = hexToRgb("#E9ECEF");
const COLOR_DARK_HEADER = hexToRgb("#1F4E78");
const COLOR_GRAY_BG = hexToRgb("#F4F4F4");
const COLOR_WARN_YELLOW_BG = hexToRgb("#FFF3CD");
const COLOR_WARN_YELLOW_BORDER = hexToRgb("#E0A800");

const BOX_STYLES: Record<WarningSeverity, { bg: RGB; border: RGB }> = {
  bahaya: { bg: hexToRgb("#F8D7DA"), border: hexToRgb("#B02A37") },
  perhatian: { bg: hexToRgb("#FFF3CD"), border: hexToRgb("#9A6700") },
  info: { bg: hexToRgb("#E7F1FF"), border: hexToRgb("#0B5ED7") },
  sesuai: { bg: hexToRgb("#D1E7DD"), border: hexToRgb("#146C43") },
};

const WINANSI_SPECIAL: Record<number, number> = {
  0x20ac: 0x80,
  0x201a: 0x82,
  0x0192: 0x83,
  0x201e: 0x84,
  0x2026: 0x85,
  0x2020: 0x86, // †
  0x2021: 0x87, // ‡
  0x02c6: 0x88,
  0x2030: 0x89,
  0x0160: 0x8a,
  0x2039: 0x8b,
  0x0152: 0x8c,
  0x017d: 0x8e,
  0x2018: 0x91,
  0x2019: 0x92,
  0x201c: 0x93,
  0x201d: 0x94,
  0x2022: 0x95, // •
  0x2013: 0x96, // –
  0x2014: 0x97, // —
  0x02dc: 0x98,
  0x2122: 0x99,
  0x0161: 0x9a,
  0x203a: 0x9b,
  0x0153: 0x9c,
  0x017e: 0x9e,
  0x0178: 0x9f,
};

function toWinAnsiBytes(raw: string): number[] {
  const safe = replaceUnsupportedPdfGlyphs(raw)
    .replaceAll("\u00A0", " ")
    .replaceAll("\u2009", " ")
    .replaceAll("\u2011", "-");
  const bytes: number[] = [];
  for (const ch of safe) {
    const code = ch.codePointAt(0) ?? 0x3f;
    if (code >= 0x20 && code <= 0x7e) {
      bytes.push(code);
    } else if (code >= 0xa0 && code <= 0xff) {
      bytes.push(code);
    } else if (WINANSI_SPECIAL[code] !== undefined) {
      bytes.push(WINANSI_SPECIAL[code]);
    } else if (code === 0x09 || code === 0x0a || code === 0x0d) {
      bytes.push(0x20);
    } else {
      bytes.push(0x3f); // '?'
    }
  }
  return bytes;
}

function pdfStringHex(raw: string): string {
  const bytes = toWinAnsiBytes(raw);
  return `<${bytes.map((b) => b.toString(16).padStart(2, "0")).join("")}>`;
}

function approxCharWidth(ch: string, bold: boolean): number {
  const factor = bold ? 1.07 : 1.0;
  if ("ilIjtfr.,;:'|! ".includes(ch)) return 0.28 * factor;
  if ("mwMW@%".includes(ch)) return 0.78 * factor;
  if (ch >= "A" && ch <= "Z") return 0.66 * factor;
  if (ch >= "0" && ch <= "9") return 0.56 * factor;
  if ("†‡•–—".includes(ch)) return 0.55 * factor;
  return 0.52 * factor;
}

function measureTextWidth(text: string, fontSize: number, bold = false): number {
  const safe = replaceUnsupportedPdfGlyphs(text);
  let w = 0;
  for (const ch of safe) w += approxCharWidth(ch, bold);
  return w * fontSize;
}

function wrapText(text: string, maxWidth: number, fontSize: number, bold = false): string[] {
  const paragraphs = text.split("\n");
  const lines: string[] = [];
  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      lines.push("");
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (measureTextWidth(candidate, fontSize, bold) <= maxWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        if (measureTextWidth(word, fontSize, bold) <= maxWidth) {
          current = word;
        } else {
          // Hard split long token
          let chunk = "";
          for (const ch of word) {
            if (measureTextWidth(chunk + ch, fontSize, bold) > maxWidth && chunk) {
              lines.push(chunk);
              chunk = ch;
            } else {
              chunk += ch;
            }
          }
          current = chunk;
        }
      }
    }
    if (current) lines.push(current);
  }
  return lines.length > 0 ? lines : [""];
}

function base64ToUint8Array(b64: string): Uint8Array {
  if (typeof Buffer !== "undefined") {
    return new Uint8Array(Buffer.from(b64, "base64"));
  }
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

type StyledSpan = {
  text: string;
  bold?: boolean;
  color?: RGB;
};

type TableCellSpec = {
  text?: string;
  lines?: StyledSpan[];
  bold?: boolean;
  color?: RGB;
  bg?: RGB;
};

class PdfBuilder {
  private pages: string[][] = [];
  private current: string[] = [];
  private y = PAGE_H - MARGIN;

  constructor() {
    this.startPage();
  }

  private startPage(): void {
    this.current = [];
    this.pages.push(this.current);
    this.y = PAGE_H - MARGIN;
  }

  public ensureSpace(height: number): void {
    if (this.y - height < BOTTOM_Y) {
      this.startPage();
    }
  }

  private cmd(line: string): void {
    this.current.push(line);
  }

  private setFillRgb(c: RGB): void {
    this.cmd(`${c[0].toFixed(3)} ${c[1].toFixed(3)} ${c[2].toFixed(3)} rg`);
  }

  private setStrokeRgb(c: RGB): void {
    this.cmd(`${c[0].toFixed(3)} ${c[1].toFixed(3)} ${c[2].toFixed(3)} RG`);
  }

  public drawText(
    text: string,
    x: number,
    yBaseline: number,
    fontSize: number,
    opts?: { bold?: boolean; italic?: boolean; color?: RGB },
  ): void {
    const fontKey = opts?.bold ? "/F2" : opts?.italic ? "/F3" : "/F1";
    this.setFillRgb(opts?.color ?? COLOR_TEXT);
    this.cmd(`BT ${fontKey} ${fontSize.toFixed(1)} Tf ${x.toFixed(2)} ${yBaseline.toFixed(2)} Td ${pdfStringHex(text)} Tj ET`);
  }

  public drawRect(
    x: number,
    yBottom: number,
    w: number,
    h: number,
    opts?: { fill?: RGB; stroke?: RGB; lineWidth?: number },
  ): void {
    if (opts?.fill && opts?.stroke) {
      this.setFillRgb(opts.fill);
      this.setStrokeRgb(opts.stroke);
      this.cmd(`${(opts.lineWidth ?? 0.6).toFixed(2)} w ${x.toFixed(2)} ${yBottom.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re B`);
    } else if (opts?.fill) {
      this.setFillRgb(opts.fill);
      this.cmd(`${x.toFixed(2)} ${yBottom.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`);
    } else if (opts?.stroke) {
      this.setStrokeRgb(opts.stroke);
      this.cmd(`${(opts.lineWidth ?? 0.6).toFixed(2)} w ${x.toFixed(2)} ${yBottom.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re S`);
    }
  }

  public drawBrandingHeader(title: string, timestampText: string): void {
    const logoW = 135;
    const logoH = (logoW * BRAND_LOGO_JPEG_HEIGHT) / BRAND_LOGO_JPEG_WIDTH;
    this.ensureSpace(logoH + 34);

    const imgY = this.y - logoH;
    this.cmd(`q ${logoW.toFixed(2)} 0 0 ${logoH.toFixed(2)} ${MARGIN.toFixed(2)} ${imgY.toFixed(2)} cm /ImLogo Do Q`);

    const rightX = MARGIN + logoW + 16;
    this.drawText(`${BRAND_NAME} — ${BRAND_TAGLINE}`, rightX, this.y - 12, 10, {
      bold: true,
      color: COLOR_PRIMARY,
    });
    this.drawText(`Dibuat: ${timestampText}  |  Versi aturan ${CALCULATOR_RULE_VERSION}`, rightX, this.y - 25, 8, {
      color: COLOR_MUTED,
    });

    this.y = imgY - 12;
    this.drawText(title, MARGIN, this.y, 13.5, { bold: true, color: COLOR_DARK_HEADER });
    this.y -= 6;
    this.drawRect(MARGIN, this.y, CONTENT_W, 1.2, { fill: COLOR_PRIMARY });
    this.y -= 12;
  }

  public addHeading(text: string, size = 10.5): void {
    this.ensureSpace(size + 14);
    this.y -= 4;
    this.drawText(text, MARGIN, this.y - size, size, { bold: true, color: COLOR_DARK_HEADER });
    this.y -= size + 6;
  }

  public addParagraph(
    text: string,
    opts?: { fontSize?: number; bold?: boolean; italic?: boolean; color?: RGB; indent?: number; spaceAfter?: number },
  ): void {
    const fs = opts?.fontSize ?? 8.5;
    const lineH = fs * 1.32;
    const indent = opts?.indent ?? 0;
    const lines = wrapText(text, CONTENT_W - indent, fs, opts?.bold);
    for (const line of lines) {
      this.ensureSpace(lineH + 2);
      if (line) {
        this.drawText(line, MARGIN + indent, this.y - fs, fs, {
          bold: opts?.bold,
          italic: opts?.italic,
          color: opts?.color ?? COLOR_TEXT,
        });
      }
      this.y -= lineH;
    }
    this.y -= opts?.spaceAfter ?? 3;
  }

  public addAlertBox(severity: WarningSeverity, title: string, body: string): void {
    const style = BOX_STYLES[severity];
    const padX = 10;
    const padY = 6;
    const titleFs = 8.8;
    const bodyFs = 8.2;
    const innerW = CONTENT_W - 2 * padX - 4;
    const titleLines = wrapText(`${WARNING_SEVERITY_LABELS[severity]}: ${title}`, innerW, titleFs, true);
    const bodyLines = body ? wrapText(body, innerW, bodyFs, false) : [];
    const totalH =
      padY * 2 +
      titleLines.length * (titleFs * 1.3) +
      (bodyLines.length ? 3 + bodyLines.length * (bodyFs * 1.3) : 0);

    this.ensureSpace(totalH + 5);
    const boxBottom = this.y - totalH;
    this.drawRect(MARGIN, boxBottom, CONTENT_W, totalH, {
      fill: style.bg,
      stroke: style.border,
      lineWidth: 0.6,
    });
    this.drawRect(MARGIN, boxBottom, 4.5, totalH, { fill: style.border });

    let cy = this.y - padY;
    for (const tl of titleLines) {
      this.drawText(tl, MARGIN + padX + 2, cy - titleFs, titleFs, { bold: true, color: style.border });
      cy -= titleFs * 1.3;
    }
    if (bodyLines.length) {
      cy -= 3;
      for (const bl of bodyLines) {
        this.drawText(bl, MARGIN + padX + 2, cy - bodyFs, bodyFs, { color: COLOR_TEXT });
        cy -= bodyFs * 1.3;
      }
    }
    this.y = boxBottom - 6;
  }

  public addHighlightBox(text: string): void {
    const fs = 7.8;
    const lineH = fs * 1.3;
    const innerW = CONTENT_W - 18;
    const lines = wrapText(`• ${text}`, innerW, fs, true);
    const h = 8 + lines.length * lineH;
    this.ensureSpace(h + 4);
    const bottom = this.y - h;
    this.drawRect(MARGIN, bottom, CONTENT_W, h, {
      fill: COLOR_WARN_YELLOW_BG,
      stroke: COLOR_WARN_YELLOW_BORDER,
      lineWidth: 0.4,
    });
    this.drawRect(MARGIN, bottom, 3.5, h, { fill: COLOR_WARN_YELLOW_BORDER });
    let cy = this.y - 4;
    for (const l of lines) {
      this.drawText(l, MARGIN + 8, cy - fs, fs, { bold: true, color: COLOR_TEXT });
      cy -= lineH;
    }
    this.y = bottom - 3;
  }

  public addInfoBox(title: string, items: string[], opts?: { bg?: RGB; border?: RGB }): void {
    const bg = opts?.bg ?? COLOR_GRAY_BG;
    const border = opts?.border ?? COLOR_BORDER;
    const padX = 10;
    const padY = 6;
    const fs = 8;
    const lineH = fs * 1.32;
    const innerW = CONTENT_W - 2 * padX - 4;

    const wrappedItems = items.map((item) => wrapText(`• ${item}`, innerW, fs, false));
    const totalLines = wrappedItems.reduce((acc, ls) => acc + ls.length, 0);
    const totalH = padY * 2 + 14 + totalLines * lineH;

    if (totalH < PAGE_H - MARGIN - BOTTOM_Y - 20) {
      this.ensureSpace(totalH + 6);
      const boxBottom = this.y - totalH;
      this.drawRect(MARGIN, boxBottom, CONTENT_W, totalH, { fill: bg, stroke: border, lineWidth: 0.5 });
      this.drawRect(MARGIN, boxBottom, 3.5, totalH, { fill: border });
      let cy = this.y - padY;
      this.drawText(title, MARGIN + padX + 2, cy - 8.8, 8.8, { bold: true, color: COLOR_TEXT });
      cy -= 14;
      for (const lines of wrappedItems) {
        for (const l of lines) {
          this.drawText(l, MARGIN + padX + 2, cy - fs, fs, { color: COLOR_TEXT });
          cy -= lineH;
        }
      }
      this.y = boxBottom - 6;
    } else {
      this.addHeading(title, 9.2);
      for (const item of items) {
        this.addParagraph(`• ${item}`, { fontSize: fs, indent: 6, spaceAfter: 1.5 });
      }
    }
  }

  public addTable(
    headers: readonly string[],
    rows: readonly TableCellSpec[][],
    colWidths: readonly number[],
    opts?: { fontSize?: number; padX?: number; padY?: number },
  ): void {
    const fs = opts?.fontSize ?? 7.8;
    const padX = opts?.padX ?? 4;
    const padY = opts?.padY ?? 3.5;
    const lineH = fs * 1.28;

    const computeRowHeight = (cells: readonly TableCellSpec[], isHeader: boolean): { h: number; wrapped: Array<Array<{ text: string; bold: boolean; color: RGB }>> } => {
      let maxLines = 1;
      const wrapped: Array<Array<{ text: string; bold: boolean; color: RGB }>> = [];
      cells.forEach((cell, cIdx) => {
        const availW = colWidths[cIdx] - 2 * padX;
        const cellLines: Array<{ text: string; bold: boolean; color: RGB }> = [];
        if (cell.lines) {
          for (const span of cell.lines) {
            const w = wrapText(span.text, availW, fs, span.bold ?? isHeader);
            for (const line of w) {
              cellLines.push({
                text: line,
                bold: span.bold ?? isHeader,
                color: span.color ?? COLOR_TEXT,
              });
            }
          }
        } else {
          const w = wrapText(cell.text ?? "", availW, fs, cell.bold ?? isHeader);
          for (const line of w) {
            cellLines.push({
              text: line,
              bold: cell.bold ?? isHeader,
              color: cell.color ?? COLOR_TEXT,
            });
          }
        }
        maxLines = Math.max(maxLines, cellLines.length);
        wrapped.push(cellLines);
      });
      return { h: padY * 2 + maxLines * lineH, wrapped };
    };

    const headerCells: TableCellSpec[] = headers.map((text) => ({
      text,
      bold: true,
      bg: COLOR_TH_BG,
    }));
    const headerLayout = computeRowHeight(headerCells, true);

    const drawRow = (
      cells: readonly TableCellSpec[],
      layout: ReturnType<typeof computeRowHeight>,
    ) => {
      const rowBottom = this.y - layout.h;
      let cx = MARGIN;
      cells.forEach((cell, cIdx) => {
        const w = colWidths[cIdx];
        this.drawRect(cx, rowBottom, w, layout.h, {
          fill: cell.bg,
          stroke: COLOR_BORDER,
          lineWidth: 0.45,
        });
        let cy = this.y - padY;
        for (const line of layout.wrapped[cIdx]) {
          if (line.text) {
            this.drawText(line.text, cx + padX, cy - fs, fs, {
              bold: line.bold,
              color: line.color,
            });
          }
          cy -= lineH;
        }
        cx += w;
      });
      this.y = rowBottom;
    };

    this.ensureSpace(headerLayout.h + 18);
    drawRow(headerCells, headerLayout);

    for (const row of rows) {
      const rowLayout = computeRowHeight(row, false);
      if (this.y - rowLayout.h < BOTTOM_Y) {
        this.startPage();
        drawRow(headerCells, headerLayout);
      }
      drawRow(row, rowLayout);
    }
    this.y -= 6;
  }

  public build(): Uint8Array {
    // Add page footers on every page
    const totalPages = this.pages.length;
    this.pages.forEach((cmds, idx) => {
      const footerLine = `${BRAND_NAME}  |  Versi aturan ${CALCULATOR_RULE_VERSION}  |  Halaman ${idx + 1} dari ${totalPages}`;
      cmds.push(
        `0.400 0.400 0.400 rg BT /F1 7.5 Tf ${MARGIN.toFixed(2)} 18.00 Td ${pdfStringHex(footerLine)} Tj ET`,
      );
    });

    const logoBytes = base64ToUint8Array(BRAND_LOGO_JPEG_BASE64);
    // Objects:
    // 1: Catalog, 2: Pages, 3: F1 Helvetica, 4: F2 Helvetica-Bold, 5: F3 Helvetica-Oblique, 6: ImLogo
    // Then for each page i: (7 + 2*i) = Page, (8 + 2*i) = Contents
    const objects: Array<Uint8Array> = [];
    const encoder = new TextEncoder();
    const enc = (s: string) => encoder.encode(s);

    const pageObjIds: number[] = [];
    for (let i = 0; i < totalPages; i += 1) {
      pageObjIds.push(7 + 2 * i);
    }

    objects.push(enc(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`));
    objects.push(
      enc(
        `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${totalPages} >>\nendobj\n`,
      ),
    );
    objects.push(
      enc(`3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n`),
    );
    objects.push(
      enc(`4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n`),
    );
    objects.push(
      enc(`5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>\nendobj\n`),
    );

    // Object 6: JPEG XObject
    const imgHeader = enc(
      `6 0 obj\n<< /Type /XObject /Subtype /Image /Width ${BRAND_LOGO_JPEG_WIDTH} /Height ${BRAND_LOGO_JPEG_HEIGHT} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${logoBytes.length} >>\nstream\n`,
    );
    const imgFooter = enc(`\nendstream\nendobj\n`);
    const imgObj = new Uint8Array(imgHeader.length + logoBytes.length + imgFooter.length);
    imgObj.set(imgHeader, 0);
    imgObj.set(logoBytes, imgHeader.length);
    imgObj.set(imgFooter, imgHeader.length + logoBytes.length);
    objects.push(imgObj);

    for (let i = 0; i < totalPages; i += 1) {
      const pageId = 7 + 2 * i;
      const contentId = 8 + 2 * i;
      const streamBytes = enc(this.pages[i].join("\n"));
      objects.push(
        enc(
          `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> /XObject << /ImLogo 6 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`,
        ),
      );
      const cHead = enc(`${contentId} 0 obj\n<< /Length ${streamBytes.length} >>\nstream\n`);
      const cFoot = enc(`\nendstream\nendobj\n`);
      const cObj = new Uint8Array(cHead.length + streamBytes.length + cFoot.length);
      cObj.set(cHead, 0);
      cObj.set(streamBytes, cHead.length);
      cObj.set(cFoot, cHead.length + streamBytes.length);
      objects.push(cObj);
    }

    const header = enc("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
    const offsets: number[] = [0];
    let totalLen = header.length;
    for (const obj of objects) {
      offsets.push(totalLen);
      totalLen += obj.length;
    }

    const xrefOffset = totalLen;
    const xrefLines = [
      `xref\n0 ${objects.length + 1}\n`,
      "0000000000 65535 f \n",
      ...offsets.slice(1).map((off) => `${String(off).padStart(10, "0")} 00000 n \n`),
    ];
    const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
    const tailBytes = enc(xrefLines.join("") + trailer);

    const pdf = new Uint8Array(totalLen + tailBytes.length);
    let pos = 0;
    pdf.set(header, pos);
    pos += header.length;
    for (const obj of objects) {
      pdf.set(obj, pos);
      pos += obj.length;
    }
    pdf.set(tailBytes, pos);
    return pdf;
  }
}

// ============================================================================
// High-Level Report Builders
// ============================================================================

function categoryRgb(cat: EvaluationCategory | null): RGB {
  if (!cat) return COLOR_MUTED;
  return hexToRgb(CATEGORY_COLORS[cat] ?? "#6c757d");
}

function buildSinglePatientPdf(
  result: CalculatorResult,
  evaluation: EvaluationResult | null,
  generatedAt: Date,
): Uint8Array {
  const pdf = new PdfBuilder();
  const abName = ANTIBIOTIC_LABELS[result.input.antibiotic];
  const code = result.input.patientLabel || "-";
  const title = evaluation
    ? "Laporan Evaluasi Pemberian Antibiotik Neonatus"
    : "Laporan Rekomendasi Dosis Antibiotik Neonatus";

  pdf.drawBrandingHeader(title, formatIndonesianTimestamp(generatedAt));

  // Collect prose segments for first-occurrence abbreviation expansion
  const proseSegments: string[] = [
    `Fungsi ginjal: ${result.renalStatusText}`,
    ...result.recommendationWarnings.flatMap((w) => [w.title, w.message]),
  ];

  // Patient metadata table (clean 4-column key/value grid)
  pdf.addTable(
    ["Parameter Pasien", "Nilai", "Parameter Pasien", "Nilai"],
    [
      [
        { text: "Kode pasien", bold: true },
        { text: code },
        { text: "Antibiotik", bold: true },
        { text: abName },
      ],
      [
        { text: "Usia gestasi lahir", bold: true },
        { text: formatAgeWeeks(result.gestationalAgeTotalWeeks) },
        { text: "Usia pascalahir", bold: true },
        { text: `${result.input.postnatalAgeDays} hari` },
      ],
      [
        { text: "Usia pascamenstruasi (PMA)", bold: true },
        { text: formatAgeWeeks(result.pmaWeeks) },
        { text: "Berat badan", bold: true },
        { text: `${formatNumber(result.input.currentWeightKg)} kg` },
      ],
      [
        { text: "Fungsi ginjal", bold: true },
        { text: result.renalStatusText },
        { text: "Kondisi khusus", bold: true },
        {
          text:
            [
              result.input.therapeuticHypothermia && "Hipotermia terapeutik",
              result.input.coxInhibitorTherapy && "Indometasin/ibuprofen",
              result.input.severeSepsisOrHighRiskInfection && "Dugaan sepsis berat",
            ]
              .filter(Boolean)
              .join("; ") || "Tidak ada",
        },
      ],
    ],
    [155, 225, 165, CONTENT_W - 545],
    { fontSize: 8.2, padX: 5, padY: 3.5 },
  );

  // Warnings
  for (const w of result.recommendationWarnings) {
    pdf.addAlertBox(w.severity, w.title, w.message);
  }

  // Recommendation Table
  pdf.addHeading("Rekomendasi Dosis & Frekuensi menurut Empat Rujukan");
  const recRows: TableCellSpec[][] = REFERENCE_ORDER.map((refCode) => {
    const reg = result.references[refCode];
    const marker = reg.marker ? ` ${reg.marker}` : "";
    const perKgText = `${formatRange(reg.doseMinMgPerKg, reg.doseMaxMgPerKg, "mg/kg")}${
      reg.basis === "harian" ? ", diturunkan dari dosis harian" : ""
    }`;
    const dailyLines: StyledSpan[] = [
      { text: formatRange(reg.dailyMinMgPerKg, reg.dailyMaxMgPerKg, "mg/kg/hari") },
      ...(reg.basis === "pemberian"
        ? [{ text: "(diturunkan dari dosis dan interval)", color: COLOR_MUTED }]
        : []),
    ];
    return [
      { text: `${reg.name}${marker}`, bold: true },
      {
        lines: [
          { text: formatRange(reg.doseMinMg, reg.doseMaxMg, "mg"), bold: true },
          { text: `(${perKgText})`, color: COLOR_MUTED },
        ],
      },
      { text: formatIntervalRange(reg.intervalMinHours, reg.intervalMaxHours) },
      { lines: dailyLines },
      { text: reg.text },
    ];
  });
  pdf.addTable(
    ["Rujukan", "Dosis per pemberian", "Frekuensi", "Dosis harian", "Bunyi rujukan"],
    recRows,
    [135, 165, 95, 160, CONTENT_W - 555],
    { fontSize: 8 },
  );

  // Footnotes below recommendation table
  const markersUsed = REFERENCE_ORDER.map((c) => result.references[c].marker).filter(
    (m, i, arr): m is "†" | "‡" => Boolean(m) && arr.indexOf(m) === i,
  );
  for (const m of markersUsed) {
    pdf.addParagraph(`${m} ${MARKER_NOTES[m]}`, { fontSize: 7.8, color: COLOR_MUTED, spaceAfter: 1.5 });
    proseSegments.push(`${m} ${MARKER_NOTES[m]}`);
  }
  pdf.addParagraph(
    "Setiap rujukan dinilai sendiri-sendiri, tanpa menggabungkan dosis dari satu rujukan dengan interval dari rujukan lain. " +
      "Angka yang tidak ditulis langsung oleh rujukan (dosis per pemberian dari dosis harian, atau dosis harian dari dosis dan interval) diberi keterangan diturunkan.",
    { fontSize: 7.8, color: COLOR_MUTED, spaceAfter: 1.5 },
  );
  pdf.addParagraph(
    "PPK dan PNPK tidak membedakan usia gestasi atau usia pascalahir. Formularium IDAI menyesuaikan menurut berat badan, " +
      "usia pascalahir, atau usia koreksi; ANMF menurut usia pascamenstruasi dan usia pascalahir.",
    { fontSize: 7.8, color: COLOR_MUTED, spaceAfter: 5 },
  );

  // Evaluation section (only for PDF Evaluasi Pemberian)
  if (evaluation) {
    pdf.addHeading("Evaluasi Pemberian");
    const summaryBullets = REFERENCE_ORDER.map((refCode) => {
      const t = evaluation.targets[refCode];
      const reg = result.references[refCode];
      const marker = reg.marker ? ` ${reg.marker}` : "";
      return `${reg.name}${marker}: dosis per pemberian ${t.dose.formattedText}; frekuensi ${t.frequency.formattedText}; dosis harian ${t.daily.formattedText}`;
    });

    if (result.renalCriteriaMet.length > 0) {
      if (evaluation.extremeCheck === "atas" && evaluation.extremeWarningMessage) {
        pdf.addAlertBox("bahaya", "Dosis di atas rentang semua rujukan", evaluation.extremeWarningMessage);
      }
      pdf.addAlertBox(
        "info",
        evaluation.summaryTitle,
        "Semua rujukan meminta penyesuaian dari kadar obat pada gangguan ginjal. Lihat kotak peringatan dan catatan rujukan.",
      );
    } else {
      const bodyParts = [];
      if (evaluation.extremeCheck === "atas" && evaluation.extremeWarningMessage) {
        bodyParts.push(evaluation.extremeWarningMessage);
      }
      bodyParts.push(...summaryBullets);
      if (evaluation.summarySeverity !== "sesuai") {
        bodyParts.push(
          "Ketidaksesuaian dengan rujukan tidak selalu berarti kesalahan peresepan; fungsi ginjal, kadar obat, dan kondisi klinis tidak dinilai.",
        );
      }
      pdf.addAlertBox(evaluation.summarySeverity, evaluation.summaryTitle, bodyParts.join("\n"));
    }

    const manualStr =
      evaluation.input.hasManual &&
      evaluation.input.manualDoseMinMg !== null &&
      evaluation.input.manualDoseMaxMg !== null &&
      evaluation.input.manualIntervalMinHours !== null &&
      evaluation.input.manualIntervalMaxHours !== null
        ? ` Hitung manual: ${formatRange(evaluation.input.manualDoseMinMg, evaluation.input.manualDoseMaxMg, "mg")}, ${formatIntervalRange(evaluation.input.manualIntervalMinHours, evaluation.input.manualIntervalMaxHours)}.`
        : "";
    pdf.addParagraph(
      `Pemberian aktual: ${formatNumber(evaluation.input.actualDoseMg)} mg (${formatNumber(round3(evaluation.actualDoseMgPerKg))} mg/kg) ` +
        `${formatIntervalHours(evaluation.input.actualIntervalHours)} = ${formatNumber(round3(evaluation.actualDailyMgPerKg))} mg/kg/hari.${manualStr}`,
      { fontSize: 8.5, bold: true, spaceAfter: 4 },
    );

    const evalHeaders = [
      "Rujukan",
      "Regimen rujukan",
      "Dosis aktual terhadap rujukan",
      "Frekuensi aktual terhadap rujukan",
      "Dosis harian aktual terhadap rujukan",
      ...(evaluation.input.hasManual
        ? ["Dosis hitung manual terhadap rujukan", "Frekuensi hitung manual terhadap rujukan"]
        : []),
    ];
    const evalWidths = evaluation.input.hasManual
      ? [90, 125, 110, 120, 110, 105, CONTENT_W - 660]
      : [115, 155, 160, 180, CONTENT_W - 610];

    const evalRows: TableCellSpec[][] = REFERENCE_ORDER.map((refCode) => {
      const reg = result.references[refCode];
      const t = evaluation.targets[refCode];
      const marker = reg.marker ? ` ${reg.marker}` : "";
      const row: TableCellSpec[] = [
        { text: `${reg.name}${marker}`, bold: true },
        {
          lines: [
            {
              text: `${formatRange(reg.doseMinMg, reg.doseMaxMg, "mg")} (${formatRange(reg.doseMinMgPerKg, reg.doseMaxMgPerKg, "mg/kg")})`,
            },
            { text: formatIntervalRange(reg.intervalMinHours, reg.intervalMaxHours) },
            { text: formatRange(reg.dailyMinMgPerKg, reg.dailyMaxMgPerKg, "mg/kg/hari") },
          ],
        },
        { text: t.dose.formattedText, bold: true, color: categoryRgb(t.dose.category) },
        { text: t.frequency.formattedText, bold: true, color: categoryRgb(t.frequency.category) },
        { text: t.daily.formattedText, bold: true, color: categoryRgb(t.daily.category) },
      ];
      if (evaluation.input.hasManual && t.manualDose && t.manualFrequency) {
        row.push(
          { text: t.manualDose.formattedText, bold: true, color: categoryRgb(t.manualDose.category) },
          {
            text: t.manualFrequency.formattedText,
            bold: true,
            color: categoryRgb(t.manualFrequency.category),
          },
        );
      }
      return row;
    });
    pdf.addTable(evalHeaders, evalRows, evalWidths, { fontSize: 7.5 });
  }

  // Catatan rujukan
  pdf.addHeading("Catatan rujukan", 9.5);
  for (const refCode of REFERENCE_ORDER) {
    const reg = result.references[refCode];
    const markerNote = reg.marker ? MARKER_NOTES[reg.marker] : "";
    const filteredNotes = reg.notes.filter((n) => !markerNote || !n.startsWith(markerNote));
    if (filteredNotes.length > 0) {
      pdf.addParagraph(`${reg.name}:`, { fontSize: 8.2, bold: true, spaceAfter: 1 });
      for (const n of filteredNotes) {
        pdf.addParagraph(`• ${n}`, { fontSize: 8, indent: 10, spaceAfter: 1.5 });
        proseSegments.push(n);
      }
    }
  }
  if (result.renalNotes.length > 0) {
    pdf.addParagraph("Gangguan ginjal (catatan rujukan):", { fontSize: 8.2, bold: true, spaceAfter: 1 });
    for (const n of result.renalNotes) {
      pdf.addParagraph(`• ${n}`, { fontSize: 8, indent: 10, spaceAfter: 1.5 });
      proseSegments.push(n);
    }
  }

  // Catatan Referensi Tambahan
  const addItems = result.additionalReferenceNotes.map((item) => `${item.name}: ${item.note}`);
  proseSegments.push(...addItems);
  pdf.addInfoBox("Catatan Referensi Tambahan (tidak dipakai sebagai pembanding)", addItems);

  // Kotak Rujukan
  const refItems = [
    ...REFERENCE_ORDER.map((refCode) => {
      const reg = result.references[refCode];
      const marker = reg.marker ? ` ${reg.marker}` : "";
      return `${reg.name}${marker}: ${reg.source}.`;
    }),
    "Cara penilaian: pemberian dinilai Sesuai bila berada di dalam rentang yang tertulis di rujukan, tanpa toleransi; " +
      "rujukan bernilai tunggal dinilai terhadap nilai itu. Ketidaksesuaian dengan rujukan tidak selalu berarti kesalahan peresepan; " +
      "fungsi ginjal, kadar obat, dan kondisi klinis tidak dinilai.",
    `Peringatan tambahan: ${SUPPORTING_WARNING_REFERENCES.join(" ")}`,
  ];
  proseSegments.push(...refItems);
  pdf.addInfoBox("Rujukan", refItems, { bg: hexToRgb("#F8F9FA") });

  // Legend & Abbreviations
  pdf.addParagraph(
    "Arti warna: PERINGATAN (merah) perlu diperiksa atau ditindaklanjuti segera · PERHATIAN (kuning) perlu dipertimbangkan · INFORMASI (biru) informasi · SESUAI (hijau) sesuai rujukan.",
    { fontSize: 7.8, color: COLOR_MUTED, spaceAfter: 3 },
  );

  const fullTextForAbbr = [
    ...proseSegments,
    ...REFERENCE_ORDER.map((c) => `${result.references[c].name} ${result.references[c].text}`),
    "PMA SCr DPJP",
  ].join(" ");
  const { used } = expandAbbreviationsAcrossSegments([fullTextForAbbr]);
  if (used.length > 0) {
    const abbrList = used
      .map((u) => `${u.abbr} = ${u.expansion}${u.note ? ` (${u.note})` : ""}`)
      .join("; ");
    pdf.addParagraph(
      `Keterangan singkatan: ${abbrList}. Frekuensi ditulis sebagai "tiap X jam" (interval antardosis).`,
      { fontSize: 7.6, color: COLOR_MUTED, spaceAfter: 4 },
    );
  }

  pdf.addParagraph(`${PDF_CLINICAL_DISCLAIMER} Versi aturan ${CALCULATOR_RULE_VERSION}.`, {
    fontSize: 7.6,
    color: COLOR_MUTED,
    spaceAfter: 2,
  });

  return pdf.build();
}

export function buildRecommendationPdf(
  result: CalculatorResult,
  generatedAt: Date = new Date(),
): Uint8Array {
  return buildSinglePatientPdf(result, null, generatedAt);
}

export function buildEvaluationPdf(
  result: CalculatorResult,
  evaluation: EvaluationResult,
  generatedAt: Date = new Date(),
): Uint8Array {
  return buildSinglePatientPdf(result, evaluation, generatedAt);
}

export function buildBatchSummaryPdf(
  batch: BatchProcessingResult,
  generatedAt: Date = new Date(),
): Uint8Array {
  const pdf = new PdfBuilder();
  pdf.drawBrandingHeader(
    "Ringkasan Evaluasi Dosis & Frekuensi Antibiotik Neonatus (Batch)",
    formatIndonesianTimestamp(generatedAt),
  );

  pdf.addTable(
    ["Baris data dibaca", "Diproses", "Dilewati", "Versi aturan"],
    [
      [
        { text: String(batch.totalDataRowsRead) },
        { text: String(batch.processedCount) },
        { text: String(batch.skippedCount) },
        { text: CALCULATOR_RULE_VERSION },
      ],
    ],
    [190, 190, 190, CONTENT_W - 570],
    { fontSize: 8.2 },
  );

  pdf.addHeading("Kesesuaian dengan Setiap Rujukan");
  const summaryRows: TableCellSpec[][] = batch.compactSummary.map((row) =>
    row.map((cell) => ({ text: String(cell) })),
  );
  pdf.addTable(
    [
      "Kelompok",
      "Metrik",
      "Rujukan",
      "Dinilai (n)",
      "Sesuai",
      "Di atas rentang / lebih sering",
      "Di bawah rentang / lebih jarang",
      "Tidak dapat dinilai",
    ],
    summaryRows,
    [76, 108, 120, 58, 95, 115, 115, CONTENT_W - 687],
    { fontSize: 7.2, padX: 3, padY: 2.5 },
  );

  pdf.addHeading("Arah Penyimpangan terhadap Rentang Rujukan");
  const devRows: TableCellSpec[][] = batch.statistics.deviations.map((u) => [
    { text: u.antibiotic },
    { text: u.label },
    { text: REFERENCE_NAMES[u.reference] },
    { text: String(u.n) },
    { text: `${u.nAbove} / ${u.nBelow}` },
    { text: u.enough && u.pValue !== null ? (u.testName ?? "-") : "-" },
    { text: u.pValue !== null ? formatPValueHtmlSafe(u.pValue) : "-" },
    { text: formatDeviationConclusion(u) },
  ]);
  pdf.addTable(
    ["Antibiotik", "Metrik", "Rujukan", "n", "Di atas / di bawah", "Uji", "Nilai p", "Kesimpulan"],
    devRows.length > 0 ? devRows : [[{ text: "Tidak ada data." }]],
    [70, 95, 110, 32, 78, 105, 58, CONTENT_W - 548],
    { fontSize: 7.2, padX: 3, padY: 2.5 },
  );

  pdf.addHeading("Perbandingan antar Rujukan (McNemar, terhadap PPK)");
  const mcRows: TableCellSpec[][] = batch.statistics.mcnemar
    .filter((mc) => mc.enough)
    .map((mc) => [
      { text: mc.group },
      { text: mc.label },
      { text: REFERENCE_NAMES[mc.reference] },
      { text: String(mc.n) },
      { text: String(mc.bothCompliant) },
      { text: String(mc.ppkOnly) },
      { text: String(mc.otherOnly) },
      { text: String(mc.neitherCompliant) },
      { text: mc.method ?? "" },
      { text: mc.pValue !== null ? formatPValueHtmlSafe(mc.pValue) : "-" },
      { text: formatMcNemarConclusion(mc) },
    ]);
  pdf.addTable(
    [
      "Kelompok",
      "Metrik",
      "Pembanding",
      "N",
      "Keduanya",
      "Hanya PPK",
      "Hanya pembanding",
      "Tidak keduanya",
      "Uji",
      "Nilai p",
      "Kesimpulan",
    ],
    mcRows.length > 0 ? mcRows : [[{ text: "Tidak ada data." }]],
    [66, 86, 95, 28, 46, 48, 56, 52, 95, 48, CONTENT_W - 620],
    { fontSize: 6.9, padX: 2.5, padY: 2.5 },
  );

  const criticalPatientWarnings = batch.records.flatMap((rec) =>
    rec.warnings
      .filter((w) => w.label === "PERINGATAN")
      .map((w) => `${rec.patientCode}: ${w.text}`),
  );
  if (criticalPatientWarnings.length > 0 || batch.skippedWarnings.length > 0) {
    pdf.addHeading("Peringatan");
    for (const msg of [...criticalPatientWarnings, ...batch.skippedWarnings]) {
      pdf.addParagraph(`• ${msg}`, { fontSize: 7.6, indent: 6, spaceAfter: 1.5 });
    }
  }

  pdf.addHeading("Interpretasi Hasil & Kesimpulan", 11);
  for (const sec of batch.interpretations) {
    pdf.addHeading(sec.title, 9.2);
    for (const item of sec.items) {
      if (item.type === "penting") {
        pdf.addHighlightBox(item.text);
      } else if (item.type === "poin") {
        pdf.addParagraph(`• ${item.text}`, { fontSize: 7.8, indent: 8, spaceAfter: 1.5 });
      } else {
        pdf.addParagraph(item.text, { fontSize: 7.8, color: COLOR_MUTED, spaceAfter: 2 });
      }
    }
  }

  pdf.addHeading("Keterangan istilah", 9.2);
  for (const [term, meaning] of BATCH_GLOSSARY_TERMS) {
    pdf.addParagraph(`${term}: ${meaning}`, { fontSize: 7.5, indent: 6, spaceAfter: 1 });
  }

  pdf.addParagraph(
    `Alat bantu keputusan klinis, bukan pengganti penilaian apoteker klinis dan DPJP. Versi aturan ${CALCULATOR_RULE_VERSION}.`,
    { fontSize: 7.6, color: COLOR_MUTED, spaceAfter: 2 },
  );

  return pdf.build();
}

function safeFilenamePart(text: string | undefined): string {
  const cleaned = (text || "pasien").trim().replace(/[^A-Za-z0-9_-]+/g, "_");
  return cleaned || "pasien";
}

function stampSlug(date: Date = new Date()): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}${two(date.getMonth() + 1)}${two(date.getDate())}_${two(date.getHours())}${two(date.getMinutes())}${two(date.getSeconds())}`;
}

export function triggerPdfDownload(bytes: Uint8Array, filename: string): void {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

export function downloadRecommendationPdf(result: CalculatorResult): void {
  const now = new Date();
  const ab = ANTIBIOTIC_LABELS[result.input.antibiotic];
  const filename = `laporan_rekomendasi_${safeFilenamePart(result.input.patientLabel)}_${ab}_${stampSlug(now)}.pdf`;
  triggerPdfDownload(buildRecommendationPdf(result, now), filename);
}

export function downloadEvaluationPdf(
  result: CalculatorResult,
  evaluation: EvaluationResult,
): void {
  const now = new Date();
  const ab = ANTIBIOTIC_LABELS[result.input.antibiotic];
  const filename = `laporan_evaluasi_${safeFilenamePart(result.input.patientLabel)}_${ab}_${stampSlug(now)}.pdf`;
  triggerPdfDownload(buildEvaluationPdf(result, evaluation, now), filename);
}

export function downloadBatchSummaryPdf(batch: BatchProcessingResult): void {
  const now = new Date();
  const filename = `ringkasan_evaluasi_batch_${stampSlug(now)}.pdf`;
  triggerPdfDownload(buildBatchSummaryPdf(batch, now), filename);
}
