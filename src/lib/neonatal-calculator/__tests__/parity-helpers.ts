export {
  BATCH_RESULT_HEADERS,
  processBatchTable as batchProcessFromSheet,
} from "../batch-engine";

export const FORBIDDEN_TERMS: readonly string[] = [
  "tim peneliti",
  "ketetapan tim",
  "keputusan tim",
  "diasumsikan",
  "ASUMSI",
  "Berlebih",
  "Literatur Terkini",
  "Pedoman RS",
  "SPO",
  "notebook",
  " vs ",
  "Kandidat",
  "titik tengah",
];
