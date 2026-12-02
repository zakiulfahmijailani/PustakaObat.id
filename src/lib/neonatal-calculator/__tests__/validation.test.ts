import { describe, expect, it } from "vitest";
import {
  validateEvaluationFormRaw,
  validatePatientFormRaw,
  validatePatientInput,
  validateRegimenEvaluationInput,
} from "../validation";
import { patient } from "./fixtures";

describe("input validation (v22)", () => {
  it("accepts exact GA limits (22-43 weeks including days) and weight 0.3-10 kg inclusive", () => {
    expect(validatePatientInput(patient({ gestationalAgeWeeks: 22 })).success).toBe(true);
    expect(validatePatientInput(patient({ gestationalAgeWeeks: 43, gestationalAgeDays: 0 })).success).toBe(true);
    expect(validatePatientInput(patient({ gestationalAgeWeeks: 43, gestationalAgeDays: 1 })).success).toBe(false);
    expect(validatePatientInput(patient({ currentWeightKg: 0.3 })).success).toBe(true);
    expect(validatePatientInput(patient({ currentWeightKg: 10 })).success).toBe(true);
    expect(validatePatientInput(patient({ currentWeightKg: 0.299 })).success).toBe(false);
    expect(validatePatientInput(patient({ currentWeightKg: 10.01 })).success).toBe(false);
  });

  it("rejects postnatal age > 28 days and non-integer values", () => {
    expect(validatePatientInput(patient({ postnatalAgeDays: 28 })).success).toBe(true);
    expect(validatePatientInput(patient({ postnatalAgeDays: 29 })).success).toBe(false);
    expect(validatePatientInput(patient({ postnatalAgeDays: -1 })).success).toBe(false);
    expect(validatePatientInput(patient({ postnatalAgeDays: 1.5 })).success).toBe(false);
  });

  it("collects all missing fields and accepts both comma and dot decimals in raw form", () => {
    const emptyRes = validatePatientFormRaw({
      patientLabel: "Pasien 1",
      antibiotic: "",
      gestationalAgeWeeks: "",
      gestationalAgeDays: "",
      postnatalAgeDays: "",
      currentWeightKg: "",
      renalDataAvailable: true,
      serumCreatinineMgDl: "",
      urineOutputMlKgHour: "",
      therapeuticHypothermia: false,
      coxInhibitorTherapy: false,
      severeSepsisOrHighRiskInfection: false,
    });
    expect(emptyRes.success).toBe(false);
    if (!emptyRes.success) {
      const msg = emptyRes.issues.map((i) => i.message).join(" ");
      expect(msg).toContain("Antibiotik");
      expect(msg).toContain("Usia gestasi saat lahir (minggu)");
      expect(msg).toContain("Usia pascalahir");
      expect(msg).toContain("Berat badan");
      expect(msg).toContain("Kreatinin serum");
    }

    const commaRes = validatePatientFormRaw({
      patientLabel: "Pasien 2",
      antibiotic: "gentamisin",
      gestationalAgeWeeks: "32",
      gestationalAgeDays: "4",
      postnatalAgeDays: "3",
      currentWeightKg: "1,72",
      renalDataAvailable: true,
      serumCreatinineMgDl: "0,6",
      urineOutputMlKgHour: "2,0",
      therapeuticHypothermia: false,
      coxInhibitorTherapy: false,
      severeSepsisOrHighRiskInfection: false,
    });
    expect(commaRes.success).toBe(true);
    if (commaRes.success) {
      expect(commaRes.data.currentWeightKg).toBeCloseTo(1.72, 9);
      expect(commaRes.data.serumCreatinineMgDl).toBeCloseTo(0.6, 9);
    }
  });

  it("shows gram and umol/L hints when values look mistyped", () => {
    const gramRes = validatePatientFormRaw({
      patientLabel: "",
      antibiotic: "gentamisin",
      gestationalAgeWeeks: "33",
      gestationalAgeDays: "",
      postnatalAgeDays: "8",
      currentWeightKg: "1720",
      renalDataAvailable: false,
      serumCreatinineMgDl: "",
      urineOutputMlKgHour: "",
      therapeuticHypothermia: false,
      coxInhibitorTherapy: false,
      severeSepsisOrHighRiskInfection: false,
    });
    expect(gramRes.success).toBe(false);
    if (!gramRes.success) {
      expect(gramRes.issues[0].message).toContain("Tampaknya berat diisi dalam gram");
    }

    const umolRes = validatePatientFormRaw({
      patientLabel: "",
      antibiotic: "gentamisin",
      gestationalAgeWeeks: "33",
      gestationalAgeDays: "",
      postnatalAgeDays: "8",
      currentWeightKg: "1.72",
      renalDataAvailable: true,
      serumCreatinineMgDl: "80",
      urineOutputMlKgHour: "",
      therapeuticHypothermia: false,
      coxInhibitorTherapy: false,
      severeSepsisOrHighRiskInfection: false,
    });
    expect(umolRes.success).toBe(false);
    if (!umolRes.success) {
      expect(umolRes.issues[0].message).toContain("88,4");
    }
  });

  it("validates evaluation inputs and optional manual range bounds", () => {
    expect(
      validateRegimenEvaluationInput({
        actualDoseMg: 10,
        actualIntervalHours: 24,
        hasManual: false,
        manualDoseMinMg: null,
        manualDoseMaxMg: null,
        manualIntervalMinHours: null,
        manualIntervalMaxHours: null,
      }).success,
    ).toBe(true);

    expect(
      validateEvaluationFormRaw({
        actualDoseMg: "8,6",
        actualIntervalHours: "36",
        hasManual: true,
        manualDoseMinMg: "12",
        manualDoseMaxMg: "8",
        manualIntervalMinHours: "24",
        manualIntervalMaxHours: "48",
      }).success,
    ).toBe(false);
  });
});
