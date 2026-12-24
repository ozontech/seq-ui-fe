export type JsonField = {
  key?: string
  token: string
  children?: JsonField[]
}

// URL fields are untrusted log content. Only link complete HTTP(S) URLs.
export function webUrl(value: string) {
  if (!/^https?:\/\/\S+$/i.test(value)) return
  try {
    return new URL(value).href
  } catch {
    return
  }
}

// Validate first, then retain the original tokens for rendering, including
// duplicate keys and numeric literals that cannot round-trip through Number.
export function jsonField(value: string): JsonField | undefined {
  if (!/^\s*[[{]/.test(value)) return
  try {
    JSON.parse(value)
  } catch {
    return
  }
  const root: JsonField[] = []
  const stack = [root]
  let key: string | undefined
  const tokens = /("(?:\\.|[^"\\])*"|[[\]{}]|[^,\s[\]{}:"]+)\s*(:?)/g
  for (const [, token, colon] of value.matchAll(tokens)) {
    if (colon) {
      key = JSON.parse(token)
    } else if (token === '}' || token === ']') {
      stack.pop()
    } else {
      const node: JsonField = { token, key }
      stack[stack.length - 1].push(node)
      if (token === '{' || token === '[') {
        node.children = []
        stack.push(node.children)
      }
      key = undefined
    }
  }
  return root[0]?.children?.length ? root[0] : undefined
}
