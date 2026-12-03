'use client'

import { useState } from 'react'
import Link from 'next/link'
import { AlertCircle, CheckCircle2, ExternalLink, Loader2, Send } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'

export interface ApprovedSectionQueueItem {
  draft_id: string
  drug_key: string
  drug_name: string
  slug: string
  section_type: string
  reviewed_at: string
  reviewer_name: string
  version: number
  identity_status?: 'validated' | 'provisional'
  has_evidence_binding?: boolean
}

const SECTION_LABELS: Record<string, string> = {
  indication: 'Indikasi', dosage: 'Dosis dan penggunaan', warnings: 'Peringatan',
  side_effects: 'Efek samping', drug_interactions: 'Interaksi obat',
  specific_populations: 'Populasi khusus', pregnancy: 'Kehamilan',
  clinical_pharmacology: 'Farmakologi klinis', mechanism: 'Mekanisme kerja',
  pharmacokinetics: 'Farmakokinetik', storage: 'Penyimpanan',
  how_supplied: 'Sediaan', contraindication: 'Kontraindikasi',
}

export function ApprovedSectionPublicationQueue({
  items,
  heldItems = [],
}: {
  items: ApprovedSectionQueueItem[]
  heldItems?: ApprovedSectionQueueItem[]
}) {
  const router = useRouter()
  const [pending, setPending] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)

  async function publish(item: ApprovedSectionQueueItem) {
    if (pending) return
    setPending(item.draft_id)
    setFeedback(null)
    try {
      const response = await fetch('/api/staging/editorial', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'publish_section', draftId: item.draft_id }),
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(result.error || 'Bagian belum dapat diterbitkan.')
      setFeedback({
        kind: 'success',
        text: `${SECTION_LABELS[item.section_type] || item.section_type} untuk ${item.drug_name} (Versi ${item.version}) berhasil diterbitkan.`,
      })
      router.refresh()
    } catch (error) {
      setFeedback({
        kind: 'error',
        text: error instanceof Error ? error.message : 'Bagian belum dapat diterbitkan.',
      })
    } finally {
      setPending(null)
    }
  }

  if (!items.length && !heldItems.length) {
    return (
      <div className="rounded-3xl border border-dashed border-border p-14 text-center">
        <CheckCircle2 className="mx-auto text-success" size={34} />
        <h2 className="mt-4 font-serif text-2xl text-text">Antrean publikasi kosong</h2>
        <p className="mt-2 text-sm text-text-muted">Belum ada bagian baru yang disetujui Reviewer dan menunggu publikasi Admin.</p>
      </div>
    )
  }

  return <div className="space-y-4">
    {feedback && (
      <div
        role={feedback.kind === 'error' ? 'alert' : 'status'}
        className={`flex items-start gap-3 rounded-2xl border p-4 text-sm ${
          feedback.kind === 'error'
            ? 'border-error/30 bg-error/10 text-error'
            : 'border-success/30 bg-success/10 text-success'
        }`}
      >
        {feedback.kind === 'error' ? <AlertCircle className="mt-0.5 shrink-0" size={18} /> : <CheckCircle2 className="mt-0.5 shrink-0" size={18} />}
        <p>{feedback.text}</p>
      </div>
    )}

    {items.map((item) => <article key={item.draft_id} className="rounded-3xl border border-border bg-surface p-6">
      <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex flex-wrap gap-2"><Badge variant="success">Disetujui Reviewer</Badge><Badge variant="outline">Versi {item.version}</Badge></div>
          <h2 className="mt-4 font-serif text-2xl text-text">{item.drug_name}</h2>
          <p className="mt-1 font-bold text-primary">{SECTION_LABELS[item.section_type] || item.section_type}</p>
          <p className="mt-2 text-xs text-text-muted">Disetujui oleh {item.reviewer_name} pada {new Date(item.reviewed_at).toLocaleString('id-ID')}</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Button variant="outline" asChild><Link href={`/admin/staging/${item.drug_key}`}><ExternalLink size={16} />Periksa detail</Link></Button>
          <Button disabled={pending !== null} onClick={() => publish(item)}>
            {pending === item.draft_id ? <Loader2 className="animate-spin" size={17} /> : <Send size={17} />}
            {pending === item.draft_id ? 'Menerbitkan...' : 'Terbitkan bagian'}
          </Button>
        </div>
      </div>
    </article>)}

    {heldItems.length > 0 && (
      <section className="mt-8 space-y-3 rounded-3xl border border-warning/30 bg-warning/5 p-6">
        <h2 className="font-serif text-2xl text-text">Ditahan karena prasyarat belum lengkap ({heldItems.length})</h2>
        <p className="text-sm text-text-muted">Bagian berikut sudah disetujui Reviewer, tetapi belum memenuhi syarat validasi konsep obat atau keterikatan evidence FDA.</p>
        <div className="space-y-3 pt-2">
          {heldItems.map((item) => (
            <article key={item.draft_id} className="flex flex-col gap-4 rounded-2xl border border-border bg-surface p-5 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <div className="flex flex-wrap gap-2">
                  <Badge variant="warning">Perlu tindak lanjut</Badge>
                  <Badge variant="outline">Versi {item.version}</Badge>
                </div>
                <p className="mt-2 font-serif text-xl text-text">{item.drug_name} · {SECTION_LABELS[item.section_type] || item.section_type}</p>
                <p className="mt-1 text-xs text-text-muted">
                  {item.identity_status !== 'validated'
                    ? 'Identitas konsep obat di staging masih provisional.'
                    : 'Draf belum terikat ke sumber evidence FDA yang terverifikasi.'}
                </p>
              </div>
              <Button variant="outline" asChild><Link href={`/admin/staging/${item.drug_key}`}><ExternalLink size={16} />Periksa detail</Link></Button>
            </article>
          ))}
        </div>
      </section>
    )}
  </div>
}
