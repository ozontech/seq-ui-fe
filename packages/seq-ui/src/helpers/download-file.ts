export const MAX_BLOB_BYTES = 64 * 1024 * 1024

type BrowserWithPicker = Window & {
  showSaveFilePicker?: (options: { suggestedName: string }) => Promise<FileSystemFileHandle>
}

export class DownloadError extends Error {}

const ERROR_BODY_LIMIT = 8192

async function readErrorBody(stream: ReadableStream<Uint8Array>, signal: AbortSignal) {
  const reader = stream.getReader()
  const bytes = new Uint8Array(ERROR_BODY_LIMIT)
  let offset = 0
  let stopped = false
  const stop = () => {
    stopped = true
    void reader.cancel().catch(() => {})
  }
  const timeout = setTimeout(stop, 2000)
  signal.addEventListener('abort', stop)
  try {
    while (!signal.aborted && !stopped) {
      const { value, done } = await reader.read()
      if (done) return stopped ? undefined : new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, offset))
      if (value.byteLength > bytes.length - offset) return
      bytes.set(value, offset)
      offset += value.byteLength
    }
  } finally {
    clearTimeout(timeout)
    signal.removeEventListener('abort', stop)
    stop()
    reader.releaseLock()
  }
}

function responseMessage(body: unknown) {
  if (typeof body === 'string') {
    if (body.length > ERROR_BODY_LIMIT) return
    const text = body.trim()
    body = text.startsWith('{') || text.startsWith('[') ? JSON.parse(text) : { message: text }
  }
  if (!body || typeof body !== 'object' || !('message' in body)) return
  const { message } = body
  if (typeof message !== 'string' || message.length > ERROR_BODY_LIMIT) return
  const text = message.trim().replace(/\s+/g, ' ')
  if (/<[^>]*>|\p{Cc}|\p{Bidi_Control}/u.test(text)) return
  return text.slice(0, 512)
}

// Axios rejects non-2xx responses, while a host may return a native Response.
// Never pass an error stream to the file writer or buffer an unbounded body.
export async function exportResponseError(status: number, data: unknown, contentType: string, signal: AbortSignal) {
  const fallback = `Export failed (HTTP ${status}).`
  const stream = data instanceof ReadableStream ? data : undefined
  if (status === 401 || status === 403 || status === 429 || /html/i.test(contentType)) {
    if (stream) void stream.cancel().catch(() => {})
    if (status === 429) return new DownloadError('Parallel export limit reached. Try again later.')
    if (status === 401 || status === 403) return new DownloadError('You do not have permission to export these logs.')
    return new DownloadError(fallback)
  }
  try {
    const message = responseMessage(stream ? await readErrorBody(stream, signal) : data)
    if (message) return new DownloadError(`${fallback} ${message}`)
  } catch {
    // Broken or malformed diagnostics should not mask the original HTTP status.
  }
  return new DownloadError(fallback)
}

export function canStreamToFile() {
  return window.isSecureContext && typeof (window as BrowserWithPicker).showSaveFilePicker === 'function'
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  try {
    link.click()
  } finally {
    link.remove()
    // Give the browser time to consume the URL after the click.
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}

type DownloadOptions = {
  filename: string
  signal: AbortSignal
  request: () => Promise<Response>
  onProgress: (bytes: number, total?: number) => void
}

export async function generateAndDownloadFile({ filename, signal, request, onProgress }: DownloadOptions) {
  // The picker must open during the original click, before the first network await.
  const handle = canStreamToFile()
    ? await (window as BrowserWithPicker).showSaveFilePicker!({ suggestedName: filename })
    : undefined
  signal.throwIfAborted()
  const file = await handle?.createWritable()
  const chunks: BlobPart[] = []
  let bytes = 0
  let response: Response | undefined
  try {
    signal.throwIfAborted()
    response = await request()
    signal.throwIfAborted()
    if (!response.ok) {
      throw await exportResponseError(response.status, response.body, response.headers.get('content-type') ?? '', signal)
    }
    if (!response.body || response.headers.get('content-type')?.includes('text/html')) {
      throw new DownloadError('The server did not return a file.')
    }
    const length = Number(response.headers.get('content-length'))
    const total = !response.headers.get('content-encoding') && Number.isSafeInteger(length) && length > 0
      ? length : undefined
    const tooLarge = () => new DownloadError('Download exceeds 64 MiB. Reduce the limit or use a browser with direct file saving.')
    if (!file && total && total > MAX_BLOB_BYTES) throw tooLarge()

    await response.body.pipeTo(new WritableStream<Uint8Array>({
      async write(chunk) {
        if (file) await file.write(chunk)
        else {
          if (bytes + chunk.byteLength > MAX_BLOB_BYTES) throw tooLarge()
          chunks.push(chunk.slice())
        }
        bytes += chunk.byteLength
        onProgress(bytes, total)
      },
    }), { signal })
    signal.throwIfAborted()
    if (!bytes) throw new DownloadError('The export is empty.')
    if (total && total !== bytes) throw new DownloadError('The export is incomplete.')
    if (file) await file.close()
    else downloadBlob(new Blob(chunks, { type: 'application/octet-stream' }), filename)
  } catch (error) {
    await file?.abort().catch(() => {})
    if (response?.body && !response.body.locked) void response.body.cancel().catch(() => {})
    throw error
  }
}
