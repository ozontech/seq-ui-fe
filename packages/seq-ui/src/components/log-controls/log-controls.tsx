import { defineComponent } from "vue";
import type { ExtractPublicPropTypes } from "vue";
import { Download, Play } from "lucide-vue-next";
import { prop } from "#seq-ui/lib/prop-types";

import { Button } from "#seq-ui-kit";
import type { SeqapiV1AggregationFuncDto } from "#seq-ui/api/generated/seq-ui-server";
import type { AggregationsState } from "#seq-ui/composables/aggregations";
import type { HistogramState } from "#seq-ui/composables/use-histogram";
import type { IntervalState } from "#seq-ui/composables/use-interval";

import { ExpressionInput } from "../expression-input";
import { DurationPicker } from "../duration-picker";
import { AddWidget } from "../add-widget";

export const logControlsProps = {
  histogram: prop<HistogramState>().required(),
  aggregations: prop<AggregationsState>().required(),
  interval: prop<IntervalState>().required(),
  expression: prop<string>().required(),
  fields: prop<string[]>().required(),
  functions: prop<SeqapiV1AggregationFuncDto[]>().required(),
  whenExpressionChange: prop<(expression: string) => void>().required(),
  whenExport: prop<() => void>().optional(),
  whenSubmit: prop<(value: string) => void>().required(),
}

export type LogControlsProps = ExtractPublicPropTypes<typeof logControlsProps>

export const LogControls = defineComponent({
  name: 'LogControls',
  props: logControlsProps,
  setup(props) {
    const renderExpressionInput = () => (
      <ExpressionInput
        placeholder="message:error"
        clearLabel="Clear query"
        value={props.expression}
        whenChange={props.whenExpressionChange}
        whenEnter={props.whenSubmit}
      />
    )

    const renderMainControls = () => (
      <div class="flex min-w-0 flex-wrap items-center gap-2">
        <DurationPicker
          from={props.interval.from.value}
          to={props.interval.to.value}
          whenChange={props.interval.setInterval}
        />
        <Button
          whenClick={() => props.whenSubmit(props.expression)}
        >
          <Play size={16} /> Search
        </Button>
      </div>
    )

    const renderAdditionalControls = () => (
      <div class="flex flex-wrap items-center gap-2">
        <AddWidget
          histogram={props.histogram}
          aggregations={props.aggregations}
          fields={props.fields}
          functions={props.functions}
        />
        {props.whenExport && (
          <Button variant="outline" whenClick={props.whenExport}><Download aria-hidden="true" /> Export logs</Button>
        )}
      </div>
    )

    return () => (
      <div class="flex flex-col gap-[20px]">
        {renderExpressionInput()}
        <div class="flex flex-wrap items-center justify-between gap-[12px]">
          {renderAdditionalControls()}
          {renderMainControls()}
        </div>
      </div>
    )
  }
})
