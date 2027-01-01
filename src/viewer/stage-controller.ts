import type { Size } from '../geometry.ts'
import { areaOfBoth, multiply, wholeOf, type Box, type Matrix } from './alignment.ts'
import type { ScreenPicture } from './screen-pictures.ts'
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

export interface FullPhotos {
  readonly original: boolean
  readonly edited: boolean
}

export const NONE_FULL: FullPhotos = { original: false, edited: false }

const BAR_REACH = 22
const BAR_STEP = 0.02
const BAR_BIG_STEP = 0.1
const PINCH_STEAL_DISTANCE = 6
const WHEEL_SPEED = 0.0016
const PINCH_WHEEL_SPEED = 0.01
const WHEEL_LINE = 16
const GLIDE_MILLISECONDS = 220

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

interface Glide {
  readonly from: Box
  readonly to: Box
  readonly startedAt: number
}

export class StageController {
  readonly #elements: StageElements
  readonly #onZoom: (percent: number) => void
  readonly #onFullPhotos: (needed: FullPhotos) => void
  readonly #listeners = new AbortController()
  readonly #resizes: ResizeObserver
  readonly #fingers = new Map<number, Point>()
  #original: Size = { width: 1, height: 1 }
  #edited: Size = { width: 1, height: 1 }
  #editedPlacement: Matrix | null = null
  #area: Box = wholeOf(this.#original)
  #glide: Glide | null = null
  #glideRequest = 0
  #isPairOnScreen = false
  #view: View = fittedView(this.#area)
  #layout: StageLayout = 'side'
  #split = 0.5
  #grip: BarGrip | null = null
  #frameRequest = 0
  #size: Size = { width: 1, height: 1 }
  #fullPhotos: FullPhotos = NONE_FULL
  #originalPicture: ScreenPicture | null = null
  #editedPicture: ScreenPicture | null = null

  constructor(elements: StageElements, onZoom: (percent: number) => void, onFullPhotos: (needed: FullPhotos) => void) {
    this.#elements = elements
    this.#onFullPhotos = onFullPhotos
    this.#onZoom = onZoom
    this.#listen()
    this.#resizes = new ResizeObserver(() => this.#measure())
    this.#resizes.observe(elements.stage)
    this.#measure()
  }

  showPair(original: Size, edited: Size) {
    this.#original = original
    this.#edited = edited
    this.#editedPlacement = null
    this.#area = wholeOf(original)
    this.#view = fittedView(this.#area)
    this.#glide = null
    this.#isPairOnScreen = false
    cancelAnimationFrame(this.#glideRequest)
    this.#glideRequest = requestAnimationFrame(() => {
      this.#isPairOnScreen = true
    })
    this.#draw()
  }

  placeEdited(editedPlacement: Matrix) {
    this.#editedPlacement = editedPlacement
    const area = areaOfBoth(this.#original, this.#edited, editedPlacement)
    const isMoving = this.#view.scale === 'fit' && !isSameBox(this.#area, area)
    if (isMoving && this.#isPairOnScreen && !prefersStillness()) this.#glideTo(area)
    else this.#area = area
    this.#draw()
  }

  showPictures(original: ScreenPicture | null, edited: ScreenPicture | null) {
    this.#originalPicture = original
    this.#editedPicture = edited
    hang(this.#elements.originalImage, original)
    hang(this.#elements.editedImage, edited)
    this.#draw()
  }

  get size(): Size {
    return this.#size
  }

  setLayout(layout: StageLayout) {
    this.#layout = layout
    this.#draw()
  }

  zoomBy(factor: number) {
    this.#show(zoomAt(this.#shownView(), this.#frame(), factor, this.#paneCenter()))
  }

  fit() {
    this.#show(fittedView(this.#area))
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
    cancelAnimationFrame(this.#glideRequest)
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

  #glideTo(to: Box) {
    this.#glide = { from: this.#area, to, startedAt: performance.now() }
    this.#glideRequest = requestAnimationFrame((now) => this.#advanceGlide(now))
  }

  #advanceGlide(now: number) {
    const { from, to, startedAt } = this.#glide!
    const share = Math.max(0, Math.min(1, (now - startedAt) / GLIDE_MILLISECONDS))
    this.#area = share === 1 ? to : boxBetween(from, to, 1 - (1 - share) ** 3)
    if (share === 1) this.#glide = null
    else this.#glideRequest = requestAnimationFrame((next) => this.#advanceGlide(next))
    this.#draw()
  }

  #askFullPhotos(needed: FullPhotos) {
    if (needed.original === this.#fullPhotos.original && needed.edited === this.#fullPhotos.edited) return
    this.#fullPhotos = needed
    this.#onFullPhotos(needed)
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
    return { pane: this.#paneSize(), area: this.#area, pixelRatio: window.devicePixelRatio }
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
    editedImage.style.visibility = this.#editedPlacement && !this.#glide ? 'visible' : 'hidden'
    if (this.#editedPlacement) editedImage.style.transform = toCss(multiply(placement, this.#editedPlacement))
    this.#askFullPhotos({
      original: needsFullPhoto(placement, this.#originalPicture),
      edited: this.#editedPlacement !== null && needsFullPhoto(multiply(placement, this.#editedPlacement), this.#editedPicture),
    })
    const reachableX = Math.max(BAR_REACH, Math.min(width - BAR_REACH, barX))
    bar.style.translate = `${reachableX}px 0`
    bar.style.setProperty('--line-shift', `${barX - reachableX}px`)
    bar.setAttribute('aria-valuenow', String(Math.round(this.#split * 100)))
    this.#onZoom(zoomPercent(this.#shownView(), frame))
  }
}

function hang(plane: HTMLElement, picture: ScreenPicture | null) {
  const hung = plane.querySelector('canvas')
  if (hung === (picture?.canvas ?? null)) return
  hung?.remove()
  if (picture) plane.prepend(picture.canvas)
}

function needsFullPhoto([a, b]: Matrix, picture: ScreenPicture | null): boolean {
  if (!picture) return false
  return picture.scale < 1 && Math.hypot(a, b) * window.devicePixelRatio > picture.scale
}

function isSameBox(a: Box, b: Box): boolean {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
}

function boxBetween(from: Box, to: Box, share: number): Box {
  const between = (a: number, b: number) => a + (b - a) * share
  return { x: between(from.x, to.x), y: between(from.y, to.y), width: between(from.width, to.width), height: between(from.height, to.height) }
}

function prefersStillness(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function toCss(matrix: Matrix): string {
  return `matrix(${matrix.map((value) => Number(value.toFixed(8))).join(',')})`
}
