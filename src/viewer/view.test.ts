import { describe, expect, it } from 'vitest'
import { mapPoint } from './alignment.ts'
import { fittedView, panBy, shownView, viewMatrix, zoomAt, zoomPercent, zoomTo, type Frame } from './view.ts'

const frame: Frame = { pane: { width: 600, height: 400 }, area: { x: 0, y: 0, width: 6000, height: 3000 }, pixelRatio: 2 }
const anchor = { x: 150, y: 300 }

describe('보기 계산', () => {
  it('맞춤이면 사진 전체가 가운데에 들어간다', () => {
    const matrix = viewMatrix(fittedView(frame.area), frame)

    expect(mapPoint(matrix, 0, 0)).toEqual([0, 50])
    expect(mapPoint(matrix, 6000, 3000)).toEqual([600, 350])
  })

  it.each([1.3, 4, 30])('%f배 확대해도 포인터 아래의 자리는 그대로다', (factor) => {
    const start = zoomTo(fittedView(frame.area), frame, 0.2, { x: 300, y: 200 })
    const [px, py] = [start.center.x + (anchor.x - 300) / 0.2, start.center.y + (anchor.y - 200) / 0.2]

    const [x, y] = mapPoint(viewMatrix(zoomAt(start, frame, factor, anchor), frame), px, py)

    expect(x).toBeCloseTo(anchor.x)
    expect(y).toBeCloseTo(anchor.y)
  })

  it('100%는 사진 한 픽셀을 화면 한 픽셀에 그린다', () => {
    const actual = zoomTo(fittedView(frame.area), frame, 1 / frame.pixelRatio, anchor)

    expect(actual.scale).toBe(0.5)
    expect(zoomPercent(actual, frame)).toBe(100)
  })

  it('800%보다 커지지 않고 맞춤보다 작아지지 않는다', () => {
    expect(zoomPercent(zoomAt(fittedView(frame.area), frame, 1e6, anchor), frame)).toBe(800)
    expect(zoomAt(fittedView(frame.area), frame, 0.01, anchor)).toEqual(fittedView(frame.area))
  })

  it('보기 칸의 크기가 바뀌어도 가운데 자리와 배율이 같다', () => {
    const view = panBy(zoomTo(fittedView(frame.area), frame, 0.5, anchor), frame, -80, 30)
    const wider = { ...frame, pane: { width: 1200, height: 400 } }

    expect(mapPoint(viewMatrix(view, wider), view.center.x, view.center.y)).toEqual([600, 200])
    expect(zoomPercent(view, wider)).toBe(zoomPercent(view, frame))
  })

  it('칸이 커져 배율이 맞춤보다 작아지면 맞춤으로 보이고, 칸이 돌아오면 보던 배율로 돌아온다', () => {
    const view = zoomTo(fittedView(frame.area), frame, 0.15, { x: 200, y: 100 })
    const larger = { ...frame, pane: { width: 1800, height: 1200 } }

    expect(shownView(view, larger)).toEqual(fittedView(frame.area))
    expect(shownView(view, frame)).toEqual(view)
  })

  it('아무리 멀리 끌어도 사진이 화면 가운데를 벗어나지 않는다', () => {
    const zoomed = zoomTo(fittedView(frame.area), frame, 0.5, anchor)

    expect(panBy(zoomed, frame, 1e6, -1e6).center).toEqual({ x: 0, y: 3000 })
  })

  it('영역이 원본 밖에서 시작해도 맞춤과 이동 범위가 그 영역을 따른다', () => {
    const shifted = { ...frame, area: { x: -200, y: 100, width: 6000, height: 3000 } }

    expect(mapPoint(viewMatrix(fittedView(shifted.area), shifted), -200, 100)).toEqual([0, 50])
    expect(panBy(zoomTo(fittedView(shifted.area), shifted, 0.5, anchor), shifted, 1e6, -1e6).center).toEqual({ x: -200, y: 3100 })
  })
})
