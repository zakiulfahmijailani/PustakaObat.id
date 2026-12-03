export class StagingWorkflowError extends Error {
  status: number
  technicalDetail?: string

  constructor(message: string, status = 422, technicalDetail?: string) {
    super(message)
    this.name = 'StagingWorkflowError'
    this.status = status
    this.technicalDetail = technicalDetail
  }
}

export function mapStagingWorkflowError(error: unknown): { message: string; status: number; technicalDetail: string } {
  if (error instanceof StagingWorkflowError) {
    return {
      message: error.message,
      status: error.status,
      technicalDetail: error.technicalDetail || error.message,
    }
  }

  const raw = error instanceof Error ? error.message : String(error ?? 'Unknown staging workflow error')
  const normalized = raw.toLowerCase()

  if (normalized.includes('administrator') && normalized.includes('required')) {
    return {
      message: 'Hanya akun Admin aktif yang berwenang menerbitkan bagian monografi.',
      status: 403,
      technicalDetail: raw,
    }
  }
  if (normalized.includes('only a pharmacist-approved draft can be published')) {
    return {
      message: 'Bagian ini belum memiliki persetujuan sah dari Apoteker Reviewer yang berbeda dari penulis. Pastikan statusnya sudah disetujui Reviewer.',
      status: 422,
      technicalDetail: raw,
    }
  }
  if (normalized.includes('bound to verified fda label evidence') || normalized.includes('evidence fda')) {
    return {
      message: 'Bagian belum dapat diterbitkan karena belum terikat ke evidence FDA yang terverifikasi. Minta Editor menyimpan ulang bukti sumber lalu ajukan review ulang.',
      status: 422,
      technicalDetail: raw,
    }
  }
  if (normalized.includes('too short for publication')) {
    return {
      message: 'Isi bagian monografi terlalu singkat untuk diterbitkan. Minta Editor melengkapi isi dan ajukan review ulang.',
      status: 422,
      technicalDetail: raw,
    }
  }
  if (normalized.includes('validated staged drug concept was not found')) {
    return {
      message: 'Konsep obat pada staging belum tervalidasi atau tidak tersedia untuk publikasi. Periksa detail staging obat terlebih dahulu.',
      status: 422,
      technicalDetail: raw,
    }
  }
  if (normalized.includes('already been published')) {
    return {
      message: 'Bagian monografi ini sudah diterbitkan ke halaman publik. Muat ulang halaman antrean untuk melihat status terbaru.',
      status: 409,
      technicalDetail: raw,
    }
  }

  return {
    message: 'Bagian belum dapat diterbitkan karena kendala sistem. Antrean dan halaman publik tidak berubah; silakan muat ulang halaman dan coba lagi.',
    status: 500,
    technicalDetail: raw,
  }
}
