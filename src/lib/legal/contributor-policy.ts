import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { queryNeon } from '@/lib/neon/server'
import type { ContributorRole } from '@/lib/auth/contributor'

function digest(text: string) {
  return createHash('sha256').update(text.replace(/\r\n/g,'\n')).digest('hex')
}
export async function getContributorPolicy(role: ContributorRole) {
  const [general, agreement, rows] = await Promise.all([
    readFile(path.join(process.cwd(),'public/ketentuan/v1/kontributor.txt'),'utf8'),
    readFile(path.join(process.cwd(),'public/ketentuan/v1',role+'.txt'),'utf8'),
    queryNeon<{version:string; notice:string}>(`select version,notice from public.contributor_privacy_notices where effective_at<=now() order by effective_at desc,version desc limit 1`),
  ])
  const privacy=rows[0]
  if (!privacy) return null
  const documents=[
    {document:'PO-GOV-01',version:'1.0',sha256:digest(general),decision:'agreed'},
    {document:role==='editor'?'PO-GOV-02':'PO-GOV-03',version:'1.0',sha256:digest(agreement),decision:'agreed'},
    {document:'privacy',version:privacy.version,sha256:digest(privacy.notice),decision:'read'},
  ]
  return { id:digest(JSON.stringify(documents)),documents,privacy }
}
