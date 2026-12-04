import { expect, it, vi } from 'vitest'
import { Client } from 'pg'
import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3'

// Opt-in integration test. Every application write uses a single connection and is rolled back.
it.skipIf(process.env.CONTRIBUTOR_TRANSACTION_TEST !== '1')('registers both roles, verifies activation and exercises source-bound student drafts', async()=>{
  const app=new Client({connectionString:process.env.DATABASE_URL})
  const source=new Client({connectionString:process.env.PUSTAKAOBAT_TEST_DATABASE_URL})
  await Promise.all([app.connect(),source.connect()])
  const sql=async(s:string,p:unknown[]=[]) => (await app.query(s,p)).rows
  const admin=crypto.randomUUID()
  let identity={authUserId:-1,email:'',name:'Peserta uji',image:null}
  const database={
    query:(s:string,p:unknown[])=>({s,p}),
    transaction:async(stmts:{s:string;p:unknown[]}[])=>{for(const {s,p} of stmts) await sql(s,p)},
  }
  vi.doMock('server-only',()=>({}))
  vi.doMock('@/lib/neon/server',()=>({queryNeon:sql,isNeonConfigured:()=>true,getNeonClient:()=>database}))
  vi.doMock('@/lib/full-label/database',()=>({queryFullLabelNeon:async(s:string,p:unknown[])=> (await source.query(s,p)).rows}))
  vi.doMock('@/lib/auth/server',()=>({getGoogleIdentity:async()=>identity,linkExistingProfile:async()=>null,getActiveProfile:async()=>({profile:{id:admin},activeRole:'admin'})}))
  // Local tests read the same private objects directly when the deployed Worker is unavailable.
  const storage = new S3Client({
    endpoint:process.env.PUSTAKAOBAT_OBJECT_ENDPOINT, region:process.env.PUSTAKAOBAT_OBJECT_REGION || 'auto',
    credentials:{accessKeyId:process.env.PUSTAKAOBAT_OBJECT_ACCESS_KEY_ID!,secretAccessKey:process.env.PUSTAKAOBAT_OBJECT_SECRET_ACCESS_KEY!},
  })
  vi.stubEnv('PUSTAKAOBAT_OBJECT_READER_URL','https://reader.invalid')
  vi.stubEnv('PUSTAKAOBAT_OBJECT_READER_TOKEN','test-fixture')
  const originalFetch=globalThis.fetch
  vi.stubGlobal('fetch',async(input:RequestInfo | URL, init?:RequestInit)=>{
    const url=new URL(input instanceof Request?input.url:String(input))
    if(url.origin!=='https://reader.invalid') return originalFetch(input,init)
    const key=decodeURIComponent(url.pathname.slice('/objects/'.length))
    const obj=await storage.send(new GetObjectCommand({Bucket:process.env.PUSTAKAOBAT_OBJECT_BUCKET,Key:key}))
    return new Response(await obj.Body!.transformToWebStream())
  })
  await app.query('begin')
  try {
    const {getContributorPolicy}=await import('@/lib/legal/contributor-policy')
    const {POST:register}=await import('@/app/api/auth/reviewer-onboarding/route')
    const {POST:activate}=await import('@/app/api/admin/users/route')
    const {saveEditorialDraft,submitEditorialDraft}=await import('@/lib/staging/mutations')
    const {getEditorActionQueue}=await import('@/lib/staging/queries')
    await sql("insert into profiles(id,email,full_name,role,is_active,account_status) values($1,$2,'Admin Uji','admin',true,'active')",[admin,admin+'@example.invalid'])
    await sql("insert into contributor_privacy_notices(version,notice,effective_at,approved_by) values($1,'Naskah uji transaksi internal',now(),$2)",[admin,admin])
    let editorId=''
    for(const role of ['editor','reviewer'] as const) {
      const email=crypto.randomUUID()+'@example.invalid'
      const [u]=await sql('insert into users(email) values($1) returning id',[email])
      identity={...identity,authUserId:u.id,email}
      const f=new FormData()
      const policy=await getContributorPolicy(role)
      for(const [key,value] of Object.entries({role,policyId:policy!.id,fullName:'Peserta Uji',institution:'Institusi Uji',coi:'Tidak ada yang diketahui',accuracy:'true',termsAccepted:'true',privacyRead:'true',duties:'true',
        editorType:'Mahasiswa Farmasi',semester:'3',registrationStatus:'Aktif',authority:'Lembaga uji',reviewScope:'Internal',professionalLicenseNumber:'TEST1234',workExperience:'Pengalaman simulasi internal',displayName:'Nama tampilan uji',roleTitle:'Apoteker',affiliation:'Afiliasi uji',bio:'contoh '.repeat(81),education:'Pendidikan uji',expertise:'Simulasi',disclosure:'Tidak ada',profilePermission:'publish',attribution:'yes'})) f.set(key,value)
      if(role==='reviewer') f.set('cv',new File(['%PDF-test private fixture'], 'test.pdf',{type:'application/pdf'}))
      const req=()=>new Request('http://localhost/api/auth/reviewer-onboarding',{method:'POST',body:f,headers:{host:'localhost',origin:'http://localhost'}})
      expect((await register(req())).status).toBe(400)
      expect(await sql('select id from profiles where email=$1',[email])).toHaveLength(0)
      f.set('agreementAccepted','true')
      expect((await register(req())).status).toBe(201)
      const [p]=await sql('select id,is_active from profiles where email=$1',[email])
      expect(p.is_active).toBe(false)
      const r=await activate(new Request('http://localhost/api/admin/users',{method:'POST',body:JSON.stringify({profileId:p.id,action:'approve'}),headers:{host:'localhost',origin:'http://localhost','Content-Type':'application/json'}}))
      expect(r.status).toBe(200)
      if(role==='editor') editorId=p.id
      else expect((await sql('select is_published from pharmacist_public_profiles where profile_id=$1',[p.id]))[0].is_published).toBe(true)
    }
    const names=['Paracetamol','Ibuprofen','Asam mefenamat','Antasida','Omeprazole','Loperamide','Cetirizine','Loratadine','Dextromethorphan','Guaifenesin','Amlodipine','Captopril','Furosemide','Metformin','Glimepiride','Allopurinol','Amoxicillin','Azithromycin']
    for(const name of names) {
      const queue=await getEditorActionQueue({q:name},editorId)
      const item=queue.concepts.find(c=>c.preferred_name.toLowerCase().startsWith(name.toLowerCase()) && !c.preferred_name.includes('clavulan'))
      expect(item,name).toBeTruthy()
      const [ready]=await sql(`select a.source_label_id, s.section_type from monograph_full_label_availability a cross join lateral unnest(available_section_types) s(section_type)
        where drug_key=$1 and not exists(select 1 from monograph_editorial_drafts d where d.drug_key=$1 and d.section_type=s.section_type) limit 1`,[item!.drug_key])
      const draft=await saveEditorialDraft(item!.drug_key,ready.section_type,'Pengujian teknis internal dalam transaksi yang dibatalkan.',ready.source_label_id,editorId)
      expect((await sql('select content_indonesian from monograph_editorial_drafts where id=$1',[draft.id]))[0].content_indonesian).toContain('Pengujian teknis')
      expect((await submitEditorialDraft(draft.id,editorId)).status).toBe('submitted')
      console.info('Alur draf lulus:',name)
    }
  } finally {await app.query('rollback');await Promise.all([app.end(),source.end()]);storage.destroy();vi.unstubAllGlobals();vi.unstubAllEnvs();vi.resetModules()}
},240000)
