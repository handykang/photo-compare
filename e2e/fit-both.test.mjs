import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addFiles, counts, openPair, place, planeMatrix, startApp } from './support/app.mjs'
import { assertPercentIsReal, editedShown, measure, openLinkedStrangers, SCREENS, settle, watchFrames } from './support/stage.mjs'

const app = startApp()
const PORTRAIT = { width: 3869, height: 5800 }
const LANDSCAPE = { width: 2900, height: 1934 }
const ALBUM = [
  { name: '1-밀림', seed: 3, ...PORTRAIT, change: { brightness: 1.1, crop: { x: -0.01, y: 0.02, size: 0.995 } } },
  { name: '2-기움', seed: 5, ...LANDSCAPE, change: { rotation: 0.1 } },
  { name: '3-넓힘', seed: 8, ...LANDSCAPE, change: { crop: { x: -0.1, y: -0.06, size: 1.2 } } },
  { name: '4-많이자름', seed: 11, ...LANDSCAPE, change: { crop: { x: 0.25, y: 0.15, size: 0.55 } } },
  { name: '5-작고기움', seed: 14, ...PORTRAIT, change: { outputScale: 0.5, rotation: -0.07, crop: { x: 0.12, y: 0.1, size: 0.95 } } },
]
const LINKED = [['장면-00.jpg', '장면-02.jpg']]
const SHIFTED = { a: 1, b: 0, tx: 60, ty: 0 }
const FAR_AWAY = { a: 1, b: 0, tx: 330, ty: 200 }

let album
const drawAlbum = () => (album ??= app.draw(({ createAlbum }, pairs) => createAlbum(pairs), ALBUM))

async function openAlbum(options) {
  const opened = await app.open(options)
  await addFiles(opened.page, await drawAlbum())
  assert.equal((await counts(opened.page))[0], ALBUM.length)
  await openPair(opened.page, '1-밀림-보정.jpg')
  return opened
}

const edges = ({ image, pane }) => ({
  left: image.x - pane.x,
  top: image.y - pane.y,
  right: pane.x + pane.width - image.x - image.width,
  bottom: pane.y + pane.height - image.y - image.height,
})

function assertBothFitted(measured, label) {
  const [original, edited] = [edges(measured.original), edges(measured.edited)]
  const gaps = Object.fromEntries(Object.keys(original).map((side) => [side, Math.min(original[side], edited[side])]))
  const seen = `${label}: ${JSON.stringify({ original, edited })}`
  assert.ok(measured.original.isVisible && measured.edited.isVisible, `가려짐 ${seen}`)
  assert.ok(Math.min(...Object.values(gaps)) > -1, `칸 밖으로 나감 ${seen}`)
  assert.ok(Math.min(gaps.left + gaps.right, gaps.top + gaps.bottom) < 1, `칸을 채우지 않음 ${seen}`)
  assert.ok(Math.abs(gaps.left - gaps.right) < 1 && Math.abs(gaps.top - gaps.bottom) < 1, `가운데가 아님 ${seen}`)
  assertPercentIsReal(measured, label)
}

async function assertAligned(page, { width, height, change }, label) {
  const { rotation = 0, outputScale = 1, crop = { x: 0, y: 0, size: 1 } } = change
  const [original, edited] = [await planeMatrix(page, 'original'), await planeMatrix(page, 'edited')]
  const misses = [[0.35, 0.35], [0.7, 0.35], [0.5, 0.5], [0.35, 0.65], [0.7, 0.65]].map(([u, v]) => {
    const [dx, dy] = [(u - 0.5) * width, (v - 0.5) * height]
    const inEdited = [
      (Math.cos(rotation) * dx - Math.sin(rotation) * dy + (0.5 - crop.x) * width) * outputScale,
      (Math.sin(rotation) * dx + Math.cos(rotation) * dy + (0.5 - crop.y) * height) * outputScale,
    ]
    const [ox, oy] = place(original, u * width, v * height)
    const [ex, ey] = place(edited, ...inEdited)
    return Math.hypot(ox - ex, oy - ey)
  })
  assert.ok(Math.max(...misses) < 2, `${label}: 같은 자리가 ${misses.map((miss) => miss.toFixed(2))}px 어긋남`)
}

