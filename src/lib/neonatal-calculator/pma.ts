export function calculateTotalGestationalAgeWeeks(
  gestationalAgeWeeks: number,
  gestationalAgeDays = 0,
): number {
  return gestationalAgeWeeks + gestationalAgeDays / 7;
}

export function calculatePmaWeeks(
  gestationalAgeWeeks: number,
  postnatalAgeDays: number,
  gestationalAgeDays = 0,
): number {
  return gestationalAgeWeeks + gestationalAgeDays / 7 + postnatalAgeDays / 7;
}

export function completedWeeks(weeks: number): number {
  return Math.floor(weeks + 1e-9);
}
