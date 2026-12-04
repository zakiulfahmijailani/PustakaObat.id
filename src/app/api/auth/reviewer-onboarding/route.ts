import { NextResponse } from 'next/server'
import { getGoogleIdentity, linkExistingProfile } from '@/lib/auth/server'
import { getRequestMetadata, isSameOriginMutation } from '@/lib/auth/request'
import { contributorSchema } from '@/lib/auth/contributor'
import { getContributorPolicy } from '@/lib/legal/contributor-policy'
import { getNeonClient } from '@/lib/neon/server'

export const runtime='nodejs'
function fail(error:string,status:number) { return NextResponse.json({error},{status}) }

export async function POST(request:Request) {
  if (!isSameOriginMutation(request)) return fail('Asal permintaan tidak valid.',403)
  const identity=await getGoogleIdentity()
  if (!identity) return fail('Masuk dengan Google terlebih dahulu.',401)
  const form=await request.formData().catch(()=>null)
  if (!form) return fail('Formulir tidak valid.',400)
  const parsed=contributorSchema.safeParse(Object.fromEntries(form))
  if (!parsed.success) {
    const issue=parsed.error.issues[0]
    return fail(issue.path.join('.')+' — '+issue.message,400)
  }
  const v=parsed.data
  const policy=await getContributorPolicy(v.role)
  if (!policy || policy.id!==v.policyId) return fail('Ketentuan belum tersedia atau sudah berubah. Muat ulang formulir.',409)
  if (await linkExistingProfile(identity)) return fail('Akun ini sudah terdaftar.',409)
  const cv=form.get('cv')
  let bytes:Buffer|null=null
  if (v.role==='reviewer') {
    if (!(cv instanceof File) || cv.type!=='application/pdf' || cv.size>5*1024*1024 || cv.size<5) return fail('CV harus berupa PDF maksimal 5 MB.',400)
    bytes=Buffer.from(await cv.arrayBuffer())
    if (bytes.subarray(0,5).toString()!=='%PDF-') return fail('Isi CV bukan PDF.',400)
  }
  const db=getNeonClient()
  const id=crypto.randomUUID()
  const ip = getRequestMetadata(request).ipAddress
  const statements=[
    db.query(`insert into public.profiles(id,email,full_name,role,is_active,account_status,institution,phone,
      professional_license_number,sipa_number,auth_user_id,auth_provider,auth_linked_at,last_login_at)
      values($1,$2,$3,$4::public.user_role,false,'pending_review',$5,nullif($6,''),$7,$9,$8,'google',now(),now())`,
      [id,identity.email,v.fullName,v.role,v.institution,v.phone,v.role==='reviewer'?v.professionalLicenseNumber:null,identity.authUserId,v.role==='reviewer'?v.sipaNumber:null]),
    db.query('insert into public.contributor_registrations(profile_id,role,answers,consents) values ($1,$2,$3::jsonb,$4::jsonb)',
      [id,v.role,JSON.stringify(v),JSON.stringify(policy.documents)]),
    db.query(`insert into public.audit_logs(user_id,action,resource_type,resource_id,metadata,ip_address)
      values($1,'CONTRIBUTOR_REGISTRATION','profile',$1,$2::jsonb,$3)`,[id,JSON.stringify({role:v.role,policyId:policy.id}),ip]),
  ]
  if(v.role==='reviewer' && cv instanceof File && bytes) {
    statements.push(db.query(`insert into public.reviewer_applications(profile_id,institution,professional_license_number,phone,work_experience,
      sipa_number,awards,publications,linkedin_url,instagram_url,youtube_url,cv_file_name,cv_mime_type,cv_file_size,cv_file_data,terms_version,terms_accepted_at)
      values($1,$2,$3,$4,$5,$9,$10,$11,$12,$13,$14,$6,'application/pdf',$7,decode($8,'base64'),'1.0',now())`,
      [id,v.institution,v.professionalLicenseNumber,v.phone,v.workExperience,cv.name.slice(0,255),cv.size,bytes.toString('base64'),v.sipaNumber,v.awards,v.publications,v.linkedinUrl,v.instagramUrl,v.youtubeUrl]))
    statements.push(db.query(`insert into public.pharmacist_public_profiles(profile_id,slug,display_name,role_title,affiliation,bio,education,expertise,public_disclosure,is_published,allow_attribution)
      values($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,false,$10)`,
      [id,'apoteker-'+id,v.displayName,v.roleTitle,v.affiliation,v.bio,JSON.stringify([{degree:v.education,institution:'',year:''}]),v.expertise,v.disclosure,v.attribution==='yes']))
  }
  try { await db.transaction(statements) } catch(error) {
    if ((error as {code?:string}).code==='23505') return fail('Akun ini sudah memiliki pengajuan.',409)
    return fail('Pengajuan belum tersimpan. Silakan coba kembali.',500)
  }
  return NextResponse.json({ok:true,redirectTo:'/pending-approval'},{status:201})
}
