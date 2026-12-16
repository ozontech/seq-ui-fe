import { defineComponent } from "vue";
import type { Log } from "#seq-ui/types/messages";
import { prop } from "#seq-ui/lib/prop-types";
import { LogField, LogFieldLabel, type LogFieldActions } from "#seq-ui/components/log-field";
import type { LogFieldQuery } from "#seq-ui/components/log-field/query";
import { keys } from "ramda";

export const LogViewFields = defineComponent({
  name: 'LogViewFields',
  props: {
    log: prop<Log>().required(),
    fieldQuery: prop<LogFieldQuery>().optional(),
    fieldActions: prop<LogFieldActions>().optional(),
  },
  setup(props) {
    return () => (
      <div class="flex flex-col gap-[4px] whitespace-normal text-sm">
        {
          keys(props.log).map((field) => (
            <div key={field} class="grid grid-cols-[200px_1fr]">
              <LogFieldLabel name={field} actions={props.fieldActions}>{field}:</LogFieldLabel>
              <LogField
                log={props.log}
                name={field}
                fieldQuery={props.fieldQuery}
              />
            </div>
          ))
        }
      </div>
    )
  }
})
