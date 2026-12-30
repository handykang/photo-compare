import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addFiles, openDemo, openPair, PHONE, place, planeMatrix, startApp } from './support/app.mjs'

const app = startApp()
const CROP = { x: 0.1, y: 0.06, size: 0.8 }
const ORIGINAL = { width: 1500, height: 1000 }

const zoom = async (page) => Number.parseInt(await page.getByTestId('zoom').innerText())
const bar = (page) => page.getByRole('slider', { name: '원본과 수정본 경계' })
const barX = (page) => bar(page).evaluate((element) => element.getBoundingClientRect().x + 22 + Number.parseFloat(element.style.getPropertyValue('--line-shift')))
const settle = (page) => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))

async function worstMisalignment(page, outputScale = 1) {
  const [original, edited] = [await planeMatrix(page, 'original'), await planeMatrix(page, 'edited')]
  const points = [[0.15, 0.1], [0.85, 0.1], [0.5, 0.45], [0.15, 0.8], [0.85, 0.8]]
  const misses = points.map(([u, v]) => {
    const [x, y] = [u * ORIGINAL.width, v * ORIGINAL.height]
    const [ox, oy] = place(original, x, y)
    const [ex, ey] = place(edited, (x - CROP.x * ORIGINAL.width) * outputScale, (y - CROP.y * ORIGINAL.height) * outputScale)
    return Math.hypot(ox - ex, oy - ey)
  })
  return Math.max(...misses)
}

async function openCroppedPair(options, outputScale = 1) {
  const opened = await app.open(options)
  const files = await app.draw(({ createPair }, change) => createPair(change), { crop: CROP, outputScale, brightness: 1.1 })
  await addFiles(opened.page, files)
  await openPair(opened.page, '장면-보정.jpg')
  return opened
}

async function touchscreen(page, context) {
  const session = await context.newCDPSession(page)
  const send = (type, points) => session.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y, id], index) => ({ x, y, id: id ?? index })) })
  return {
    async drag(from, to, steps = 12) {
      const at = (share) => from.map(([x, y], i) => [x + (to[i][0] - x) * share, y + (to[i][1] - y) * share])
      await send('touchStart', at(0))
      for (let i = 1; i <= steps; i++) await send('touchMove', at(i / steps))
      await send('touchEnd', [])
      await settle(page)
    },
    send,
  }
}

for (const outputScale of [1, 0.5]) {
  test(`자르고 ${outputScale}배로 저장한 수정본도 확대 전후와 이동 후에 같은 자리가 맞는다`, async () => {
    const { page, finish } = await openCroppedPair({}, outputScale)
    const stage = await page.getByTestId('stage').boundingBox()

    const fitted = await worstMisalignment(page, outputScale)
    await page.getByRole('button', { name: '100%' }).click()
    await settle(page)
    const actual = await worstMisalignment(page, outputScale)
    await page.mouse.move(stage.x + 200, stage.y + 300)
    await page.mouse.down()
    await page.mouse.move(stage.x + 320, stage.y + 250, { steps: 5 })
    await page.mouse.up()
    await settle(page)
    const panned = await worstMisalignment(page, outputScale)

    assert.equal(await zoom(page), 100)
    assert.ok(fitted < 1.5 && actual < 2 && panned < 2, `맞춤 ${fitted}, 100% ${actual}, 이동 후 ${panned}`)
    await finish()
  })
}

test('바를 끌면 바만, 사진을 끌면 사진만 움직이고 확대해도 바는 화면 자리에 남는다', async () => {
  const { page, finish } = await openCroppedPair()
  await page.keyboard.press('v')
  await bar(page).waitFor()
  const stage = await page.getByTestId('stage').boundingBox()
  const middle = { x: stage.x + stage.width / 2, y: stage.y + stage.height / 2 }
  const drag = async (fromX, toX, y) => {
    await page.mouse.move(fromX, y)
    await page.mouse.down()
    await page.mouse.move(toX, y, { steps: 6 })
    await page.mouse.up()
    await settle(page)
  }

  const photoBefore = await planeMatrix(page, 'original')
  await drag(middle.x, middle.x + 200, middle.y)
  assert.equal(Math.round(await barX(page)), Math.round(middle.x + 200))
  assert.deepEqual(await planeMatrix(page, 'original'), photoBefore)

  await page.mouse.move(middle.x - 100, middle.y)
  await page.mouse.wheel(0, -600)
  await settle(page)
  assert.ok((await planeMatrix(page, 'original')).a > photoBefore.a)
  assert.equal(Math.round(await barX(page)), Math.round(middle.x + 200))

  const zoomed = await planeMatrix(page, 'original')
  await drag(middle.x - 200, middle.x - 260, middle.y)
  assert.equal(Math.round((await planeMatrix(page, 'original')).e - zoomed.e), -60)
  assert.equal(Math.round(await barX(page)), Math.round(middle.x + 200))
  assert.ok((await worstMisalignment(page)) < 2)

  await drag(middle.x + 200, stage.x + stage.width + 300, middle.y)
  assert.equal(await bar(page).getAttribute('aria-valuenow'), '100')
  await drag(stage.x + stage.width - 20, middle.x, middle.y)
  assert.ok(Math.abs((await barX(page)) - middle.x) < 25)
  await drag(await barX(page), stage.x - 300, middle.y)
  assert.equal(await bar(page).getAttribute('aria-valuenow'), '0')
  await drag(stage.x + 20, middle.x, middle.y)
  assert.ok(Math.abs((await barX(page)) - middle.x) < 25)
  await finish()
})

