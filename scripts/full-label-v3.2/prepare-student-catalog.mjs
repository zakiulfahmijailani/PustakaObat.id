// Materialize only selected, identity-matched labels. Existing editor work is never replaced.
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import { Client } from 'pg'
import { GetObjectCommand } from '@aws-sdk/client-s3'
import { createObjectClient } from './object-client.mjs'
import { loadEnvFile, assertTestConnection, parseArgs, bilingualLabelObjectKey } from './common.mjs'

const names = [
  ['Paracetamol','acetaminophen'], ['Ibuprofen','ibuprofen'], ['Asam mefenamat','mefenamic acid'],
  ['Antasida (aluminium hidroksida + magnesium hidroksida, suspensi oral 40 + 40 mg/mL)','aluminum hydroxide 40 MG/ML / magnesium hydroxide 40 MG/ML Oral Suspension'],
  ['Omeprazole','omeprazole'], ['Oralit','oral rehydration salts'], ['Loperamide hidroklorida','loperamide hydrochloride'],
  ['Cetirizine','cetirizine'], ['Loratadine','loratadine'], ['Dextromethorphan','dextromethorphan'],
  ['Guaifenesin','guaifenesin'], ['Bromheksin','bromhexine'], ['Amlodipine tablet oral 5 mg','amlodipine 5 MG Oral Tablet'], ['Captopril','captopril'],
  ['Furosemide','furosemide'], ['Metformin hidroklorida','metformin hydrochloride'], ['Glimepiride','glimepiride'],
  ['Allopurinol tablet oral 100 mg','allopurinol 100 MG Oral Tablet'], ['Amoxicillin','amoxicillin'], ['Azithromycin','azithromycin'],
]
const args=parseArgs(process.argv.slice(2))
const write=args.apply==='YES'
const appEnv=await loadEnvFile(args['app-env'])
const sourceEnv=await loadEnvFile(args['full-label-env'])
assertTestConnection(appEnv.DATABASE_URL,args['expected-app-host'])
assertTestConnection(sourceEnv.PUSTAKAOBAT_TEST_DATABASE_URL,args['expected-full-label-host'])
const app=new Client({connectionString:appEnv.DATABASE_URL})
const source=new Client({connectionString:sourceEnv.PUSTAKAOBAT_TEST_DATABASE_URL})
const storage=createObjectClient(sourceEnv)
const mapping=JSON.parse(await readFile(new URL('../../src/lib/full-label/section-mapping.json',import.meta.url),'utf8'))
const hash=s=>createHash('sha256').update(s).digest('hex')
function materialize(script,options) {
  execFileSync(process.execPath,['scripts/full-label-v3.2/'+script,'--env',args['full-label-env'],'--expected-host',args['expected-full-label-host'],...options,'--apply','YES'],{stdio:'inherit'})
}
await Promise.all([app.connect(),source.connect()])
try {
  const overlay=(await source.query("select import_id,manifest_sha256 from pb_fl32_translation_imports where status='verified' and editorial_status='ai_translated' and public_status='hidden' and not publication_eligible order by verified_at desc nulls last, imported_at desc limit 1")).rows[0]
  const selected=[]
  for(const [name,term] of names) {
    const existing=(await app.query('select d.drug_key,d.rxcui,a.source_label_id from monograph_staging_drugs d left join monograph_full_label_availability a using(drug_key) where lower(d.preferred_name)=any($1)',[[name.toLowerCase(),term.toLowerCase()]])).rows
    if(existing.length>1) throw Error('Ambiguous identity: '+name)
    if(existing[0]?.source_label_id) {console.log(name,'existing availability');continue}
    const isCombo=term.startsWith('aluminum hydroxide')
    const result=await source.query(`select c.rxcui,c.label_id,d.ingredient_fingerprint,d.effective_time,m.object_shard,o.storage_status,b.storage_status bilingual
      from pb_fl32_drug_label_candidates c join pb_fl32_label_documents d using(label_id)
      join pb_fl32_label_section_manifests m using(label_id) join pb_fl32_object_shards s on s.shard_number=m.object_shard
      left join pb_fl32_label_objects o using(label_id) left join pb_fl32_bilingual_label_objects b on b.label_id=c.label_id and b.translation_import_id=$3
      where lower(c.preferred_name)=lower($1) and c.identity_match_safe and not c.requires_manual_review and d.is_human_label
        and d.ingredient_count=$2 and s.storage_status in ('uploaded','verified')
        and ($2=1 or d.ingredient_fingerprint='aluminum hydroxide + magnesium hydroxide')
      order by (b.storage_status='verified') desc nulls last,(o.storage_status='verified') desc nulls last,c.candidate_rank nulls last,d.effective_time desc,c.label_id limit 1`,[term,isCombo?2:1,overlay.import_id])
    const row=result.rows[0]
    if(!row) {console.log(name,'pending exact, verified formulation');continue}
    const byId=(await app.query('select drug_key from monograph_staging_drugs where rxcui=$1',[row.rxcui])).rows
    if(byId.length>1 || (existing[0]?.rxcui && existing[0].rxcui!==row.rxcui)) throw Error('Conflicting identity: '+name)
    selected.push({...row,name,term,isCombo,key:byId[0]?.drug_key || existing[0]?.drug_key || 'DRUG_'+hash('rxnorm:'+row.rxcui).slice(0,20).toUpperCase()})
  }
  console.log('Selected',selected.map(v=>v.name))
  if(write && selected.length) {
    const missing=selected.filter(v=>v.storage_status!=='verified')
    for(const shard of new Set(missing.map(v=>v.object_shard))) {
      materialize('materialize-label-objects.mjs',['--shard',String(shard),'--label-ids',missing.filter(v=>v.object_shard===shard).map(v=>v.label_id).join(',')])
    }
    const untranslated=selected.filter(v=>v.bilingual!=='verified')
    if(untranslated.length) materialize('materialize-bilingual-label-objects.mjs',['--overlay','object-storage','--batch-size','25','--label-ids',untranslated.map(v=>v.label_id).join(',')])
    for(const v of selected) {
      const verified=(await source.query("select object_sha256,translated_section_count from pb_fl32_bilingual_label_objects where label_id=$1 and translation_import_id=$2 and storage_status='verified'",[v.label_id,overlay.import_id])).rows[0]
      if(!verified?.translated_section_count) {console.log(v.name,'no verified translations');continue}
      const object=await storage.client.send(new GetObjectCommand({Bucket:storage.bucket,Key:bilingualLabelObjectKey(overlay.manifest_sha256,v.label_id)}))
      const body=Buffer.from(await object.Body.transformToByteArray())
      if(hash(body)!==verified.object_sha256) throw Error('Object checksum mismatch')
      const payload=JSON.parse(gunzipSync(body).toString('utf8'))
      if(payload.label_id!==v.label_id || payload.translation_import_id!==overlay.import_id) throw Error('Label identity mismatch')
      const translated=new Set(payload.sections.filter(s=>s.indonesian_draft?.trim()).map(s=>s.section_type))
      const sections=Object.keys(mapping).filter(k=>mapping[k].some(t=>translated.has(t)))
      if(!sections.length) {console.log(v.name,'no mapped sections');continue}
      await app.query('begin')
      try {
        await app.query(`insert into monograph_staging_drugs(drug_key,preferred_name,normalized_name,slug,seed_type,ingredient_parts,ingredient_count,rxcui,rxnorm_name,match_method,identity_status,pipeline_version,row_checksum)
          values($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,'verified FDA candidate','validated','3.2',$10) on conflict(drug_key) do nothing`,
          [v.key,v.name,v.name.toLowerCase(),v.term.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/-$/,''),v.isCombo?'combination':'ingredient',JSON.stringify(v.ingredient_fingerprint.split(' + ')),v.isCombo?2:1,v.rxcui,v.term,hash(JSON.stringify([v.key,v.name,v.rxcui,v.term]))])
        await app.query(`insert into monograph_full_label_availability(drug_key,source_label_id,translation_import_id,translated_section_count,source_effective_time,match_method,available_section_types,synced_at)
          values($1,$2,$3,$4,$5,'rxcui',$6,now()) on conflict(drug_key) do nothing`,[v.key,v.label_id,overlay.import_id,verified.translated_section_count,v.effective_time,sections])
        await app.query('commit')
        console.log(v.name,'ready',sections.length)
      }catch(err){await app.query('rollback');throw err}
    }
  }
}finally{storage.client.destroy();await Promise.all([app.end(),source.end()])}
