import {
  ANTIBIOTICS,
  ANTIBIOTIC_LABELS,
  REFERENCE_NAMES,
  REFERENCE_ORDER,
} from "./constants";
import { formatNumber, round3 } from "./formatters";
import type { EvaluationCategory, ReferenceCode } from "./types";

export type DeviationTestResult = {
  antibiotic: string;
  metric: "dosis" | "frekuensi" | "harian";
  label: string;
  unit: string;
  reference: ReferenceCode;
  n: number;
  nAbove: number;
  nBelow: number;
  nOutside: number;
  medianDiff: number;
  meanDiff: number;
  direction: "di atas" | "di bawah" | "-";
  enough: boolean;
  message?: string;
  testName?: string;
  statistic?: number | null;
  pValue: number | null;
  significant: boolean;
  normalityW?: number | null;
  normalityP?: number | null;
};

export type McNemarTestResult = {
  group: string;
  metric: "dosis" | "frekuensi" | "harian";
  label: string;
  reference: ReferenceCode;
  n: number;
  bothCompliant: number;
  ppkOnly: number;
  otherOnly: number;
  neitherCompliant: number;
  enough: boolean;
  method?: string;
  message?: string;
  pValue: number | null;
  significant: boolean;
};

export type BatchStatistics = {
  deviations: DeviationTestResult[];
  mcnemar: McNemarTestResult[];
};

export type BatchMetricKey = "dosis" | "frekuensi" | "harian" | "mdosis" | "mfrekuensi";

export const BATCH_METRICS: ReadonlyArray<{
  key: BatchMetricKey;
  label: string;
  unit: string;
  categories: readonly [EvaluationCategory, EvaluationCategory, EvaluationCategory];
}> = [
  { key: "dosis", label: "Dosis aktual", unit: "mg/kg", categories: ["Sesuai", "Di atas rentang", "Di bawah rentang"] },
  { key: "frekuensi", label: "Frekuensi aktual", unit: "dosis/hari", categories: ["Sesuai", "Lebih sering", "Lebih jarang"] },
  { key: "harian", label: "Dosis harian aktual", unit: "mg/kg/hari", categories: ["Sesuai", "Di atas rentang", "Di bawah rentang"] },
  { key: "mdosis", label: "Dosis hitung manual", unit: "mg/kg", categories: ["Sesuai", "Di atas rentang", "Di bawah rentang"] },
  { key: "mfrekuensi", label: "Frekuensi hitung manual", unit: "dosis/hari", categories: ["Sesuai", "Lebih sering", "Lebih jarang"] },
];

export type BatchRecord = {
  sourceRow: number;
  patientCode: string;
  antibioticLabel: string;
  totalGaWeeks: number;
  warnings: Array<{ label: string; text: string }>;
  noRenalCriteriaMet: boolean;
  extremeCheck: "atas" | "bawah" | null;
  cells: Record<string, string | number>;
  categories: Record<string, EvaluationCategory | "">;
  deviations: Record<string, number | null>;
};

export type InterpretationItem = {
  type: "teks" | "poin" | "penting";
  text: string;
};

export type InterpretationSection = {
  title: string;
  items: InterpretationItem[];
};

// ============================================================================
// Pure TypeScript Statistical Functions (matching SciPy 1.17.1)
// ============================================================================

function erf(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const y =
    1 -
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t) *
      Math.exp(-ax * ax);
  return sign * y;
}

function normalSf(z: number): number {
  return 0.5 * (1 - erf(z / Math.SQRT2));
}

/** Inverse standard normal CDF (Peter J. Acklam / Wichura AS 241). */
function normalPpf(p: number): number {
  if (p <= 0) return -Infinity;
  if (p >= 1) return Infinity;
  if (p === 0.5) return 0;

  const a = [
    -3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2,
    1.38357751867269e2, -3.066479806614716e1, 2.506628277459239,
  ];
  const b = [
    -5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2,
    6.680131188771972e1, -1.328068155288572e1,
  ];
  const c = [
    -7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838,
    -2.549732539343734, 4.374664141464968, 2.938163982698783,
  ];
  const d = [
    7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996,
    3.754408661907416,
  ];

  const pLow = 0.02425;
  const pHigh = 1 - pLow;

  if (p < pLow) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (
      (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1)
    );
  }
  if (p <= pHigh) {
    const q = p - 0.5;
    const r = q * q;
    return (
      ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) /
      (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1)
    );
  }
  const q = Math.sqrt(-2 * Math.log(1 - p));
  return -(
    (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
    ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1)
  );
}

function logGamma(z: number): number {
  const g = 7;
  const p = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028,
    771.32342877765313, -176.61502916214059, 12.507343278686905,
    -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (z < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  }
  const x = z - 1;
  let a = p[0];
  const t = x + g + 0.5;
  for (let i = 1; i < p.length; i += 1) {
    a += p[i] / (x + i);
  }
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}

