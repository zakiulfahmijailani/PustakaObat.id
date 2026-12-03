"use client";

import { Fragment, useRef, useState } from "react";
import {
  AlertCircle,
  ChevronDown,
  Download,
  FileSpreadsheet,
  FileText,
  Filter,
  LoaderCircle,
  Printer,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import {
  ANTIBIOTICS,
  ANTIBIOTIC_LABELS,
  BATCH_MAX_ROWS,
  BATCH_RESULT_HEADERS,
  CALCULATOR_RULE_VERSION,
  CATEGORY_COLORS,
  REFERENCE_NAMES,
  REFERENCE_ORDER,
  downloadBatchSummaryPdf,
  formatDeviationConclusion,
  formatIndonesianTimestamp,
  formatMcNemarConclusion,
  formatPValueHtmlSafe,
  processBatchTable,
  type BatchProcessingResult,
} from "@/lib/neonatal-calculator";
import {
  downloadBatchResult,
  downloadBatchTemplate,
  readBatchWorkbook,
} from "@/lib/neonatal-calculator/batch-workbook";

const MAX_FILE_BYTES = 5 * 1024 * 1024;
type BatchViewTab = "summary" | "stats" | "interpretation" | "warnings" | "patients";
type PatientFilter = "all" | "extreme" | "above" | "renal";

function CategoryBadge({ text }: { text: string }) {
  if (!text || text === "-") return <span className="text-text-muted">-</span>;
  const matchedEntry = Object.entries(CATEGORY_COLORS).find(([cat]) => text.startsWith(cat));
  const color = matchedEntry ? matchedEntry[1] : "#6c757d";
  return (
    <span className="text-xs font-semibold" style={{ color }}>
      {text}
    </span>
  );
}

export function BatchCalculator({ onPrintReport }: { onPrintReport?: () => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [filename, setFilename] = useState<string | null>(null);
  const [result, setResult] = useState<BatchProcessingResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"processing" | "template" | "excel" | "pdf" | null>(null);
  const [processingStage, setProcessingStage] = useState<string | null>(null);
  const [wantExcel, setWantExcel] = useState(true);
  const [wantPdf, setWantPdf] = useState(true);

  const [viewTab, setViewTab] = useState<BatchViewTab>("summary");
  const [patientFilter, setPatientFilter] = useState<PatientFilter>("all");
  const [antibioticFilter, setAntibioticFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedRow, setExpandedRow] = useState<number | null>(null);

  const processFile = async (file: File) => {
    setError(null);
    setResult(null);
    setFilename(file.name);
    const lowerName = file.name.toLowerCase();
    if (!lowerName.endsWith(".xlsx") && !lowerName.endsWith(".csv")) {
      setError("Gunakan berkas Excel berformat .xlsx atau .csv.");
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setError("Ukuran berkas maksimal 5 MB.");
      return;
    }

    setBusy("processing");
    try {
      setProcessingStage("Membaca workbook");
      const table = await readBatchWorkbook(file);
      setProcessingStage("Memvalidasi baris dan menghitung regimen empat rujukan");
      await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
      const processed = processBatchTable(table);
      if (processed.processedCount === 0) {
        const skipSummary =
          processed.skippedWarnings.length > 0
            ? ` ${processed.skippedWarnings.join(" ")}`
            : "";
        throw new Error(
          `Tidak ada baris data valid yang dapat diproses setelah baris CONTOH diabaikan.${skipSummary}`,
        );
      }
      setProcessingStage("Menyiapkan ringkasan, analisis statistik, dan interpretasi");
      await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
      setResult(processed);
      setViewTab("summary");
      setPatientFilter("all");
      setAntibioticFilter("all");
      setSearchQuery("");
      setExpandedRow(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Berkas tidak dapat diproses.");
    } finally {
      setBusy(null);
      setProcessingStage(null);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const clearResult = () => {
    setFilename(null);
    setResult(null);
    setError(null);
    setProcessingStage(null);
    setExpandedRow(null);
    if (inputRef.current) inputRef.current.value = "";
  };

  const getTemplate = async () => {
    setBusy("template");
    setError(null);
    try {
      await downloadBatchTemplate();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Template gagal dibuat.");
    } finally {
      setBusy(null);
    }
  };

  const exportExcel = async () => {
    if (!result) return;
    setBusy("excel");
    setError(null);
    try {
      await downloadBatchResult(result);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Hasil Excel gagal diekspor.");
    } finally {
      setBusy(null);
    }
  };

  const exportPdf = () => {
    if (!result) return;
    setBusy("pdf");
    setError(null);
    try {
      downloadBatchSummaryPdf(result);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "PDF ringkasan gagal dibuat.");
    } finally {
      setBusy(null);
    }
  };

  const processAndDownloadSelected = async () => {
    if (!result) {
      setError("Belum ada berkas yang diunggah. Pilih berkas Excel (.xlsx) atau CSV terlebih dahulu.");
      return;
    }
    if (!wantExcel && !wantPdf) {
      setError("Pilih minimal satu format hasil (Excel atau PDF ringkasan).");
      return;
    }
    if (wantExcel) await exportExcel();
    if (wantPdf) exportPdf();
  };

  const filteredRecords =
    result?.records.filter((rec) => {
      const q = searchQuery.trim().toLowerCase();
      const queryMatches = !q || rec.patientCode.toLowerCase().includes(q);
      const abMatches = antibioticFilter === "all" || rec.antibioticLabel === antibioticFilter;
      const anyAbove = REFERENCE_ORDER.some((ref) =>
        ["dosis", "frekuensi", "harian"].some((m) => {
          const cat = rec.categories[`${m}_${ref}`];
          return cat === "Di atas rentang" || cat === "Lebih sering";
        }),
      );
      const statusMatches =
        patientFilter === "all" ||
        (patientFilter === "extreme" && rec.extremeCheck !== null) ||
        (patientFilter === "above" && anyAbove) ||
        (patientFilter === "renal" && !rec.noRenalCriteriaMet);
      return queryMatches && abMatches && statusMatches;
    }) ?? [];

  const antibioticCounts = ANTIBIOTICS.map((ab) => {
    const label = ANTIBIOTIC_LABELS[ab];
    return {
      label,
      count: result?.records.filter((r) => r.antibioticLabel === label).length ?? 0,
    };
  });

  return (
    <div className="min-w-0 space-y-6">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,0.82fr)_minmax(0,1.35fr)]">
        <div className="min-w-0 space-y-4 print-hide">
          <div className="rounded-2xl border border-border bg-surface p-5">
            <div className="flex items-start gap-3">
              <div className="rounded-xl bg-primary/10 p-2.5 text-primary">
                <FileSpreadsheet size={22} aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-xl font-semibold text-text">Evaluasi Batch (Banyak Pasien)</h2>
                <p className="mt-1 text-sm leading-relaxed text-text-muted">
                  Alur kerja: (1) unduh Template Excel; (2) isi satu baris per pasien pada sheet Data Pasien; (3) unggah berkas dan unduh hasil Excel serta PDF ringkasan. Baris CONTOH diabaikan otomatis.
                </p>
              </div>
            </div>

            <div className="mt-5 grid gap-3">
              <Button
                type="button"
                variant="outline"
                onClick={getTemplate}
                disabled={busy !== null}
                className="min-h-11 w-full min-w-0 justify-center whitespace-normal"
              >
                {busy === "template" ? <LoaderCircle className="animate-spin" size={18} /> : <Download size={18} />}
                Unduh Template Excel
              </Button>

              <label
                className={`flex min-h-32 w-full min-w-0 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-5 py-6 text-center transition-colors ${
                  busy ? "cursor-wait border-border bg-surface-2" : "border-primary/35 bg-primary/5 hover:border-primary"
                }`}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault();
                  const file = event.dataTransfer.files?.[0];
                  if (file && busy === null) void processFile(file);
                }}
              >
                {busy === "processing" ? (
                  <LoaderCircle className="animate-spin text-primary" size={28} />
                ) : (
                  <Upload className="text-primary" size={28} />
                )}
                <span className="mt-2 text-sm font-semibold text-text">
                  {busy === "processing" ? "Memproses berkas…" : "Unggah berkas terisi (.xlsx / .csv)"}
                </span>
                <span className="mt-1 max-w-full text-xs leading-relaxed text-text-muted">
                  Maksimal 5 MB · maksimal {BATCH_MAX_ROWS.toLocaleString("id-ID")} baris
                </span>
                <input
                  ref={inputRef}
                  type="file"
                  accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
                  className="sr-only"
                  disabled={busy !== null}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void processFile(file);
                  }}
                />
              </label>

              {busy === "processing" && processingStage && (
                <div className="rounded-xl border border-primary/20 bg-primary/5 p-3 text-sm" role="status" aria-live="polite">
                  <div className="flex items-center gap-2 font-semibold text-primary">
                    <LoaderCircle className="animate-spin" size={17} />
                    {processingStage}
                  </div>
                </div>
              )}

              {filename && (
                <div className="flex w-full min-w-0 items-center justify-between gap-3 rounded-xl bg-surface-2 px-3 py-2 text-sm">
                  <span className="min-w-0 truncate text-text">{filename}</span>
                  <button
                    type="button"
                    onClick={clearResult}
                    className="rounded-lg p-2 text-text-muted hover:bg-background hover:text-error"
                    aria-label="Hapus hasil batch"
                  >
                    <Trash2 size={17} />
                  </button>
                </div>
              )}

              <div className="rounded-xl border border-border bg-background p-3 text-sm">
                <p className="font-semibold text-text">Format hasil unduhan:</p>
                <div className="mt-2 flex flex-wrap gap-4">
                  <label className="flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-primary"
                      checked={wantExcel}
                      onChange={(e) => setWantExcel(e.target.checked)}
                    />
                    <span>Excel (.xlsx)</span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-primary"
                      checked={wantPdf}
                      onChange={(e) => setWantPdf(e.target.checked)}
                    />
                    <span>PDF ringkasan</span>
                  </label>
                </div>
                <Button
                  type="button"
                  onClick={() => void processAndDownloadSelected()}
                  disabled={busy !== null || !result}
                  className="mt-3 min-h-11 w-full justify-center"
                >
                  <Download size={18} />
                  Proses Data &amp; Unduh Hasil
                </Button>
              </div>
            </div>
          </div>

          <div className="flex items-start gap-3 rounded-2xl border border-info/20 bg-info/5 p-4 text-sm leading-relaxed text-text-muted">
            <ShieldCheck size={20} className="mt-0.5 shrink-0 text-info" aria-hidden="true" />
            <div>
              <strong className="block text-text">Diproses lokal di browser</strong>
              Berkas dan hasil tidak disimpan di server dan tidak dikirim keluar. Gunakan kode pasien tanpa nama, nomor rekam medis, atau identitas langsung.
            </div>
          </div>
        </div>

        <div className="min-w-0 space-y-4">
          {error && (
            <div className="flex items-start gap-3 rounded-2xl border border-error/30 bg-error/10 p-4 text-sm text-error print-hide" role="alert">
              <AlertCircle size={20} className="mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {!result ? (
            <div className="flex min-h-72 items-center justify-center rounded-2xl border border-dashed border-border bg-surface p-8 text-center print-hide">
              <div>
                <FileSpreadsheet className="mx-auto text-text-muted" />
                <h2 className="mt-3 text-xl font-semibold text-text">Belum ada berkas diproses</h2>
                <p className="mt-2 max-w-md text-sm text-text-muted">
                  Unggah berkas Excel (.xlsx) atau CSV yang sudah diisi pada panel di samping untuk melihat ringkasan kesesuaian, analisis statistik, interpretasi, dan daftar peringatan.
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Print-only PustakaObat.id branding header */}
              <div className="hidden items-center justify-between border-b border-border pb-3 print:flex">
                <div className="flex items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/brand-logo.png" alt="PustakaObat.id — Pustaka Obat Indonesia" className="h-9 w-auto" />
                </div>
                <div className="text-right text-xs text-text-muted">
                  <p className="font-semibold text-text">Ringkasan Evaluasi Batch — PustakaObat.id</p>
                  <p>Dibuat: {formatIndonesianTimestamp()} · Versi aturan {CALCULATOR_RULE_VERSION}</p>
                </div>
              </div>

              <div className="rounded-2xl border border-border bg-surface p-5 print-break-inside-avoid" aria-live="polite">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-primary">Pemrosesan selesai</p>
                    <h2 className="mt-1 text-xl font-semibold text-text">Ringkasan Evaluasi Batch</h2>
                  </div>
                  <div className="flex flex-wrap gap-2 print-hide">
                    <Button type="button" onClick={exportExcel} disabled={busy !== null} className="min-h-10">
                      {busy === "excel" ? <LoaderCircle className="animate-spin" size={16} /> : <Download size={16} />}
                      Unduh Excel (.xlsx)
                    </Button>
                    <Button type="button" variant="outline" onClick={exportPdf} disabled={busy !== null} className="min-h-10">
                      <FileText size={16} />
                      Unduh PDF Ringkasan
                    </Button>
                    {onPrintReport && (
                      <Button type="button" variant="outline" onClick={onPrintReport} className="min-h-10">
                        <Printer size={16} />
                        Cetak / Simpan sebagai PDF
                      </Button>
                    )}
                  </div>
                </div>

                <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-xl bg-surface-2 p-3">
                    <dt className="text-xs text-text-muted">Baris data dibaca</dt>
                    <dd className="mt-1 text-2xl font-bold text-text">{result.totalDataRowsRead}</dd>
                  </div>
                  <div className="rounded-xl bg-success/10 p-3">
                    <dt className="text-xs text-success">Diproses</dt>
                    <dd className="mt-1 text-2xl font-bold text-success">{result.processedCount}</dd>
                  </div>
                  <div className="rounded-xl bg-error/10 p-3">
                    <dt className="text-xs text-error">Dilewati</dt>
                    <dd className="mt-1 text-2xl font-bold text-error">{result.skippedCount}</dd>
                  </div>
                  <div className="rounded-xl bg-info/10 p-3">
                    <dt className="text-xs text-info">Baris CONTOH diabaikan</dt>
                    <dd className="mt-1 text-2xl font-bold text-info">{result.ignoredExampleRows}</dd>
                  </div>
                </dl>

                <div className="mt-5 border-t border-border pt-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">Distribusi antibiotik</p>
                  <div className="mt-3 grid gap-3 sm:grid-cols-3">
                    {antibioticCounts.map(({ label, count }) => {
                      const pct = result.processedCount ? Math.round((count / result.processedCount) * 100) : 0;
                      return (
                        <div key={label}>
                          <div className="flex justify-between gap-3 text-sm">
                            <span className="font-medium text-text">{label}</span>
                            <span className="text-text-muted">
                              {count} · {pct}%
                            </span>
                          </div>
                          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-2">
                            <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Sub-navigation for screen inspection */}
              <div className="flex flex-wrap gap-2 print-hide" role="tablist" aria-label="Bagian hasil batch">
                {(
                  [
                    ["summary", "Ringkasan Kesesuaian"],
                    ["stats", "Analisis Statistik"],
                    ["interpretation", "Interpretasi & Kesimpulan"],
                    ["warnings", `Peringatan (${result.allWarnings.length})`],
                    ["patients", `Hasil per Pasien (${result.processedCount})`],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={viewTab === key}
                    onClick={() => setViewTab(key)}
                    className={`rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors ${
                      viewTab === key
                        ? "border-primary bg-primary text-white"
                        : "border-border bg-surface text-text-muted hover:bg-surface-2"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* 1. Ringkasan Kesesuaian */}
              <div className={`${viewTab === "summary" ? "block" : "hidden print:block"} rounded-2xl border border-border bg-surface p-4`}>
                <h3 className="mb-3 text-base font-semibold text-text">Kesesuaian dengan Setiap Rujukan</h3>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[700px] border-collapse text-left text-xs">
                    <thead>
                      <tr className="bg-surface-2 text-text">
                        <th className="border border-border px-2.5 py-2">Kelompok</th>
                        <th className="border border-border px-2.5 py-2">Metrik</th>
                        <th className="border border-border px-2.5 py-2">Rujukan</th>
                        <th className="border border-border px-2.5 py-2">Dinilai (n)</th>
                        <th className="border border-border px-2.5 py-2">Sesuai</th>
                        <th className="border border-border px-2.5 py-2">Di atas rentang / lebih sering</th>
                        <th className="border border-border px-2.5 py-2">Di bawah rentang / lebih jarang</th>
                        <th className="border border-border px-2.5 py-2">Tidak dapat dinilai</th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.compactSummary.map((row, idx) => (
                        <tr key={idx} className="odd:bg-background even:bg-surface">
                          {row.map((val, cIdx) => (
                            <td key={cIdx} className="border border-border px-2.5 py-1.5">
                              {val}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* 2. Analisis Statistik */}
              <div className={`${viewTab === "stats" ? "block" : "hidden print:block"} space-y-4 rounded-2xl border border-border bg-surface p-4`}>
                <div>
                  <h3 className="mb-2 text-base font-semibold text-text">Arah Penyimpangan terhadap Rentang Rujukan</h3>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[740px] border-collapse text-left text-xs">
                      <thead>
                        <tr className="bg-surface-2">
                          <th className="border border-border px-2 py-2">Antibiotik</th>
                          <th className="border border-border px-2 py-2">Metrik</th>
                          <th className="border border-border px-2 py-2">Rujukan</th>
                          <th className="border border-border px-2 py-2">n</th>
                          <th className="border border-border px-2 py-2">Di atas / di bawah</th>
                          <th className="border border-border px-2 py-2">Uji</th>
                          <th className="border border-border px-2 py-2">Nilai p</th>
                          <th className="border border-border px-2 py-2">Kesimpulan</th>
                        </tr>
                      </thead>
                      <tbody>
                        {result.statistics.deviations.map((u, idx) => (
                          <tr key={idx} className={u.significant ? "bg-[#fff3cd]/60" : ""}>
                            <td className="border border-border px-2 py-1.5">{u.antibiotic}</td>
                            <td className="border border-border px-2 py-1.5">{u.label}</td>
                            <td className="border border-border px-2 py-1.5">{REFERENCE_NAMES[u.reference]}</td>
                            <td className="border border-border px-2 py-1.5">{u.n}</td>
                            <td className="border border-border px-2 py-1.5">
                              {u.nAbove} / {u.nBelow}
                            </td>
                            <td className="border border-border px-2 py-1.5">
                              {u.enough && u.pValue !== null ? u.testName : "-"}
                            </td>
                            <td className="border border-border px-2 py-1.5">
                              {u.pValue !== null ? formatPValueHtmlSafe(u.pValue) : "-"}
                            </td>
                            <td className="border border-border px-2 py-1.5 font-medium">
                              {formatDeviationConclusion(u)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div>
                  <h3 className="mb-2 text-base font-semibold text-text">Perbandingan antar Rujukan (McNemar, terhadap PPK)</h3>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[780px] border-collapse text-left text-xs">
                      <thead>
                        <tr className="bg-surface-2">
                          <th className="border border-border px-2 py-2">Kelompok</th>
                          <th className="border border-border px-2 py-2">Metrik</th>
                          <th className="border border-border px-2 py-2">Rujukan pembanding</th>
                          <th className="border border-border px-2 py-2">N pasangan</th>
                          <th className="border border-border px-2 py-2">Hanya PPK</th>
                          <th className="border border-border px-2 py-2">Hanya pembanding</th>
                          <th className="border border-border px-2 py-2">Uji</th>
                          <th className="border border-border px-2 py-2">Nilai p</th>
                          <th className="border border-border px-2 py-2">Kesimpulan</th>
                        </tr>
                      </thead>
                      <tbody>
                        {result.statistics.mcnemar
                          .filter((mc) => mc.enough)
                          .map((mc, idx) => (
                            <tr key={idx} className={mc.significant ? "bg-[#fff3cd]/60" : ""}>
                              <td className="border border-border px-2 py-1.5">{mc.group}</td>
                              <td className="border border-border px-2 py-1.5">{mc.label}</td>
                              <td className="border border-border px-2 py-1.5">{REFERENCE_NAMES[mc.reference]}</td>
                              <td className="border border-border px-2 py-1.5">{mc.n}</td>
                              <td className="border border-border px-2 py-1.5">{mc.ppkOnly}</td>
                              <td className="border border-border px-2 py-1.5">{mc.otherOnly}</td>
                              <td className="border border-border px-2 py-1.5">{mc.method}</td>
                              <td className="border border-border px-2 py-1.5">
                                {mc.pValue !== null ? formatPValueHtmlSafe(mc.pValue) : "-"}
                              </td>
                              <td className="border border-border px-2 py-1.5 font-medium">
                                {formatMcNemarConclusion(mc)}
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              {/* 3. Interpretasi & Kesimpulan */}
              <div className={`${viewTab === "interpretation" ? "block" : "hidden print:block"} space-y-4 rounded-2xl border border-border bg-surface p-4`}>
                <h3 className="text-base font-semibold text-text">Interpretasi Hasil dan Kesimpulan</h3>
                {result.interpretations.map((sec) => (
                  <div key={sec.title} className="space-y-2">
                    <h4 className="rounded-lg bg-[#1F4E78] px-3 py-1.5 text-sm font-semibold text-white">
                      {sec.title}
                    </h4>
                    <div className="space-y-1.5 pl-1 text-sm">
                      {sec.items.map((item, idx) =>
                        item.type === "penting" ? (
                          <div
                            key={idx}
                            className="rounded-md border-l-4 border-[#e0a800] bg-[#fff3cd] px-3 py-2 font-semibold text-[#7a5c00]"
                          >
                            ★ {item.text}
                          </div>
                        ) : item.type === "poin" ? (
                          <div key={idx} className="flex gap-2 text-text">
                            <span>•</span>
                            <span>{item.text}</span>
                          </div>
                        ) : (
                          <p key={idx} className="text-text-muted">
                            {item.text}
                          </p>
                        ),
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* 4. Peringatan */}
              <div className={`${viewTab === "warnings" ? "block" : "hidden print:block"} rounded-2xl border border-border bg-surface p-4`}>
                <h3 className="mb-3 text-base font-semibold text-text">Peringatan dan Baris Dilewati</h3>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] border-collapse text-left text-xs">
                    <thead>
                      <tr className="bg-surface-2">
                        <th className="border border-border px-2.5 py-2">Baris sumber</th>
                        <th className="border border-border px-2.5 py-2">Kode pasien</th>
                        <th className="border border-border px-2.5 py-2">Kategori</th>
                        <th className="border border-border px-2.5 py-2">Catatan</th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.allWarnings.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="border border-border px-3 py-3 text-center text-text-muted">
                            Tidak ada peringatan.
                          </td>
                        </tr>
                      ) : (
                        result.allWarnings.map((w, idx) => (
                          <tr key={idx}>
                            <td className="border border-border px-2.5 py-1.5">
                              {w.sourceRow === Number.MAX_SAFE_INTEGER ? "" : w.sourceRow}
                            </td>
                            <td className="border border-border px-2.5 py-1.5 font-medium">{w.patientCode}</td>
                            <td
                              className={`border border-border px-2.5 py-1.5 font-semibold ${
                                w.severity === "PERINGATAN"
                                  ? "bg-[#f8d7da] text-[#b02a37]"
                                  : w.severity === "PERHATIAN"
                                    ? "bg-[#fff3cd] text-[#9a6700]"
                                    : "bg-[#e7f1ff] text-[#0b5ed7]"
                              }`}
                            >
                              {w.severity}
                            </td>
                            <td className="border border-border px-2.5 py-1.5">{w.message}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* 5. Pratinjau Hasil per Pasien (45 columns expandable) */}
              <div className={`${viewTab === "patients" ? "block" : "hidden"} min-w-0 overflow-hidden rounded-2xl border border-border bg-surface print-hide`}>
                <div className="border-b border-border px-4 py-3">
                  <h3 className="font-semibold text-text">Pratinjau Hasil per Pasien</h3>
                  <p className="text-xs text-text-muted">
                    Menampilkan {filteredRecords.length} dari {result.processedCount} pasien yang diproses. Rincian lengkap seluruh rujukan tersedia pada berkas Excel.
                  </p>
                </div>
                <div className="grid gap-3 border-b border-border bg-surface-2/40 p-4 md:grid-cols-[1fr_auto_auto]">
                  <label className="relative block">
                    <span className="sr-only">Cari kode pasien</span>
                    <Search className="pointer-events-none absolute left-3 top-3 text-text-muted" size={16} />
                    <input
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      type="search"
                      placeholder="Cari kode pasien"
                      className="min-h-10 w-full rounded-xl border border-border bg-surface pl-9 pr-3 text-sm outline-none focus:border-primary"
                    />
                  </label>
                  <label className="flex min-h-10 items-center gap-2 rounded-xl border border-border bg-surface px-3 text-xs">
                    <Filter size={15} className="text-primary" aria-hidden="true" />
                    <select
                      value={patientFilter}
                      onChange={(e) => setPatientFilter(e.target.value as PatientFilter)}
                      className="bg-transparent font-medium text-text outline-none"
                    >
                      <option value="all">Semua pasien ({result.processedCount})</option>
                      <option value="extreme">Dosis ekstrem</option>
                      <option value="above">Ada kategori di atas rentang / lebih sering</option>
                      <option value="renal">Kriteria gangguan ginjal UNC</option>
                    </select>
                  </label>
                  <label className="flex min-h-10 items-center rounded-xl border border-border bg-surface px-3 text-xs">
                    <select
                      value={antibioticFilter}
                      onChange={(e) => setAntibioticFilter(e.target.value)}
                      className="bg-transparent font-medium text-text outline-none"
                    >
                      <option value="all">Semua antibiotik</option>
                      {ANTIBIOTICS.map((ab) => (
                        <option key={ab} value={ANTIBIOTIC_LABELS[ab]}>
                          {ANTIBIOTIC_LABELS[ab]}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="max-w-full overflow-x-auto">
                  <table className="w-full min-w-[760px] text-left text-xs">
                    <thead className="bg-surface-2 text-text">
                      <tr>
                        <th className="px-3 py-2.5">Baris</th>
                        <th className="px-3 py-2.5">Kode</th>
                        <th className="px-3 py-2.5">Antibiotik</th>
                        <th className="px-3 py-2.5">Aktual</th>
                        <th className="px-3 py-2.5">PPK</th>
                        <th className="px-3 py-2.5">ANMF 2024</th>
                        <th className="px-3 py-2.5">Rincian</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {filteredRecords.map((rec) => {
                        const open = expandedRow === rec.sourceRow;
                        return (
                          <Fragment key={`${rec.sourceRow}-${rec.patientCode}`}>
                            <tr className="hover:bg-primary/[0.02]">
                              <td className="px-3 py-2 text-text-muted">{rec.sourceRow}</td>
                              <td className="px-3 py-2 font-semibold text-text">{rec.patientCode}</td>
                              <td className="px-3 py-2">{rec.antibioticLabel}</td>
                              <td className="px-3 py-2">
                                {rec.cells["Dosis Aktual (mg)"]} {rec.cells["Frekuensi Aktual"]}
                              </td>
                              <td className="px-3 py-2">
                                <CategoryBadge text={String(rec.cells["Dosis Aktual terhadap PPK RSUP Dr. M. Djamil"] ?? "-")} />
                              </td>
                              <td className="px-3 py-2">
                                <CategoryBadge text={String(rec.cells["Dosis Aktual terhadap ANMF 2024"] ?? "-")} />
                              </td>
                              <td className="px-3 py-2">
                                <button
                                  type="button"
                                  onClick={() => setExpandedRow(open ? null : rec.sourceRow)}
                                  className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                                >
                                  Rincian lengkap
                                  <ChevronDown size={14} className={open ? "rotate-180" : ""} />
                                </button>
                              </td>
                            </tr>
                            {open && (
                              <tr className="bg-surface-2/40">
                                <td colSpan={7} className="px-4 py-3">
                                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                                    {BATCH_RESULT_HEADERS.map((hdr) => (
                                      <div key={hdr} className="rounded-lg border border-border bg-surface p-2">
                                        <div className="text-[11px] font-semibold text-text-muted">{hdr}</div>
                                        <div className="mt-0.5 text-xs font-medium text-text">
                                          {String(rec.cells[hdr] ?? "-")}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
