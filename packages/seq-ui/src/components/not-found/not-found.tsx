import { defineComponent } from 'vue'
import { useRouter } from 'vue-router'

import styles from './not-found.module.css'
import { Button } from '#seq-ui-kit'
import { SEQ_UI_ROUTES } from '#seq-ui/routes'

export const NotFound = defineComponent({
  name: 'NotFound',
  setup() {
    const router = useRouter()

    return () => {
      return (
        <div class={styles.page}>
          <div class={styles.title}>404</div>
          <div>Log not found :(</div>
          <Button
            class={styles.backButton}
            whenClick={() => router.replace({ name: SEQ_UI_ROUTES.search })}
          >Search
          </Button>
        </div>
      )
    }
  },
})
