import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addFiles, counts, fullPhotosLoaded, openDemo, openPair, planeMatrix, startApp } from './support/app.mjs'
import { withOrientation } from './support/synthetic.mjs'

const app = startApp()
const ALBUM = [3, 5, 8, 14].map((seed, i) => ({ name: `${i + 1}-장면`, seed, width: 1500, height: 1000, change: { brightness: 1.1 } }))
let album
const drawAlbum = () => (album ??= app.draw(({ createAlbum }, pairs) => createAlbum(pairs), ALBUM))

async function openWithSixWorkers() {
  const opened = await app.open()
  await opened.context.addInitScript(() => Object.defineProperty(navigator, 'hardwareConcurrency', { value: 8 }))
  await opened.page.reload()
  return opened
}

const holdAnalysis = (page, after) => page.evaluate((limit) => {
  const post = Worker.prototype.postMessage
  let passed = 0
  const held = []
  Worker.prototype.postMessage = function (message, ...rest) {
    if (message.name === 'analyze' && ++passed > limit) held.push(() => post.call(this, message, ...rest))
    else post.call(this, message, ...rest)
  }
  window.releaseAnalysis = () => {
    passed = -Infinity
    for (const send of held) send()
  }
}, after)

test('남은 사진을 읽는 동안에도 확실한 짝은 먼저 보이고, 열어서 검수한 내용이 끝까지 남는다', async () => {
  const { page, finish } = await openWithSixWorkers()
  const files = (await drawAlbum()).slice(0, 6)
  await holdAnalysis(page, 2)
  await page.getByTestId('files-input').setInputFiles(files)

  await openPair(page, '1-장면-보정.jpg')
  await page.getByRole('button', { name: '통과' }).click()
  assert.equal(await page.getByTestId('position').innerText(), '1/1')
  await page.evaluate(() => window.releaseAnalysis())
  await page.getByTestId('position').getByText('1/3').waitFor()
  await page.keyboard.press('ArrowRight')
  await page.getByTestId('position').getByText('2/3').waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('dialog').waitFor({ state: 'detached' })

  await page.getByRole('progressbar').waitFor({ state: 'detached' })
  assert.deepEqual(await counts(page), [3, 0, 0])
  assert.equal(await page.locator('[data-pair]').first().getByText('통과').count(), 1)
  await finish()
})

test('읽는 도중에 비우면 멈추고, 바로 새 사진을 넣을 수 있다', async () => {
  const { page, finish } = await openWithSixWorkers()
  const files = (await drawAlbum()).slice(0, 6)
  await holdAnalysis(page, 2)
  await page.getByTestId('files-input').setInputFiles(files)
  await page.locator('[data-pair]').waitFor()

  await page.getByRole('button', { name: '사진 비우기' }).click()
  await page.evaluate(() => window.releaseAnalysis())
  await addFiles(page, files.slice(2, 4))

  assert.deepEqual(await counts(page), [1, 0, 0])
  await page.getByRole('button', { name: '2-장면-보정.jpg 비교 열기' }).waitFor()
  await finish()
})

test('한 번에 넣으나 나눠 넣으나 같은 짝이 나온다', async () => {
  const files = await app.draw(({ createCase }) => createCase('mixed', 31))
  const pairsAfter = async (batches) => {
    const { page, finish } = await app.open()
    for (const batch of batches) {
      await page.getByTestId('files-input').setInputFiles(batch)
      await page.getByRole('progressbar').waitFor()
      await page.getByRole('progressbar').waitFor({ state: 'detached' })
    }
    const pairs = await page.locator('[data-pair]').evaluateAll((cards) => cards.map(({ dataset }) => `${dataset.pair} ${dataset.check}`).toSorted())
    await finish()
    return pairs
  }

  const [atOnce, split] = await Promise.all([pairsAfter([files]), pairsAfter([files.slice(0, 7), files.slice(7, 20), files.slice(20)])])

  assert.ok(atOnce.length > 10)
  assert.deepEqual(split, atOnce)
})

