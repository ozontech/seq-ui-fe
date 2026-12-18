import { prop } from "#seq-ui/lib/prop-types";
import { computed, defineComponent, type VNode } from "vue";
import { cn } from "#seq-ui/lib/utils"

import type { AggregationForm, AggregationFormErrors, MetricErrors, MetricForm } from './types'
import type { AggregationShowType } from "#seq-ui/types/aggregations";
import { SeqapiV1AggregationFuncDto } from "#seq-ui/api/generated/seq-ui-server";
import {
  Button,
  Combobox,
  ComboboxAnchor,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxInput,
  ComboboxItem,
  ComboboxItemIndicator,
  ComboboxList,
  ComboboxTrigger,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Tabs,
  TabsList,
  TabsTrigger,
  TagsInput,
  TagsInputInput,
  TagsInputItem,
  TagsInputItemDelete,
  TagsInputItemText,
} from "#seq-ui-kit";
import { AGGREGATION_TYPES } from "#seq-ui/constants/aggregation";
import { Check, ChevronsUpDown, LoaderCircle } from "lucide-vue-next";
import { supportsFunction } from '#seq-ui/composables/search/widget-config'
import { metricForm, validateQuantile } from "./helpers";

const props = {
  form: prop<AggregationForm>().required(),
  errors: prop<AggregationFormErrors>().required(),
  functions: prop<string[]>().required(),
  fields: prop<string[]>().required(),
  fieldsLoading: Boolean,
  whenChange: prop<(form: AggregationForm) => void>().required(),
}

const QUANTILES_LIMIT = 3

