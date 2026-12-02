import type {
  AdditionalReferenceNote,
  Antibiotic,
  ReferenceCode,
  WarningSeverity,
} from "./types";

export const CALCULATOR_RULE_VERSION = "2026.12.01";
export const MAX_POSTNATAL_AGE_DAYS = 28;
export const NUMERIC_EPSILON = 1e-6;

export const REFERENCE_ORDER: readonly ReferenceCode[] = [
  "PPK",
  "PNPK",
  "IDAI",
  "ANMF",
] as const;

export const REFERENCE_NAMES: Record<ReferenceCode, string> = {
  PPK: "PPK RSUP Dr. M. Djamil",
  PNPK: "PNPK 2021",
  IDAI: "Formularium IDAI 2013",
  ANMF: "ANMF 2024",
};

export const ANTIBIOTICS: readonly Antibiotic[] = [
  "gentamisin",
  "amikasin",
  "vankomisin",
] as const;

export const ANTIBIOTIC_LABELS: Record<Antibiotic, string> = {
  gentamisin: "Gentamisin",
  amikasin: "Amikasin",
  vankomisin: "Vankomisin",
};

export const SOURCE_PPK =
  "Panduan Praktik Klinik (PPK) Sepsis Neonatal RSUP Dr. M. Djamil Padang (2017)";
export const SOURCE_PPK_SYOK =
  "Panduan Praktik Klinis (PPK) Syok Sepsis (R.57.2), KSM Ilmu Kesehatan Anak RSUP Dr. M. Djamil Padang (2023)";
export const SOURCE_PNPK =
  "PNPK Tata Laksana Sepsis pada Anak, Kemenkes RI (KMK No. HK.01.07/MENKES/4722/2021), Tabel 6";
export const SOURCE_IDAI =
  "Satuan Tugas Farmasi Pediatrik IDAI, Formularium Spesialistik Ilmu Kesehatan Anak (2013)";
export const SOURCE_ANMF: Record<Antibiotic, string> = {
  gentamisin: "ANMF, Gentamicin v4.0 (24 April 2024)",
  amikasin: "ANMF, Amikacin v3.0 (20 April 2024; errata 2 Mei 2024)",
  vankomisin: "ANMF, Vancomycin - Intermittent v3.0 (errata 21 November 2024)",
};
export const SOURCE_UNC =
  "UNC Medical Center, Vancomycin Dosing & Monitoring Guide: Neonatal & Pediatric (2023), Tabel 1";
export const SOURCE_PERMENKES28 =
  "Permenkes No. 28 Tahun 2021 tentang Pedoman Penggunaan Antibiotik";

export const MARKER_PPK_SYOK = "†" as const;
export const MARKER_NOT_NEONATE = "‡" as const;

export const MARKER_NOTES: Record<"†" | "‡", string> = {
  "†":
    "PPK Sepsis Neonatal RSUP Dr. M. Djamil (2017) tidak memuat vankomisin. Dosis vankomisin pada baris PPK diambil dari " +
    "PPK Syok Sepsis (R.57.2) KSM Ilmu Kesehatan Anak RSUP Dr. M. Djamil (2023): 40-60 mg/kg/hari dalam 3-4 dosis, tanpa batasan umur " +
    "(bukan dosis khusus neonatus).",
  "‡":
    "PNPK (2021) mencantumkan vankomisin 40-60 mg/kg/hari dalam 3-4 dosis tanpa membedakan neonatus, dan meminta pemeriksaan " +
    "konsentrasi obat dalam darah. Dosis ini bukan dosis khusus neonatus.",
};

export const DAY_7_BOUNDARY_NOTE =
  "Hari ke-7 dihitung sebagai minggu pertama (≤7 hari), sesuai penulisan IDAI pada gentamisin (≤7 hari) " +
  "serta ANMF (2024) dan UNC (2023) yang memakai 0-7 hari.";

