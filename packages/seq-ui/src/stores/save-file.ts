import { defineStore } from 'pinia'
import { DownloadError } from '#seq-ui/helpers/download-file'

// All search panels in one app share the server's per-client quota.
// The server remains authoritative across tabs and other sessions.
export const useDownloadStore = defineStore('seq-ui/download-file', () => {
  const pending = new WeakMap<object, number>()

  async function withSlot(client: object, maxParallel: number, save: () => Promise<void>) {
    const current = pending.get(client) ?? 0
    if (current >= maxParallel) throw new DownloadError('Parallel export limit reached. Try again later.')
    pending.set(client, current + 1)
    try {
      await save()
    } finally {
      const remaining = (pending.get(client) ?? 1) - 1
      if (remaining) pending.set(client, remaining)
      else pending.delete(client)
    }
  }

  return { withSlot }
})
