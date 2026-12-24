import { computed, defineComponent } from 'vue'
import { Clock, Download } from 'lucide-vue-next'
import { Button } from '#seq-ui-kit'
import LogExport from '#seq-ui-slots/LogExport'
import { prop } from '#seq-ui/lib/prop-types'
import { getApi } from '#seq-ui/api/client'
import { useSeqUi } from '#seq-ui/adapters'
import { useLogExport } from '#seq-ui/composables/search/use-log-export'

export const SavedSearchActions = defineComponent({
  name: 'SavedSearchActions',
  props: {
    id: prop<string>().required(),
    whenRepeat: prop<() => void>().optional(),
    canExport: Boolean,
    fields: prop<string[]>().optional([]),
    columns: prop<string[]>().optional([]),
  },
  setup(props) {
    const source = computed(() => props.canExport && useSeqUi().auth.user.value?.name
      ? { client: getApi().seqUiServer, savedId: props.id } : null)
    const download = useLogExport(source, computed(() => props.columns))

    return () => (
      <div class="flex flex-wrap items-center gap-2">
        {download.available.value && (
          <Button size="sm" variant="outline" whenClick={download.open}>
            <Download aria-hidden="true" /> Export logs
          </Button>
        )}
        {download.isOpen.value && <LogExport state={download} fields={props.fields} />}
        {props.whenRepeat && <Button size="sm" variant="outline" whenClick={props.whenRepeat}><Clock aria-hidden="true" /> New delayed request</Button>}
      </div>
    )
  },
})
