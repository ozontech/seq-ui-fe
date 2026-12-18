import { nextTick, defineComponent, computed, ref } from 'vue'
import { storeToRefs } from 'pinia'
import { X } from 'lucide-vue-next'
import { Button } from '#seq-ui-kit'
import { prop } from '#seq-ui/lib/prop-types'
import { cn } from "#seq-ui/lib/utils"

import { useTokensStore } from '#seq-ui/stores/tokens'
import { useCodemirror } from './use-codemirror'
import type { LoggingLanguageKeyword } from './language/completion'
import { SuggestionsHint } from './suggestions-hint'

const props = {
  id: prop<string>().optional(),
  value: prop<string>().required(),
  loading: prop<boolean>().optional(false),
  placeholder: prop<string>().optional(''),
  clearLabel: prop<string>().optional(),
  whenChange: prop<(value: string) => void>().required(),
  whenEnter: prop<(value: string) => void>().required(),
  whenBlur: prop<() => void>().optional(() => undefined),
  whenFocus: prop<() => void>().optional(() => undefined),
  whenEscape: prop<() => void>().optional(() => undefined),
  /** Без рамки и отступов: оформление контейнера задаёт хост */
  bare: prop<boolean>().optional(false),
}

export const ExpressionInput = defineComponent({
  name: 'ExpressionInput',
  props,
  setup(props) {
    const value = computed(() => props.value)
    const editorRef = ref<HTMLDivElement | null>(null)

    const tokens = useTokensStore()
    const { keywords } = storeToRefs(tokens)

    const filteredKeywords = computed(() => {
      const list = []
      for (const keyword of keywords.value) {
        if (!keyword.name) continue
        list.push(keyword as LoggingLanguageKeyword)
      }
      return list
    })

    const codemirror = useCodemirror(editorRef, {
      doc: value,
      keywords: filteredKeywords,
      placeholder: props.placeholder,
      whenChange: props.whenChange,
      whenEnter: props.whenEnter,
      whenBlur: props.whenBlur,
      whenFocus: props.whenFocus,
      whenEscape: props.whenEscape,
    })

    const clear = () => {
      const view = codemirror.view.value
      if (!view) return
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: '' },
        selection: { anchor: 0 },
      })
      view.focus()
    }

    const handleSelectSuggestion = (text: string) => {
      const matchInfo = { start: 0, end: 0 }
      const resultText = text.replace(/\$\{\d+:(.*?)\}/g, (_, innerValue, offset) => {
        matchInfo.start = offset
        matchInfo.end = offset + innerValue.length
        return innerValue
      })

      codemirror.view.value?.dispatch({
        changes: {
          from: 0,
          to: codemirror.view.value?.state?.doc?.length ?? 0,
          insert: resultText,
        },
        selection: {
          head: matchInfo.end || resultText.length,
          anchor: matchInfo.start || resultText.length,
        },
      })
      nextTick(() => codemirror.view.value?.focus())
    }

    return () => (
      <div
        id={props.id}
        class={props.bare ? 'flex grow items-center gap-[8px] w-full' : cn(
          'flex box-border grow items-center gap-[8px] w-full border border-input rounded-md shadow-xs bg-transparent px-3 py-2',
          codemirror.active.value && 'border-ring ring-ring/50 ring-[3px]',
        )}
      >
        <SuggestionsHint
          whenSelect={handleSelectSuggestion}
        />
        <div
          class="min-w-0 grow"
          ref={editorRef}
        />
        {props.clearLabel && props.value && (
          <Button
            {...{ type: 'button', title: props.clearLabel }}
            aria-label={props.clearLabel}
            variant="ghost"
            size="icon"
            class="size-6 text-muted-foreground"
            whenClick={clear}
          >
            <X aria-hidden="true" />
          </Button>
        )}
      </div>
    )
  },
})
