import { useSeqUi } from '#seq-ui/adapters'
import {
  Api, MassexportV1ExportStatusDto as Status, type MassexportV1CheckResponseDto, type MassexportV1StartRequestDto,
} from '#seq-ui/api/generated/seq-ui-server'

export type ExportJob = Omit<MassexportV1CheckResponseDto, 'id' | 'status'> & {
  id: string
  status: `${Status}`
}
export type StartExport = Required<Omit<MassexportV1StartRequestDto, 'window'>>

function normalize(job: MassexportV1CheckResponseDto): ExportJob {
  if (typeof job?.id !== 'string' || !job.id.trim()) throw new Error('Missing export ID.')
  const status = job.status && Object.values(Status).includes(job.status) ? job.status : Status.ExportStatusUnspecified
  return { ...job, id: job.id, status }
}

export class MassExportApi extends Api {
  async jobs(signal: AbortSignal) {
    const { data } = await this.massexportV1Jobs({ signal })
    if (!Array.isArray(data?.exports)) throw new Error('Invalid export list.')
    return data.exports.map(normalize)
  }

  async check(id: string, signal: AbortSignal) {
    const { data } = await this.massexportV1Check({ session_id: id }, { signal })
    if (data?.id !== id) throw new Error('Export ID mismatch.')
    return normalize(data)
  }

  async start(body: StartExport, signal: AbortSignal) {
    const { data } = await this.massexportV1Start(body, { signal })
    if (typeof data?.session_id !== 'string' || !data.session_id.trim()) throw new Error('Missing export ID.')
    return data.session_id
  }

  async cancel(id: string, signal: AbortSignal) {
    await this.massexportV1Cancel({ session_id: id }, { signal })
  }

  async restore(id: string, signal: AbortSignal) {
    await this.massexportV1Restore({ session_id: id }, { signal })
  }
}

export function getMassExportApi() {
  const { config, http } = useSeqUi()
  return http(MassExportApi, config.apiUrl)
}
