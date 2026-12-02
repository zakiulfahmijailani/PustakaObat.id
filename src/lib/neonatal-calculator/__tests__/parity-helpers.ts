import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export {
  BATCH_RESULT_HEADERS,
  processBatchTable as batchProcessFromSheet,
} from "../batch-engine";

export const V22_INPUT_FILENAME = "uji_web_1_unggah_ke_batch_v22.xlsx";
export const V22_COMPARATOR_FILENAME = "uji_web_2_pembanding_v22.xlsx";

export type ResolvedV22Fixtures = {
  inputPath: string | null;
  expectedPath: string | null;
  searchedLocations: readonly string[];
  strict: boolean;
  skipReason: string | null;
};

/**
 * Resolves private v22 customer workbooks from explicit env overrides first,
 * then repo-local untracked fixture dir or user Downloads when no explicit dir is forced.
 */
export function resolveV22ParityFixtures(env: NodeJS.ProcessEnv = process.env): ResolvedV22Fixtures {
  const strict = env.NEONATAL_V22_STRICT === "1" || env.NEONATAL_V22_STRICT === "true";
  const explicitDir = env.NEONATAL_V22_FIXTURE_DIR?.trim();
  const explicitInput = env.NEONATAL_V22_INPUT_PATH?.trim();
  const explicitExpected = env.NEONATAL_V22_COMPARATOR_PATH?.trim();

  const candidateDirs: string[] = [];
  if (explicitDir) {
    candidateDirs.push(explicitDir);
  } else if (!explicitInput && !explicitExpected) {
    candidateDirs.push(
      path.resolve(process.cwd(), "tests/fixtures/neonatal/v22"),
      path.join(os.homedir(), "Downloads"),
    );
  }

  const pickFile = (explicitFile: string | undefined, filename: string): string | null => {
    if (explicitFile) {
      return fs.existsSync(explicitFile) ? explicitFile : null;
    }
    for (const dir of candidateDirs) {
      const candidate = path.join(dir, filename);
      if (fs.existsSync(candidate)) return candidate;
    }
    return null;
  };

  const searchedLocations = [
    ...(explicitInput ? [`NEONATAL_V22_INPUT_PATH=${explicitInput}`] : []),
    ...(explicitExpected ? [`NEONATAL_V22_COMPARATOR_PATH=${explicitExpected}`] : []),
    ...candidateDirs,
  ];

  const inputPath = pickFile(explicitInput, V22_INPUT_FILENAME);
  const expectedPath = pickFile(explicitExpected, V22_COMPARATOR_FILENAME);

  const missing: string[] = [];
  if (!inputPath) missing.push(V22_INPUT_FILENAME);
  if (!expectedPath) missing.push(V22_COMPARATOR_FILENAME);

  const skipReason =
    missing.length > 0
      ? `Berkas uji v22 tidak ditemukan (${missing.join(", ")}). Lokasi yang diperiksa: [${searchedLocations.join("; ")}]. Setel NEONATAL_V22_FIXTURE_DIR atau NEONATAL_V22_INPUT_PATH & NEONATAL_V22_COMPARATOR_PATH; gunakan NEONATAL_V22_STRICT=1 untuk gagal keras pada gerbang penerimaan.`
      : null;

  return { inputPath, expectedPath, searchedLocations, strict, skipReason };
}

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
