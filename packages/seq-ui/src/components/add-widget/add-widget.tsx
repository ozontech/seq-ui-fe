import { computed, defineComponent } from "vue";
import { prop } from "#seq-ui/lib/prop-types";
import { Plus } from "lucide-vue-next";

import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "#seq-ui-kit";
import type { SeqapiV1AggregationFuncDto } from "#seq-ui/api/generated/seq-ui-server";
import type { AggregationsState } from "#seq-ui/composables/aggregations";
import type { HistogramState } from "#seq-ui/composables/use-histogram";

import { AggregationList } from '#seq-ui/components/aggregations/list'
import AggregationDrawer from "#seq-ui-slots/AggregationDrawer";

const props = {
  histogram: prop<HistogramState>().required(),
  aggregations: prop<AggregationsState>().required(),
  fields: prop<string[]>().required(),
  functions: prop<SeqapiV1AggregationFuncDto[]>().required(),
}

// TODO: fix "Blocked aria-hidden on an element because its descendant retained focus"
// reason: opening drawer while dropdown-menu is focused
export const AddWidget = defineComponent({
  name: 'AddWidget',
  props,
  setup(props) {
    const state = props.aggregations
    const selected = computed(() => state.aggregations.value[state.aggregationEditIndex.value])
    const options = (values: string[]) => values.map(value => ({ value, label: value }))

    function whenOpenAggregationChange(open: boolean) {
      if (!open) state.setAggregationEditIndex(-1)
    }

    return () => (
      <>
        <DropdownMenu>
          <DropdownMenuTrigger>
            <Button
              variant="outline"
            >
              <Plus size={16} /> Add widget
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem
              whenClick={props.histogram.addHistogram}
            >
              Histogram
            </DropdownMenuItem>
            <DropdownMenuItem
              whenClick={state.createAggregation}
            >
              Aggregation
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <AggregationDrawer
          index={state.aggregationEditIndex.value}
          open={state.creating.value || !!selected.value}
          isEditing={!!selected.value}
          fields={props.fields}
          functions={props.functions}
          aggregation={selected.value}
          whenOpenChange={whenOpenAggregationChange}
          whenSave={state.saveAggregation}
          whenPreview={state.enabled.value ? state.previewAggregation : undefined}
          whenClearPreview={state.clearPreview}
          renderPreview={() => (
            <AggregationList state={state} preview options={options(props.fields)} fnOptions={options(props.functions)} />
          )}
        />
      </>
    )
  }
})