export const INPUT_LIMITS = {
  gestationalAgeWeeks: { min: 22, max: 43 },
  gestationalAgeDays: { min: 0, max: 6 },
  postnatalAgeDays: { min: 0, max: 28 },
  currentWeightKg: { min: 0.3, max: 10 },
  serumCreatinineMgDl: { min: 0, max: 10 },
  urineOutputMlKgHour: { min: 0, max: 10 },
  intervalHours: { min: 1, max: 96 },
  patientLabelMaxLength: 60,
} as const;

export const RENAL_THRESHOLDS = {
  serumCreatinineHighMgDl: 1.0,
  serumCreatinineWithLowUrineOutputMgDl: 0.5,
  lowUrineOutputMlKgHour: 1.0,
  veryLowUrineOutputMlKgHour: 0.5,
} as const;

export const RENAL_CRITERIA_TEXT =
  "Rujukan dosis yang dipakai (PPK, PNPK, Formularium IDAI, ANMF) tidak memuat kriteria gangguan ginjal neonatus yang dapat dinilai " +
  "dari satu kali pemeriksaan, sehingga kalkulator memakai kriteria UNC (2023) Tabel 1 untuk ketiga antibiotik. " +
  "Kenaikan kreatinin ≥0,3 mg/dL atau 1,5 kali nilai awal dan terapi pengganti ginjal juga termasuk kriteria UNC, " +
  "tetapi tidak dapat dinilai dari satu kali pemeriksaan.";

export const MISSING_SCR_TEXT =
  "Kreatinin serum tidak diisi, sehingga gangguan ginjal tidak dapat dinilai. Regimen di tabel adalah regimen standar setiap rujukan, " +
  "yang berlaku untuk bayi tanpa gangguan ginjal; ANMF, Formularium IDAI, dan UNC memuat penyesuaian terpisah untuk gangguan ginjal. " +
  "Permenkes No. 28 Tahun 2021 meminta pemantauan kreatinin serum setiap 24-48 jam pada penggunaan obat nefrotoksik.";

export const RENAL_IMPAIRMENT_NOTES: Record<Antibiotic, readonly string[]> = {
  gentamisin: [
    "ANMF, gangguan ginjal: ukur kadar trough sebelum setiap dosis; interval ditentukan dari kadar obat.",
    "IDAI (2013): pada kerusakan fungsi ginjal, 2,5 mg/kg dengan interval menurut klirens kreatinin (CrCl), atau dosis awal lalu pantau kadar obat bila CrCl <20 mL/menit.",
  ],
  amikasin: [
    "ANMF, gangguan ginjal sedang-berat: perpanjang interval 12-24 jam, ukur kadar trough 1 jam sebelum setiap dosis, dan tunggu hasilnya sebelum memberi dosis.",
    "IDAI (2013): interval dosis mungkin perlu diperpanjang pada gangguan fungsi ginjal.",
  ],
  vankomisin: [
    "UNC (2023): berikan dosis TUNGGAL 10 mg/kg, periksa kadar vankomisin 12-24 jam setelah infus, dan tentukan dosis berikutnya dari kadar.",
    "ANMF, gangguan ginjal: bila memungkinkan pertimbangkan antibiotik yang tidak nefrotoksik. Bila vankomisin tetap dipakai, ukur kadar trough sebelum dosis ke-2 dan sesuaikan interval hingga trough 10-20 mg/L.",
    "IDAI (2013): dosis disesuaikan pada gangguan fungsi ginjal.",
  ],
};