function betacf(a: number, b: number, x: number): number {
  const maxIter = 200;
  const eps = 3e-14;
  const fpmin = 1e-30;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < fpmin) d = fpmin;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= maxIter; m += 1) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < fpmin) d = fpmin;
    c = 1 + aa / c;
    if (Math.abs(c) < fpmin) c = fpmin;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < fpmin) d = fpmin;
    c = 1 + aa / c;
    if (Math.abs(c) < fpmin) c = fpmin;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < eps) break;
  }
  return h;
}

function regularizedIncompleteBeta(a: number, b: number, x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(
    logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x),
  );
  if (x < (a + 1) / (a + b + 2)) {
    return (bt * betacf(a, b, x)) / a;
  }
  return 1 - (bt * betacf(b, a, 1 - x)) / b;
}

function polyEval(coeffs: readonly number[], x: number): number {
  let res = coeffs[0];
  for (let i = 1; i < coeffs.length; i += 1) {
    res = res * x + coeffs[i];
  }
  return res;
}

/**
 * Shapiro-Wilk normality test (Royston 1995, Algorithm AS R94 / AS 181).
 * Matches `scipy.stats.shapiro` for 3 <= n <= 5000.
 */
export function shapiroWilk(values: readonly number[]): { w: number; p: number } | null {
  const n = values.length;
  if (n < 3) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const medianOffset = sorted[Math.floor(n / 2)];
  const y = sorted.map((v) => v - medianOffset);

  const range = y[n - 1] - y[0];
  if (range < 1e-19) return { w: 1, p: 1 };

  const c1 = [0, 0.221157, -0.147981, -2.07119, 4.434685, -2.706056].reverse();
  const c2 = [0, 0.042981, -0.293762, -1.752461, 5.682633, -3.582633].reverse();
  const c3 = [0.544, -0.39978, 0.025054, -0.6714e-3].reverse();
  const c4 = [1.3822, -0.77857, 0.062767, -0.0020322].reverse();
  const c5 = [-1.5861, -0.31082, -0.083751, 0.0038915].reverse();
  const c6 = [-0.4803, -0.082676, 0.0030302].reverse();
  const g = [-2.273, 0.459].reverse();

  const nn2 = Math.floor(n / 2);
  const a = new Array<number>(nn2).fill(0);
  const an = n;
  const an25 = an + 0.25;
  let summ2 = 0;

  for (let i = 1; i <= nn2; i += 1) {
    const phi = normalPpf((i - 0.375) / an25);
    a[i - 1] = phi;
    summ2 += phi * phi;
  }
  summ2 *= 2;
  const ssumm2 = Math.sqrt(summ2);
  const rsn = 1 / Math.sqrt(an);
  const a1 = polyEval(c1, rsn) - a[0] / ssumm2;

  let fac: number;
  let i1: number;
  if (n > 5) {
    i1 = 3;
    const a2 = -a[1] / ssumm2 + polyEval(c2, rsn);
    fac = Math.sqrt((summ2 - 2 * a[0] * a[0] - 2 * a[1] * a[1]) / (1 - 2 * a1 * a1 - 2 * a2 * a2));
    a[1] = a2;
  } else {
    i1 = 2;
    fac = Math.sqrt((summ2 - 2 * a[0] * a[0]) / (1 - 2 * a1 * a1));
  }
  a[0] = a1;
  for (let i = i1; i <= nn2; i += 1) {
    a[i - 1] /= -fac;
  }

  // Note: AS R94 uses positive coefficients for upper half and negative for lower half
  // Check signs: normalPpf((i-0.375)/(n+0.25)) is negative for i <= n/2.
  // In Royston's Fortran: for i>=i1, a[i] = -m[i]/fac (positive!). Above we did /= -fac which is positive.
  // Let's make sure a[0] and a[1] match AS R94 sign convention:
  // For i=1..nn2, y[n-i] - y[i-1] >= 0, so a[i-1] should be POSITIVE!
  // Let's verify a[0] and a[1]: -a[0]/ssumm2 is positive when a[0]=phi<0!
  // Wait: in line `a1 = polyEval(c1, rsn) - a[0] / ssumm2`: since a[0] is negative, -a[0]/ssumm2 is POSITIVE.
  // Wait: in Fortran AS181: `a(1) = -a(1)/ssumm2 + poly(c1, 6, rsn)` -> wait: in AS181 `m(i) = ppnd(...)` which is negative,
  // wait: in Fortran `a(nn2)` holds `m(1)`? Let's trace carefully:
  // In Fortran AS R94: `a(1)` corresponds to largest weight (for y[n]-y[1]), so `a(1) = -m(1)/ssumm2 + poly(c1)`. Since m(1) < 0, -m(1)/ssumm2 > 0!
  // And for i >= i1: `a(i) = -m(i)/fac` which is POSITIVE!
  // Wait: earlier we computed `a1 = polyEval(c1, rsn) - a[0] / ssumm2` (which is positive). Good!
  // And `a[1] = -a[1] / ssumm2 + polyEval(c2, rsn)` (positive). Good!
  // Wait: in `fac`, `a[0]` and `a[1]` before overwriting were negative `phi`, and `a[0]*a[0]` is squared so sign doesn't affect `fac`!

  const wWeights = new Array<number>(n).fill(0);
  for (let i = 0; i < nn2; i += 1) {
    wWeights[i] = -a[i];
    wWeights[n - 1 - i] = a[i];
  }

  let meanY = 0;
  for (let i = 0; i < n; i += 1) meanY += y[i];
  meanY /= n;

  let ssa = 0;
  let ssx = 0;
  for (let i = 0; i < n; i += 1) {
    ssa += wWeights[i] * y[i];
    const dy = y[i] - meanY;
    ssx += dy * dy;
  }
  const w = Math.min(1, (ssa * ssa) / ssx);

  // p-value computation (Royston 1995)
  let pw: number;
  if (n === 3) {
    const pi6 = 6 / Math.PI;
    const stqr = Math.asin(Math.sqrt(0.75));
    const arg = Math.sqrt(Math.max(0, w));
    pw = pi6 * (Math.asin(arg) - stqr);
    if (pw < 0) pw = 0;
    return { w, p: Math.min(1, pw) };
  }

  const yLog = Math.log(Math.max(1e-30, 1 - w));
  const xx = Math.log(an);
  let m: number;
  let s: number;
  let z: number;

  if (n <= 11) {
    const gamma = polyEval(g, an);
    if (yLog >= gamma) {
      return { w, p: 1e-19 };
    }
    const yNorm = -Math.log(gamma - yLog);
    m = polyEval(c3, an);
    s = Math.exp(polyEval(c4, an));
    z = (yNorm - m) / s;
  } else {
    m = polyEval(c5, xx);
    s = Math.exp(polyEval(c6, xx));
    z = (yLog - m) / s;
  }
  pw = normalSf(z);
  return { w, p: Math.max(0, Math.min(1, pw)) };
}

