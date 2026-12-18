import { Copy } from "lucide-vue-next";
import { computed, defineComponent } from "vue";
import type { Log } from "#seq-ui/types/messages";
import { prop } from "#seq-ui/lib/prop-types";
import { copyToClipboard } from "#seq-ui/helpers/clipboard";
import { useSeqUi } from "#seq-ui/adapters";
import LogFieldValue from "#seq-ui-slots/LogFieldValue";
import styles from './log-field.module.css'

export const LogField = defineComponent({
  name: 'LogField',
  props: {
    name: prop<keyof Log>().required(),
    log: prop<Log>().required(),
  },
  setup(props) {
    const fieldValue = computed(() => props.log[props.name])

    const handleCopy = (value: string) => {
      copyToClipboard(value)
      useSeqUi().notify.info('Value copied')
    }

    const renderCopyButton = () => {
      const value = fieldValue.value

      if (value === null || typeof value === 'boolean' || typeof value === 'number' || typeof value === 'string') {
        return (
          <button type="button" class={[styles.copy, 'focus-visible:opacity-100']}
            aria-label={`Copy ${String(props.name)} value`} onClick={() => handleCopy(String(value))}>
            <Copy size={14} aria-hidden="true" />
          </button>
        )
      }
    }

    return () => (
      <div class={styles.field}>
        <LogFieldValue name={props.name} log={props.log}/>
        { renderCopyButton() }
      </div>
    )
  }
})
