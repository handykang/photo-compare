import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addFiles, counts, openPair, photosLoaded, startApp } from './support/app.mjs'
import { assertPercentIsReal, editedShown, isEditedShown, isInside, isWhole, measure, openLinkedStrangers, SCREENS, settle, watchFrames } from './support/stage.mjs'

const app = startApp()
const LINKED = [['장면-00.jpg', '장면-21.jpg'], ['장면-01.jpg', '장면-20.jpg']]
const PORTRAIT = { width: 3869, height: 5800 }
const LANDSCAPE = { width: 2900, height: 1934 }
const ALBUM = [
  { name: '1-세로', seed: 3, ...PORTRAIT, change: { brightness: 1.1 } },
  { name: '2-세로', seed: 5, ...PORTRAIT, change: { saturation: 0.7 } },
  { name: '3-가로', seed: 8, ...LANDSCAPE, change: { contrast: 1.1 } },
  { name: '4-작게', seed: 14, width: 1934, height: 2900, change: { outputScale: 0.5, brightness: 1.05 } },
  { name: '5-자름', seed: 11, ...LANDSCAPE, change: { crop: { x: 0.1, y: 0.05, size: 0.8 } } },
]
let album
const drawAlbum = () => (album ??= app.draw(({ createAlbum }, pairs) => createAlbum(pairs), ALBUM))

async function openAlbum(options) {
  const opened = await app.open(options)
  await addFiles(opened.page, await drawAlbum())
  assert.deepEqual(await counts(opened.page), [ALBUM.length, 0, 0])
  await openPair(opened.page, '1-세로-보정.jpg')
  return opened
}

function assertWhole(measured, index, label) {
  const { original, edited } = measured
  const { name } = ALBUM[index]
  assert.equal(original.file, `원본 ${name}.jpg`)
  assert.equal(edited.file, `수정본 ${name}-보정.jpg`)
  assert.ok(isWhole(original), `${label} ${name}: 원본 전체가 보이지 않음 ${JSON.stringify(original)}`)
  assert.ok(isWhole(edited), `${label} ${name}: 수정본 전체가 보이지 않음 ${JSON.stringify(edited)}`)
  const gaps = [original.pane.width - original.image.width, original.pane.height - original.image.height]
  assert.ok(Math.min(...gaps) < 1, `${label} ${name}: 칸을 채우지 않음 ${gaps}`)
  const offCentre = [original.image.x - original.pane.x - gaps[0] / 2, original.image.y - original.pane.y - gaps[1] / 2]
  assert.ok(Math.max(...offCentre.map(Math.abs)) < 1, `${label} ${name}: 가운데가 아님 ${offCentre}`)
  assertSameSpot(measured, index, label)
  assertPercentIsReal(measured, `${label} ${name}`)
}

function assertSameSpot({ original, edited }, index, label) {
  const { x, y, size } = ALBUM[index].change.crop ?? { x: 0, y: 0, size: 1 }
  const expected = [original.image.x - original.pane.x + x * original.image.width, original.image.y - original.pane.y + y * original.image.height, original.image.width * size]
  const actual = [edited.image.x - edited.pane.x, edited.image.y - edited.pane.y, edited.image.width]
  const misses = actual.map((value, i) => Math.abs(value - expected[i]))
  assert.ok(Math.max(...misses) < 2, `${label} ${ALBUM[index].name}: 두 사진의 자리가 ${misses}px 어긋남`)
}

for (const [screen, options] of SCREENS) {
  for (const layout of ['나란히', '분할']) {
    test(`${screen} ${layout}: 화살표 키와 버튼으로 넘긴 쌍마다 사진 전체가 보인다`, async () => {
      const { page, finish } = await openAlbum(options)
      if (layout === '분할') await page.getByRole('button', { name: '분할 보기' }).click()
      assertWhole(await measure(page), 0, '처음')

      for (let i = 1; i < ALBUM.length; i++) {
        await page.keyboard.press('ArrowRight')
        assertWhole(await measure(page), i, '오른쪽 화살표')
      }
      for (let i = ALBUM.length - 2; i >= 0; i--) {
        await page.getByRole('button', { name: '이전 쌍' }).click()
        assertWhole(await measure(page), i, '이전 버튼')
      }
      await page.getByRole('button', { name: '다음 쌍' }).click()
      assertWhole(await measure(page), 1, '다음 버튼')
      await page.keyboard.press('ArrowLeft')
      assertWhole(await measure(page), 0, '왼쪽 화살표')
      await finish()
    })
  }
}

test('확대하고 옮긴 뒤 넘겨도 다음 쌍은 전체가 보인다', async () => {
  const { page, finish } = await openAlbum()
  for (let i = 0; i < ALBUM.length; i++) {
    assertWhole(await measure(page), i, '넘긴 직후')
    await page.keyboard.press('1')
    await page.keyboard.press('Shift+ArrowRight')
    await page.keyboard.press('ArrowRight')
  }
  await finish()
})