test('프로그램이 준비되기 전에 누른 버튼도 준비되면 눌린다', async () => {
  const { page, context, finish } = await app.open()
  let isReleased = false
  const waiting = []
  await context.route(/index-.*\.js$/, async (route) => {
    if (!isReleased) await new Promise((resolve) => waiting.push(resolve))
    await route.continue()
  })
  await page.reload({ waitUntil: 'commit' })
  await page.getByRole('button', { name: '데모 보기' }).click()
  isReleased = true
  for (const release of waiting) release()

  await page.getByRole('tab', { name: /^전체 6/ }).waitFor()
  await finish()
})

test('나눠 받는 코드를 받지 못하면 알리고, 다시 연결되면 그대로 쓸 수 있다', async () => {
  const { page, context } = await app.open()
  await context.route(/workspace-.*\.js$/, (route) => route.abort())
  await page.reload()
  const files = (await drawAlbum()).slice(0, 2)
  await page.getByTestId('files-input').setInputFiles(files)
  await page.getByText('사진을 분석하지 못함').waitFor()
  await page.getByRole('button', { name: '폴더 선택' }).waitFor()

  await context.unroute(/workspace-.*\.js$/)
  await page.getByTestId('files-input').setInputFiles(files)
  await page.getByRole('tab', { name: '전체 1' }).waitFor()

  assert.equal(await page.getByRole('alert').count(), 0)
  await context.close()
})

test('연결이 끊겨도 이미 연 앱은 데모까지 그대로 쓴다', async () => {
  const { page, context, finish } = await app.open()
  await page.waitForLoadState('networkidle')
  await context.setOffline(true)
  await openDemo(page)
  await openPair(page, '데모-01-보정.jpg')
  await page.keyboard.press('v')
  await finish()
})

test('다른 탭에서 바꾼 검수 기록을 바로 따라간다', async () => {
  const { page, context, finish } = await app.open()
  const files = (await drawAlbum()).slice(0, 2)
  const other = await context.newPage()
  await other.goto(page.url())
  await addFiles(page, files)
  await addFiles(other, files)

  await openPair(other, '1-장면-보정.jpg')
  await other.getByRole('button', { name: '재수정 필요' }).click()

  await page.getByRole('tab', { name: '재수정 1' }).waitFor()
  await finish()
})

test('저장 공간을 쓸 수 없으면 알리고 그 창에서는 검수를 이어 간다', async () => {
  const { page, finish } = await app.open()
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError')
    }
  })
  await openDemo(page)
  await openPair(page, '데모-01-보정.jpg')
  await page.getByRole('button', { name: '재수정 필요' }).click()
  await page.keyboard.press('ArrowRight')
  await page.getByRole('button', { name: '재수정 필요' }).click()
  await page.keyboard.press('Escape')

  await page.getByText('이 브라우저에 저장하지 못함').waitFor()
  assert.equal((await counts(page))[2], 2)
  await finish()
})

const shownPicture = (page, name) => page.getByTestId(`${name}-pane`).locator('.photo-plane').evaluate((plane) => {
  const canvas = plane.querySelector('canvas')
  const copy = new OffscreenCanvas(canvas.width, canvas.height)
  const read = copy.getContext('2d', { willReadFrequently: true })
  read.drawImage(canvas, 0, 0)
  const at = (x, y) => [...read.getImageData(Math.floor(canvas.width * x), Math.floor(canvas.height * y), 1, 1).data].slice(0, 3)
  return { width: canvas.width, height: canvas.height, isFull: getComputedStyle(plane.querySelector('img')).opacity === '1', corners: [at(0.02, 0.02), at(0.98, 0.02), at(0.02, 0.98), at(0.98, 0.98)] }
})

