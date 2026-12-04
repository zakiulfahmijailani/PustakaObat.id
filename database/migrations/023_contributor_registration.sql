begin;

create table if not exists public.contributor_privacy_notices (
  version text primary key,
  notice text not null check (length(trim(notice)) > 0),
  effective_at timestamptz not null,
  approved_by uuid not null references public.profiles(id)
);
create table if not exists public.contributor_registrations (
  profile_id uuid primary key references public.profiles(id),
  role text not null check (role in ('editor','reviewer')),
  answers jsonb not null,
  consents jsonb not null,
  profile_approved_at timestamptz,
  profile_withdrawn_at timestamptz,
  submitted_at timestamptz not null default now()
);
alter table public.contributor_privacy_notices enable row level security;
alter table public.contributor_registrations enable row level security;
alter table public.pharmacist_public_profiles add column if not exists allow_attribution boolean not null default false;
alter table public.pharmacist_public_profiles add column if not exists expertise text;
alter table public.pharmacist_public_profiles add column if not exists public_disclosure text;
-- Preserve the attribution of existing, already published profiles on first migration.
update public.pharmacist_public_profiles p set allow_attribution=true
where p.is_published and not exists(select 1 from public.contributor_registrations r where r.profile_id=p.profile_id);
commit;
