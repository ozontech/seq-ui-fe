import { defineComponent } from 'vue'
import { MessagesLayout } from '#seq-ui/components/layout/messages'
import { useLogSearch, useSearchMetadata, useSearchRoute } from '#seq-ui/composables/search'
import { LS_COLUMNS_KEY } from '#seq-ui/stores/config'

export default defineComponent({
  name: 'SearchPage',
  setup() {
    useSearchMetadata()
    const search = useLogSearch({ navigation: useSearchRoute(), columnStorageKey: LS_COLUMNS_KEY })

    return () => (
      <div class="seq-ui">
        <MessagesLayout search={search} />
      </div>
    )
  },
})