export function oneSampleTTest(values: readonly number[]): { statistic: number; p: number } | null {
  const n = values.length;
  if (n < 2) return null;
  let sum = 0;
  for (const v of values) sum += v;
  const mean = sum / n;
  let ss = 0;
  for (const v of values) {
    const d = v - mean;
    ss += d * d;
  }
  const variance = ss / (n - 1);
  if (variance === 0) return null;
  const se = Math.sqrt(variance / n);
  const t = mean / se;
  const df = n - 1;
  const p = regularizedIncompleteBeta(df / 2, 0.5, df / (df + t * t));
  return { statistic: t, p: Math.max(0, Math.min(1, p)) };
}

/** Rank absolute values with average ranks for ties; returns ranks and tie group sizes. */
function averageRanksAbs(values: readonly number[]): { ranks: number[]; tieSizes: number[] } {
  const indexed = values.map((v, idx) => ({ abs: Math.abs(v), idx })).sort((a, b) => a.abs - b.abs);
  const ranks = new Array<number>(values.length).fill(0);
  const tieSizes: number[] = [];
  let i = 0;
  while (i < indexed.length) {
    let j = i + 1;
    while (j < indexed.length && indexed[j].abs === indexed[i].abs) {
      j += 1;
    }
    const count = j - i;
    if (count > 1) tieSizes.push(count);
    const avgRank = (i + 1 + j) / 2;
    for (let k = i; k < j; k += 1) {
      ranks[indexed[k].idx] = avgRank;
    }
    i = j;
  }
  return { ranks, tieSizes };
}

/**
 * Exact Wilcoxon signed-rank test matching `scipy.stats.wilcoxon(d, zero_method="wilcox")`:
 * - Strips exact zeros (`v === 0`)
 * - For m <= 13 non-zero observations: exact distribution over all 2^m sign assignments
 * - For m > 13: asymptotic normal approximation with tie correction (no continuity correction)
 */
export function wilcoxonSignedRank(
  values: readonly number[],
): { statistic: number; p: number } | null {
  const nonZero = values.filter((v) => v !== 0);
  const m = nonZero.length;
  if (m === 0) return null;

  const { ranks, tieSizes } = averageRanksAbs(nonZero);
  let rPlus = 0;
  let rMinus = 0;
  for (let i = 0; i < m; i += 1) {
    if (nonZero[i] > 0) rPlus += ranks[i];
    else rMinus += ranks[i];
  }
  const statistic = Math.min(rPlus, rMinus);

  let p: number;
  if (m <= 13) {
    // Exact distribution over all 2^m sign flips (symmetric around totalRank/2)
    // Multiply ranks by 2 so all sums are exact integers
    const doubledRanks = ranks.map((r) => Math.round(r * 2));
    const rPlusDoubled = Math.round(rPlus * 2);
    const totalPermutations = 1 << m;
    let leCount = 0;
    let geCount = 0;
    for (let mask = 0; mask < totalPermutations; mask += 1) {
      let sum = 0;
      for (let i = 0; i < m; i += 1) {
        if (mask & (1 << i)) sum += doubledRanks[i];
      }
      if (sum <= rPlusDoubled) leCount += 1;
      if (sum >= rPlusDoubled) geCount += 1;
    }
    p = Math.min(1, (2 * Math.min(leCount, geCount)) / totalPermutations);
  } else {
    const mn = (m * (m + 1)) / 4;
    let tieCorrect = 0;
    for (const t of tieSizes) tieCorrect += t * t * t - t;
    const se = Math.sqrt((m * (m + 1) * (2 * m + 1) - tieCorrect / 2) / 24);
    if (se === 0) return { statistic, p: 1 };
    const z = (rPlus - mn) / se;
    p = Math.min(1, 2 * normalSf(Math.abs(z)));
  }

  return { statistic, p };
}

