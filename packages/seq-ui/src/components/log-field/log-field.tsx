import { Copy } from "lucide-vue-next";
import { is } from "ramda";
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

      if (value && is(String, value)) {
        return (
          <Copy
            size={14}
            class={styles.copy}
            onClick={() => handleCopy(value)}
          />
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
