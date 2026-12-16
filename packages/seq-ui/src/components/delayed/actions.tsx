import { defineComponent } from 'vue'
import { useRoute } from 'vue-router'
import { Button, ConfirmDialog } from '#seq-ui-kit'
import { useSeqUi } from '#seq-ui/adapters'
import { resolveSeqUiUrl } from '#seq-ui/routes'
import { delayedLocation } from '#seq-ui/composables/delayed/common'
import type { DelayedStatus } from '#seq-ui/api/services/delayed'
import { useDelayedActions } from '#seq-ui/composables/delayed/actions'
import { prop } from '#seq-ui/lib/prop-types'

export const DelayedActions = defineComponent({
  name: 'DelayedActions',
  props: {
    id: prop<string>().required(),
    status: prop<DelayedStatus>().required(),
    disabled: Boolean,
    whenRefresh: prop<() => void>().required(),
    whenDeleted: prop<() => void>().required(),
  },
  setup(props) {
    const route = useRoute()
    const { dialog, pending, disabled, error, confirm } = useDelayedActions(props)

    async function copyLink() {
      const { notify } = useSeqUi()
      try {
        await navigator.clipboard.writeText(resolveSeqUiUrl(delayedLocation(props.id, route)))
        notify.info('Link copied.')
      } catch {
        notify.error('Could not copy the link.')
      }
    }

    return () => (
      <div class="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" disabled={disabled.value} whenClick={copyLink}>Copy link</Button>
        {props.status === 'in_progress' && (
          <Button size="sm" variant="outline" disabled={disabled.value} whenClick={() => { dialog.value = 'cancel' }}>
            {pending.value === 'cancel' ? 'Canceling…' : 'Cancel'}
          </Button>
        )}
        <Button size="sm" variant="outline" disabled={disabled.value} whenClick={() => { dialog.value = 'delete' }}>
          {pending.value === 'delete' ? 'Deleting…' : 'Delete'}
        </Button>
        {error.value && <span class="text-sm whitespace-normal text-destructive" role="alert">{error.value}</span>}
        <ConfirmDialog open={!!dialog.value}
          title={dialog.value === 'delete' ? 'Delete delayed request?' : 'Cancel delayed request?'}
          description={dialog.value === 'delete'
            ? 'The request and its saved results will be permanently deleted. Request ID ' + props.id
            : 'This stops processing the request. Request ID ' + props.id}
          destructive cancelLabel="Go back" confirmLabel={dialog.value === 'delete' ? 'Delete request' : 'Cancel request'}
          whenConfirm={confirm} whenCancel={() => { dialog.value = undefined }} />
      </div>
    )
  },
})
