import { defineComponent, ref, type VNode } from 'vue'
import { ChevronRight } from 'lucide-vue-next'
import { prop } from '#seq-ui/lib/prop-types'
import { webUrl, type JsonField } from './structured-value'

export function linkedText(value: string, text = value) {
  const href = webUrl(value)
  return href ? <a class="text-primary underline" href={href} target="_blank" rel="noopener noreferrer">{text}</a> : text
}

// Mount nested rows only when expanded, and progressively reveal wide arrays.
export const JsonPreview = defineComponent({
  name: 'JsonPreview',
  props: {
    node: prop<JsonField>().required(),
    label: prop<string>().required(),
    root: Boolean,
  },
  setup(props) {
    const open = ref(props.root)
    const limit = ref(50)
    return (): VNode => {
      const { children, token } = props.node
      const label = !props.root && <span class="text-muted-foreground">{props.label}: </span>
      if (!children?.length) {
        const value = token.startsWith('"') ? linkedText(JSON.parse(token), token)
          : children ? (token === '[' ? '[]' : '{}') : token
        return <div>{label}<span>{value}</span></div>
      }
      const close = token === '[' ? ']' : '}'
      return (
        <div class="min-w-0 font-mono wrap-anywhere">
          <button type="button" class="inline-flex items-center gap-1 text-left hover:underline"
            aria-expanded={open.value} aria-label={props.label + ' JSON'}
            onClick={() => { open.value = !open.value }}>
            <ChevronRight size={14} aria-hidden="true" class={open.value && 'rotate-90'} />
            {label}{token}{!open.value && '…' + close}
            <span class="text-xs text-muted-foreground">({children.length})</span>
          </button>
          {open.value && (
            <div class="ml-2 border-l pl-3">
              {children.slice(0, limit.value).map((node, i) => (
                <JsonPreview key={i} node={node} label={node.key ?? String(i)} />
              ))}
              {children.length > limit.value && (
                <button type="button" class="text-primary underline" onClick={() => { limit.value += 50 }}>Show more</button>
              )}
            </div>
          )}
          {open.value && close}
        </div>
      )
    }
  },
})