test('맞춤에서는 화면 크기로 줄인 그림을, 확대하면 원본을 보여 준다', async () => {
  const { page, finish } = await app.open()
  const files = await app.draw(({ createAlbum }, pairs) => createAlbum(pairs), [{ name: '큰', seed: 3, width: 5800, height: 3869, change: { brightness: 1.1 } }])
  await addFiles(page, files)
  await openPair(page, '큰-보정.jpg')
  await page.waitForFunction(() => document.querySelectorAll('[role=dialog] canvas').length === 2)

  const fitted = await shownPicture(page, 'original')
  const scale = (await planeMatrix(page, 'original')).a
  await page.keyboard.press('1')
  await page.waitForFunction(() => document.querySelector('[data-testid=original-pane] .photo-plane').hasAttribute('data-full'))
  const zoomed = await shownPicture(page, 'original')
  await page.keyboard.press('0')
  await page.waitForFunction(() => !document.querySelector('[data-testid=original-pane] .photo-plane').hasAttribute('data-full'))

  assert.ok(fitted.width >= 5800 * scale && fitted.width < 5800 / 2, `그림 폭 ${fitted.width}`)
  assert.deepEqual([fitted.isFull, zoomed.isFull], [false, true])
  await finish()
})

const shownColour = async (page) => {
  const pane = await page.getByTestId('original-pane').boundingBox()
  const screen = await page.screenshot({ clip: { x: pane.x + pane.width / 2 - 20, y: pane.y + pane.height / 2 - 20, width: 40, height: 40 } })
  return page.evaluate(async (bytes) => {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(bytes)], { type: 'image/png' }))
    const context = new OffscreenCanvas(40, 40).getContext('2d')
    context.drawImage(bitmap, 0, 0)
    const { data } = context.getImageData(0, 0, 40, 40)
    return [0, 1, 2].map((channel) => data.filter((_, i) => i % 4 === channel).reduce((sum, value) => sum + value, 0) / 1600)
  }, [...screen])
}

test('사진을 줄여 풀지 못하는 브라우저에서는 한꺼번에 펼치는 수를 줄이고 같은 결과를 보여 준다', async () => {
  const { page, context, finish } = await app.open()
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'hardwareConcurrency', { value: 8 })
    delete window.ImageDecoder
    window.workerCount = 0
    const NativeWorker = window.Worker
    window.Worker = class extends NativeWorker {
      constructor(...input) {
        super(...input)
        window.workerCount++
      }
    }
    const decode = window.createImageBitmap
    let decoding = 0
    window.mostDecoding = 0
    window.createImageBitmap = async (...input) => {
      window.mostDecoding = Math.max(window.mostDecoding, ++decoding)
      return decode(...input).finally(() => decoding--)
    }
  })
  await page.reload()
  await addFiles(page, await drawAlbum())
  const workers = await page.evaluate(() => window.workerCount)
  await openPair(page, '2-장면-보정.jpg')
  await page.waitForTimeout(500)

  const { width } = await shownPicture(page, 'original')
  const mostDecoding = await page.evaluate(() => window.mostDecoding)

  assert.deepEqual(await counts(page), [4, 0, 0])
  assert.equal(workers, 3)
  assert.equal(mostDecoding, 2)
  assert.equal(width, 1500)
  await finish()
})