for (const [screen, options] of SCREENS) {
  for (const layout of ['나란히', '분할']) {
    test(`${screen} ${layout}: 맞춤이면 정렬해 놓은 두 사진이 네 변까지 모두 보인다`, async () => {
      const { page, finish } = await openAlbum(options)
      if (layout === '분할') await page.getByRole('button', { name: '분할 보기' }).click()
      for (const pair of ALBUM) {
        const label = pair.name
        assertBothFitted(await measure(page), label)
        await assertAligned(page, pair, label)
        await page.keyboard.press('ArrowRight')
      }
      await finish()
    })
  }
}

test('창 크기를 바꿔도 두 사진이 모두 보인다', async () => {
  const { page, finish } = await openAlbum()
  for (const { name } of ALBUM) {
    for (const size of [{ width: 900, height: 1200 }, { width: 1600, height: 700 }]) {
      await page.setViewportSize(size)
      assertBothFitted(await measure(page), `${name} ${size.width}`)
    }
    await page.keyboard.press('ArrowRight')
  }
  await finish()
})

test('원본과 수정본을 바꿔도 두 사진이 모두 보인다', async () => {
  const { page, finish } = await openAlbum()
  for (const { name } of ALBUM) {
    await page.getByRole('dialog').getByRole('button', { name: '원본↔수정본 바꾸기' }).click()
    const swapped = await measure(page)
    assert.equal(swapped.original.file, `원본 ${name}-보정.jpg`)
    assertBothFitted(swapped, name)
    await page.keyboard.press('ArrowRight')
  }
  await finish()
})

test('확대하면 두 사진의 네 변을 모두 화면 가운데까지 옮길 수 있다', async () => {
  const { page, finish } = await openAlbum()
  for (const { name } of ALBUM) {
    for (const [keys, sides] of [[['Shift+ArrowLeft', 'ArrowUp'], ['left', 'top']], [['Shift+ArrowRight', 'ArrowDown'], ['right', 'bottom']]]) {
      await page.keyboard.press('1')
      for (const key of keys) for (let i = 0; i < 80; i++) await page.keyboard.press(key)
      const measured = await measure(page)
      assert.equal(measured.percent, 100)
      const { width, height } = measured.original.pane
      const reached = sides.map((side) => Math.min(edges(measured.original)[side], edges(measured.edited)[side]))
      assert.ok(Math.abs(reached[0] - width / 2) < 1 && Math.abs(reached[1] - height / 2) < 1, `${name} ${sides}: ${reached}, 칸 ${width}x${height}`)
    }
    await page.keyboard.press('ArrowRight')
  }
  await finish()
})

test('축소는 두 사진이 모두 보이는 맞춤 배율에서 멈춘다', async () => {
  const { page, finish } = await openAlbum()
  for (const { name } of ALBUM) {
    const fitted = await measure(page)
    await page.keyboard.press('1')
    await page.keyboard.press('Shift+ArrowRight')
    for (let i = 0; i < 12; i++) await page.getByRole('button', { name: '축소', exact: true }).click()
    const smallest = await measure(page)
    assertBothFitted(smallest, name)
    assert.deepEqual(smallest, fitted)
    await page.keyboard.press('ArrowRight')
  }
  await finish()
})

const answerWith = (page, transform) => page.evaluate((given) => window.held[0].answerWith(given), transform)

test('정렬이 늦게 정해지면 새 맞춤 자리까지 부드럽게 옮겨 간다', async () => {
  const { page, finish } = await openLinkedStrangers(app, LINKED, { reducedMotion: 'no-preference' })
  await settle(page)
  const stopWatching = await watchFrames(page)
  await answerWith(page, SHIFTED)
  await editedShown(page)
  const fitted = await measure(page)
  const frames = await stopWatching()

  assertBothFitted(fitted, '늦은 정렬')
  const widths = frames.map(({ original }) => original.image.width)
  assert.ok(widths.every((width, i) => i === 0 || width <= widths[i - 1] + 0.01), '배율이 오르내림')
  assert.ok(new Set(widths.map((width) => width.toFixed(1))).size > 3, `중간 단계 없이 튐 ${widths}`)
  assert.ok(frames.filter(({ edited }) => edited.isVisible).every(({ edited }) => Math.min(...Object.values(edges(edited))) > -1), '수정본이 잘린 프레임')
  await finish()
})

