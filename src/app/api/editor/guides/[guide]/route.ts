import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { getActiveProfile } from '@/lib/auth/server'

export async function GET(_: Request, { params }: { params: Promise<{ guide: string }> }) {
  const session = await getActiveProfile()
  if (!session || !['editor', 'reviewer', 'admin'].includes(session.activeRole)) {
    return new Response(null, { status: 403 })
  }
  const { guide } = await params
  if (guide !== 'protap-v2' && guide !== 'demonstrasi') return new Response(null, { status: 404 })
  const pdf = await readFile(path.join(process.cwd(), 'resources/editor', guide + '.pdf'))
  return new Response(new Uint8Array(pdf), { headers: {
    'Content-Type': 'application/pdf', 'Cache-Control': 'private, no-store',
    'Content-Disposition': 'inline; filename="' + guide + '.pdf"',
  } })
}