const MetricInputs = defineComponent({
  name: 'MetricInputs',
  props: {
    form: prop<MetricForm>().required(),
    errors: prop<MetricErrors>().required(),
    type: prop<AggregationShowType>().required(),
    functions: props.functions,
    fields: props.fields,
    fieldsLoading: props.fieldsLoading,
    whenChange: prop<(form: MetricForm) => void>().required(),
  },
  setup(props) {
    const whenChange = <Key extends keyof MetricForm>(field: Key) =>
      (value: MetricForm[Key]) => props.whenChange({ ...props.form, [field]: value })

    const renderSelector = (
      fieldName: keyof MetricForm,
      placeholder: string,
      options: string[]
    ) => (
      <Combobox
        openOnClick
        value={props.form[fieldName] as string}
        onChange={(value) => whenChange(fieldName)(value as string)}
      >
        <ComboboxAnchor class="w-full">
          <ComboboxInput
            class={cn(props.errors[fieldName] && 'text-destructive placeholder:text-destructive')}
            aria-label={fieldName === 'field' ? 'Field' : 'Group by'}
            placeholder={placeholder}
          />
          <ComboboxTrigger class="absolute end-0 inset-y-0 flex items-center justify-center px-3">
            {props.fieldsLoading
              ? <LoaderCircle aria-label="Loading fields" class="size-4 text-muted-foreground motion-safe:animate-spin" />
              : <ChevronsUpDown class="size-4 text-muted-foreground" />}
          </ComboboxTrigger>
        </ComboboxAnchor>
        <ComboboxList class="w-[var(--reka-popper-anchor-width)]">
          <ComboboxEmpty>
            {props.fieldsLoading ? 'Loading fields…' : 'No items found.'}
          </ComboboxEmpty>
          <ComboboxGroup>
            {options.map(item => (
              <ComboboxItem key={item} value={item}>
                {item}
                <ComboboxItemIndicator>
                  <Check class="ml-auto size-4" />
                </ComboboxItemIndicator>
              </ComboboxItem>
            ))}
          </ComboboxGroup>
        </ComboboxList>
      </Combobox >
    )

    const functionInput = computed(() => (
      <Select
        value={props.form.fn}
        whenValueChange={(value) => whenChange('fn')(value as SeqapiV1AggregationFuncDto)}
      >
        <SelectTrigger aria-label="Function" class="w-full">
          <SelectValue
            class={cn(props.errors.fn && 'text-destructive placeholder:text-destructive')}
            placeholder="Choose a function"
          >{props.form.fn}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {props.functions.filter(fn => supportsFunction(fn, props.type)).map(fn => (
            <SelectItem key={fn} value={fn}>
              {fn}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    ))

    const fieldInput = computed(() => {
      return renderSelector('field', 'service', props.fields)
    })

    const visibleGroupBy = computed(() => {
      const isCount = props.form.fn === SeqapiV1AggregationFuncDto.AfCount

      return !!props.form.fn && !isCount
    })

    const groupByInput = computed(() => {
      return renderSelector('groupBy', 'service', props.fields)
    })

    const visibleQuantiles = computed(() => props.form.fn === SeqapiV1AggregationFuncDto.AfQuantile)

    const quantilesInput = computed(() => (
      <TagsInput
        max={QUANTILES_LIMIT}
        value={props.form.quantiles}
        onChange={(value) => whenChange('quantiles')(value as string[])}
      >
        {props.form.quantiles.map((item, index) => (
          <TagsInputItem
            key={`${item}-${index}`}
            value={item}
            class={cn(props.errors.quantiles && validateQuantile(item) && 'text-destructive')}
          >
            <TagsInputItemText />
            <TagsInputItemDelete />
          </TagsInputItem>
        ))}
        <TagsInputInput
          class={cn(
            '[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none',
            props.errors.quantiles && props.form.quantiles.length === 0 && 'text-destructive placeholder:text-destructive'
          )}
          type="number"
          placeholder="0.01"
        />
      </TagsInput >
    ))

    const renderField = (label: string, input: VNode | null, caption?: string) => (
      <div class="flex flex-col gap-[4px]">
        <Label>{label}</Label>
        {input}
        {caption && <span class="text-sm text-muted-foreground">{caption}</span>}
      </div>
    )

    return () => (
      <div class="flex flex-col gap-[8px]">
        {renderField('Function', functionInput.value)}
        {renderField('Field', fieldInput.value)}
        {props.type === 'linear-chart' && props.form.fn === SeqapiV1AggregationFuncDto.AfCount && (
          <label class="grid gap-1 text-sm">
            Count per interval
            <Input value={props.form.bucketRate} placeholder="Automatic"
              whenChange={value => whenChange('bucketRate')(value.trim())}
              {...{ 'aria-invalid': !!props.errors.bucketRate }} />
            <span class={props.errors.bucketRate ? 'text-destructive' : 'text-muted-foreground'}>
              Use a positive interval such as 10s, 1m or 1h. Leave blank for the chart step.
            </span>
          </label>
        )}
        {visibleGroupBy.value && renderField('Group by', groupByInput.value)}
        {visibleQuantiles.value && renderField('Quantiles', quantilesInput.value, 'Input number from 0.01 to 0.99')}
      </div>
    )
  }
})

export const AggregationDrawerContent = defineComponent({
  name: 'AggregationDrawerContent',
  props,
  setup(props) {
    const change = (patch: Partial<AggregationForm>) => props.whenChange({ ...props.form, ...patch })
    const changeType = (value: string) => {
      const type = value as AggregationShowType
      change({
        type,
        fn: supportsFunction(props.form.fn, type) ? props.form.fn : undefined,
        secondary: type === 'linear-chart' ? props.form.secondary : undefined,
      })
    }

    return () => {
      const { form, functions, fields, errors, fieldsLoading } = props
      const shared = { functions, fields, type: form.type, fieldsLoading }
      return (
        <div class="flex flex-col gap-4">
          <Tabs value={form.type} whenChange={changeType}>
            <TabsList>
              {AGGREGATION_TYPES.map(({ id, Icon, name }) => (
                <TabsTrigger key={id} value={id}>
                  <Icon size={16} /> {name}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
          <label class="grid gap-1 text-sm">
            Widget name
            <Input value={form.widgetName} placeholder="Optional name" whenChange={widgetName => change({ widgetName })} />
          </label>
          <div class={cn('grid gap-4', form.secondary && 'sm:grid-cols-2')}>
            <section aria-label="First calculation" class="min-w-0">
              <MetricInputs {...shared} form={form} errors={errors} whenChange={change} />
            </section>
            {form.secondary && (
              <section aria-label="Second calculation" class="min-w-0">
                <MetricInputs {...shared} form={form.secondary} errors={errors.secondary ?? {}}
                  whenChange={secondary => change({ secondary })} />
              </section>
            )}
          </div>
          {form.type === 'linear-chart' && (
            <Button variant="outline" class="self-start"
              whenClick={() => change({ secondary: form.secondary ? undefined : metricForm() })}>
              {form.secondary ? 'Remove second calculation' : 'Add calculation'}
            </Button>
          )}
        </div>
      )
    }
  },
})
