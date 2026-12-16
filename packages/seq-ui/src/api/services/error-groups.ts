import type { AxiosInstance } from 'axios'
import { useSeqUi } from '#seq-ui/adapters'

type Endpoint = 'services' | 'releases' | 'service_filters' | 'groups' | 'hist' | 'details' | 'top_groups' | 'diff_by_releases'

export type ServiceFilter = { key: string; values: string[] }
export type ErrorGroup = {
  hash: string
  message: string
  seen_total: number
  first_seen_at: string
  last_seen_at: string
  source: string
}

export type Distribution = { value: string; percent: number }[]
export type ErrorDetails = Omit<ErrorGroup, 'hash'> & {
  group_hash: string
  log_tags?: Record<string, string>
  distributions?: {
    by_env?: Distribution
    by_release?: Distribution
    by_service?: Distribution
    by_source?: Distribution
    by_filter?: Record<string, Distribution>
  }
}

// The bundled generated client predates time_range, custom filters and release comparisons.
export class ErrorGroupsApi {
  constructor(private readonly http: AxiosInstance) {}

  async post<T>(endpoint: Endpoint, body: object, signal?: AbortSignal): Promise<T> {
    const { data } = await this.http.post<T>('/errorgroups/v1/' + endpoint, body, { signal })
    return data
  }

  async services(query: string, env?: string, signal?: AbortSignal) {
    const data = await this.post<{ services?: string[] }>('services', {
      query, env: env || undefined, offset: 0, limit: 20,
    }, signal)
    return data.services ?? []
  }

  async releases(service: string, env?: string, signal?: AbortSignal) {
    const data = await this.post<{ releases?: string[] }>('releases', { service, env: env || undefined }, signal)
    return data.releases ?? []
  }

  async filters(service: string, env: string, signal: AbortSignal) {
    const data = await this.post<{ filters?: ServiceFilter[] }>('service_filters', { service, env: env || undefined }, signal)
    return data.filters ?? []
  }
}

export function getErrorGroupsApi() {
  const { config, http } = useSeqUi()
  return http(ErrorGroupsApi, config.apiUrl)
}
