import assert from 'node:assert/strict'
import { addFiles, openPair, PHONE, photosLoaded } from './app.mjs'

export const SCREENS = [
  ['1440 dpr1', { viewport: { width: 1440, height: 900 } }],
  ['2560 dpr2', { viewport: { width: 2560, height: 1324 }, deviceScaleFactor: 2 }],
  ['390 dpr2', { viewport: PHONE, deviceScaleFactor: 2, hasTouch: true, isMobile: true }],
]

export const settle = (page) => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))

export async function measure(page) {
  await photosLoaded(page)
  await settle(page)
  const seen = await page.evaluate(() => {
    const read = (name) => {
      const pane = document.querySelector(`[data-testid=${name}-pane]`)
      const image = pane.querySelector('img')
      const box = ({ x, y, width, height }) => ({ x, y, width, height })
      return { isVisible: image.checkVisibility({ visibilityProperty: true }), file: image.alt, natural: Number(image.getAttribute('width')), loaded: image.naturalWidth, image: box(image.getBoundingClientRect()), pane: box(pane.getBoundingClientRect()) }
    }
    return { original: read('original'), edited: read('edited'), percent: Number.parseInt(document.querySelector('[data-testid=zoom]').textContent), pixelRatio: window.devicePixelRatio }
  })
  for (const { file, natural, loaded } of [seen.original, seen.edited]) assert.ok(natural > 0 && [0, natural].includes(loaded), `${file}: 폭 ${natural}, 불러온 폭 ${loaded}`)
  return seen
}

export const isWhole = ({ image, pane, isVisible }) => isVisible && isInside(image, pane)

export const isInside = (inner, outer) =>
  inner.x >= outer.x - 1 && inner.y >= outer.y - 1 && inner.x + inner.width <= outer.x + outer.width + 1 && inner.y + inner.height <= outer.y + outer.height + 1

export function assertPercentIsReal({ original, percent, pixelRatio }, label) {
  const actual = (original.image.width / original.natural) * pixelRatio * 100
  assert.ok(Math.abs(actual - percent) <= 0.51, `${label}: 표시 ${percent}%, 실제 ${actual.toFixed(2)}%`)
}

export async function watchFrames(page) {
  await page.evaluate(() => {
    window.shownFrames = []
    const canvases = new Map()
    const nameOf = (canvas) => canvases.get(canvas) ?? canvases.set(canvas, `그림 ${canvases.size}`).get(canvas)
    const box = (element) => {
      const { x, y, width, height } = element.getBoundingClientRect()
      return { x, y, width, height }
    }
    const read = (name) => {
      const pane = document.querySelector(`[data-testid=${name}-pane]`)
      const images = [...pane.querySelectorAll('img')]
      const plane = images[0].parentElement
      return {
        files: images.map(({ alt }) => alt),
        source: images[0].getAttribute('src'),
        drawn: [...plane.querySelectorAll('canvas')].map(nameOf),
        thumbnail: plane.style.backgroundImage,
        isVisible: plane.checkVisibility({ visibilityProperty: true }),
        image: box(images[0]),
        pane: box(pane),
      }
    }
    const look = () => {
      window.shownFrames.push({ original: read('original'), edited: read('edited') })
      window.lookRequest = requestAnimationFrame(look)
    }
    look()
  })
  return () => page.evaluate(() => {
    cancelAnimationFrame(window.lookRequest)
    return window.shownFrames
  })
}

export const isEditedShown = (page) => page.getByTestId('edited-pane').locator('.photo-plane').evaluate((plane) => plane.checkVisibility({ visibilityProperty: true }))

export const editedShown = (page) => page.waitForFunction(() => document.querySelector('[data-testid=edited-pane] .photo-plane').style.visibility === 'visible')

const STRANGERS = Array.from({ length: 22 }, (_, i) => ({ name: `장면-${String(i).padStart(2, '0')}`, seed: 100 + i * 7, width: 600, height: i % 2 ? 900 : 400, change: {} }))

export async function openLinkedStrangers(app, pairs, options) {
  const opened = await app.open(options)
  const { page } = opened
  await page.evaluate(() => {
    const post = Worker.prototype.postMessage
    window.held = []
    Worker.prototype.postMessage = function (message, ...rest) {
      const isCompare = message.name === 'compare'
      if (isCompare && window.isHolding) window.held.push({
        answer: () => post.call(this, message, ...rest),
        fail: () => this.dispatchEvent(new ErrorEvent('error', { message: '멈춤' })),
        answerWith: (transform) => this.dispatchEvent(new MessageEvent('message', { data: { ticket: message.ticket, output: [{ ...message.input[0], score: 0.9, detail: 0.9, transform }] } })),
      })
      else post.call(this, message, ...rest)
    }
  })
  const drawn = await app.draw(({ createAlbum }, strangers) => createAlbum(strangers), STRANGERS)
  await addFiles(page, drawn.filter(({ name }) => !name.includes('보정')))
  await page.getByRole('tab', { name: /짝 확인/ }).click()
  for (const pair of pairs) {
    for (const name of pair) await page.getByRole('button', { name: `짝 없음 ${name}` }).click()
    await page.getByRole('button', { name: '잇기' }).click()
  }
  await page.evaluate(() => {
    window.isHolding = true
  })
  await page.getByRole('tab', { name: /전체/ }).click()
  await openPair(page, pairs[0][1])
  await page.waitForFunction(() => window.held.length === 1)
  return opened
}