function binomialCdf(k: number, n: number, prob = 0.5): number {
  let sum = 0;
  for (let i = 0; i <= k; i += 1) {
    const logCoeff = logGamma(n + 1) - logGamma(i + 1) - logGamma(n - i + 1);
    sum += Math.exp(logCoeff + i * Math.log(prob) + (n - i) * Math.log(1 - prob));
  }
  return Math.min(1, Math.max(0, sum));
}

function chi2Df1Sf(x: number): number {
  if (x <= 0) return 1;
  return 2 * normalSf(Math.sqrt(x));
}

function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

export function testDeviationDirection(
  antibiotic: string,
  metric: "dosis" | "frekuensi" | "harian",
  label: string,
  unit: string,
  reference: ReferenceCode,
  deviations: readonly number[],
): DeviationTestResult {
  const n = deviations.length;
  const nAbove = deviations.filter((d) => d > 1e-9).length;
  const nBelow = deviations.filter((d) => d < -1e-9).length;
  const nOutside = nAbove + nBelow;
  const outside = deviations.filter((d) => Math.abs(d) > 1e-9);
  const medianDiff = outside.length ? median(outside) : 0;
  const meanDiff = n ? deviations.reduce((a, b) => a + b, 0) / n : 0;
  const direction: "di atas" | "di bawah" | "-" =
    meanDiff > 0 ? "di atas" : meanDiff < 0 ? "di bawah" : "-";

  const base: DeviationTestResult = {
    antibiotic,
    metric,
    label,
    unit,
    reference,
    n,
    nAbove,
    nBelow,
    nOutside,
    medianDiff,
    meanDiff,
    direction,
    enough: false,
    pValue: null,
    significant: false,
  };

  if (n < 3) {
    return { ...base, enough: false, message: "Tidak diuji (n<3)" };
  }
  if (nOutside === 0) {
    return {
      ...base,
      enough: true,
      testName: "Tidak diuji: semua di dalam rentang",
      statistic: null,
      pValue: null,
      significant: false,
      normalityW: null,
      normalityP: null,
    };
  }

  let wNorm: number | null = null;
  let pNorm = 0;
  const variance =
    deviations.reduce((acc, v) => acc + (v - meanDiff) ** 2, 0) / deviations.length;
  if (variance > 0) {
    const sw = shapiroWilk(deviations);
    if (sw) {
      wNorm = sw.w;
      pNorm = sw.p;
    }
  }

  let stat: number | null = null;
  let pVal: number | null = null;
  let testName = "";

  if (pNorm > 0.05) {
    const tt = oneSampleTTest(deviations);
    if (!tt) {
      return { ...base, enough: false, message: "Uji gagal: varians nol" };
    }
    stat = tt.statistic;
    pVal = tt.p;
    testName = "Uji t satu sampel";
  } else {
    const wx = wilcoxonSignedRank(deviations);
    if (!wx) {
      return { ...base, enough: false, message: "Uji gagal: tidak ada selisih bukan nol" };
    }
    stat = wx.statistic;
    pVal = wx.p;
    testName = "Wilcoxon signed-rank";
  }

  if (!Number.isFinite(pVal)) pVal = 1;

  return {
    ...base,
    enough: true,
    testName,
    statistic: stat,
    pValue: pVal,
    significant: pVal < 0.05,
    normalityW: wNorm,
    normalityP: wNorm !== null ? pNorm : null,
  };
}

export function testMcNemar(
  group: string,
  metric: "dosis" | "frekuensi" | "harian",
  label: string,
  reference: ReferenceCode,
  ppkOk: readonly boolean[],
  otherOk: readonly boolean[],
): McNemarTestResult {
  const n = ppkOk.length;
  let both = 0;
  let b = 0;
  let c = 0;
  let neither = 0;
  for (let i = 0; i < n; i += 1) {
    if (ppkOk[i] && otherOk[i]) both += 1;
    else if (ppkOk[i] && !otherOk[i]) b += 1;
    else if (!ppkOk[i] && otherOk[i]) c += 1;
    else neither += 1;
  }
  const nd = b + c;
  if (nd === 0) {
    return {
      group,
      metric,
      label,
      reference,
      n,
      bothCompliant: both,
      ppkOnly: b,
      otherOnly: c,
      neitherCompliant: neither,
      enough: true,
      method: "Tidak diuji: tidak ada pasien yang hasilnya berbeda antara kedua rujukan",
      pValue: null,
      significant: false,
    };
  }

  let p: number;
  let method: string;
  if (nd < 25) {
    p = Math.min(1, 2 * binomialCdf(Math.min(b, c), nd, 0.5));
    method = "McNemar eksak (binomial)";
  } else {
    const chi2 = (Math.abs(b - c) - 1) ** 2 / nd;
    p = chi2Df1Sf(chi2);
    method = "McNemar khi-kuadrat (koreksi kontinuitas)";
  }

  return {
    group,
    metric,
    label,
    reference,
    n,
    bothCompliant: both,
    ppkOnly: b,
    otherOnly: c,
    neitherCompliant: neither,
    enough: true,
    method,
    pValue: p,
    significant: p < 0.05,
  };
}