test('움직임 줄이기를 켜면 늦게 정해진 맞춤으로 바로 바뀐다', async () => {
  const { page, finish } = await openLinkedStrangers(app, LINKED)
  await settle(page)
  const stopWatching = await watchFrames(page)
  await answerWith(page, SHIFTED)
  await editedShown(page)
  const fitted = await measure(page)

  assertBothFitted(fitted, '늦은 정렬')
  assert.equal(new Set((await stopWatching()).map(({ original }) => original.image.width)).size, 2)
  await finish()
})

test('정렬을 기다리는 동안 확대했으면 배율과 자리가 그대로다', async () => {
  const { page, finish } = await openLinkedStrangers(app, LINKED, { reducedMotion: 'no-preference' })
  for (const key of ['1', 'Equal', 'Equal', 'Shift+ArrowRight']) await page.keyboard.press(key)
  await settle(page)
  const before = await measure(page)
  const stopWatching = await watchFrames(page)

  await answerWith(page, SHIFTED)
  await editedShown(page)
  const after = await measure(page)

  assert.deepEqual([after.original, after.percent], [before.original, before.percent])
  assert.equal(new Set((await stopWatching()).map(({ original }) => JSON.stringify(original.image))).size, 1)
  await finish()
})

test('정렬을 기다리는 동안 확대했다가 맞춤을 누르면 두 사진이 모두 보인다', async () => {
  const { page, finish } = await openLinkedStrangers(app, LINKED)
  await page.keyboard.press('Equal')
  await answerWith(page, SHIFTED)
  await editedShown(page)

  await page.keyboard.press('0')

  assertBothFitted(await measure(page), '확대했다가 맞춤')
  await finish()
})

test('기다리는 동안 확대한 배율은 창이 커져 맞춤으로 보이다가도 창이 돌아오면 돌아온다', async () => {
  const { page, finish } = await openLinkedStrangers(app, LINKED)
  await page.keyboard.press('Equal')
  const { percent } = await measure(page)
  await page.setViewportSize({ width: 2560, height: 1324 })
  await settle(page)
  await answerWith(page, SHIFTED)
  await editedShown(page)

  await page.setViewportSize({ width: 1440, height: 900 })

  assert.equal((await measure(page)).percent, percent)
  await finish()
})

const clickMidGlide = (page, label) => page.evaluate(async ([transform, name]) => {
  const width = () => document.querySelector('[data-testid=original-pane] img').getBoundingClientRect().width
  const start = width()
  window.held[0].answerWith(transform)
  while (width() === start) await new Promise((resolve) => requestAnimationFrame(resolve))
  const wasGliding = document.querySelector('[data-testid=edited-pane] .photo-plane').style.visibility === 'hidden'
  document.querySelector(`[role=dialog] [aria-label="${name}"]`).click()
  return wasGliding
}, [SHIFTED, label])

test('옮겨 가는 도중에 원본과 수정본을 바꿔도 두 사진이 모두 보인다', async () => {
  const { page, finish } = await openLinkedStrangers(app, LINKED, { reducedMotion: 'no-preference' })

  const wasGliding = await clickMidGlide(page, '원본↔수정본 바꾸기')
  await editedShown(page)

  assert.ok(wasGliding)
  assertBothFitted(await measure(page), '도중에 바꾸기')
  await finish()
})

test('옮겨 가는 도중에 확대하면 확대한 배율이 그대로 남는다', async () => {
  const { page, finish } = await openLinkedStrangers(app, LINKED, { reducedMotion: 'no-preference' })

  const wasGliding = await clickMidGlide(page, '확대')
  await settle(page)
  const zoomed = await measure(page)
  await editedShown(page)

  assert.ok(wasGliding)
  assert.deepEqual((await measure(page)).original, zoomed.original)
  await finish()
})

test('정렬이 크게 어긋나면 정렬을 버리고 두 사진을 가운데에 크게 보여 준다', async () => {
  const { page, finish } = await openLinkedStrangers(app, LINKED)
  const before = await measure(page)

  await answerWith(page, FAR_AWAY)
  await editedShown(page)
  const after = await measure(page)

  assertBothFitted(after, '어긋난 정렬')
  assert.deepEqual(after.original, before.original)
  await finish()
})
