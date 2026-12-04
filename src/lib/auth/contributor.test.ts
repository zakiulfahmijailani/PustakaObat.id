import { describe, it, expect } from 'vitest'
import { contributorSchema } from './contributor'

const editor = {role:'editor',fullName:'Peserta Uji',institution:'Institusi Uji',editorType:'Mahasiswa Farmasi',semester:'2',coi:'Tidak ada yang diketahui',termsAccepted:'true',agreementAccepted:'true',privacyRead:'true',duties:'true',accuracy:'true',policyId:'version'}
describe('registrasi kontributor',()=>{
  it('menerima formulir mahasiswa lengkap',()=>expect(contributorSchema.safeParse(editor).success).toBe(true))
  it.each(['termsAccepted','privacyRead','agreementAccepted','accuracy','duties','semester'])('menolak pengajuan tanpa %s',field=>expect(contributorSchema.safeParse({...editor,[field]:undefined}).success).toBe(false))
  it('memerlukan uraian konflik',()=>expect(contributorSchema.safeParse({...editor,coi:'Ada'}).success).toBe(false))
  it('menolak peran di luar formulir',()=>expect(contributorSchema.safeParse({...editor,role:'admin'}).success).toBe(false))
})