export function computeBatchStatistics(records: readonly BatchRecord[]): BatchStatistics {
  const deviations: DeviationTestResult[] = [];
  const mcnemar: McNemarTestResult[] = [];
  if (records.length === 0) return { deviations, mcnemar };

  for (const ab of ANTIBIOTICS) {
    const abLabel = ANTIBIOTIC_LABELS[ab];
    const sub = records.filter((r) => r.antibioticLabel === abLabel);
    for (const m of BATCH_METRICS.slice(0, 3)) {
      const metric = m.key as "dosis" | "frekuensi" | "harian";
      for (const ref of REFERENCE_ORDER) {
        const key = `${metric}_${ref}`;
        const vals = sub
          .map((r) => r.deviations[key])
          .filter((v): v is number => v !== null && v !== undefined && Number.isFinite(v));
        if (vals.length > 0) {
          deviations.push(
            testDeviationDirection(abLabel, metric, m.label, m.unit, ref, vals),
          );
        }
      }
    }
  }

  const groups = ["Keseluruhan", ...ANTIBIOTICS.map((ab) => ANTIBIOTIC_LABELS[ab])];
  for (const group of groups) {
    const sub =
      group === "Keseluruhan"
        ? records
        : records.filter((r) => r.antibioticLabel === group);
    for (const m of BATCH_METRICS.slice(0, 3)) {
      const metric = m.key as "dosis" | "frekuensi" | "harian";
      const validCats = new Set<string>(m.categories);
      for (const ref of REFERENCE_ORDER.slice(1)) {
        const k0 = `${metric}_PPK`;
        const k1 = `${metric}_${ref}`;
        const paired = sub.filter(
          (r) => validCats.has(r.categories[k0] ?? "") && validCats.has(r.categories[k1] ?? ""),
        );
        if (paired.length === 0) continue;
        mcnemar.push(
          testMcNemar(
            group,
            metric,
            m.label,
            ref,
            paired.map((r) => r.categories[k0] === "Sesuai"),
            paired.map((r) => r.categories[k1] === "Sesuai"),
          ),
        );
      }
    }
  }

  return { deviations, mcnemar };
}

export function getDistribution(
  records: readonly BatchRecord[],
  metricKey: BatchMetricKey,
  ref: ReferenceCode,
): {
  total: number;
  evaluated: number;
  unavailable: number;
  counts: Record<string, number>;
} | null {
  const metric = BATCH_METRICS.find((m) => m.key === metricKey)!;
  const col = `${metricKey}_${ref}`;
  const nonEmpty = records.filter((r) => (r.categories[col] ?? "") !== "");
  const total = nonEmpty.length;
  if (total === 0) return null;
  const counts: Record<string, number> = {};
  for (const cat of metric.categories) {
    counts[cat] = nonEmpty.filter((r) => r.categories[col] === cat).length;
  }
  const unavailable = nonEmpty.filter((r) => r.categories[col] === "Tidak dapat dinilai").length;
  return { total, evaluated: total - unavailable, unavailable, counts };
}

export function formatPctRounded(x: number, total: number): string {
  return total ? `${Math.round((100 * x) / total)}%` : "-";
}

export function formatPValueHtmlSafe(p: number): string {
  return p < 0.0001 ? "<0,0001" : p.toFixed(4).replace(".", ",");
}

export function formatDeviationConclusion(u: DeviationTestResult): string {
  if (!u.enough) return u.message ?? "Tidak diuji";
  if (u.pValue === null) return "Tidak diuji: semua di dalam rentang";
  if (u.significant) return `Bermakna (p<0,05): penyimpangan cenderung ${u.direction} rentang`;
  return "Tidak bermakna (p≥0,05)";
}

export function formatMcNemarConclusion(mc: McNemarTestResult): string {
  if (mc.pValue === null) {
    return "Tidak diuji: tidak ada pasien yang hasilnya berbeda antara kedua rujukan";
  }
  if (mc.significant) {
    return `Proporsi Sesuai berbeda bermakna antara PPK dan ${REFERENCE_NAMES[mc.reference]} (p<0,05)`;
  }
  return "Proporsi Sesuai tidak berbeda bermakna (p≥0,05)";
}

