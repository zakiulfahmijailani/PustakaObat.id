'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import type { ContributorRole } from '@/lib/auth/contributor'

type Policy = { id:string; privacy:{version:string;notice:string} } | null
function Select({name,label,values,onChange}:{name:string;label:string;values:string[];onChange?:(v:string)=>void}) {
  return <label className="block space-y-1">{label}<select className="block w-full rounded-xl border p-3" name={name} required defaultValue="" onChange={e=>onChange?.(e.target.value)}><option value="" disabled>Pilih</option>{values.map(v=><option key={v}>{v}</option>)}</select></label>
}
export function ReviewerOnboardingForm({name,email,role,policy}:{name:string;email:string;role:ContributorRole;policy:Policy}) {
  const [student,setStudent]=useState(false)
  const [conflict,setConflict]=useState(false)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const router=useRouter()
  const editor=role==='editor'
  const label=editor?'Editor':'Reviewer'
  async function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if(!policy || busy) return
    const body=new FormData(e.currentTarget)
    setBusy(true);setError('')
    try {
      const response=await fetch('/api/auth/reviewer-onboarding',{method:'POST',body})
      const result=await response.json()
      if(!response.ok) throw new Error(result.error)
      router.replace('/pending-approval')
    } catch(err) {setError(err instanceof Error?err.message:'Pengiriman gagal. Coba kembali.');setBusy(false)}
  }
  return <form onSubmit={submit} className="w-full max-w-2xl space-y-5 rounded-3xl bg-surface p-7 shadow">
    <h1 className="font-serif text-3xl">Pendaftaran {label}</h1>
    <p>Email terverifikasi: {email}. Admin memeriksa pengajuan sebelum mengaktifkan akses.</p>
    <p>{editor?'Kontribusi bersifat sukarela dan tidak memengaruhi nilai akademik. Editor menyusun draf di bawah supervisi.':'Admin memeriksa kualifikasi apoteker dan izin publikasi profil secara terpisah.'}</p>
    <p><a href="/ketentuan/v1/kontributor.txt" target="_blank" className="underline">Ketentuan kontributor v1.0</a> · <a href={'/ketentuan/v1/'+role+'.txt'} target="_blank" className="underline">Perjanjian {label} v1.0</a></p>
    {policy?<details><summary>Pemberitahuan privasi {policy.privacy.version}</summary><p className="whitespace-pre-wrap">{policy.privacy.notice}</p></details>:<p role="status">Pengajuan akan dibuka setelah pengelola mengesahkan pemberitahuan privasi kontributor.</p>}
    <fieldset disabled={!policy || busy} className="space-y-5">
    <input type="hidden" name="role" value={role}/><input type="hidden" name="policyId" value={policy?.id || ''}/>
    <Input name="fullName" label="Nama lengkap" defaultValue={name} required maxLength={150}/>
    <Input name="institution" label="Institusi / program studi" required maxLength={200}/>
    <Input name="phone" label="WhatsApp untuk koordinasi (opsional)" maxLength={30}/>
    {editor?<><Select name="editorType" label="Status Editor" values={['Mahasiswa Farmasi','Apoteker','Tenaga kefarmasian lain','Lainnya']} onChange={v=>setStudent(v==='Mahasiswa Farmasi')}/>
    {student&&<Select name="semester" label="Semester" values={['1','2','3','4','5','6','7','8','Lainnya']}/>}
    <Input name="interests" label="Pengalaman atau bidang minat (opsional)"/></>:<>
    <Select name="registrationStatus" label="Status profesi" values={['Aktif','Dalam proses pembaruan','Tidak aktif','Perlu klarifikasi']}/>
    <Input name="authority" label="Lembaga dan negara registrasi" required/><Input name="professionalLicenseNumber" label="Nomor registrasi profesi (internal)" required minLength={4}/>
    <Input name="reviewScope" label="Kompetensi dan batas lingkup review" required/><Input name="workExperience" label="Pengalaman kerja (minimal 20 karakter)" minLength={20} required/>
    <details className="space-y-3"><summary>Informasi profesional tambahan (opsional, internal)</summary>
    <Input name="sipaNumber" label="Nomor SIPA"/><Input name="awards" label="Penghargaan"/><Input name="publications" label="Publikasi pilihan"/>
    <Input name="linkedinUrl" type="url" label="LinkedIn (HTTPS)"/><Input name="instagramUrl" type="url" label="Instagram (HTTPS)"/><Input name="youtubeUrl" type="url" label="YouTube (HTTPS)"/></details>
    <Input name="cv" type="file" accept="application/pdf" label="CV privat (PDF, maksimal 5 MB)" required/>
    <h2 className="font-serif text-2xl">Profil profesional</h2>
    <Input name="displayName" label="Nama tampil dan gelar" required/><Input name="roleTitle" label="Jabatan" required/>
    <Input name="affiliation" label="Afiliasi untuk ditampilkan" required/>
    <label className="block">Biografi profesional (80–150 kata)<textarea className="block w-full rounded-xl border p-3" name="bio" required rows={5}/></label>
    <Input name="education" label="Pendidikan, bidang dan institusi" required/><Input name="expertise" label="Keahlian" required/>
    <Input name="disclosure" label="Deklarasi konflik untuk profil publik" required/>
    <label className="block">Izin publikasi profil <select name="profilePermission" defaultValue="private"><option value="private">Belum setuju</option><option value="preview">Minta pratinjau dan persetujuan akhir</option><option value="publish">Setuju setelah verifikasi Admin</option></select></label>
    <label><input type="checkbox" name="attribution" value="yes"/> Izinkan nama dan profil ditautkan pada bagian yang saya tinjau.</label>
    </>}
    <Select name="coi" label="Konflik kepentingan (internal)" values={['Tidak ada yang diketahui','Ada','Perlu diskusi']} onChange={v=>setConflict(v!=='Tidak ada yang diketahui')}/>
    {conflict&&<Input name="coiDetail" label="Uraian konflik atau permintaan diskusi privat" required/>}
    {Object.entries({accuracy:'Saya menyatakan data benar dan akan melaporkan perubahan.',termsAccepted:'Saya memahami dan menyetujui Ketentuan Kontributor v1.0.',agreementAccepted:'Saya memahami dan menyetujui Perjanjian '+label+' v1.0.',privacyRead:'Saya telah membaca pemberitahuan privasi.',duties:editor?'Saya memahami bahwa draf harus ditinjau apoteker dan disetujui Admin sebelum publikasi.':'Saya akan mengungkap konflik kepentingan, meninjau sesuai kompetensi dan melaporkan perubahan kredensial.'}).map(([k,v])=><label key={k} className="flex items-start gap-3"><input className="mt-1" type="checkbox" name={k} value="true" required/>{v}</label>)}
    <Button type="submit" disabled={!policy || busy}>{busy?'Mengirim…':'Ajukan registrasi'}</Button></fieldset>
    {error&&<p role="alert" className="text-error">{error}</p>}<a className="underline" href="/register">Kembali ke pilihan peran</a>
  </form>
}