export const ADDITIONAL_REFERENCE_NOTES: Record<Antibiotic, readonly AdditionalReferenceNote[]> = {
  gentamisin: [
    {
      name: "Permenkes No. 28 Tahun 2021",
      note: "Tabel 12 (sepsis neonatorum): gentamisin 3-5 mg/kg tiap 24-36 jam bersama ampisilin. Tidak dipakai sebagai pembanding karena PNPK (2021) lebih spesifik membahas sepsis pada anak.",
    },
    {
      name: "WHO (2024)",
      note: "Ampisilin/penisilin + gentamisin adalah regimen empiris lini pertama untuk sepsis pada bayi 0-59 hari; dosis yang dirujuk 5-7,5 mg/kg/kali, durasi minimal 10 hari. Tidak memuat nomogram interval berbasis usia gestasi.",
    },
    {
      name: "Swiss Society of Neonatology (2024)",
      note: "Amoksisilin + aminoglikosida tetap pilihan pertama; pedoman ini menitikberatkan kapan memulai dan menghentikan terapi, bukan rincian dosis.",
    },
    {
      name: "JAID/JSC (2021)",
      note: "Pedoman umum sepsis dan infeksi aliran darah terkait kateter; tidak memuat tabel dosis gentamisin neonatal yang rinci.",
    },
    {
      name: "ACOG (2020) / AAP",
      note: "ACOG membahas profilaksis antibiotik intrapartum ibu untuk pencegahan GBS, bukan dosis neonatal. AAP merekomendasikan ampisilin + gentamisin sebagai regimen empiris tanpa merinci dosis mg/kg.",
    },
  ],
  amikasin: [
    {
      name: "WHO (2024)",
      note: "Amikasin bukan bagian regimen inti WHO; di wilayah dengan resistensi gentamisin tinggi, amikasin dipakai sebagai alternatif.",
    },
    {
      name: "Swiss Society of Neonatology (2024)",
      note: "Tidak merinci amikasin; fokus pada keputusan memulai dan menghentikan terapi empiris.",
    },
    {
      name: "JAID/JSC (2021)",
      note: "Tidak memuat tabel dosis amikasin neonatal yang rinci.",
    },
  ],
  vankomisin: [
    {
      name: "WHO (2024)",
      note: "Vankomisin bukan bagian regimen inti WHO untuk sepsis neonatal; dipakai selektif untuk kecurigaan MRSA atau CoNS di fasilitas rujukan.",
    },
    {
      name: "Swiss Society of Neonatology (2024)",
      note: "Tidak merinci vankomisin; fokus pada E. coli dan Streptokokus grup B sebagai patogen utama EOS.",
    },
    {
      name: "JAID/JSC (2021)",
      note: "Vankomisin dapat dikombinasikan pada kecurigaan pneumokokus resisten beta-laktam atau MRSA, tanpa tabel dosis neonatal spesifik.",
    },
    {
      name: "ACOG (2020) / AAP",
      note: "Vankomisin dibahas sebagai profilaksis intrapartum ibu pada kondisi tertentu, bukan dosis neonatal.",
    },
  ],
};

export const SUPPORTING_WARNING_REFERENCES: readonly string[] = [
  "UNC Medical Center. Vancomycin Dosing & Monitoring Guide: Neonatal & Pediatric. 2023 (Tabel 1, kriteria gangguan ginjal).",
  "Kementerian Kesehatan RI. Permenkes No. 28 Tahun 2021 tentang Pedoman Penggunaan Antibiotik.",
  "Jetton JG, Boohaker LJ, Sethi SK, et al. Incidence and outcomes of neonatal acute kidney injury (AWAKEN). Lancet Child Adolesc Health. 2017;1(3):184-194.",
  "Koralkar R, Ambalavanan N, Levitan EB, et al. Acute kidney injury reduces survival in very low birth weight infants. Pediatr Res. 2011;69(4):354-358.",
  "Evans RE, Peterson J, Kim JJ, Mahaveer A. How to know when little kidneys are in trouble: a review of current tools for diagnosing AKI in neonates. Front Pediatr. 2023;11:1270200.",
  "Papile LA, Baley JE, Benitz W, et al.; AAP Committee on Fetus and Newborn. Hypothermia and neonatal encephalopathy. Pediatrics. 2014;133(6):1146-1150.",
];

