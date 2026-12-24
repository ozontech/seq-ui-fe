import { defineComponent } from 'vue'
import { PageHeader } from '#seq-ui/components/layout/header'
import { MessagesLayout } from '#seq-ui/components/layout/messages'
import { useLogSearch, useSearchMetadata, useSearchRoute } from '#seq-ui/composables/search'
import { LS_COLUMNS_KEY } from '#seq-ui/stores/config'

export default defineComponent({
  name: 'SearchPage',
  setup() {
    useSearchMetadata()
    const search = useLogSearch({ navigation: useSearchRoute(), columnStorageKey: LS_COLUMNS_KEY })

    return () => (
      <div class="seq-ui flex min-w-0 flex-col gap-5">
        <PageHeader />
        <MessagesLayout search={search} />
      </div>
    )
  },
})
