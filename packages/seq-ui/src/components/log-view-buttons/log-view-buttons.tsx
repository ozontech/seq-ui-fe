import { Link, Copy, ChevronDown } from "lucide-vue-next";
import { defineComponent } from "vue";
import type { Log } from "#seq-ui/types/messages";
import { prop } from "#seq-ui/lib/prop-types";
import { Button, DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "#seq-ui-kit";
import { useLogActions, SURROUNDING_MESSAGES_OPTIONS } from "#seq-ui/composables/use-log-actions";

export const LogViewButtons = defineComponent({
  name: 'LogViewButtons',
  props: {
    log: prop<Log>().required(),
    query: prop<string>().optional(),
  },
  setup(props) {
    const actions = useLogActions(() => props.log, () => props.query)
    const isLogPage = actions.isLogPage
    const handleCopyPermalink = actions.copyPermalink
    const handleCopyJSON = actions.copyJson
    const handleSurroundingMessagesOpen = actions.openSurrounding

    const renderOpenButton = () => {
      if (isLogPage.value || !actions.permalink.value) return

      return (
        <Button variant="secondary" asChild>
          <a href={actions.permalink.value} target="_blank" rel="noopener noreferrer">Open in new tab</a>
        </Button>
      )
    }

    const renderCopyPermalinkButton = () => {
      if (!actions.permalink.value) return
      return (
        <Button
          variant="secondary"
          whenClick={handleCopyPermalink}
        >
          <Link size={16}/> Copy permalink
        </Button>
      )
    }

    const renderCopyJSONButton = () => {
      return (
        <Button
          variant="secondary"
          whenClick={handleCopyJSON}
        >
          <Copy size={16}/> Copy JSON
        </Button>
      )
    }

    const renderSurroundingMessagesButton = () => {
      return (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="secondary">
              Show surrounding messages <ChevronDown/>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {
              SURROUNDING_MESSAGES_OPTIONS.map((option) => (
                <DropdownMenuItem
                  key={option.value}
                  whenClick={() => handleSurroundingMessagesOpen(option.value)}
                >{ option.label }
                </DropdownMenuItem>
              ))
            }
          </DropdownMenuContent>
        </DropdownMenu>
      )
    }

    return () => (
      <div class="flex flex-wrap gap-[12px]">
        { renderOpenButton() }
        { renderCopyPermalinkButton() }
        { renderCopyJSONButton() }
        {actions.serviceErrors.value && (
          <a href={actions.serviceErrors.value} target="_blank" rel="noopener noreferrer"
            class="inline-flex items-center rounded-md bg-secondary px-4 text-sm font-medium hover:bg-secondary/80">
            Service errors
          </a>
        )}
        { renderSurroundingMessagesButton() }
      </div>
    )
  }
})
