import type { Completion, CompletionContext, CompletionSource } from '@codemirror/autocomplete'
import { syntaxTree } from '@codemirror/language'
import type { Ref } from 'vue'

import { filterOptions, filterRecords } from '#seq-ui/helpers/filter-options'

export type LoggingLanguageKeyword = {
  name: string
  type?: 'unknown' | 'keyword' | 'text'
}

const getText = (context: CompletionContext, from: number, to: number) => {
  return context.state.doc.sliceString(from, to)
}

const applier = (text: string, cursorOffset: number): Completion['apply'] => (view, _, from, to) => {
  view.dispatch({
    changes: { from, to, insert: text },
    selection: {
      anchor: from + text.length + cursorOffset,
      head: from + text.length + cursorOffset,
    },
  })

}

export function loggingAutocomplete(keywords: Ref<LoggingLanguageKeyword[]>): CompletionSource {

  const unaryOperators = ['_exists_', 'NOT']
  const binaryOperators = ['AND', 'OR']

  return (context: CompletionContext) => {

    const word = context.matchBefore(/[a-zA-Zа-яА-ЯёЁ0-9_]*/)
    if (!word) return null
    const wordWithQuotes = context.matchBefore(/[a-zA-Zа-яА-ЯёЁ0-9_"'`]*/)

    const tree = syntaxTree(context.state)
    const pos = context.pos
    const node = tree.resolveInner(pos, -1)

    if (!node) return null
    if ([...binaryOperators, 'NOT'].some((it) => node.name.toUpperCase() === it)) return null

    if (node.prevSibling?.name === 'Exists' && (node.name === 'QuotedValue' || node.name === 'UnquotedValue')) {
      const quote = node.name === 'QuotedValue' ? getText(context, node.from, node.from + 1) : ''
      const from = node.from + quote.length
      const closed = !!quote && node.to > from && getText(context, node.to - 1, node.to) === quote
      if (closed && pos === node.to) return null
      return {
        from,
        to: closed ? node.to - 1 : node.to,
        options: filterRecords(keywords.value, 'name', getText(context, from, pos)).map(({ name, type }) => {
          // A dotted key is a single value only inside quotes after _exists_:.
          const value = !quote && name.includes('.') ? JSON.stringify(name) : name + quote
          return {
            label: name,
            type: type === 'keyword' ? 'property' : 'variable',
            apply: closed ? applier(name, 1) : applier(value + ' ', 0),
          }
        }),
      }
    }

    if (node.name === 'Key') {
      // The parser includes dots, hyphens and @ in a field name. Replacing
      // just the last word would leave the prefix in the expression twice.
      const prefix = getText(context, node.from, pos)
      const hasValue = /^\s*:/.test(getText(context, node.to, context.state.doc.lineAt(node.to).to))
      return {
        from: node.from,
        to: node.to,
        options: [...filterOptions(hasValue ? [] : unaryOperators, prefix).map((operator) => {
          return ({
            label: `${operator}`,
            type: 'keyword',
            apply: operator === 'NOT' ? applier(`${operator} `, 0) : applier(`${operator}:""`, -1),
            boost: 1000000,
          })
        }), ...filterRecords(keywords.value, 'name', prefix).map((keyword) => {
          return ({
            label: `${keyword.name}`,
            type: keyword.type === 'keyword' ? 'property' : 'variable',
            apply: hasValue ? applier(keyword.name, 0) : applier(`${keyword.name}:""`, -1),
          })
        })],
      }
    }

    const levelApply = () => {
      return {
        from: word.from,
        options: [0, 1, 2, 3, 4, 5, 6, 7].map((it) => ({
          label: `${it}`,
          type: `level${it}`,
          apply: applier(`${it}`, 0),
        })),
      }
    }

    if (node.name === 'Eq' && !word.text) {
      const key = node.prevSibling
      if (key?.name === 'Key' && getText(context, key.from, key.to) === 'level') {
        return levelApply()
      }
    }
    if (node.name === 'UnquotedValue' || node.name === 'QuotedValue') {
      if ((wordWithQuotes?.text?.length ?? 0) - (word?.text?.length ?? 0) < 2) {
        const key = node.prevSibling?.prevSibling
        if (key?.name === 'Key' && getText(context, key.from, key.to) === 'level' && !word.text) {
          return levelApply()
        }
      }
    }

    if (node.parent?.name === 'BinaryExpression') {
      if (node.name === 'DirtyOperator') {
        return {
          from: word.from,
          options: filterOptions(binaryOperators, word.text).map((operator) => {
            return ({
              label: `${operator}`,
              type: 'keyword',
              apply: applier(`${operator} `, 0),
            })
          }),
        }
      }
    }

    return {
      from: word.from,
      options: [],
      validFor: /^[\w@-]*$/,
    }
  }
}