test('맞춤에서 보는 색이 원본을 펼친 100%의 색과 같다', async () => {
  const { page, finish } = await app.open()
  const files = await app.draw(async ({ createAlbum }, pairs) => Promise.all((await createAlbum(pairs)).map(async ({ name, blob }) => {
    const bitmap = await createImageBitmap(blob)
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const context = canvas.getContext('2d')
    context.drawImage(bitmap, 0, 0)
    context.fillStyle = '#e8a078'
    context.fillRect(bitmap.width * 0.4, bitmap.height * 0.4, bitmap.width * 0.2, bitmap.height * 0.2)
    return { name, blob: await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.95 }) }
  })), [{ name: '살색', seed: 3, width: 3000, height: 2000, change: { brightness: 1.1 } }])
  await addFiles(page, files)
  await openPair(page, '살색-보정.jpg')

  const fitted = await shownColour(page)
  await page.keyboard.press('1')
  await fullPhotosLoaded(page)
  await page.getByTestId('original-pane').locator('img').evaluate((image) => image.decode())
  await page.waitForTimeout(500)
  const full = await shownColour(page)

  assert.ok(fitted.every((value, i) => Math.abs(value - full[i]) <= 1.5), `맞춤 ${fitted} · 100% ${full}`)
  await finish()
})

test('회전 정보가 있는 큰 사진도 줄여 읽은 그림이 바로 서 있다', async () => {
  const { page, finish } = await app.open()
  const files = await app.draw(async ({ createAlbum }, pairs) => Promise.all((await createAlbum(pairs)).map(async ({ name, blob }) => {
    const bitmap = await createImageBitmap(blob)
    const { width, height } = bitmap
    const canvas = new OffscreenCanvas(width, height)
    const context = canvas.getContext('2d')
    context.drawImage(bitmap, 0, 0)
    for (const [x, y, colour] of [[0, 0, '#f00'], [0.9, 0, '#0f0'], [0, 0.9, '#00f'], [0.9, 0.9, '#fff']]) {
      context.fillStyle = colour
      context.fillRect(x * width, y * height, width * 0.1, height * 0.1)
    }
    return { name, blob: await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.92 }) }
  })), [{ name: '돌림', seed: 3, width: 4000, height: 3000, change: { brightness: 1.05 } }])
  await addFiles(page, files.map((file) => ({ ...file, buffer: withOrientation(file.buffer, 6) })))
  await openPair(page, '돌림-보정.jpg')
  await page.waitForFunction(() => document.querySelectorAll('[role=dialog] canvas').length === 2)

  const { width, height, corners } = await shownPicture(page, 'original')

  const colourOf = (rgb) => rgb.map((value) => (value > 128 ? 1 : 0)).join('')
  assert.ok(height > width)
  assert.deepEqual(corners.map(colourOf), ['001', '100', '111', '010'])
  await finish()
})

test('25쌍을 여러 번 오가도 들고 있는 그림은 지금 쌍과 앞뒤 쌍뿐이고, 닫으면 모두 놓는다', async () => {
  const { page, context, finish } = await app.open()
  await context.addInitScript(() => {
    window.canvases = []
    const create = document.createElement
    document.createElement = function (tag, ...rest) {
      const element = create.call(this, tag, ...rest)
      if (tag === 'canvas') window.canvases.push(element)
      return element
    }
  })
  await page.reload()
  const pairs = Array.from({ length: 25 }, (_, i) => ({ name: `쌍-${String(i).padStart(2, '0')}`, seed: 40 + i * 3, width: 900, height: 600, change: { brightness: 1.1 } }))
  await addFiles(page, await app.draw(({ createAlbum }, list) => createAlbum(list), pairs))
  assert.equal((await counts(page))[0], 25)
  const held = () => page.evaluate(() => window.canvases.filter(({ width }) => width > 0).length)
  await openPair(page, '쌍-00-보정.jpg')

  for (const key of ['ArrowRight', 'ArrowLeft', 'ArrowRight']) for (let i = 1; i < 25; i++) await page.keyboard.press(key)
  await page.keyboard.press('ArrowLeft')
  await page.waitForFunction(() => document.querySelectorAll('[role=dialog] canvas').length === 2)
  await page.waitForTimeout(500)
  const whileOpen = await held()
  await page.keyboard.press('Escape')
  await page.getByRole('dialog').waitFor({ state: 'detached' })
  await page.waitForTimeout(300)

  assert.equal(whileOpen, 6)
  assert.equal(await held(), 0)
  await finish()
})
