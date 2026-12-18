import { computed, ref, useId } from 'vue'
import { MoveDiagonal2, Minus, Plus } from 'lucide-vue-next'
import { Button, Popover, PopoverContent, PopoverTrigger } from '#seq-ui-kit'
import { dragSize, resizeBy, type WidgetSize } from './size'

export type ResizeOptions = {
  size: WidgetSize
  columns: number
  save: (size: Partial<WidgetSize>) => void
}

export function useWidgetResize(props: { resize?: ResizeOptions }) {
  const root = ref<HTMLDivElement>()
  const hint = useId()
  const draft = ref<WidgetSize>()
  const size = computed(() => draft.value ?? props.resize?.size)
  const open = ref(false)
  let pointer: { id: number; x: number; y: number; pixels: number; start: WidgetSize; columns: number } | undefined
  let dragged = false

  const style = computed(() => size.value && props.resize ? {
    '--seq-widget-content-height': '100%',
    gridColumn: 'span ' + Math.min(size.value.width, props.resize.columns),
    height: size.value.height + 'px',
  } : undefined)

  function commit(value: WidgetSize) {
    const current = props.resize?.size
    if (current && (value.width !== current.width || value.height !== current.height)) {
      props.resize?.save(value)
    }
  }

  function start(event: PointerEvent) {
    if (!props.resize || !root.value || event.button !== 0 || !event.isPrimary) return
    const handle = event.currentTarget as HTMLElement
    handle.focus({ preventScroll: true })
    handle.setPointerCapture(event.pointerId)
    dragged = false
    pointer = {
      id: event.pointerId, x: event.clientX, y: event.clientY,
      pixels: root.value.getBoundingClientRect().width, start: props.resize.size, columns: props.resize.columns,
    }
  }

  function move(event: PointerEvent) {
    if (!pointer || pointer.id !== event.pointerId) return
    const dx = event.clientX - pointer.x
    const dy = event.clientY - pointer.y
    if (!dragged && Math.hypot(dx, dy) < 4) return
    dragged = true
    draft.value = dragSize(pointer.start, pointer.columns, pointer.pixels, dx, dy)
  }

  function finish(event?: PointerEvent) {
    if (!pointer || (event && pointer.id !== event.pointerId)) return
    if (event?.type === 'pointerup' && draft.value) commit(draft.value)
    pointer = undefined
    draft.value = undefined
  }

  function keydown(event: KeyboardEvent) {
    if (event.key === 'Escape' && pointer) {
      event.preventDefault()
      finish()
      return
    }
    const dx = Number(event.key === 'ArrowRight') - Number(event.key === 'ArrowLeft')
    const dy = Number(event.key === 'ArrowDown') - Number(event.key === 'ArrowUp')
    if (!props.resize || pointer || !(dx || dy)) return
    event.preventDefault()
    commit(resizeBy(props.resize.size, props.resize.columns, dx, dy))
  }

  function renderControls() {
    if (!props.resize || !size.value) return
    const { columns, save } = props.resize
    const current = size.value
    const width = Math.min(current.width, columns)
    function step(axis: keyof WidgetSize, delta: number) {
      const next = resizeBy(current, columns, axis === 'width' ? delta : 0, axis === 'height' ? delta : 0)
      return (
        <Button size="icon" variant="outline"
          aria-label={(delta > 0 ? 'Increase ' : 'Decrease ') + axis}
          disabled={current[axis] === next[axis]}
          whenClick={() => commit(next)}>
          {delta > 0 ? <Plus aria-hidden="true" /> : <Minus aria-hidden="true" />}
        </Button>
      )
    }

    return (
      <Popover open={open.value} whenOpenChange={value => { open.value = value }}>
        <PopoverTrigger
          aria-label="Resize widget" aria-describedby={hint}
          class="absolute bottom-0 right-0 grid size-7 cursor-se-resize touch-none select-none place-items-center rounded-br-xl text-muted-foreground hover:text-foreground"
          {...{
            onPointerdown: start, onPointermove: move, onPointerup: finish, onPointercancel: finish,
            onLostpointercapture: finish, onKeydown: keydown,
            onClickCapture: (e: MouseEvent) => {
              if (dragged && e.detail) e.stopPropagation()
              dragged = false
            },
          }}
        >
          <MoveDiagonal2 size={16} aria-hidden="true" />
          <span id={hint} class="sr-only">
            {width} columns, {current.height} pixels high. Drag or use arrow keys to resize.
          </span>
        </PopoverTrigger>
        <PopoverContent align="end" class="grid w-56 gap-2">
          <div class="flex items-center justify-between">
            {step('width', -1)} Width: {width}/{columns} {step('width', 1)}
          </div>
          <div class="flex items-center justify-between">
            {step('height', -1)} Height: {current.height}px {step('height', 1)}
          </div>
          <Button variant="secondary" whenClick={() => save({ width: undefined, height: undefined })}>Reset size</Button>
        </PopoverContent>
      </Popover>
    )
  }
  return { root, style, renderControls }
}
