import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { mapStagingWorkflowError, StagingWorkflowError } from './errors'

describe('section publication error mapping', () => {
  it('maps raw technical DB exceptions to actionable Indonesian messages without exposing SQL', () => {
    const missingConcept = mapStagingWorkflowError(new Error('The validated staged drug concept was not found.'))
    expect(missingConcept.status).toBe(422)
    expect(missingConcept.message).toContain('staging')
    expect(missingConcept.message).not.toContain('validated staged drug concept')

    const unapproved = mapStagingWorkflowError(new Error('Only a pharmacist-approved draft can be published.'))
    expect(unapproved.status).toBe(422)
    expect(unapproved.message).toContain('Apoteker Reviewer')

    const duplicate = mapStagingWorkflowError(new Error('This monograph section has already been published.'))
    expect(duplicate.status).toBe(409)
    expect(duplicate.message).toContain('sudah diterbitkan')

    const nonAdmin = mapStagingWorkflowError(new Error('An active administrator account is required to publish a section.'))
    expect(nonAdmin.status).toBe(403)
    expect(nonAdmin.message).toContain('Admin')

    const unknown = mapStagingWorkflowError(new Error('relation "foo" violates foreign key constraint'))
    expect(unknown.status).toBe(500)
    expect(unknown.message).not.toContain('relation')
    expect(unknown.technicalDetail).toContain('foreign key')
  })

  it('preserves explicit StagingWorkflowError status and message', () => {
    const err = new StagingWorkflowError('Pesan khusus', 409, 'detail teknis')
    expect(mapStagingWorkflowError(err)).toEqual({
      message: 'Pesan khusus',
      status: 409,
      technicalDetail: 'detail teknis',
    })
  })
})

describe('migration 022 publication and pharmacist profile guarantees', () => {
  it('validates staged concept identity without requiring v2.2 core_editorial_candidate', async () => {
    const sql = await readFile(resolve('database/migrations/022_fix_section_publication_and_pharmacist_profiles.sql'), 'utf8')
    const fnSection = sql.split('create table if not exists public.pharmacist_public_profiles')[0]
    expect(fnSection).toContain("identity_status = 'validated'")
    expect(fnSection).not.toContain('core_editorial_candidate = true')
    expect(fnSection).toContain("role in ('admin', 'super_admin')")
    expect(fnSection).toContain('reviewed_by is distinct from authored_by')
    expect(fnSection).toContain('monograph_publication_sections')
  })

  it('links Yoneta public profile to her reviewer profile id with null registration number', async () => {
    const sql = await readFile(resolve('database/migrations/022_fix_section_publication_and_pharmacist_profiles.sql'), 'utf8')
    expect(sql).toContain("'30edd941-9dad-4cf0-a655-2c47efe192d2'")
    expect(sql).toContain("'yoneta-srangenge'")
    expect(sql).toContain("'apt. Yoneta Srangenge, S.Farm., M.Sc.'")
    expect(sql).toContain('registration_number = null')
  })

  it('keeps public pharmacist queries isolated from staging tables and unverified license numbers', async () => {
    const pharmacistQueries = await readFile(resolve('src/lib/pharmacist/queries.ts'), 'utf8')
    const pharmacistPage = await readFile(resolve('src/app/(public)/apoteker/[slug]/page.tsx'), 'utf8')
    const nextConfig = await readFile(resolve('next.config.ts'), 'utf8')
    expect(pharmacistQueries).not.toContain('monograph_staging_')
    expect(pharmacistQueries).not.toContain('professional_license_number')
    expect(pharmacistQueries).not.toContain('sipa_number')
    expect(pharmacistPage).toContain('profile.registration_number')
    expect(nextConfig).toContain('https://sippmi.unand.ac.id')
  })
})
