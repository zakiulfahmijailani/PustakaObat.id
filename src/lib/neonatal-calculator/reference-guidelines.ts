import {
  DAY_7_BOUNDARY_NOTE,
  MARKER_NOTES,
  MARKER_NOT_NEONATE,
  MARKER_PPK_SYOK,
  REFERENCE_NAMES,
  SOURCE_IDAI,
  SOURCE_PNPK,
  SOURCE_PPK,
  SOURCE_PPK_SYOK,
} from "./constants";
import { formatIntervalRange, formatNumber } from "./formatters";
import { completedWeeks } from "./pma";
import type {
  Antibiotic,
  ReferenceCode,
  ReferenceRegimen,
  RegimenBasis,
} from "./types";

export function buildRegimen(params: {
  code: ReferenceCode;
  weightKg: number;
  basis?: RegimenBasis;
  doseMinMgPerKg?: number;
  doseMaxMgPerKg?: number;
  intervalMinHours: number;
  intervalMaxHours: number;
  dailyMinMgPerKg?: number;
  dailyMaxMgPerKg?: number;
  text: string;
  notes?: string[];
  source: string;
  marker?: "" | "†" | "‡";
  available?: boolean;
  unavailableReason?: string;
}): ReferenceRegimen {
  const available = params.available ?? true;
  const basis = params.basis ?? "pemberian";
  const imin = params.intervalMinHours;
  const imax = params.intervalMaxHours;

  let doseMinMgPerKg = params.doseMinMgPerKg ?? 0;
  let doseMaxMgPerKg = params.doseMaxMgPerKg ?? 0;
  let dailyMinMgPerKg = params.dailyMinMgPerKg ?? 0;
  let dailyMaxMgPerKg = params.dailyMaxMgPerKg ?? 0;

  if (available) {
    if (basis === "pemberian") {
      dailyMinMgPerKg = (doseMinMgPerKg * 24) / imax;
      dailyMaxMgPerKg = (doseMaxMgPerKg * 24) / imin;
    } else {
      doseMinMgPerKg = (dailyMinMgPerKg * imin) / 24;
      doseMaxMgPerKg = (dailyMaxMgPerKg * imax) / 24;
    }
  }

  return {
    code: params.code,
    name: REFERENCE_NAMES[params.code],
    available,
    unavailableReason: params.unavailableReason ?? "",
    doseMinMgPerKg,
    doseMaxMgPerKg,
    doseMinMg: doseMinMgPerKg * params.weightKg,
    doseMaxMg: doseMaxMgPerKg * params.weightKg,
    intervalMinHours: imin,
    intervalMaxHours: imax,
    dailyMinMgPerKg,
    dailyMaxMgPerKg,
    basis,
    text: params.text,
    notes: [...(params.notes ?? [])],
    source: params.source,
    marker: params.marker ?? "",
  };
}

export function ppkRegimen(antibiotic: Antibiotic, weightKg: number): ReferenceRegimen {
  if (antibiotic === "gentamisin") {
    return buildRegimen({
      code: "PPK",
      weightKg,
      doseMinMgPerKg: 5,
      doseMaxMgPerKg: 5,
      intervalMinHours: 24,
      intervalMaxHours: 48,
      text: "5 mg/kg per pemberian, tiap 24-48 jam",
      notes: [
        "PPK Sepsis Neonatal (2017), lini I: gentamisin 5 mg/kg per pemberian, interval 24-48 jam. " +
          "PPK tidak memuat tabel interval menurut usia gestasi atau usia pascalahir.",
      ],
      source: SOURCE_PPK,
    });
  }
  if (antibiotic === "amikasin") {
    return buildRegimen({
      code: "PPK",
      weightKg,
      doseMinMgPerKg: 15,
      doseMaxMgPerKg: 15,
      intervalMinHours: 24,
      intervalMaxHours: 24,
      text: "15 mg/kg per pemberian, tiap 24 jam",
      notes: [
        "PPK Sepsis Neonatal (2017), lini III: amikasin 15 mg/kg per pemberian, tiap 24 jam.",
      ],
      source: SOURCE_PPK,
    });
  }
  return buildRegimen({
    code: "PPK",
    weightKg,
    basis: "harian",
    intervalMinHours: 6,
    intervalMaxHours: 8,
    dailyMinMgPerKg: 40,
    dailyMaxMgPerKg: 60,
    text: "40-60 mg/kg/hari dalam 3-4 dosis",
    marker: MARKER_PPK_SYOK,
    notes: [
      MARKER_NOTES[MARKER_PPK_SYOK],
      "3-4 dosis per hari = tiap 6-8 jam. Dosis per pemberian 10-20 mg/kg diturunkan dari dosis harian " +
        "(40 mg/kg/hari dibagi 4 sampai 60 mg/kg/hari dibagi 3).",
    ],
    source: SOURCE_PPK_SYOK,
  });
}

