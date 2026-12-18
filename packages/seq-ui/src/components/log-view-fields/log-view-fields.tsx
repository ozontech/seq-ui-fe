import { computed, defineComponent } from "vue";
import type { Log } from "#seq-ui/types/messages";
import { prop } from "#seq-ui/lib/prop-types";
import { LogField, LogFieldLabel, type LogFieldActions } from "#seq-ui/components/log-field";
import type { LogFieldQuery } from "#seq-ui/components/log-field/query";
import { isSystemLogField } from "#seq-ui/normalizers/events";
import { useTokensStore } from "#seq-ui/stores/tokens";
import { partition } from "ramda";

export const LogViewFields = defineComponent({
  name: 'LogViewFields',
  props: {
    log: prop<Log>().required(),
    fieldQuery: prop<LogFieldQuery>().optional(),
    fieldActions: prop<LogFieldActions>().optional(),
  },
  setup(props) {
    const tokens = useTokensStore()
    const groups = computed(() => partition(
      field => tokens.systemFields.has(field) || isSystemLogField(props.log, field),
      Object.keys(props.log),
    ))

    const renderField = (field: string) => (
      <div key={field} class="grid grid-cols-1 items-start gap-x-4 @max-md:py-1 @md:grid-cols-[min(36%,14rem)_minmax(0,1fr)]">
        <LogFieldLabel name={field} actions={props.fieldActions} query={props.fieldQuery} value={props.log[field]}>{field}:</LogFieldLabel>
        <LogField log={props.log} name={field} />
      </div>
    )

    return () => {
      const [system, regular] = groups.value
      return (
        <div class="@container flex flex-col gap-1 whitespace-normal text-sm">
          {regular.map(renderField)}
          {system.length > 0 && (
            <div class="-mx-2">
              {regular.length > 0 && <hr class="m-0 mt-2 h-px border-0 bg-border" />}
              <div role="group" aria-label="System fields" class="flex flex-col gap-1 bg-muted/50 p-2 text-muted-foreground dark:bg-black/25">
                {system.map(renderField)}
              </div>
            </div>
          )}
        </div>
      )
    }
  }
})
