-- Fix publish_approved_section validation for v3.2 staged concepts and add
-- database-backed public pharmacist profiles linked to stable reviewer accounts.

create or replace function public.publish_approved_section(
  _draft_id uuid,
  _actor_id uuid
)
returns table (drug_id uuid, publication_id uuid, public_section_id uuid, section_type text)
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  actor_profile public.profiles;
  approved_draft public.monograph_editorial_drafts;
  staged public.monograph_staging_drugs;
  public_drug_id uuid;
  publication uuid;
  section_id uuid;
  public_section_type text;
begin
  if _actor_id is null then
    raise exception 'An administrator is required to publish a section.';
  end if;

  select * into actor_profile
  from public.profiles
  where id = _actor_id
    and is_active = true
    and account_status = 'active'
    and role in ('admin', 'super_admin');

  if actor_profile.id is null then
    raise exception 'An active administrator account is required to publish a section.';
  end if;

  select * into approved_draft
  from public.monograph_editorial_drafts
  where id = _draft_id
    and status = 'pharmacist_approved'
    and reviewed_by is not null
    and reviewed_at is not null
    and reviewed_by is distinct from authored_by
  for update;

  if approved_draft.id is null then
    raise exception 'Only a pharmacist-approved draft can be published.';
  end if;

  if approved_draft.source_label_id is null or cardinality(approved_draft.source_section_types) = 0 then
    raise exception 'Approved draft must be bound to verified FDA label evidence before publication.';
  end if;

  if length(trim(approved_draft.content_indonesian)) < 40 then
    raise exception 'Approved draft content is too short for publication.';
  end if;

  -- Lock the validated staged drug concept. v3.2 editorial availability can include
  -- validated concepts whose older v2.2 core_editorial_candidate flag was false.
  select * into staged
  from public.monograph_staging_drugs
  where drug_key = approved_draft.drug_key
    and identity_status = 'validated'
    and editorial_status = 'staging'
    and public_status = 'hidden'
  for update;

  if staged.drug_key is null then
    raise exception 'The validated staged drug concept was not found.';
  end if;

  if exists (
    select 1 from public.monograph_publication_sections ps
    where ps.editorial_draft_id = approved_draft.id
  ) then
    raise exception 'This monograph section has already been published.';
  end if;

  select p.id, p.drug_id into publication, public_drug_id
  from public.monograph_publications p
  where p.drug_key = approved_draft.drug_key
  for update;

  if publication is null then
    insert into public.drugs (
      name, generic_name, brand_names, category, dosage_form, strength,
      status, created_by, updated_by, published_at
    ) values (
      staged.preferred_name, staged.preferred_name, '{}'::text[], null, null, null,
      'published', _actor_id, _actor_id, now()
    ) returning id into public_drug_id;

    insert into public.monograph_publications (
      drug_key, drug_id, published_by, published_section_count
    ) values (
      approved_draft.drug_key, public_drug_id, _actor_id, 1
    ) returning id into publication;

    insert into public.monograph_publication_sources (
      publication_id, source_document_key, source_name, source_document_id,
      source_url, validation_status, usage_scope, retrieved_at
    )
    select publication, s.source_document_key, s.source_name, s.source_document_id,
      s.source_url, s.validation_status, s.usage_scope, s.retrieved_at
    from public.monograph_staging_source_documents s
    where s.drug_key = approved_draft.drug_key
    on conflict do nothing;

    update public.who_medicines
    set drug_id = public_drug_id
    where normalized_name = staged.normalized_name
      and is_active = true
      and publication_status = 'published';
  elsif exists (
    select 1 from public.monograph_publication_sections ps
    where ps.publication_id = publication
      and ps.section_type = approved_draft.section_type
  ) then
    raise exception 'This monograph section has already been published.';
  end if;

  public_section_type := case approved_draft.section_type
    when 'mechanism' then 'mechanism_of_action'
    else approved_draft.section_type
  end;

  insert into public.drug_monograph_sections (
    drug_id, section_type, content, status, generated_by_ai,
    created_by, updated_by, approved_by, approved_at
  ) values (
    public_drug_id, public_section_type::public.section_type,
    approved_draft.content_indonesian, 'published', false,
    approved_draft.authored_by, _actor_id,
    approved_draft.reviewed_by, approved_draft.reviewed_at
  ) returning id into section_id;

  insert into public.monograph_publication_sections (
    publication_id, editorial_draft_id, public_section_id,
    section_type, approved_by, approved_at
  ) values (
    publication, approved_draft.id, section_id,
    approved_draft.section_type, approved_draft.reviewed_by, approved_draft.reviewed_at
  );

  update public.monograph_publications p
  set published_section_count = (
    select count(*)::int
    from public.monograph_publication_sections ps
    where ps.publication_id = publication
  ), updated_at = now()
  where p.id = publication;

  insert into public.monograph_editorial_events (
    draft_id, drug_key, actor_id, action, metadata
  ) values (
    approved_draft.id, approved_draft.drug_key, _actor_id, 'SECTION_PUBLISHED',
    jsonb_build_object(
      'publication_id', publication,
      'drug_id', public_drug_id,
      'public_section_id', section_id,
      'section_type', approved_draft.section_type,
      'draft_version', approved_draft.version,
      'reviewed_by', approved_draft.reviewed_by,
      'reviewed_at', approved_draft.reviewed_at,
      'source_evidence_remains_hidden', true
    )
  );

  insert into public.audit_logs (
    user_id, action, resource_type, resource_id, metadata
  ) values (
    _actor_id, 'PUBLISH_MONOGRAPH_SECTION', 'drug_monograph_section', section_id,
    jsonb_build_object(
      'drug_key', approved_draft.drug_key,
      'draft_id', approved_draft.id,
      'draft_version', approved_draft.version,
      'publication_id', publication,
      'section_type', approved_draft.section_type,
      'reviewed_by', approved_draft.reviewed_by
    )
  );

  return query select public_drug_id, publication, section_id, approved_draft.section_type;
