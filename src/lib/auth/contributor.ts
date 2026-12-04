import { z } from 'zod'

export const roleSchema = z.enum(['editor', 'reviewer'])
export type ContributorRole = z.infer<typeof roleSchema>
const short = z.string().trim().min(1).max(200)
const optional = z.string().trim().max(2000).default('')
const agreed = z.literal('true', { error: 'Lengkapi semua persetujuan wajib.' })
const common = {
  fullName: short, institution: short, phone: z.string().trim().max(30).default(''),
  coi: z.enum(['Tidak ada yang diketahui', 'Ada', 'Perlu diskusi']), coiDetail: optional,
  termsAccepted: agreed, agreementAccepted: agreed, privacyRead: agreed, accuracy: agreed, duties: agreed,
  policyId: z.string().min(1).max(128),
}
export const contributorSchema = z.discriminatedUnion('role', [
  z.object({ ...common, role: z.literal('editor'), editorType: z.enum(['Mahasiswa Farmasi', 'Apoteker', 'Tenaga kefarmasian lain', 'Lainnya']),
    semester: z.enum(['','1','2','3','4','5','6','7','8','Lainnya']).default(''), interests: optional }),
  z.object({ ...common, role: z.literal('reviewer'), registrationStatus: z.enum(['Aktif','Dalam proses pembaruan','Tidak aktif','Perlu klarifikasi']),
    authority: short, reviewScope: short, professionalLicenseNumber: short.min(4), workExperience: z.string().trim().min(20).max(5000),
    sipaNumber: optional, awards: optional, publications: optional,
    linkedinUrl: z.union([z.literal(''),z.url({protocol:/^https$/})]).default(''),
    instagramUrl: z.union([z.literal(''),z.url({protocol:/^https$/})]).default(''),
    youtubeUrl: z.union([z.literal(''),z.url({protocol:/^https$/})]).default(''),
    displayName: short, roleTitle: short, affiliation: short, bio: z.string().trim().refine(s => {const n=s.split(/\s+/).length;return n>=80 && n<=150}, 'Biografi harus 80–150 kata.'),
    education: short, expertise: short, disclosure: short, profilePermission: z.enum(['publish','preview','private']),
    attribution: z.enum(['yes','no']).default('no') }),
]).superRefine((v,ctx)=>{
  if (v.coi !== 'Tidak ada yang diketahui' && !v.coiDetail) ctx.addIssue({code:'custom',path:['coiDetail'],message:'Isi uraian konflik atau permintaan diskusi privat.'})
  if (v.role==='editor' && v.editorType==='Mahasiswa Farmasi' && !v.semester) ctx.addIssue({code:'custom',path:['semester'],message:'Semester wajib diisi untuk mahasiswa.'})
})
