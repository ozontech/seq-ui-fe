import { defineComponent, computed, ref, watch } from 'vue'
import { Button } from '#seq-ui-kit'
import { pieSegments } from './data'
import { prop } from '#seq-ui/lib/prop-types'
import { Pie } from 'vue-chartjs'
import { Chart as ChartJS, Title, Tooltip, Legend, BarElement, CategoryScale, LinearScale, ArcElement } from 'chart.js'
import type { TooltipItem, ChartOptions } from 'chart.js'

import styles from './chart.module.css'
import {
	PIE_CHART_COLOR_DEBUG,
	PIE_CHART_COLOR_ERROR,
	PIE_CHART_COLOR_INFO,
	PIE_CHART_COLOR_NEUTRAL,
	PIE_CHART_COLOR_OTHER,
	PIE_CHART_COLOR_SUCCESS,
	PIE_CHART_COLOR_WARNING,
	RANDOM_OZI_COLORS,
} from './chart-colors'

import { LEVELS } from '#seq-ui/constants/levels'
import { getDecimalPercent } from '#seq-ui/helpers/percents'
import { formatNumber } from '#seq-ui/helpers/format-number'

ChartJS.register(Title, Tooltip, Legend, BarElement, CategoryScale, LinearScale, ArcElement)

export const AggregationPieChart = defineComponent({
	name: 'AggregationPieChart',
	props: {
		data: prop<({
			name: string
			result: number
			quantiles?: number[]
		}[] | null)>().optional(),
		radius: prop<number>().optional(),
		total: prop<number>().optional(0),
	},

	setup(props) {
		const expanded = ref(false)
		const segments = computed(() => {
			const rows = props.data ?? []
			return pieSegments(rows, props.total || rows.reduce((sum, item) => sum + item.result, 0))
		})
		watch(segments, () => { expanded.value = false })
		const visible = computed(() => expanded.value ? segments.value.details : segments.value.main)
		const total = computed(() => expanded.value ? segments.value.combined.result :
			props.total || visible.value.reduce((sum, item) => sum + item.result, 0))
		const canExpand = (index?: number) => index != null && visible.value[index] === segments.value.combined
		const options: ChartOptions<'pie'> = {
			responsive: true,
			onClick: (_, hits) => {
				if (canExpand(hits[0]?.index)) expanded.value = true
			},
			onHover: (_, hits, chart) => {
				chart.canvas.style.cursor = canExpand(hits[0]?.index) ? 'pointer' : ''
			},
			maintainAspectRatio: false,
			borderColor: 'transparent',
			radius: props.radius ?? '90%',
			plugins: {
				legend: {
					display: false,
				},
				tooltip: {
					callbacks: {
						label: function (context: TooltipItem<'pie'>) {
							let value = 0
							if (context.parsed) {
								value = context.parsed
							}
							const percent = getDecimalPercent(value, total.value) || 0
							return `${formatNumber(value)} (${percent}%)`
						},
						title: function (context: TooltipItem<'pie'>[]) {
							let label = context[0].label || ''
							if (LEVELS[Number(label)]) {
								label = LEVELS[Number(label)]
							}
							return label
						},
					},
				},
			},
		}

		const colors = computed(() => visible.value.map(({ name }, index) => {
			if (canExpand(index)) return PIE_CHART_COLOR_OTHER
			switch (name) {
				case '0':
				case '1':
				case '2':
				case '3':
					return PIE_CHART_COLOR_ERROR
				case '4':
					return PIE_CHART_COLOR_WARNING
				case '5':
					return PIE_CHART_COLOR_SUCCESS
				case '6':
					return PIE_CHART_COLOR_INFO
				case '7':
					return PIE_CHART_COLOR_DEBUG
				case '_not_exists':
					return PIE_CHART_COLOR_NEUTRAL
				default:
					return RANDOM_OZI_COLORS[index % RANDOM_OZI_COLORS.length]
			}
		}))

		const renderLegend = () => visible.value.map((item, index) => {
			const label = (
				<span class={styles.legendItem}>
					<span class={styles.legendItemColor} style={{ backgroundColor: colors.value[index] }} />
					<span class={styles.legendItemText}>{item.name}</span>
					<span class="tabular-nums text-muted-foreground">{formatNumber(item.result)}</span>
				</span>
			)
			return canExpand(index)
				? <Button key="expand" size="sm" variant="outline" aria-label="Show other segments"
					whenClick={() => { expanded.value = true }}>{label}</Button>
				: <div key={index}>{label}</div>
		})

		const chartData = computed(() => ({
			labels: visible.value.map(item => item.name),
			datasets: [{
				data: visible.value.map(item => item.result),
				backgroundColor: colors.value,
				hoverOffset: 4,
			}],
		}))

		return () => (
			<div class={styles.container}>
				<div class={styles.pieCanvas}>
					<Pie options={options} data={chartData.value} />
				</div>
				<div class={styles.legend}>
					{expanded.value && (
						<Button size="sm" variant="outline" whenClick={() => { expanded.value = false }}>
							Back to all segments
						</Button>
					)}
					{renderLegend()}
				</div>
			</div>
		)
	},
})
