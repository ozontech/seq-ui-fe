import { computed, defineComponent } from "vue";
import type { Log } from "#seq-ui/types/messages";
import { prop } from "#seq-ui/lib/prop-types";
import { LogField, LogFieldLabel, type LogFieldActions } from "#seq-ui/components/log-field";
import type { LogFieldQuery } from "#seq-ui/components/log-field/query";

import styles from './log-view-pins.module.css'

export const LogViewPins = defineComponent({
  name: 'LogViewPins',
  props: {
    log: prop<Log>().required(),
    pinned: prop<string[]>().optional([]),
    fieldQuery: prop<LogFieldQuery>().optional(),
    fieldActions: prop<LogFieldActions>().optional(),
  },
  setup(props) {
    const visibleFields = computed(() => props.pinned.filter(field => {
      const value = props.log[field]
      return value != null && value !== ''
    }))

    return () => visibleFields.value.length ? (
      <div class={styles.pinned}>
        {visibleFields.value.map(field => (
          <div class={styles.pin} key={field}>
            <div class={styles.label}>
              <LogFieldLabel name={field} actions={props.fieldActions} />
            </div>
            <LogField
              log={props.log}
              name={field}
              fieldQuery={props.fieldQuery}
            />
          </div>
        ))}
      </div>
    ) : null
  }
})
