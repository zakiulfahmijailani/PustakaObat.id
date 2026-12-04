import { requireAdmin } from '@/lib/auth/server'
import { queryNeon } from '@/lib/neon/server'
import { redirect } from 'next/navigation'
import { Button } from '@/components/ui/Button'

export default async function PrivacyNoticePage() {
  await requireAdmin()
  const notices=await queryNeon<{version:string;notice:string;effective_at:string}>('select version,notice,effective_at from public.contributor_privacy_notices order by effective_at desc')
  async function publish(form:FormData) {
    'use server'
    const {profile}=await requireAdmin()
    const version=String(form.get('version')||'').trim()
    const notice=String(form.get('notice')||'').trim()
    if (!version || version.length>100 || !notice || notice.length>50000 || form.get('authorized')!=='yes') throw Error('Lengkapi naskah, versi dan konfirmasi pengesahan.')
    await queryNeon(`with added as (
      insert into public.contributor_privacy_notices(version,notice,effective_at,approved_by)
      values($1,$2,now(),$3) returning version)
      insert into public.audit_logs(user_id,action,resource_type,resource_id,metadata)
      select $3,'APPROVE_PRIVACY_NOTICE','profile',$3,jsonb_build_object('version',version) from added`,[version,notice,profile.id])
    redirect('/admin/users/privasi')
  }
  return <main className="max-w-3xl space-y-6"><h1 className="font-serif text-3xl">Pemberitahuan privasi kontributor</h1>
    {notices.map(n=><details key={n.version}><summary>Versi {n.version} · {new Date(n.effective_at).toLocaleDateString('id-ID')}</summary><p className="whitespace-pre-wrap">{n.notice}</p></details>)}
    <form action={publish} className="space-y-5"><p>Gunakan naskah yang telah disahkan pengelola. Cantumkan identitas dan kontak pengelola, tanggal berlaku, penyedia dan lokasi pemrosesan, dasar pemrosesan, masa simpan, hak kontributor dan prosedur insiden.</p>
    <label className="block">Versi unik<input name="version" required maxLength={100} className="block rounded-xl border p-3"/></label>
    <label className="block">Naskah lengkap<textarea name="notice" required rows={14} maxLength={50000} className="block w-full rounded-xl border p-3"/></label>
    <label className="flex gap-3"><input name="authorized" required type="checkbox" value="yes"/>Saya telah memeriksa pengesahan ketentuan dan pemberitahuan privasi ini. Naskah berlaku untuk pendaftaran sejak diterbitkan.</label>
    <Button type="submit">Terbitkan pemberitahuan</Button></form></main>
}
