import { useSeqUi } from '#seq-ui/adapters'

// HTTP hosts may have no Clipboard API. Supply the text in the copy event
// so the user's selection and focus (including inside a drawer) stay intact.
function copyWithEvent(text: string) {
	let written = false
	function write(event: ClipboardEvent) {
		if (!event.clipboardData) return
		event.clipboardData.setData('text/plain', text)
		event.preventDefault()
		written = true
	}

	document.addEventListener('copy', write, true)
	try {
		return document.execCommand('copy') && written
	} finally {
		document.removeEventListener('copy', write, true)
	}
}

async function writeText(text: string) {
	try {
		if (navigator.clipboard?.writeText) {
			await navigator.clipboard.writeText(text)
			return true
		}
	} catch {
		// The browser may still allow a copy command during a user action.
	}
	return copyWithEvent(text)
}

export async function copyToClipboard(
	value: string | (() => string),
	success = 'Value copied',
	failure = 'Could not copy the value.',
) {
	const { notify } = useSeqUi()
	let copied = false
	try {
		copied = await writeText(typeof value === 'function' ? value() : value)
	} catch {
		// The value could not be prepared or the browser blocked the command.
	}
	if (copied) notify.success(success)
	else notify.error(failure)
	return copied
}

export const copyLinkToClipboard = (link: string | (() => string)) =>
	copyToClipboard(link, 'Link copied.', 'Could not copy the link.')

export const copyObjectToClipboard = (object: Record<string | number | symbol, unknown>) =>
	copyToClipboard(() => JSON.stringify(object, null, 4), 'JSON successfully copied', 'Could not copy JSON.')
