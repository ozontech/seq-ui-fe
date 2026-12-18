import { defineComponent } from 'vue'

export const RequestError = defineComponent({
  name: 'RequestError',
  props: { message: { type: String, required: true } },
  setup(props, { slots }) {
    return () => (
      <div role="alert" class="flex w-full min-w-0 grow flex-col items-center justify-center gap-3 py-6 text-center">
        <span class="max-w-full wrap-anywhere">{props.message}</span>
        {slots.default && <div class="flex flex-wrap justify-center gap-2">{slots.default()}</div>}
      </div>
    )
  },
})