export const CLINICAL_DISCLAIMER =
  "Kalkulator ini adalah alat bantu keputusan klinis, bukan pengganti penilaian DPJP dan apoteker klinis. " +
  "Verifikasi dengan pedoman terbaru, data laboratorium, dan kadar obat dalam darah bila tersedia.";

export const PDF_CLINICAL_DISCLAIMER =
  "Laporan ini dibuat oleh alat bantu keputusan klinis (clinical decision support) dan " +
  "BUKAN pengganti penilaian apoteker klinis/DPJP. Gentamisin, Amikasin, dan Vankomisin adalah antibiotik " +
  "indeks terapi sempit -- selalu verifikasi ulang dengan pedoman rumah sakit dan formularium terbaru, data laboratorium (fungsi " +
  "ginjal, kadar obat), dan pemantauan kadar obat. Alat ini belum divalidasi secara klinis/regulatori.";

export const REASONABLENESS_LIMITS_NOTE =
  "Batas isian (usia gestasi 22-43 minggu, usia pascalahir 0-28 hari, berat 0,3-10 kg, kreatinin serum 0-10 mg/dL, produksi urin 0-10 mL/kg/jam) adalah batas kewajaran isian untuk mencegah salah ketik, bukan batas klinis.";

export const WARNING_SEVERITY_ORDER: Record<WarningSeverity, number> = {
  bahaya: 0,
  perhatian: 1,
  info: 2,
  sesuai: 3,
};

export const WARNING_SEVERITY_LABELS: Record<WarningSeverity, string> = {
  bahaya: "PERINGATAN",
  perhatian: "PERHATIAN",
  info: "INFORMASI",
  sesuai: "SESUAI",
};

export const CATEGORY_COLORS = {
  Sesuai: "#198754",
  "Di atas rentang": "#b02a37",
  "Lebih sering": "#b02a37",
  "Di bawah rentang": "#9a6700",
  "Lebih jarang": "#9a6700",
  "Tidak dapat dinilai": "#6c757d",
} as const;

export const ABBREVIATIONS: ReadonlyArray<readonly [string, string, string]> = [
  ["JAID/JSC", "Japanese Association for Infectious Diseases / Japanese Society of Chemotherapy", ""],
  ["RSUP", "Rumah Sakit Umum Pusat", ""],
  ["PNPK", "Pedoman Nasional Pelayanan Kedokteran", ""],
  ["ANMF", "Australasian Neonatal Medicines Formulary", "formularium obat neonatus Australia dan Selandia Baru"],
  ["IDAI", "Ikatan Dokter Anak Indonesia", ""],
  ["ACOG", "American College of Obstetricians and Gynecologists", ""],
  ["MRSA", "Staphylococcus aureus yang resisten metisilin", ""],
  ["CoNS", "stafilokokus koagulase-negatif", ""],
  ["DPJP", "dokter penanggung jawab pasien", ""],
  ["PPK", "Panduan Praktik Klinik", ""],
  ["KSM", "Kelompok Staf Medis", ""],
  ["PMA", "usia pascamenstruasi", "usia gestasi saat lahir + usia pascalahir, dalam minggu"],
  ["SCr", "kreatinin serum", ""],
  ["CrCl", "klirens kreatinin", ""],
  ["NSAID", "obat antiinflamasi nonsteroid", "termasuk indometasin dan ibuprofen"],
  ["UNC", "University of North Carolina Medical Center", ""],
  ["WHO", "World Health Organization", "Organisasi Kesehatan Dunia"],
  ["AAP", "American Academy of Pediatrics", ""],
  ["GBS", "Streptokokus grup B", ""],
  ["EOS", "sepsis awitan dini", ""],
  ["Kemenkes", "Kementerian Kesehatan", ""],
  ["KMK", "Keputusan Menteri Kesehatan", ""],
  ["RI", "Republik Indonesia", ""],
  ["RS", "Rumah Sakit", ""],
];
