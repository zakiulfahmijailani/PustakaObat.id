import { ABBREVIATIONS } from "./constants";
import type { MeasureEvaluation } from "./types";

/**
 * Formats a number in Indonesian notation: integers without decimals, otherwise up to 3 decimals
 * with trailing zeros stripped and decimal comma.
 */
export function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "-";
  const roundedInt = Math.round(value);
  if (Math.abs(value - roundedInt) < 1e-9) {
    return String(roundedInt);
  }
  return value
    .toFixed(3)
    .replace(/0+$/, "")
    .replace(/\.$/, "")
    .replace(".", ",");
}

/** Rounds to 3 decimal places matching Python's round(x, 3) for standard display values. */
export function round3(value: number): number {
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

/** Formats percentages: 1 decimal place, or 2 decimal places when 0 < |p| < 0.1. */
export function formatPercent(percent: number): string {
  const abs = Math.abs(percent);
  const str = abs > 0 && abs < 0.1 ? abs.toFixed(2) : abs.toFixed(1);
  return `${str.replace(".", ",")}%`;
}

/** Formats gestational or postmenstrual age in weeks as "W minggu" or "W minggu D hari". */
export function formatAgeWeeks(weeks: number): string {
  const totalDays = Math.round(weeks * 7);
  const w = Math.floor(totalDays / 7);
  const d = totalDays % 7;
  return d ? `${w} minggu ${d} hari` : `${w} minggu`;
}

export function formatIntervalHours(hours: number): string {
  return `tiap ${hours} jam`;
}

export function formatIntervalRange(
  minHours: number | null | undefined,
  maxHours: number | null | undefined,
): string {
  if (minHours === null || minHours === undefined || maxHours === null || maxHours === undefined) {
    return "-";
  }
  return minHours === maxHours ? `tiap ${minHours} jam` : `tiap ${minHours}-${maxHours} jam`;
}

export function formatRange(
  min: number | null | undefined,
  max: number | null | undefined,
  unit = "",
): string {
  if (min === null || min === undefined || max === null || max === undefined) return "-";
  const suffix = unit ? ` ${unit}` : "";
  if (Math.abs(min - max) < 1e-9) {
    return `${formatNumber(min)}${suffix}`;
  }
  return `${formatNumber(min)}-${formatNumber(max)}${suffix}`;
}

/** Formats a single measure evaluation result matching v22 reference `_teks_hasil_nilai`. */
export function formatMeasureText(evaluation: MeasureEvaluation): string {
  const category = evaluation.category;
  if (!category) return "-";
  if (category === "Tidak dapat dinilai") {
    return evaluation.reason ? `${category} (${evaluation.reason})` : category;
  }
  if (category === "Sesuai") return category;

  const diff = evaluation.difference ?? 0;
  const sign = diff > 0 ? "+" : "-";
  let text = `${sign}${formatNumber(round3(Math.abs(diff)))} ${evaluation.unit}; ${sign}${formatPercent(evaluation.percent ?? 0)}`;

  if (evaluation.referenceInterval && evaluation.actualInterval !== undefined) {
    const [rmin, rmax] = evaluation.referenceInterval;
    const iv = evaluation.actualInterval;
    if (Array.isArray(iv)) {
      text += `; hitung manual ${formatIntervalRange(iv[0], iv[1])}, rujukan ${formatIntervalRange(rmin, rmax)}`;
    } else {
      const boundary = category === "Lebih sering" ? rmin : rmax;
      const relation = category === "Lebih sering" ? "lebih pendek" : "lebih panjang";
      text += `; interval ${iv} jam ${relation} dari ${boundary} jam`;
    }
  }
  return `${category} (${text})`;
}

const INDONESIAN_MONTHS = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
] as const;

/** Formats date/time as e.g. "2 Desember 2026, pukul 20.45". */
export function formatIndonesianTimestamp(date: Date = new Date()): string {
  const day = date.getDate();
  const month = INDONESIAN_MONTHS[date.getMonth()];
  const year = date.getFullYear();
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${day} ${month} ${year}, pukul ${hh}.${mm}`;
}

/** Replaces symbols unsupported by built-in WinAnsi PDF fonts while preserving † and ‡. */
export function replaceUnsupportedPdfGlyphs(text: string): string {
  return text
    .replaceAll("★", "•")
    .replaceAll("≥", ">=")
    .replaceAll("≤", "<=")
    .replaceAll("−", "-");
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function abbreviationRegex(abbr: string): RegExp {
  return new RegExp(`(?<![A-Za-z0-9])${escapeRegExp(abbr)}(?![A-Za-z0-9])`);
}

/** Returns all abbreviation entries from `ABBREVIATIONS` that appear in `text`. */
export function collectUsedAbbreviations(
  text: string,
): Array<{ abbr: string; expansion: string; note: string }> {
  const used: Array<{ abbr: string; expansion: string; note: string }> = [];
  for (const [abbr, expansion, note] of ABBREVIATIONS) {
    if (abbreviationRegex(abbr).test(text)) {
      used.push({ abbr, expansion, note });
    }
  }
  return used;
}

/**
 * Expands the first occurrence of each abbreviation across a sequence of plain-text segments
 * (mirroring v22 reference `_perjelas_singkatan`) and returns the list of used abbreviations.
 */
export function expandAbbreviationsAcrossSegments(segments: string[]): {
  segments: string[];
  used: Array<{ abbr: string; expansion: string; note: string }>;
} {
  const out = [...segments];
  const used: Array<{ abbr: string; expansion: string; note: string }> = [];

  for (const [abbr, expansion, note] of ABBREVIATIONS) {
    const regex = abbreviationRegex(abbr);
    const alreadyParenRegex = new RegExp(`\\(\\s*${escapeRegExp(abbr)}\\s*\\)`);
    let expanded = false;
    let found = false;

    for (let i = 0; i < out.length; i += 1) {
      const seg = out[i];
      if (!seg || !regex.test(seg)) continue;
      if (!found) {
        found = true;
        used.push({ abbr, expansion, note });
      }
      if (expanded) continue;
      expanded = true;
      if (alreadyParenRegex.test(seg)) continue;
      out[i] = seg.replace(regex, `${expansion} (${abbr})`);
    }
  }

  return { segments: out, used };
}
