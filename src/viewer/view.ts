import type { Matrix, Size } from './alignment.ts'

export interface Point {
  readonly x: number
  readonly y: number
}

export interface View {
  readonly scale: number | 'fit'
  readonly center: Point
}

export interface Frame {
  readonly pane: Size
  readonly photo: Size
  readonly pixelRatio: number
}

const MAX_PIXEL_ZOOM = 8

export function fittedView(photo: Size): View {
  return { scale: 'fit', center: { x: photo.width / 2, y: photo.height / 2 } }
}

export function fitScale({ pane, photo }: Frame): number {
  return Math.min(pane.width / photo.width, pane.height / photo.height)
}

export function scaleOf(view: View, frame: Frame): number {
  return view.scale === 'fit' ? fitScale(frame) : view.scale
}

export function shownView(view: View, frame: Frame): View {
  return scaleOf(view, frame) <= fitScale(frame) ? fittedView(frame.photo) : view
}

export function zoomPercent(view: View, frame: Frame): number {
  return Math.round(scaleOf(view, frame) * frame.pixelRatio * 100)
}

export function zoomAt(view: View, frame: Frame, factor: number, anchor: Point): View {
  return zoomTo(view, frame, scaleOf(view, frame) * factor, anchor)
}

export function zoomTo(view: View, frame: Frame, target: number, anchor: Point): View {
  const smallest = fitScale(frame)
  const largest = Math.max(smallest, MAX_PIXEL_ZOOM / frame.pixelRatio)
  if (target <= smallest * 1.001) return fittedView(frame.photo)
  const from = scaleOf(view, frame)
  const scale = Math.min(largest, target)
  const offsetX = anchor.x - frame.pane.width / 2
  const offsetY = anchor.y - frame.pane.height / 2
  return keepOnPhoto({
    scale,
    center: {
      x: view.center.x + offsetX / from - offsetX / scale,
      y: view.center.y + offsetY / from - offsetY / scale,
    },
  }, frame.photo)
}

export function panBy(view: View, frame: Frame, dx: number, dy: number): View {
  if (view.scale === 'fit') return view
  const scale = scaleOf(view, frame)
  return keepOnPhoto({ scale: view.scale, center: { x: view.center.x - dx / scale, y: view.center.y - dy / scale } }, frame.photo)
}

export function viewMatrix(view: View, frame: Frame): Matrix {
  const scale = scaleOf(view, frame)
  return [scale, 0, 0, scale, frame.pane.width / 2 - view.center.x * scale, frame.pane.height / 2 - view.center.y * scale]
}

function keepOnPhoto(view: View, photo: Size): View {
  return {
    ...view,
    center: { x: Math.max(0, Math.min(photo.width, view.center.x)), y: Math.max(0, Math.min(photo.height, view.center.y)) },
  }
}