end;
$$;

comment on function public.publish_approved_section(uuid, uuid) is
  'Publishes one pharmacist-approved Indonesian draft section for any validated staged drug concept. Raw evidence remains hidden.';

create table if not exists public.pharmacist_public_profiles (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null unique references public.profiles(id) on delete restrict,
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  display_name text not null,
  role_title text not null,
  affiliation text not null,
  bio text not null,
  education jsonb not null default '[]'::jsonb check (jsonb_typeof(education) = 'array'),
  photo_url text,
  photo_alt text,
  photo_credit text,
  photo_credit_url text,
  professional_links jsonb not null default '[]'::jsonb check (jsonb_typeof(professional_links) = 'array'),
  registration_number text,
  is_published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists set_pharmacist_public_profiles_updated_at on public.pharmacist_public_profiles;
create trigger set_pharmacist_public_profiles_updated_at
before update on public.pharmacist_public_profiles
for each row execute function public.set_updated_at();

comment on table public.pharmacist_public_profiles is
  'Public-facing pharmacist reviewer profiles linked by stable profile_id to public.profiles.';

insert into public.pharmacist_public_profiles (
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
  registration_number,
  is_published
)
select
  p.id,
  'yoneta-srangenge',
  'apt. Yoneta Srangenge, S.Farm., M.Sc.',
  'Apoteker peninjau monografi',
  'Departemen Farmakologi dan Farmasi Klinis, Fakultas Farmasi, Universitas Andalas.',
  'Yoneta Srangenge adalah apoteker dan dosen di Fakultas Farmasi Universitas Andalas. Bidang keahliannya mencakup farmasi klinis, farmakoterapi penyakit infeksi, dan pengobatan presisi. Penelitiannya antara lain membahas penggunaan antibiotik di rumah sakit.',
  '[
    {"year": "2017", "degree": "MSc Clinical Pharmacy International Practice and Policy", "institution": "University College London, Inggris"},
    {"year": "2014", "degree": "Profesi Apoteker", "institution": "Universitas Andalas"},
    {"year": "2013", "degree": "Sarjana Farmasi", "institution": "Universitas Andalas"}
  ]'::jsonb,
  'https://sippmi.unand.ac.id/foto/dbcbc52f-3ccb-4502-8830-135755142bef.jpg',
  'apt. Yoneta Srangenge',
  'Foto: Universitas Andalas',
  'https://research.unand.ac.id/researchers/6701499-yoneta-srangenge',
  '[
    {"label": "Profil resmi Universitas Andalas", "url": "https://research.unand.ac.id/researchers/6701499-yoneta-srangenge"},
    {"label": "ORCID", "url": "https://orcid.org/0000-0003-4150-876X"}
  ]'::jsonb,
  null,
  true
from public.profiles p
where p.id = '30edd941-9dad-4cf0-a655-2c47efe192d2'
on conflict (profile_id) do update set
  slug = excluded.slug,
  display_name = excluded.display_name,
  role_title = excluded.role_title,
  affiliation = excluded.affiliation,
  bio = excluded.bio,
  education = excluded.education,
  photo_url = excluded.photo_url,
  photo_alt = excluded.photo_alt,
  photo_credit = excluded.photo_credit,
  photo_credit_url = excluded.photo_credit_url,
  professional_links = excluded.professional_links,
  registration_number = null,
  is_published = excluded.is_published,
  updated_at = now();
