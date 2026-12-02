import { describe, expect, it } from "vitest";
import {
  calculatePmaWeeks,
  calculateTotalGestationalAgeWeeks,
  completedWeeks,
} from "../pma";

describe("PMA rules (v22)", () => {
  it("calculates exact GA total and PMA including gestational days", () => {
    expect(calculateTotalGestationalAgeWeeks(32, 4)).toBeCloseTo(32 + 4 / 7, 9);
    expect(calculatePmaWeeks(28, 14)).toBe(30);
    expect(calculatePmaWeeks(27, 2, 0)).toBeCloseTo(27 + 2 / 7, 9);
    expect(calculatePmaWeeks(30, 8, 0)).toBeCloseTo(31 + 1 / 7, 9);
  });

  it("computes completed weeks flooring safely with epsilon", () => {
    expect(completedWeeks(29 + 6 / 7)).toBe(29);
    expect(completedWeeks(30)).toBe(30);
    expect(completedWeeks(35 + 6 / 7)).toBe(35);
    expect(completedWeeks(36)).toBe(36);
  });
});