test('보기를 바꿔도 배율과 자리, 보던 쌍이 그대로고 화살표는 바에 포커스가 있을 때만 바를 움직인다', async () => {
  const { page, finish } = await app.open()
  await openDemo(page)
  await openPair(page, '데모-02-보정.jpg')
  const centre = async () => {
    const { a, e, f } = await planeMatrix(page, 'original')
    const pane = await page.getByTestId('original-pane').evaluate(({ offsetWidth, offsetHeight }) => [offsetWidth, offsetHeight])
    return [(pane[0] / 2 - e) / a, (pane[1] / 2 - f) / a].map(Math.round)
  }
  await page.keyboard.press('1')
  await page.keyboard.press('Shift+ArrowRight')
  await settle(page)
  const before = await centre()

  await page.getByRole('button', { name: '분할 보기' }).hover()
  await page.getByRole('tooltip').getByText('V', { exact: true }).waitFor()
  await page.keyboard.press('v')
  await settle(page)
  assert.deepEqual(await centre(), before)
  assert.equal(await zoom(page), 100)
  assert.equal(await page.getByTestId('position').innerText(), '2/6')

  await bar(page).focus()
  await page.keyboard.press('ArrowRight')
  await settle(page)
  assert.equal(await bar(page).getAttribute('aria-valuenow'), '52')
  assert.equal(await page.getByTestId('position').innerText(), '2/6')

  await page.getByRole('button', { name: '나란히 보기' }).click()
  await settle(page)
  assert.deepEqual(await centre(), before)
  await page.keyboard.press('ArrowRight')
  assert.equal(await page.getByTestId('position').innerText(), '3/6')
  await page.getByRole('textbox', { name: '메모', exact: true }).fill('가')
  await page.keyboard.press('ArrowLeft')
  assert.equal(await page.getByTestId('position').innerText(), '3/6')
  await finish()
})

test('휴대폰에서 한 손가락은 바나 사진을, 두 손가락은 확대만 한다', async () => {
  const { page, context, finish } = await openCroppedPair({ viewport: PHONE, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })
  await page.getByRole('button', { name: '분할 보기' }).click()
  const touch = await touchscreen(page, context)
  const stage = await page.getByTestId('stage').boundingBox()
  const y = stage.y + stage.height / 2
  const centre = stage.width / 2

  const fitted = await planeMatrix(page, 'original')
  await touch.drag([[centre, y]], [[centre + 90, y]])
  assert.equal(Math.round(await barX(page)), Math.round(centre + 90))
  assert.deepEqual(await planeMatrix(page, 'original'), fitted)

  await touch.drag([[60, y - 60], [160, y - 60]], [[20, y - 60], [220, y - 60]])
  const pinched = await planeMatrix(page, 'original')
  assert.ok(Math.abs(pinched.a / fitted.a - 2) < 0.05, `두 배로 벌렸는데 ${pinched.a / fitted.a}배`)
  assert.equal(Math.round(await barX(page)), Math.round(centre + 90))

  await touch.drag([[100, y + 90]], [[70, y + 70]])
  const panned = await planeMatrix(page, 'original')
  assert.deepEqual([panned.e - pinched.e, panned.f - pinched.f].map(Math.round), [-30, -20])
  assert.equal(panned.a, pinched.a)
  assert.ok((await worstMisalignment(page)) < 2)

  const onBar = centre + 90
  await touch.drag([[onBar, y], [onBar - 100, y]], [[onBar + 50, y], [onBar - 150, y]])
  assert.ok((await planeMatrix(page, 'original')).a > panned.a * 1.5)
  assert.equal(Math.round(await barX(page)), Math.round(onBar))
  await finish()
})

test('두 손가락 중 하나를 떼도 사진이 튀지 않는다', async () => {
  const { page, context, finish } = await openCroppedPair({ viewport: PHONE, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })
  const { send } = await touchscreen(page, context)
  await send('touchStart', [[120, 200], [220, 200]])
  await send('touchMove', [[70, 200], [270, 200]])
  await settle(page)
  const pinched = await planeMatrix(page, 'original')

  await send('touchEnd', [[270, 200, 1]])
  await settle(page)
  const lifted = await planeMatrix(page, 'original')
  await send('touchMove', [[80, 215]])
  await settle(page)
  const moved = await planeMatrix(page, 'original')
  await send('touchEnd', [])

  assert.deepEqual(lifted, pinched)
  assert.deepEqual([moved.e - lifted.e, moved.f - lifted.f].map(Math.round), [10, 15])
  await finish()
})
