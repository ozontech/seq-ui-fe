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
      <div class="@container flex flex-col gap-1 whitespace-normal text-sm">
        {
          keys(props.log).map((field) => (
            <div key={field} class="grid grid-cols-1 items-start gap-x-4 @max-md:py-1 @md:grid-cols-[min(36%,14rem)_minmax(0,1fr)]">
              <LogFieldLabel name={field} actions={props.fieldActions} query={props.fieldQuery} value={props.log[field]}>{field}:</LogFieldLabel>
              <LogField log={props.log} name={field} />
            </div>
          ))
        }
      </div>
    )
  }
})
