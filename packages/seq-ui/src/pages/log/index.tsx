import { computed, defineComponent } from 'vue'
import { useRoute } from 'vue-router'
import { storeToRefs } from 'pinia'

import { useAsyncState } from '@vueuse/core'
import { useTokensStore } from '#seq-ui/stores/tokens'
import { useProfileStore } from '#seq-ui/stores/profile'
import { useBlock } from '#seq-ui/composables/block'
import LogView from '#seq-ui-slots/LogView'
import NotFound from '#seq-ui-slots/NotFound'

export default defineComponent({
  name: 'LogPage',
  setup() {
		const route = useRoute()
		const block = useBlock()

		const tokens = useTokensStore()
		const { keywords } = storeToRefs(tokens)

		const profile = useProfileStore()
		const { pinned } = storeToRefs(profile)

    const { isLoading } = useAsyncState(async () => {
			const id = route.params.id as string
			if (
        !block?.messages.selectedMessage.value ||
        block.messages.selectedMessage.value?._id !== id
      ) {
				await block.messages.fetchMessageById(id)
			}
			if (!block.messages.selectedMessage.value) {
				return
			}
			profile.getPinned()
			if (keywords.value.length === 0) {
				await tokens.fetchKeywords()
			}
		}, null)

		const message = computed(() => {
			return block.messages.selectedMessage.value!
		})

    return () => {
      if (!isLoading.value && !block.messages.selectedMessage.value) {
        return <div class="seq-ui"><NotFound/></div>
      }

      return (
      <div class="seq-ui">
        {
          isLoading.value ? 'loading...' : (
            <LogView
              log={message.value}
              query={block.queryParams.query.value}
              pinned={pinned.value}
            />
          )
        }
      </div>
      )
    }
  },
})
