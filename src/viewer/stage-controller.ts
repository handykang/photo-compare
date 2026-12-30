import { multiply, type Matrix, type Size } from './alignment.ts'
import { fittedView, panBy, shownView, viewMatrix, zoomAt, zoomPercent, zoomTo, type Frame, type Point, type View } from './view.ts'

export type StageLayout = 'side' | 'split'

export interface StageElements {
  readonly stage: HTMLElement
  readonly originalPane: HTMLElement
  readonly editedPane: HTMLElement
  readonly originalImage: HTMLElement
  readonly editedImage: HTMLElement
  readonly bar: HTMLElement
}

const BAR_REACH = 22
const BAR_STEP = 0.02
const BAR_BIG_STEP = 0.1
const PINCH_STEAL_DISTANCE = 6
const WHEEL_SPEED = 0.0016
const PINCH_WHEEL_SPEED = 0.01
const WHEEL_LINE = 16

interface ClientPoint {
  readonly clientX: number
  readonly clientY: number
}

interface BarGrip {
  readonly pointerId: number
  readonly grabOffset: number
  readonly startX: number
  readonly startY: number
  readonly startSplit: number
}

export class StageController {
  readonly #elements: StageElements
  readonly #onZoom: (percent: number) => void
  readonly #listeners = new AbortController()
  readonly #resizes: ResizeObserver
  readonly #fingers = new Map<number, Point>()
  #photo: Size = { width: 1, height: 1 }
  #editedPlacement: Matrix | null = null
  #view: View = fittedView(this.#photo)
  #layout: StageLayout = 'side'
  #split = 0.5
  #grip: BarGrip | null = null
  #frameRequest = 0
  #size: Size = { width: 1, height: 1 }

  constructor(elements: StageElements, onZoom: (percent: number) => void) {
    this.#elements = elements
    this.#onZoom = onZoom
    this.#listen()
    this.#resizes = new ResizeObserver(() => this.#measure())
    this.#resizes.observe(elements.stage)
    this.#measure()
  }

  showPair(photo: Size) {
    this.#photo = photo
    this.#editedPlacement = null
    this.#view = fittedView(photo)
    this.#draw()
  }

  placeEdited(editedPlacement: Matrix) {
    this.#editedPlacement = editedPlacement
    this.#draw()
  }

  setLayout(layout: StageLayout) {
    this.#layout = layout
    this.#draw()
  }

  zoomBy(factor: number) {
    this.#show(zoomAt(this.#shownView(), this.#frame(), factor, this.#paneCenter()))
  }

  fit() {
    this.#show(fittedView(this.#photo))
  }

  showActualPixels() {
    this.#show(zoomTo(this.#shownView(), this.#frame(), 1 / window.devicePixelRatio, this.#paneCenter()))
  }

  pan(dx: number, dy: number) {
    this.#show(panBy(this.#shownView(), this.#frame(), dx, dy))
  }

