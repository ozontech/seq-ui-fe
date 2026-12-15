import { computed, defineComponent, ref } from "vue";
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
    const openAggregation = ref(false)

    const selectedAggregation = computed(() => {
      return props.aggregations.aggregations.value.find((_, index) => {
        return index === props.aggregations.aggregationEditIndex.value
      })
    })

    const whenOpenAggregationChange = (value: boolean) => {
      openAggregation.value = value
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
              whenClick={() => whenOpenAggregationChange(true)}
            >
              Aggregation
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <AggregationDrawer
          index={props.aggregations.aggregationEditIndex.value}
          open={openAggregation.value}
          fields={props.fields}
          functions={props.functions}
          aggregation={selectedAggregation.value}
          whenOpenChange={whenOpenAggregationChange}
          whenSave={props.aggregations.pushAggregation}
        />
      </>
    )
  }
})
