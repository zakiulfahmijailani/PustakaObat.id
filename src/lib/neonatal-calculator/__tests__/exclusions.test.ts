import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { FORBIDDEN_TERMS } from "./parity-helpers";
import { calculateRecommendations } from "../recommendation-engine";
import { patient } from "./fixtures";

function sourceFiles(directory: string): string[] {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__") return [];
      return sourceFiles(fullPath);
    }
    return /\.(ts|tsx)$/.test(entry.name) ? [fullPath] : [];
  });
}

describe("production exclusions & forbidden terms (v22: §9)", () => {
  it("contains no excluded licensed guideline names or forbidden v22 phrases in active calculator source", () => {
    const calculatorRoot = path.resolve("src/lib/neonatal-calculator");
    const uiRoot = path.resolve("src/components/neonatal-calculator");
    const files = [
      ...sourceFiles(calculatorRoot),
      ...(fs.existsSync(uiRoot) ? sourceFiles(uiRoot) : []),
    ];
    const source = files.map((file) => fs.readFileSync(file, "utf8")).join("\n");

    expect(source.toLowerCase()).not.toContain("drugs.com");
    expect(source.toLowerCase()).not.toContain("ashp");

    const foundForbidden = FORBIDDEN_TERMS.filter((term) => source.includes(term));
    expect(foundForbidden).toEqual([]);
  });

  it("does not include excluded guideline fields in calculation output", () => {
    expect(JSON.stringify(calculateRecommendations(patient())).toLowerCase()).not.toContain(
      "drugscom",
    );
  });
});