  dispose() {
    this.#listeners.abort()
    this.#resizes.disconnect()
    cancelAnimationFrame(this.#frameRequest)
  }

  #listen() {
    const { stage, bar } = this.#elements
    const { signal } = this.#listeners
    stage.addEventListener('pointerdown', (event) => this.#touchPhoto(event), { signal })
    stage.addEventListener('pointermove', (event) => this.#movePhoto(event), { signal })
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      stage.addEventListener(type, (event) => this.#liftFinger(event), { signal })
      bar.addEventListener(type, ({ pointerId }) => this.#releaseBar(pointerId), { signal })
    }
    stage.addEventListener('wheel', (event) => this.#wheel(event), { signal, passive: false })
    stage.addEventListener('dblclick', (event) => this.#toggleActualPixels(event), { signal })
    bar.addEventListener('pointerdown', (event) => this.#grabBar(event), { signal })
    bar.addEventListener('pointermove', (event) => this.#dragBar(event), { signal })
    bar.addEventListener('keydown', (event) => this.#nudgeBar(event), { signal })
    bar.addEventListener('dblclick', (event) => event.stopPropagation(), { signal })
    this.#listenToTrackpadGestures(stage, signal)
  }

  #listenToTrackpadGestures(stage: HTMLElement, signal: AbortSignal) {
    let previous = 1
    stage.addEventListener('gesturestart', (event) => {
      event.preventDefault()
      previous = 1
    }, { signal, passive: false })
    stage.addEventListener('gesturechange', (event) => {
      event.preventDefault()
      const { scale, clientX, clientY } = event as Event & { scale: number; clientX: number; clientY: number }
      if (this.#fingers.size === 0) this.#show(zoomAt(this.#shownView(), this.#frame(), scale / previous, this.#withinPane({ clientX, clientY })))
      previous = scale
    }, { signal, passive: false })
  }

  #touchPhoto(event: PointerEvent) {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    if (this.#grip) this.#handGripToPinch()
    this.#fingers.set(event.pointerId, { x: event.clientX, y: event.clientY })
    this.#elements.stage.setPointerCapture(event.pointerId)
  }

  #handGripToPinch() {
    const grip = this.#grip!
    const currentX = this.#barX() + this.#elements.stage.getBoundingClientRect().left + grip.grabOffset
    if (Math.abs(currentX - grip.startX) > PINCH_STEAL_DISTANCE) return
    this.#grip = null
    this.#split = grip.startSplit
    this.#fingers.set(grip.pointerId, { x: grip.startX, y: grip.startY })
    this.#elements.stage.setPointerCapture(grip.pointerId)
  }

  #liftFinger({ type, target, pointerId }: PointerEvent) {
    const isBarLosingCapture = type === 'lostpointercapture' && target !== this.#elements.stage
    if (!isBarLosingCapture) this.#fingers.delete(pointerId)
  }

  #movePhoto(event: PointerEvent) {
    const before = this.#fingers.get(event.pointerId)
    if (!before) return
    const now = { x: event.clientX, y: event.clientY }
    const other = [...this.#fingers].find(([id]) => id !== event.pointerId)?.[1]
    this.#fingers.set(event.pointerId, now)
    if (!other) {
      this.#show(panBy(this.#shownView(), this.#frame(), now.x - before.x, now.y - before.y))
      return
    }
    const spread = Math.hypot(now.x - other.x, now.y - other.y) / Math.max(1, Math.hypot(before.x - other.x, before.y - other.y))
    const middleBefore = { clientX: (before.x + other.x) / 2, clientY: (before.y + other.y) / 2 }
    const zoomed = zoomAt(this.#shownView(), this.#frame(), spread, this.#withinPane(middleBefore, { clientX: other.x, clientY: other.y }))
    this.#show(panBy(zoomed, this.#frame(), (now.x - before.x) / 2, (now.y - before.y) / 2))
  }

  #wheel(event: WheelEvent) {
    event.preventDefault()
    const distance = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? event.deltaY * WHEEL_LINE : event.deltaY
    const speed = event.ctrlKey ? PINCH_WHEEL_SPEED : WHEEL_SPEED
    this.#show(zoomAt(this.#shownView(), this.#frame(), Math.exp(-distance * speed), this.#withinPane(event)))
  }

  #toggleActualPixels(event: MouseEvent) {
    if (this.#shownView().scale === 'fit') this.#show(zoomTo(this.#shownView(), this.#frame(), 1 / window.devicePixelRatio, this.#withinPane(event)))
    else this.fit()
  }

  #grabBar(event: PointerEvent) {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    if (this.#fingers.size > 0) return
    event.stopPropagation()
    if (this.#grip) return
    const left = this.#elements.stage.getBoundingClientRect().left
    this.#grip = {
      pointerId: event.pointerId,
      grabOffset: event.clientX - left - this.#barX(),
      startX: event.clientX,
      startY: event.clientY,
      startSplit: this.#split,
    }
    this.#elements.bar.setPointerCapture(event.pointerId)
  }

  #dragBar(event: PointerEvent) {
    if (this.#grip?.pointerId !== event.pointerId) return
    event.stopPropagation()
    const left = this.#elements.stage.getBoundingClientRect().left
    this.#moveSplit((event.clientX - left - this.#grip.grabOffset) / this.#size.width)
  }

  #releaseBar(pointerId: number) {
    if (this.#grip?.pointerId === pointerId) this.#grip = null
  }

  #nudgeBar(event: KeyboardEvent) {
    const step = event.shiftKey ? BAR_BIG_STEP : BAR_STEP
    const targets: Record<string, number> = { ArrowLeft: this.#split - step, ArrowRight: this.#split + step, Home: 0, End: 1 }
    const target = targets[event.key]
    if (target === undefined) return
    event.preventDefault()
    event.stopPropagation()
    this.#moveSplit(target)
  }

  #moveSplit(split: number) {
    this.#split = Math.max(0, Math.min(1, split))
    this.#requestDraw()
  }

  #barX() {
    return this.#split * this.#size.width
  }

  #show(view: View) {
    this.#view = view
    this.#requestDraw()
  }

  #requestDraw() {
    if (this.#frameRequest) return
    this.#frameRequest = requestAnimationFrame(() => {
      this.#frameRequest = 0
      this.#draw()
    })
  }

  #measure() {
    const { clientWidth, clientHeight } = this.#elements.stage
    this.#size = { width: Math.max(1, clientWidth), height: Math.max(1, clientHeight) }
    this.#draw()
  }

  #isStacked() {
    return this.#layout === 'side' && this.#size.width < this.#size.height
  }

  #paneSize(): Size {
    const { width, height } = this.#size
    if (this.#layout === 'split') return { width, height }
    return this.#isStacked() ? { width, height: height / 2 } : { width: width / 2, height }
  }

  #frame(): Frame {
    return { pane: this.#paneSize(), photo: this.#photo, pixelRatio: window.devicePixelRatio }
  }

  #shownView(): View {
    return shownView(this.#view, this.#frame())
  }

  #paneCenter(): Point {
    const { width, height } = this.#paneSize()
    return { x: width / 2, y: height / 2 }
  }

  #withinPane(at: ClientPoint, paneHolder: ClientPoint = at): Point {
    const { left, top } = this.#elements.stage.getBoundingClientRect()
    const { width, height } = this.#paneSize()
    return {
      x: at.clientX - left - Math.floor((paneHolder.clientX - left) / width) * width,
      y: at.clientY - top - Math.floor((paneHolder.clientY - top) / height) * height,
    }
  }

  #draw() {
    const { originalPane, editedPane, originalImage, editedImage, bar } = this.#elements
    const frame = this.#frame()
    const { width, height } = frame.pane
    const isSplit = this.#layout === 'split'
    const placement = viewMatrix(this.#shownView(), frame)
    for (const pane of [originalPane, editedPane]) Object.assign(pane.style, { width: `${width}px`, height: `${height}px` })
    editedPane.style.translate = isSplit ? '0 0' : this.#isStacked() ? `0 ${height}px` : `${width}px 0`
    const barX = this.#barX()
    originalPane.style.clipPath = isSplit ? `inset(0 ${width - barX}px 0 0)` : 'none'
    editedPane.style.clipPath = isSplit ? `inset(0 0 0 ${barX}px)` : 'none'
    originalImage.style.transform = toCss(placement)
    editedImage.style.visibility = this.#editedPlacement ? 'visible' : 'hidden'
    if (this.#editedPlacement) editedImage.style.transform = toCss(multiply(placement, this.#editedPlacement))
    const reachableX = Math.max(BAR_REACH, Math.min(width - BAR_REACH, barX))
    bar.style.translate = `${reachableX}px 0`
    bar.style.setProperty('--line-shift', `${barX - reachableX}px`)
    bar.setAttribute('aria-valuenow', String(Math.round(this.#split * 100)))
    this.#onZoom(zoomPercent(this.#shownView(), frame))
  }
}

function toCss(matrix: Matrix): string {
  return `matrix(${matrix.map((value) => Number(value.toFixed(8))).join(',')})`
}
