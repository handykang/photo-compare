import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { addFiles, counts, fullPhotosLoaded, openDemo, openPair, photosLoaded, place, planeMatrix, startApp } from './support/app.mjs'
import { withOrientation } from './support/synthetic.mjs'

const app = startApp()

test('읽지 못한 파일과 겹친 파일을 이름으로 알리고 나머지는 그대로 쓴다', async () => {
  const { page, finish } = await app.open()
  const [original, edited] = await app.draw(({ createPair }) => createPair({ contrast: 1.1 }))
  const broken = { name: '깨짐.jpg', mimeType: 'image/jpeg', buffer: original.buffer.subarray(0, 40) }
  const heic = { name: '아이폰.HEIC', mimeType: 'image/heic', buffer: Buffer.from('heic') }

  await addFiles(page, [original, edited, broken, heic, { ...original, name: '사본.jpg' }])

  const notice = await page.getByRole('alert').innerText()
  assert.match(notice, /열 수 없는 형식 1 아이폰\.HEIC/)
  assert.match(notice, /손상됨 1 깨짐\.jpg/)
  assert.match(notice, /이미 넣은 사진 1 (사본|장면)\.jpg/)
  assert.deepEqual(await counts(page), [1, 0, 0])
  await finish()
})

test('폴더를 골라 하위 폴더까지 읽고 숨은 파일은 뺀다', async () => {
  const folder = await mkdtemp(path.join(tmpdir(), 'photo-compare-e2e-'))
  try {
    const [original, edited] = await app.draw(({ createPair }) => createPair({ saturation: 0.6 }))
    await mkdir(path.join(folder, '보정'))
    await writeFile(path.join(folder, original.name), original.buffer)
    await writeFile(path.join(folder, '보정', edited.name), edited.buffer)
    await writeFile(path.join(folder, '.DS_Store'), '')
    const { page, finish } = await app.open()

    await page.getByTestId('folder-input').setInputFiles(folder)
    await page.getByRole('button', { name: '장면-보정.jpg 비교 열기' }).waitFor()

    assert.equal(await page.getByRole('alert').count(), 0)
    await finish()
  } finally {
    await rm(folder, { recursive: true })
  }
})

test('끌어 놓은 파일을 읽는다', async () => {
  const { page, finish } = await app.open()
  const files = await app.draw(({ createPair }) => createPair({ warmth: 0.3 }))
  const transfer = await page.evaluateHandle((items) => {
    const data = new DataTransfer()
    for (const { name, base64 } of items) data.items.add(new File([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], name, { type: 'image/jpeg' }))
    return data
  }, files.map(({ name, buffer }) => ({ name, base64: buffer.toString('base64') })))

  await page.dispatchEvent('main', 'dragover', { dataTransfer: transfer })
  await page.getByText('여기에 놓기').waitFor()
  await page.dispatchEvent('main', 'drop', { dataTransfer: transfer })

  await page.getByRole('button', { name: '장면-보정.jpg 비교 열기' }).waitFor()
  assert.equal(await page.getByText('여기에 놓기').count(), 0)
  await finish()
})

test('회전 정보가 있는 원본을 바로 세워 읽고, 실제로 돌려 저장한 수정본과 자리를 맞춘다', async () => {
  const { page, finish } = await app.open()
  const [original, turned] = await app.draw(({ createTurnedPair }) => createTurnedPair())

  await addFiles(page, [{ ...original, buffer: withOrientation(original.buffer, 6) }, turned])
  await openPair(page, '장면-보정.jpg')

  const [first, second] = [await planeMatrix(page, 'original'), await planeMatrix(page, 'edited')]
  const size = await page.locator('.photo-plane').first().evaluate(({ style }) => [style.width, style.height])
  assert.deepEqual(size, ['1000px', '1500px'])
  assert.deepEqual(place(second, 800, 1200).map(Math.round), place(first, 800, 1200).map(Math.round))
  await finish()
})

test('사진을 비우거나 다른 쌍으로 넘기면 쓰지 않는 blob 주소를 푼다', async () => {
  const { page, context, finish } = await app.open()
  await context.addInitScript(() => {
    window.liveUrls = new Set()
    const { createObjectURL, revokeObjectURL } = URL
    URL.createObjectURL = (blob) => {
      const url = createObjectURL.call(URL, blob)
      if (blob.type.startsWith('image/')) window.liveUrls.add(url)
      return url
    }
    URL.revokeObjectURL = (url) => {
      window.liveUrls.delete(url)
      revokeObjectURL.call(URL, url)
    }
  })
  const live = () => page.evaluate(() => window.liveUrls.size)
  await page.reload()
  await openDemo(page)
  const thumbnails = await live()

  await openPair(page, '데모-01-보정.jpg')
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight')
  await photosLoaded(page)
  assert.equal(await live(), thumbnails)
  await page.keyboard.press('1')
  await fullPhotosLoaded(page)
  assert.equal(await live(), thumbnails + 2)
  await page.keyboard.press('ArrowRight')
  await photosLoaded(page)
  assert.equal(await live(), thumbnails)
  await page.keyboard.press('1')
  await fullPhotosLoaded(page)
  await page.goBack()
  await page.getByRole('dialog').waitFor({ state: 'detached' })
  assert.equal(await live(), thumbnails)
  await page.getByRole('button', { name: '사진 비우기' }).click()
  await page.getByRole('button', { name: '데모 보기' }).waitFor()
  assert.equal(await live(), 0)
  await finish()
})

test('분석 중에 작업 스레드가 멈추면 알리고 다시 넣을 수 있다', async () => {
  const { page, finish } = await app.open()
  await page.evaluate(() => {
    const { postMessage } = Worker.prototype
    Worker.prototype.postMessage = function (...input) {
      if (input[0].name === 'scan') {
        Worker.prototype.postMessage = postMessage
        this.dispatchEvent(new ErrorEvent('error', { message: 'out of memory' }))
      } else postMessage.apply(this, input)
    }
  })
  const files = await app.draw(({ createPair }) => createPair({ warmth: 0.2 }))

  await page.getByTestId('files-input').setInputFiles(files)
  await page.getByText('사진을 분석하지 못함').waitFor()
  await addFiles(page, files)

  assert.deepEqual(await counts(page), [1, 0, 0])
  assert.equal(await page.getByRole('alert').count(), 0)
  await finish()
})

test('페이지와 작업 스레드 어디에서도 밖으로 요청을 보낼 수 없다', async () => {
  const { page, context, outside } = await app.open()
  await openDemo(page)
  assert.deepEqual(outside, [])

  const attempts = await page.evaluate(async () => {
    const target = 'https://example.com/leak'
    const failed = (work) => work.then(() => 'sent', () => 'blocked')
    const image = new Promise((resolve, reject) => Object.assign(new Image(), { onload: resolve, onerror: reject, src: `${target}.png` }))
    const source = `fetch('${target}').then(() => postMessage('sent'), () => postMessage('blocked'))`
    const worker = new Worker(URL.createObjectURL(new Blob([source], { type: 'text/javascript' })))
    return {
      fetch: await failed(fetch(target)),
      image: await failed(image),
      worker: await new Promise((resolve) => worker.addEventListener('message', ({ data }) => resolve(data))),
      violations: await new Promise((resolve) => {
        document.addEventListener('securitypolicyviolation', ({ effectiveDirective }) => resolve(effectiveDirective), { once: true })
        navigator.sendBeacon(target, 'x')
      }),
    }
  })

  assert.deepEqual(attempts, { fetch: 'blocked', image: 'blocked', worker: 'blocked', violations: 'connect-src' })
  await context.close()
})
