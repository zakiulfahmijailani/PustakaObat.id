import { SOURCE_ANMF } from "./constants";
import { formatNumber } from "./formatters";
import { buildRegimen } from "./reference-guidelines";
import type { PatientInput, ReferenceRegimen } from "./types";

export function anmfRegimen(
  input: PatientInput,
  pmaWeeks: number,
): ReferenceRegimen {
  const notes: string[] = [];
  let doseMgPerKg: number;
  let interval: number;

  if (input.antibiotic === "gentamisin") {
    doseMgPerKg = 5;
    interval = pmaWeeks < 30 ? 48 : pmaWeeks < 35 ? 36 : 24;
    if (input.therapeuticHypothermia) {
      interval = 36;
      notes.push(
        "Hipotermia terapeutik: ANMF memakai interval 36 jam dan mengukur kadar trough sebelum setiap dosis.",
      );
      if (input.coxInhibitorTherapy) {
        notes.push(
          "Indometasin/ibuprofen juga dicentang. ANMF tidak memuat aturan untuk kombinasi ini; interval di atas mengikuti " +
            "regimen hipotermia ANMF, dan karena ANMF meminta kadar trough sebelum setiap dosis pada hipotermia, " +
            "interval berikutnya ditentukan dari kadar.",
        );
      }
    } else if (input.coxInhibitorTherapy) {
      interval += 12;
      notes.push(
        "Indometasin/ibuprofen (penghambat siklooksigenase): ANMF memperpanjang interval 12 jam.",
      );
    }
    notes.push(
      "ANMF: interval di atas adalah interval awal. Interval berikutnya ditentukan dari kadar gentamisin 22 jam setelah dosis ke-2. " +
        "Target trough <2 mg/L; peak 5-12 mg/L (tidak diperiksa rutin).",
    );
  } else if (input.antibiotic === "amikasin") {
    if (pmaWeeks < 30) {
      [doseMgPerKg, interval] = input.postnatalAgeDays <= 7 ? [14, 48] : [12, 36];
    } else if (pmaWeeks < 35) {
      [doseMgPerKg, interval] = input.postnatalAgeDays <= 7 ? [12, 36] : [12, 24];
    } else {
      doseMgPerKg = 12;
      interval = 24;
    }
    if (input.therapeuticHypothermia || input.coxInhibitorTherapy) {
      interval += 12;
      notes.push(
        "ANMF memperpanjang interval 12 jam pada hipotermia terapeutik atau terapi indometasin/ibuprofen.",
      );
    }
    notes.push(
      "ANMF: pemantauan kadar rutin tidak diperlukan bila terapi ≤48 jam, kecuali fungsi ginjal terganggu. " +
        "Target peak 20-35 mg/L (hingga 40 mg/L pada infeksi berat atau mengancam jiwa); target trough <5 mg/L.",
    );
  } else {
    doseMgPerKg = 15;
    if (pmaWeeks < 30) {
      interval = input.postnatalAgeDays <= 2 ? 18 : 12;
    } else if (pmaWeeks < 37) {
      interval = input.postnatalAgeDays <= 14 ? 12 : 8;
    } else if (pmaWeeks < 45) {
      interval = input.postnatalAgeDays <= 7 ? 12 : 8;
    } else {
      interval = 6;
    }
    notes.push(
      "ANMF: ukur kadar trough sebelum dosis ke-3; sebelum dosis ke-2 pada bayi dengan usia pascamenstruasi <29 minggu, " +
        "hipotermia terapeutik, atau gangguan ginjal. Target trough 10-20 mg/L; peak (bila diperiksa) 20-40 mg/L.",
    );
    if (input.severeSepsisOrHighRiskInfection) {
      notes.push(
        "ANMF: pada dugaan sepsis berat (termasuk MRSA), infeksi tulang, meningitis, atau endokarditis, pertimbangkan dosis muatan " +
          "20 mg/kg; data pada neonatus terbatas. Dosis muatan tidak dimasukkan ke angka di tabel.",
      );
    }
    if (input.therapeuticHypothermia) {
      notes.push(
        "ANMF: pada hipotermia terapeutik, ukur kadar trough sebelum dosis ke-2 dan tunggu hasilnya sebelum memberi dosis tersebut.",
      );
    }
  }

  return buildRegimen({
    code: "ANMF",
    weightKg: input.currentWeightKg,
    doseMinMgPerKg: doseMgPerKg,
    doseMaxMgPerKg: doseMgPerKg,
    intervalMinHours: interval,
    intervalMaxHours: interval,
    text: `${formatNumber(doseMgPerKg)} mg/kg per pemberian, tiap ${interval} jam`,
    notes,
    source: SOURCE_ANMF[input.antibiotic],
  });
}
