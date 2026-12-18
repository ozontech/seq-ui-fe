import { defineComponent } from "vue";
import type { ExtractPublicPropTypes } from 'vue'
import type { Log } from "#seq-ui/types/messages";
import { prop } from "#seq-ui/lib/prop-types";
import { LogViewButtons } from "#seq-ui/components/log-view-buttons";
import { LogViewFields } from "#seq-ui/components/log-view-fields";
import type { LogFieldQuery } from "#seq-ui/components/log-field/query";
import type { LogFieldActions } from "#seq-ui/components/log-field/actions";
import { LogViewPins } from "#seq-ui/components/log-view-pins";
import { useLogActions } from "#seq-ui/composables/use-log-actions";

export const logViewProps = {
  log: prop<Log>().required(),
  query: prop<string>().optional(),
  pinned: prop<string[]>().optional([]),
  fieldQuery: prop<LogFieldQuery>().optional(),
  fieldActions: prop<LogFieldActions>().optional(),
}

export type LogViewProps = ExtractPublicPropTypes<typeof logViewProps>

export const LogView = defineComponent({
  name: 'LogView',
  props: logViewProps,
  setup(props) {
    const { isLogPage } = useLogActions(() => props.log, () => props.query)

    return () => (
      <div class={['flex flex-col gap-[12px]', isLogPage.value && 'p-4 border-1 rounded-md']}>
        <LogViewButtons
          log={props.log}
          query={props.query}
        />
        <LogViewPins
          log={props.log}
          pinned={props.pinned}
          fieldQuery={props.fieldQuery}
          fieldActions={props.fieldActions}
        />
        <LogViewFields
          log={props.log}
          fieldQuery={props.fieldQuery}
          fieldActions={props.fieldActions}
        />
      </div>
    )
  }
})
