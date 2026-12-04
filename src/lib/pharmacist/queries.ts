import { isNeonConfigured, queryNeon } from '@/lib/neon/server'

export interface PharmacistEducationItem {
  year: string
  degree: string
  institution: string
}

export interface PharmacistProfessionalLink {
  label: string
  url: string
}

export interface PublicPharmacistProfile {
  id: string
  profile_id: string
  slug: string
  display_name: string
  role_title: string
  affiliation: string
  bio: string
  education: PharmacistEducationItem[]
  photo_url: string | null
  photo_alt: string | null
  photo_credit: string | null
  photo_credit_url: string | null
  professional_links: PharmacistProfessionalLink[]
  expertise: string | null
  public_disclosure: string | null
  registration_number: string | null
}

export interface ReviewedPublishedMonograph {
  drug_id: string
  display_name: string
  slug: string
  reviewed_section_count: number
  latest_reviewed_at: string | null
}

export async function getPublicPharmacistProfileBySlug(slug: string) {
  if (!isNeonConfigured()) return null

  const normalizedSlug = slug.trim().toLowerCase()
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(normalizedSlug)) return null

  try {
    const rows = await queryNeon<PublicPharmacistProfile>(
      `select
         id,
         profile_id,
         slug,
         display_name,
         role_title,
         affiliation,
         bio,
         education,
         photo_url,
         photo_alt,
         photo_credit,
         photo_credit_url,
         professional_links,
         expertise, public_disclosure, allow_attribution, registration_number
       from public.pharmacist_public_profiles
       where slug = $1 and is_published = true
       limit 1`,
      [normalizedSlug],
    )

    const profile = rows[0]
    if (!profile) return null

    const reviewedMonographs = await queryNeon<ReviewedPublishedMonograph>(
      `select
         d.id as drug_id,
         coalesce(nullif(d.generic_name, ''), d.name) as display_name,
         trim(both '-' from regexp_replace(lower(coalesce(nullif(d.generic_name, ''), d.name)), '[^a-z0-9]+', '-', 'g')) as slug,
         count(s.id)::int as reviewed_section_count,
         max(s.approved_at) as latest_reviewed_at
       from public.drugs d
       join public.drug_monograph_sections s on s.drug_id = d.id
       where d.status = 'published'
         and s.status = 'published'
         and s.approved_by = $1::uuid
         and exists(select 1 from public.pharmacist_public_profiles pp where pp.profile_id=s.approved_by and pp.is_published and pp.allow_attribution)
       group by d.id, d.generic_name, d.name
       order by max(s.approved_at) desc nulls last, display_name asc`,
      [profile.profile_id],
    )

    return {
      profile: {
        ...profile,
        education: Array.isArray(profile.education) ? profile.education : [],
        professional_links: Array.isArray(profile.professional_links) ? profile.professional_links : [],
      },
      reviewedMonographs,
    }
  } catch {
    return null
  }
}