export function pnpkRegimen(antibiotic: Antibiotic, weightKg: number): ReferenceRegimen {
  if (antibiotic === "gentamisin") {
    return buildRegimen({
      code: "PNPK",
      weightKg,
      basis: "harian",
      intervalMinHours: 24,
      intervalMaxHours: 24,
      dailyMinMgPerKg: 5,
      dailyMaxMgPerKg: 7.5,
      text: "5-7,5 mg/kg/hari dalam 1 dosis",
      notes: [
        "PNPK (2021) Tabel 6: gentamisin 5-7,5 mg/kg/hari dalam 1 dosis (tiap 24 jam). PNPK tidak membedakan neonatus.",
      ],
      source: SOURCE_PNPK,
    });
  }
  if (antibiotic === "amikasin") {
    return buildRegimen({
      code: "PNPK",
      weightKg,
      basis: "harian",
      intervalMinHours: 24,
      intervalMaxHours: 24,
      dailyMinMgPerKg: 15,
      dailyMaxMgPerKg: 20,
      text: "15-20 mg/kg/hari dalam 1 dosis",
      notes: [
        "PNPK (2021) Tabel 6: amikasin 15-20 mg/kg/hari dalam 1 dosis (tiap 24 jam). PNPK tidak membedakan neonatus.",
      ],
      source: SOURCE_PNPK,
    });
  }
  return buildRegimen({
    code: "PNPK",
    weightKg,
    basis: "harian",
    intervalMinHours: 6,
    intervalMaxHours: 8,
    dailyMinMgPerKg: 40,
    dailyMaxMgPerKg: 60,
    text: "40-60 mg/kg/hari dalam 3-4 dosis",
    marker: MARKER_NOT_NEONATE,
    notes: [
      MARKER_NOTES[MARKER_NOT_NEONATE],
      "3-4 dosis per hari = tiap 6-8 jam; dosis per pemberian 10-20 mg/kg diturunkan dari dosis harian.",
    ],
    source: SOURCE_PNPK,
  });
}

export function idaiRegimen(
  antibiotic: Antibiotic,
  pmaWeeks: number,
  postnatalAgeDays: number,
  weightKg: number,
): ReferenceRegimen {
  if (antibiotic === "gentamisin") {
    const isWeek1 = postnatalAgeDays <= 7;
    let interval: number;
    let band: string;
    if (weightKg < 1.2) {
      interval = isWeek1 ? 48 : 36;
      band = `berat <1.200 g, usia pascalahir ${isWeek1 ? "≤7 hari" : "8-30 hari"}`;
    } else {
      interval = isWeek1 ? 36 : 24;
      band = `berat ≥1.200 g, usia pascalahir ${isWeek1 ? "≤7 hari" : ">7 hari"}`;
    }
    return buildRegimen({
      code: "IDAI",
      weightKg,
      doseMinMgPerKg: 5,
      doseMaxMgPerKg: 5,
      intervalMinHours: interval,
      intervalMaxHours: interval,
      text: `5 mg/kg per pemberian, tiap ${interval} jam`,
      notes: [
        `IDAI (2013), Neonatus: gentamisin 5 mg/kg/dosis; interval menurut berat dan usia pascalahir (${band}: tiap ${interval} jam).`,
        "Entri gentamisin IDAI juga memuat regimen umum <2 minggu: 3 mg/kg tiap 12 jam. Kalkulator memakai bagian berjudul Neonatus.",
        DAY_7_BOUNDARY_NOTE,
      ],
      source: SOURCE_IDAI,
    });
  }

  if (antibiotic === "amikasin") {
    const w = completedWeeks(pmaWeeks);
    let interval: number;
    let band: string;
    if (w < 28) {
      interval = 36;
      band = "usia koreksi <28 minggu";
    } else if (w <= 29) {
      interval = 24;
      band = "usia koreksi 28-29 minggu";
    } else if (w <= 35) {
      interval = 18;
      band = "usia koreksi 30-35 minggu";
    } else if (w >= 37 && postnatalAgeDays > 7) {
      interval = 8;
      band = "usia koreksi ≥37 minggu dan usia >7 hari";
    } else {
      interval = 12;
      band = "usia koreksi ≥36 minggu";
    }
    return buildRegimen({
      code: "IDAI",
      weightKg,
      doseMinMgPerKg: 7.5,
      doseMaxMgPerKg: 7.5,
      intervalMinHours: interval,
      intervalMaxHours: interval,
      text: `7,5 mg/kg per pemberian, tiap ${interval} jam`,
      notes: [
        `IDAI (2013), Neonatus: amikasin 7,5 mg/kg/kali; interval menurut usia koreksi (${band}: tiap ${interval} jam). Usia koreksi dibaca sebagai usia pascamenstruasi (PMA), dalam minggu lengkap.`,
        DAY_7_BOUNDARY_NOTE,
      ],
      source: SOURCE_IDAI,
    });
  }

  const isWeek1 = postnatalAgeDays <= 7;
  let dmin: number;
  let dmax: number;
  let imin: number;
  let imax: number;
  let band: string;

  if (weightKg < 1.2) {
    dmin = 15;
    dmax = 15;
    imin = 24;
    imax = 24;
    band = "berat <1.200 g";
  } else if (weightKg <= 2.0) {
    dmin = 10;
    dmax = 15;
    [imin, imax] = isWeek1 ? [12, 18] : [8, 12];
    band = "berat 1.200-2.000 g";
  } else {
    dmin = 10;
    dmax = 15;
    [imin, imax] = isWeek1 ? [8, 12] : [6, 8];
    band = "berat >2.000 g";
  }
  band += `, usia pascalahir ${isWeek1 ? "≤7 hari" : ">7 hari"}`;
  const doseText = dmin === dmax ? `${formatNumber(dmin)} mg/kg` : `${formatNumber(dmin)}-${formatNumber(dmax)} mg/kg`;
  const intervalText = formatIntervalRange(imin, imax);
  return buildRegimen({
    code: "IDAI",
    weightKg,
    doseMinMgPerKg: dmin,
    doseMaxMgPerKg: dmax,
    intervalMinHours: imin,
    intervalMaxHours: imax,
    text: `${doseText} per pemberian, ${intervalText}`,
    notes: [
      `IDAI (2013), Neonatus, rekomendasi dosis awal: ${band}: ${doseText}/dosis ${intervalText}.`,
      DAY_7_BOUNDARY_NOTE,
    ],
    source: `${SOURCE_IDAI}, hlm. 215-217`,
  });
}
