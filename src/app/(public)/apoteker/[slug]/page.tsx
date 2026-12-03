import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { ArrowLeft, ArrowUpRight, BadgeCheck, BookOpenCheck, Building2, GraduationCap, ShieldCheck } from 'lucide-react'
import { PharmacistPortrait } from '@/components/pharmacist/PharmacistPortrait'
import { Badge } from '@/components/ui/Badge'
import { getPublicPharmacistProfileBySlug } from '@/lib/pharmacist/queries'

export const dynamic = 'force-dynamic'

const dateFormatter = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })

function formatDate(value: string | null | undefined) {
  return value ? dateFormatter.format(new Date(value)) : null
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const data = await getPublicPharmacistProfileBySlug(slug)
  if (!data) {
    return {
      title: 'Profil Apoteker | PustakaObat.id',
    }
  }
  return {
    title: `${data.profile.display_name} | PustakaObat.id`,
    description: `${data.profile.role_title} di PustakaObat.id · ${data.profile.affiliation}`,
  }
}

export default async function PharmacistPublicProfilePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const data = await getPublicPharmacistProfileBySlug(slug)
  if (!data) notFound()

  const { profile, reviewedMonographs } = data

  return (
    <div className="container max-w-4xl px-4 pb-28">
      <Link href="/obat" className="mb-5 inline-flex min-h-11 items-center gap-2 text-sm font-bold text-primary hover:text-primary-hover">
        <ArrowLeft size={17} /> Kembali ke pustaka
      </Link>

      <header className="rounded-2xl border border-border border-l-[6px] border-l-primary bg-surface p-6 md:p-8">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:gap-8">
          <PharmacistPortrait
            src={profile.photo_url}
            alt={profile.photo_alt || profile.display_name}
            displayName={profile.display_name}
            credit={profile.photo_credit}
            creditUrl={profile.photo_credit_url}
          />

          <div className="min-w-0 flex-1">
            <Badge variant="success" className="mb-3 px-3 py-1">
              <BadgeCheck className="mr-1" size={13} /> {profile.role_title}
            </Badge>
            <h1 className="font-serif text-3xl font-bold leading-tight text-text md:text-4xl">
              {profile.display_name}
            </h1>
            <p className="mt-3 flex items-start gap-2.5 text-sm leading-6 text-text-muted md:text-base">
              <Building2 className="mt-1 shrink-0 text-primary" size={18} aria-hidden="true" />
              <span>{profile.affiliation}</span>
            </p>

            {profile.registration_number && (
              <p className="mt-3 inline-flex items-center gap-2 rounded-lg border border-border bg-surface-2 px-3 py-1.5 text-xs font-medium text-text-muted">
                <ShieldCheck size={15} className="text-primary" aria-hidden="true" />
                Nomor registrasi: {profile.registration_number}
              </p>
            )}

            <p className="mt-5 text-[15px] leading-7 text-text/90 md:text-base">
              {profile.bio}
            </p>
          </div>
        </div>
      </header>

      <div className="mt-6 grid gap-6 md:grid-cols-[1.2fr_0.8fr]">
        <section className="rounded-2xl border border-border bg-surface p-6">
          <div className="flex items-center gap-2.5">
            <GraduationCap className="text-primary" size={22} aria-hidden="true" />
            <h2 className="font-serif text-2xl font-semibold text-text">Pendidikan</h2>
          </div>
          <ol className="mt-5 space-y-4">
            {profile.education.map((item, index) => (
              <li key={`${item.year}-${index}`} className="flex gap-4 border-b border-border/70 pb-4 last:border-b-0 last:pb-0">
                <span className="shrink-0 font-mono text-sm font-bold text-primary">{item.year}</span>
                <div className="min-w-0 text-sm leading-6 text-text">
                  <p className="font-semibold text-text">{item.degree}</p>
                  <p className="text-text-muted">{item.institution}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="rounded-2xl border border-border bg-surface p-6">
          <h2 className="font-serif text-2xl font-semibold text-text">Tautan profesional</h2>
          <p className="mt-2 text-sm leading-6 text-text-muted">
            Rekam akademik dan identitas peneliti dari sumber resmi yang dapat diverifikasi secara terbuka.
          </p>
          <ul className="mt-5 space-y-3">
            {profile.professional_links.map((item) => (
              <li key={item.url}>
                <a
                  href={item.url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex min-h-11 items-center justify-between gap-3 rounded-xl border border-border bg-surface-2 px-4 py-3 text-sm font-semibold text-primary transition-colors hover:border-primary hover:bg-primary/5"
                >
                  <span>{item.label}</span>
                  <ArrowUpRight className="shrink-0" size={16} aria-hidden="true" />
                </a>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="mt-6 rounded-2xl border border-border bg-surface p-6">
        <div className="flex items-center gap-2.5">
          <BookOpenCheck className="text-primary" size={22} aria-hidden="true" />
          <h2 className="font-serif text-2xl font-semibold text-text">Monografi yang ditinjau</h2>
        </div>
        <p className="mt-2 text-sm leading-6 text-text-muted">
          Daftar monografi obat di PustakaObat.id yang memiliki bagian terbit hasil peninjauan {profile.display_name}.
        </p>

        {reviewedMonographs.length > 0 ? (
          <ul className="mt-5 grid gap-3 sm:grid-cols-2">
            {reviewedMonographs.map((item) => (
              <li key={item.drug_id}>
                <Link
                  href={`/obat/${item.slug}`}
                  className="flex min-h-12 items-center justify-between gap-3 rounded-xl border border-border bg-surface-2 px-4 py-3 transition-colors hover:border-primary hover:bg-primary/5"
                >
                  <div className="min-w-0">
                    <p className="font-serif text-lg font-semibold capitalize text-text">{item.display_name}</p>
                    <p className="mt-0.5 text-xs text-text-muted">
                      {item.reviewed_section_count} bagian ditinjau
                      {item.latest_reviewed_at ? ` · ${formatDate(item.latest_reviewed_at)}` : ''}
                    </p>
                  </div>
                  <ArrowUpRight className="shrink-0 text-primary" size={17} aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-4 rounded-xl border border-dashed border-border p-5 text-sm text-text-muted">
            Belum ada bagian monografi terbit yang ditautkan ke profil ini.
          </p>
        )}
      </section>
    </div>
  )
}
