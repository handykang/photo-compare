import type { Size } from '../geometry.ts'
import type { Box, Matrix } from './alignment.ts'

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
  readonly area: Box
  readonly pixelRatio: number
}

const MAX_PIXEL_ZOOM = 8

export function fittedView({ x, y, width, height }: Box): View {
  return { scale: 'fit', center: { x: x + width / 2, y: y + height / 2 } }
}

export function fitScale({ pane, area }: Frame): number {
  return Math.min(pane.width / area.width, pane.height / area.height)
}

export function scaleOf(view: View, frame: Frame): number {
  return view.scale === 'fit' ? fitScale(frame) : view.scale
}

export function shownView(view: View, frame: Frame): View {
  return scaleOf(view, frame) <= fitScale(frame) ? fittedView(frame.area) : view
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
  if (target <= smallest * 1.001) return fittedView(frame.area)
  const from = scaleOf(view, frame)
  const scale = Math.min(largest, target)
  const offsetX = anchor.x - frame.pane.width / 2
  const offsetY = anchor.y - frame.pane.height / 2
  return keepWithin({
    scale,
    center: {
      x: view.center.x + offsetX / from - offsetX / scale,
      y: view.center.y + offsetY / from - offsetY / scale,
    },
  }, frame.area)
}

export function panBy(view: View, frame: Frame, dx: number, dy: number): View {
  if (view.scale === 'fit') return view
  const scale = scaleOf(view, frame)
  return keepWithin({ scale: view.scale, center: { x: view.center.x - dx / scale, y: view.center.y - dy / scale } }, frame.area)
}

export function viewMatrix(view: View, frame: Frame): Matrix {
  const scale = scaleOf(view, frame)
  return [scale, 0, 0, scale, frame.pane.width / 2 - view.center.x * scale, frame.pane.height / 2 - view.center.y * scale]
}

function keepWithin(view: View, { x, y, width, height }: Box): View {
  return {
    ...view,
    center: { x: Math.max(x, Math.min(x + width, view.center.x)), y: Math.max(y, Math.min(y + height, view.center.y)) },
  }
}
