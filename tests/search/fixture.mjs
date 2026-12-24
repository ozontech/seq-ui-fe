import axios from 'axios'

// Stable order even when a batch boundary falls inside a timestamp tie.
export function makeEvents(count) {
  return Array.from({ length: count }, (_, i) => ({
    id: 'evt/' + (i + 1).toString(36) + '+x=',
    time: new Date(Date.UTC(2026, 0, 1, 0, 0, 0, Math.floor(i / 7))).toISOString(),
    data: { message: 'Row ' + i },
  }))
}

export function deferred() {
  let resolve, reject
  const promise = new Promise((ok, fail) => { resolve = ok; reject = fail })
  return { promise, resolve, reject }
}

// Intercept after Axios has serialized the request. Queue a response transform
// for a partial result, a network failure or a late reply in a specific call.
export function searchFixture(count, { maxSearchLimit = 100, maxOffset = 10000, ignoreAbort = false } = {}) {
  const events = makeEvents(count)
  const calls = []
  const replies = []
  const limits = { maxSearchLimit, maxExportLimit: 12000 }

  function search({ offset, offset_id, limit, order, withTotal }) {
    if (limit > maxSearchLimit || offset > maxOffset) throw new RangeError('Server limit exceeded')
    const rows = order === 'asc' ? events : [...events].reverse()
    let start = offset ?? 0
    if (offset_id !== undefined) {
      if (offset !== undefined) throw new Error('Mixed positions')
      start = rows.findIndex(event => event.id === offset_id) + 1
      if (!start) throw new Error('Unknown cursor')
    }
    return {
      events: rows.slice(start, start + limit),
      ...(withTotal ? { total: String(count) } : {}),
    }
  }

  const http = axios.create({
    async adapter(config) {
      const body = config.data && JSON.parse(config.data)
      calls.push({ method: config.method, path: config.url, body, signal: config.signal })
      if (ignoreAbort) delete config.signal
      let data
      if (config.url === '/seqapi/v1/limits') data = limits
      else if (config.url === '/seqapi/v1/search') data = search(body)
      else throw new Error('Unexpected request ' + config.url)
      const reply = replies.shift()
      if (reply) data = await reply(structuredClone(data), body)
      return { data, status: 200, statusText: 'OK', headers: {}, config }
    },
  })
  return { http, calls, events, replies }
}
