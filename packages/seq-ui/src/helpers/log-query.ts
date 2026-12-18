import type { EditToQueryOptions } from '#seq-ui/types/input'

// Stop at the first pipeline, keeping trailing comments outside the new
// condition. SeqQL backticks are raw, unlike single and double quotes.
function filterBounds(text: string) {
  let end = 0
  const groups: number[] = []
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (char === '|') {
      // Parentheses still open here wrap the entire pipeline.
      return { start: groups.at(-1) ?? 0, end }
    }
    if (char === '#') {
      i = text.indexOf('\n', i)
      if (i < 0) break
      continue
    }
    if (/\s/.test(char)) continue
    if (char === '"' || char === "'" || char === '`') {
      while (++i < text.length && text[i] !== char) {
        if (char !== '`' && text[i] === '\\') i++
      }
    }
    if (char === '(' || char === '[') groups.push(i + 1)
    if (char === ')' || char === ']') groups.pop()
    end = i + 1
  }
  return { start: 0, end }
}

export function withFieldCondition(query: string, { type, key, value }: EditToQueryOptions) {
  // SeqQL accepts quoted string escapes. An unescaped asterisk still
  // means a wildcard inside quotes, so a field value must quote it too.
  const literal = JSON.stringify(value).replace(/\*/g, '\\*')
  const clause = `${type === 'exclude' ? 'NOT ' : ''}${key}:${literal}`
  const text = query.trim()
  const { start, end } = filterBounds(text)
  const filter = text.slice(start, end).trim()
  const base = /\bOR\b/i.test(filter) ? `(${filter})` : filter
  const scoped = base ? `${base} AND ${clause}` : clause
  return text.slice(0, start) + scoped + text.slice(end)
}
