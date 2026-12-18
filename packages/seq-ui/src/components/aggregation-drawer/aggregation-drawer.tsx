import { prop } from "#seq-ui/lib/prop-types";
import type { Aggregation, SaveAggregationBody } from "#seq-ui/types/aggregations";
import {
  Button,
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "#seq-ui-kit";
import { computed, defineComponent, ref, watch } from "vue";
import type { ExtractPublicPropTypes, VNode } from "vue";
import type { AggregationForm } from "./types";
import {
  getAggregationForm,
  getAggregation,
  isEqualAggregations,
  validateAggregationForm,
} from "./helpers";
import type { SeqapiV1AggregationFuncDto } from "#seq-ui/api/generated/seq-ui-server";
import { AggregationDrawerContent } from "./aggregation-drawer-content";

export const aggregationDrawerProps = {
  index: prop<number>().required(),
  open: prop<boolean>().required(),
  fields: prop<string[]>().required(),
  fieldsLoading: Boolean,
  functions: prop<SeqapiV1AggregationFuncDto[]>().required(),
  aggregation: prop<Aggregation>().optional(),
  isQueryChangeable: prop<boolean>().optional(false),
  isEditing: prop<boolean>().optional(),
  whenOpenChange: prop<(value: boolean) => void>().required(),
  whenPreview: prop<(args: SaveAggregationBody) => void>().optional(),
  whenClearPreview: prop<() => void>().optional(),
  renderPreview: prop<() => VNode>().optional(),
  whenSave: prop<(args: SaveAggregationBody) => void>().required(),
}

export type AggregationDrawerProps = ExtractPublicPropTypes<typeof aggregationDrawerProps>

export const AggregationDrawer = defineComponent({
  name: 'AggregationDrawer',
  props: aggregationDrawerProps,
  setup(props) {
    const form = ref<AggregationForm>(getAggregationForm(props.aggregation))
    const submitted = ref(false)

    const errors = computed(() => validateAggregationForm(form.value))
    const invalid = computed(() => {
      return submitted.value && Object.values(errors.value).some(Boolean)
    })

    watch(() => props.open, (isOpen) => {
      if (!isOpen) {
        submitted.value = false
        form.value = getAggregationForm()
      }
    })

    watch(() => props.aggregation, (curr, prev) => {
      if (isEqualAggregations(curr, prev)) {
        return
      }

      submitted.value = false
      form.value = getAggregationForm(curr)
    })

    const whenChangeForm = (state: AggregationForm) => {
      props.whenClearPreview?.()
      form.value = state
    }

    const submit = (preview: boolean) => {
      submitted.value = true
      if (invalid.value) {
        return
      }

      const value = getAggregation(form.value, props.index)
      if (preview) return props.whenPreview?.(value)
      props.whenSave(value)
      props.whenOpenChange(false)
    }

    const whenSubmit = () => submit(false)

    const renderHeader = () => (
      <DrawerHeader>
        <DrawerTitle>{props.isEditing ? 'Edit' : 'Create'} aggregation</DrawerTitle>
        <DrawerDescription>Choose how to group and display log data.</DrawerDescription>
      </DrawerHeader>
    )

    const renderContent = () => (
      <div class="flex shrink-0 flex-col gap-4 px-4">
        <AggregationDrawerContent
          form={form.value}
          errors={invalid.value ? errors.value : {}}
          functions={props.functions}
          fields={props.fields}
          fieldsLoading={props.fieldsLoading}
          whenChange={whenChangeForm}
        />
        {props.renderPreview?.()}
      </div>
    )

    const renderFooter = () => (
      <DrawerFooter class="flex-row">
        {props.whenPreview && (
          <Button variant="outline" whenClick={() => submit(true)}>Preview</Button>
        )}
        <Button
          whenClick={whenSubmit}
        >
          {props.isEditing ? 'Save' : 'Create'}
        </Button>
        <Button
          variant={'secondary'}
          whenClick={() => props.whenOpenChange(false)}
        >
          Cancel
        </Button>
      </DrawerFooter>
    )

    return () => (
      <Drawer
        direction={'top'}
        open={props.open}
        whenOpenChange={props.whenOpenChange}
      >
        <DrawerContent class="w-[650px] max-w-full mx-[auto] max-h-[90vh] overflow-y-auto">
          {renderHeader()}
          {renderContent()}
          {renderFooter()}
        </DrawerContent>
      </Drawer>
    )
  },
})