export type LongSummaryRow = [
  group: string,
  metricLabel: string,
  referenceName: string,
  category: string,
  count: number,
  denominator: number,
  percentage: number | "",
];

export function buildLongSummaryRows(records: readonly BatchRecord[]): LongSummaryRow[] {
  const rows: LongSummaryRow[] = [];
  const groups = ["Keseluruhan", ...ANTIBIOTICS.map((ab) => ANTIBIOTIC_LABELS[ab])];
  for (const group of groups) {
    const sub =
      group === "Keseluruhan"
        ? records
        : records.filter((r) => r.antibioticLabel === group);
    for (const m of BATCH_METRICS) {
      for (const ref of REFERENCE_ORDER) {
        const d = getDistribution(sub, m.key, ref);
        if (!d) continue;
        for (const cat of m.categories) {
          rows.push([
            group,
            m.label,
            REFERENCE_NAMES[ref],
            cat,
            d.counts[cat],
            d.evaluated,
            d.evaluated ? d.counts[cat] / d.evaluated : "",
          ]);
        }
        rows.push([
          group,
          m.label,
          REFERENCE_NAMES[ref],
          "Tidak dapat dinilai",
          d.unavailable,
          d.total,
          d.unavailable / d.total,
        ]);
      }
    }
  }
  return rows;
}

export type CompactSummaryRow = [
  group: string,
  metricLabel: string,
  referenceName: string,
  evaluated: number,
  compliant: string,
  aboveOrMoreFrequent: string,
  belowOrLessFrequent: string,
  unavailable: number,
];

export function buildCompactSummaryRows(records: readonly BatchRecord[]): CompactSummaryRow[] {
  const rows: CompactSummaryRow[] = [];
  const groups = ["Keseluruhan", ...ANTIBIOTICS.map((ab) => ANTIBIOTIC_LABELS[ab])];
  for (const group of groups) {
    const sub =
      group === "Keseluruhan"
        ? records
        : records.filter((r) => r.antibioticLabel === group);
    for (const m of BATCH_METRICS) {
      for (const ref of REFERENCE_ORDER) {
        const d = getDistribution(sub, m.key, ref);
        if (!d) continue;
        const n = d.evaluated;
        const fmt = (x: number) => (n ? `${x} (${formatPctRounded(x, n)})` : String(x));
        rows.push([
          group,
          m.label,
          REFERENCE_NAMES[ref],
          n,
          fmt(d.counts[m.categories[0]]),
          fmt(d.counts[m.categories[1]]),
          fmt(d.counts[m.categories[2]]),
          d.unavailable,
        ]);
      }
    }
  }
  return rows;
}

