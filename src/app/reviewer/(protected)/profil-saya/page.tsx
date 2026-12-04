import { requireReviewer } from '@/lib/auth/server'
import { queryNeon } from '@/lib/neon/server'
import { revalidatePath } from 'next/cache'
import { Button } from '@/components/ui/Button'

export default async function MyProfilePage() {
  const {profile}=await requireReviewer()
  const [row]=await queryNeon<{display_name:string;role_title:string;affiliation:string;bio:string;expertise:string;public_disclosure:string;education:{degree:string}[];is_published:boolean;allow_attribution:boolean}>(`select pp.display_name,pp.role_title,pp.affiliation,pp.bio,pp.expertise,pp.public_disclosure,pp.education,pp.is_published,pp.allow_attribution
    from public.pharmacist_public_profiles pp join public.contributor_registrations r using(profile_id) where pp.profile_id=$1`,[profile.id])
  async function change(form:FormData) {
    'use server'
    const {profile}=await requireReviewer()
    const publish=form.get('decision')==='publish'
    const link=publish && form.get('link')==='yes'
    await queryNeon(`with decision as (
      update public.contributor_registrations set profile_approved_at=case when $2 then now() else null end,profile_withdrawn_at=case when $2 then null else now() end
      where profile_id=$1 and role='reviewer' returning profile_id
    ), changed as (
      update public.pharmacist_public_profiles set is_published=$2,allow_attribution=$3 where profile_id in(select profile_id from decision) returning profile_id
    ) insert into public.audit_logs(user_id,action,resource_type,resource_id,metadata) select profile_id,'REVIEWER_PROFILE_CONSENT','profile',profile_id,jsonb_build_object('publish',$2::boolean,'attribution',$3::boolean) from changed`,[profile.id,publish,link])
    revalidatePath('/reviewer/profil-saya')
  }
  return <main className="max-w-2xl space-y-5"><h1 className="font-serif text-3xl">Pratinjau profil profesional</h1>{row?<><h2>{row.display_name}</h2><p>{row.role_title} · {row.affiliation}</p><p>{row.bio}</p><p>{row.education.map(e=>e.degree).join(', ')}</p><p>{row.expertise}</p><p>{row.public_disclosure}</p><p>Status: {row.is_published?'Terbit':'Privat'}</p><form action={change} className="space-y-4"><label className="block"><input type="checkbox" name="link" value="yes" defaultChecked={row.allow_attribution}/> Izinkan atribusi pada bagian yang saya review</label><div className="flex gap-4"><Button name="decision" value="publish">Setujui publikasi profil</Button><Button variant="outline" name="decision" value="withdraw">Tarik izin</Button></div></form></>:<p>Belum ada pengajuan profil melalui formulir kontributor ini.</p>}</main>
}
