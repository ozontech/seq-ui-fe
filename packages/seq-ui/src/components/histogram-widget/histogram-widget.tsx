import { defineComponent, type ExtractPublicPropTypes } from 'vue'
import { prop } from '#seq-ui/lib/prop-types'

import { Button } from '#seq-ui-kit'
import { Widget } from '../widget'
import { Histogram } from '../histogram'

export const histogramWidgetProps = {
  /** Столбцы: timestamp в секундах */
  data: prop<{ timestamp: number; value: number }[]>().required(),
  /** Границы и шаг оси времени в миллисекундах */
  timeParams: prop<{ min: number; max: number; step: number }>().optional(),
  /** Сумма по всем столбцам */
  total: prop<number>().optional(),
  isLoading: prop<boolean>().optional(false),
  error: prop<boolean>().optional(false),
  whenRefresh: prop<() => void>().optional(),
  whenZoom: prop<(from: number, to: number) => void>().required(),
  whenClose: prop<() => void>().required(),
}

export type HistogramWidgetProps = ExtractPublicPropTypes<typeof histogramWidgetProps>

export const HistogramWidget = defineComponent({
  name: 'HistogramWidget',
  props: histogramWidgetProps,
  setup(props) {
    return () => (
      <Widget
        renderTitle={() => <span class="text-base font-semibold">Messages count</span>}
        whenRefresh={props.whenRefresh}
        whenDelete={props.whenClose}
      >
        {props.isLoading ? <div role="status">Loading histogram…</div> : props.error ? (
          <div role="alert" class="flex items-center gap-3">
            Could not load histogram.
            {props.whenRefresh && <Button variant="secondary" whenClick={props.whenRefresh}>Retry</Button>}
          </div>
        ) : (
          <Histogram
            timeParams={props.timeParams}
            data={props.data}
            whenZoom={props.whenZoom}
          />
        )}
      </Widget>
    )
  },
})