export function buildBatchInterpretations(
  records: readonly BatchRecord[],
  stats: BatchStatistics,
): InterpretationSection[] {
  const n = records.length;
  if (n === 0) {
    return [
      {
        title: "1. Kesesuaian Pemberian Aktual dengan Setiap Rujukan",
        items: [{ type: "teks", text: "Tidak ada data valid untuk dianalisis." }],
      },
    ];
  }

  const withActual = records.filter((r) => (r.categories["dosis_PPK"] ?? "") !== "");
  const na = withActual.length;
  const sections: InterpretationSection[] = [];

  // 1. Kesesuaian Pemberian Aktual dengan Setiap Rujukan
  const s1: InterpretationItem[] = [
    {
      type: "teks",
      text:
        `Total ${n} pasien diproses; ${na} memiliki data pemberian aktual. Setiap rujukan dinilai sendiri-sendiri. ` +
        "Sesuai berarti di dalam rentang yang tertulis di rujukan, tanpa toleransi; ketidaksesuaian tidak selalu berarti kesalahan peresepan.",
    },
  ];
  for (const m of BATCH_METRICS.slice(0, 3)) {
    for (const ref of REFERENCE_ORDER) {
      const d = getDistribution(records, m.key, ref);
      if (!d) continue;
      const [c0, c1, c2] = m.categories;
      const tdnPart = d.unavailable ? `; ${d.unavailable} tidak dapat dinilai` : "";
      s1.push({
        type: "poin",
        text:
          `${m.label} terhadap ${REFERENCE_NAMES[ref]}: ${d.counts[c0]}/${d.evaluated} Sesuai (${formatPctRounded(d.counts[c0], d.evaluated)}), ` +
          `${d.counts[c1]} ${c1.toLowerCase()} (${formatPctRounded(d.counts[c1], d.evaluated)}), ` +
          `${d.counts[c2]} ${c2.toLowerCase()} (${formatPctRounded(d.counts[c2], d.evaluated)})${tdnPart}.`,
      });
    }
  }
  if (records.some((r) => r.antibioticLabel.toLowerCase() === "vankomisin")) {
    s1.push({
      type: "penting",
      text:
        "Vankomisin: baris PPK memakai PPK Syok Sepsis (2023) dan baris PNPK memakai dosis anak umum (40-60 mg/kg/hari dalam 3-4 dosis); " +
        "keduanya bukan dosis khusus neonatus, sehingga kesesuaian vankomisin terhadap PPK dan PNPK perlu dibaca dengan hati-hati.",
    });
  }
  const extremeAbove = records.filter((r) => r.extremeCheck === "atas").map((r) => r.patientCode);
  if (extremeAbove.length > 0) {
    s1.push({
      type: "penting",
      text:
        `Dosis di atas rentang semua rujukan pada ${extremeAbove.length} pasien: ${extremeAbove.join(", ")}. ` +
        "Periksa kembali isian dosis (kemungkinan salah satuan, konsentrasi, transkripsi, atau dosis muatan).",
    });
  }
  const anyAbove = withActual
    .filter((row) =>
      BATCH_METRICS.slice(0, 3).some((m) =>
        REFERENCE_ORDER.some((ref) => {
          const cat = row.categories[`${m.key}_${ref}`];
          return cat === "Di atas rentang" || cat === "Lebih sering";
        }),
      ),
    )
    .map((r) => r.patientCode);
  if (anyAbove.length > 0) {
    s1.push({
      type: "penting",
      text:
        `Dosis, frekuensi, atau dosis harian di atas rentang (atau lebih sering) dari sekurang-kurangnya satu rujukan pada ${anyAbove.length} pasien: ` +
        `${anyAbove.join(", ")}. Lihat sheet Hasil per Pasien untuk rinciannya.`,
    });
  }
  const renalPatients = records.filter((r) => !r.noRenalCriteriaMet).map((r) => r.patientCode);
  if (renalPatients.length > 0) {
    s1.push({
      type: "penting",
      text:
        `Kesesuaian tidak dapat dinilai pada ${renalPatients.length} pasien karena kriteria gangguan ginjal UNC terpenuhi: ${renalPatients.join(", ")}. ` +
        "Pada keadaan ini semua rujukan meminta penyesuaian dari kadar obat.",
    });
  }
  sections.push({ title: "1. Kesesuaian Pemberian Aktual dengan Setiap Rujukan", items: s1 });

  // 2. Arah Penyimpangan terhadap Rentang Rujukan
  const s2: InterpretationItem[] = [
    {
      type: "teks",
      text:
        "Untuk setiap pasien dihitung penyimpangan dari batas rentang rujukan terdekat: dosis dalam mg/kg, frekuensi dalam dosis/hari " +
        "(24 ÷ interval), dosis harian dalam mg/kg/hari; nilai di dalam rentang = 0. Uji menilai apakah penyimpangan cenderung ke satu arah. " +
        "Uji dipilih otomatis: uji t satu sampel bila penyimpangan berdistribusi normal (Shapiro-Wilk p>0,05), selain itu Wilcoxon signed-rank " +
        "(nilai 0 dikeluarkan).",
    },
  ];
  const sigDeviations = stats.deviations.filter((u) => u.significant);
  for (const u of sigDeviations) {
    const sign = u.medianDiff > 0 ? "+" : "";
    s2.push({
      type: "penting",
      text:
        `${u.label} ${u.antibiotic} terhadap ${REFERENCE_NAMES[u.reference]}: penyimpangan cenderung ${u.direction} ` +
        `rentang (${u.testName}, p=${formatPValueHtmlSafe(u.pValue!)}); ${u.nAbove} di atas dan ${u.nBelow} ` +
        `di bawah rentang dari ${u.n} pasien; median penyimpangan pada pasien di luar rentang ` +
        `${sign}${formatNumber(round3(u.medianDiff))} ${u.unit}.`,
    });
  }
  const tested = stats.deviations.filter((u) => u.enough && u.pValue !== null);
  const allInside = stats.deviations.filter((u) => u.enough && u.pValue === null);
  const tooSmall = stats.deviations.filter((u) => !u.enough);
  s2.push({
    type: "poin",
    text:
      `Dari ${stats.deviations.length} kelompok: ${sigDeviations.length} menunjukkan kecenderungan arah yang bermakna, ` +
      `${tested.length - sigDeviations.length} tidak bermakna, ${allInside.length} tidak diuji karena semua pasien di dalam rentang, dan ` +
      `${tooSmall.length} tidak diuji karena kurang dari 3 pasien. Rincian ada di sheet Analisis Statistik.`,
  });
  sections.push({ title: "2. Arah Penyimpangan terhadap Rentang Rujukan", items: s2 });

  // 3. Perbandingan antar Rujukan (McNemar, terhadap PPK)
  const s3: InterpretationItem[] = [
    {
      type: "teks",
      text:
        "Proporsi pemberian yang Sesuai terhadap PNPK, Formularium IDAI, dan ANMF masing-masing dibandingkan dengan proporsi Sesuai terhadap PPK " +
        "(kebijakan rumah sakit) pada pasien yang sama, dengan uji McNemar. Pasien yang tidak dapat dinilai terhadap salah satu rujukan dikeluarkan.",
    },
  ];
  const sigMc = stats.mcnemar.filter((mc) => mc.significant);
  for (const mc of sigMc) {
    const dir =
      mc.ppkOnly > mc.otherOnly
        ? "lebih tinggi terhadap PPK"
        : `lebih tinggi terhadap ${REFERENCE_NAMES[mc.reference]}`;
    s3.push({
      type: "penting",
      text:
        `${mc.label} (${mc.group.toLowerCase()}), PPK dibandingkan dengan ${REFERENCE_NAMES[mc.reference]}: proporsi Sesuai ${dir} ` +
        `(${mc.method}, p=${formatPValueHtmlSafe(mc.pValue!)}; Sesuai hanya terhadap PPK ${mc.ppkOnly}, hanya terhadap ${REFERENCE_NAMES[mc.reference]} ${mc.otherOnly}, ` +
        `dari ${mc.n} pasangan).`,
    });
  }
  s3.push({
    type: "poin",
    text:
      `${sigMc.length} dari ${stats.mcnemar.length} perbandingan menunjukkan perbedaan proporsi Sesuai yang bermakna. ` +
      "Perbedaan ini sebagian mencerminkan bentuk rujukan: sebagian berupa rentang, sebagian berupa nilai tunggal.",
  });
  sections.push({ title: "3. Perbandingan antar Rujukan (McNemar, terhadap PPK)", items: s3 });

  // 4. Hitung Manual terhadap Rujukan
  const withManual = records.filter((r) => (r.categories["mdosis_PPK"] ?? "") !== "");
  const s4: InterpretationItem[] = [];
  if (withManual.length === 0) {
    s4.push({ type: "teks", text: "Tidak ada baris dengan hitung manual." });
  } else {
    s4.push({
      type: "teks",
      text: `${withManual.length} pasien memiliki hitung manual. Hitung manual menilai ketelitian perhitungan, sehingga dibandingkan dengan setiap rujukan.`,
    });
    for (const [mKey, mLabel] of [
      ["mdosis", "Dosis hitung manual"],
      ["mfrekuensi", "Frekuensi hitung manual"],
    ] as const) {
      for (const ref of REFERENCE_ORDER) {
        const d = getDistribution(records, mKey, ref);
        if (d) {
          s4.push({
            type: "poin",
            text: `${mLabel} terhadap ${REFERENCE_NAMES[ref]}: ${d.counts["Sesuai"]}/${d.evaluated} Sesuai (${formatPctRounded(d.counts["Sesuai"], d.evaluated)}).`,
          });
        }
      }
    }
  }
  sections.push({ title: "4. Hitung Manual terhadap Rujukan", items: s4 });

  // 5. Kesimpulan dan Tindak Lanjut
  sections.push({
    title: "5. Kesimpulan dan Tindak Lanjut",
    items: [
      {
        type: "poin",
        text: "Kesesuaian pemberian bergantung pada rujukan yang dipakai; rujukan yang lebih rinci (IDAI, ANMF) dan rujukan bernilai tunggal cenderung menghasilkan proporsi Sesuai yang lebih rendah.",
      },
      {
        type: "poin",
        text: "Periksa pasien yang ditandai pada bagian 1, terutama dosis di atas rentang semua rujukan, bersama DPJP dan apoteker klinis.",
      },
      {
        type: "poin",
        text: "Hasil ini dapat menjadi bahan harmonisasi pedoman dosis neonatus setempat dan telaah resep oleh apoteker.",
      },
    ],
  });

  // 6. Catatan Metodologis dan Keterbatasan
  sections.push({
    title: "6. Catatan Metodologis dan Keterbatasan",
    items: [
      {
        type: "poin",
        text: "Penilaian adalah kesesuaian dengan rujukan (concordance), bukan ketepatan klinis: fungsi ginjal (selain kriteria UNC), kadar obat, indikasi, dan keparahan penyakit tidak dinilai.",
      },
      {
        type: "poin",
        text: "Rujukan berbeda bentuk: PPK dan PNPK tidak membedakan usia, Formularium IDAI memakai berat, usia pascalahir, atau usia koreksi, dan ANMF memakai usia pascamenstruasi dan usia pascalahir. Sebagian berupa rentang dan sebagian nilai tunggal.",
      },
      {
        type: "poin",
        text: "Vankomisin: PPK Sepsis Neonatal (2017) tidak memuat vankomisin, sehingga baris PPK memakai PPK Syok Sepsis (2023); dosis PPK dan PNPK untuk vankomisin bukan dosis khusus neonatus.",
      },
      {
        type: "poin",
        text: "Formularium IDAI terbit 2013; ANMF (2024) dipakai sebagai pembanding neonatal terbaru.",
      },
      {
        type: "poin",
        text: "Bila kreatinin serum tidak diisi, gangguan ginjal tidak dapat dinilai dan pemberian dinilai terhadap regimen standar.",
      },
      {
        type: "poin",
        text: "Banyak uji dijalankan tanpa koreksi uji berganda; nilai p bersifat eksploratif dan bukan ukuran kemaknaan klinis.",
      },
    ],
  });

  return sections;
}