test('표시 배율은 넘긴 뒤 확대하거나 100%로 봐도 실제 크기와 같다', async () => {
  const { page, finish } = await openAlbum({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
  for (let i = 0; i < ALBUM.length; i++) {
    await page.getByRole('button', { name: '확대', exact: true }).click()
    assertPercentIsReal(await measure(page), '확대')
    await page.keyboard.press('1')
    const actual = await measure(page)
    assert.equal(actual.percent, 100)
    assert.ok(Math.abs(actual.original.image.width * actual.pixelRatio - actual.original.natural) < 1)
    assertSameSpot(actual, i, '100%')
    await page.keyboard.press('v')
    assertPercentIsReal(await measure(page), '보기 전환')
    await page.keyboard.press('ArrowRight')
  }
  await finish()
})

test('창 크기를 바꾼 뒤 넘기거나 넘긴 뒤 창 크기를 바꿔도 전체가 보인다', async () => {
  const { page, finish } = await openAlbum()
  await page.setViewportSize({ width: 900, height: 1200 })
  assertWhole(await measure(page), 0, '크기 변경')
  await page.keyboard.press('ArrowRight')
  assertWhole(await measure(page), 1, '크기 변경 후 넘김')
  await page.setViewportSize({ width: 1600, height: 700 })
  assertWhole(await measure(page), 1, '넘긴 뒤 크기 변경')
  await page.keyboard.press('v')
  assertWhole(await measure(page), 1, '보기 전환')
  await finish()
})

test('비교 중에 원본과 수정본을 바꿔도 전체가 보이고 배율이 실제와 같다', async () => {
  const { page, finish } = await openAlbum()
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight')
  await page.getByRole('dialog').getByRole('button', { name: '원본↔수정본 바꾸기' }).click()

  const swapped = await measure(page)

  assert.equal(swapped.original.file, '원본 4-작게-보정.jpg')
  assert.ok(isWhole(swapped.original) && isWhole(swapped.edited))
  assertPercentIsReal(swapped, '바꾼 뒤')
  await finish()
})

function assertSteadyFrames(frames, names) {
  assert.ok(frames.every(({ original, edited }) => original.isVisible && edited.isVisible), '사진이 가려진 프레임')
  const looks = new Map()
  const owners = new Map()
  for (const { original, edited } of frames) {
    const [name] = /\d-[가-힣]+/.exec(original.files[0])
    assert.deepEqual([...original.files, ...edited.files], [`원본 ${name}.jpg`, `수정본 ${name}-보정.jpg`])
    for (const photo of [original, edited]) {
      assert.ok(photo.drawn.length <= 1, '그림이 겹친 프레임')
      assert.ok(isInside(photo.image, photo.pane), `${photo.files[0]}: 칸 밖으로 나간 프레임 ${JSON.stringify(photo.image)}`)
      for (const picture of [photo.thumbnail, photo.source, ...photo.drawn].filter(Boolean)) {
        assert.equal(owners.get(picture) ?? photo.files[0], photo.files[0], '이전 사진이 남은 프레임')
        owners.set(picture, photo.files[0])
      }
    }
    const seen = looks.get(name) ?? new Set()
    looks.set(name, seen.add(JSON.stringify([original.image, edited.image])))
  }
  assert.deepEqual([...looks].map(([name, seen]) => [name, seen.size]), names.map((name) => [name, 1]))
}

for (const layout of ['나란히', '분할']) {
  test(`${layout}: 넘기는 동안 어느 프레임에도 이전 사진이나 잘못된 크기가 보이지 않는다`, async () => {
    const { page, finish } = await openAlbum()
    if (layout === '분할') await page.getByRole('button', { name: '분할 보기' }).click()
    await settle(page)
    const stopWatching = await watchFrames(page)
    for (const key of ['ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft']) {
      await page.keyboard.press(key)
      await photosLoaded(page)
      await page.waitForTimeout(80)
    }
    assertSteadyFrames(await stopWatching(), ALBUM.map(({ name }) => name))
    await finish()
  })
}

for (const [ending, reply] of [['비교가 끝나면', 'answer'], ['비교가 실패해도', 'fail']]) {
  test(`직접 이은 쌍의 수정본은 자리가 정해질 때까지 가려지고, ${ending} 칸 안에 보인다`, async () => {
    const { page, finish } = await openLinkedStrangers(app, LINKED)
    const wasShown = await isEditedShown(page)

    await page.evaluate((name) => window.held[0][name](), reply)
    await editedShown(page)

    const { original, edited } = await measure(page)
    assert.equal(wasShown, false)
    assert.ok(isWhole(original) && isWhole(edited))
    await finish()
  })
}

test('넘긴 뒤 늦게 끝난 앞 쌍의 비교는 지금 쌍의 자리를 바꾸지 않는다', async () => {
  const { page, finish } = await openLinkedStrangers(app, LINKED)
  await page.keyboard.press('ArrowRight')
  await page.evaluate(() => window.held[1]?.answer())
  await editedShown(page)
  const placed = await measure(page)

  await page.evaluate(() => window.held[0].answer())
  await page.waitForTimeout(500)

  assert.deepEqual(await measure(page), placed)
  await finish()
})
