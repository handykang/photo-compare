import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { chromium } from 'playwright-core'
import { serveCompressed } from './server.mjs'

const { values } = parseArgs({ options: { build: { type: 'string', default: 'dist' }, out: { type: 'string' } } })
const SIZES = { 1440: { width: 1440, height: 900 }, 390: { width: 390, height: 844 } }

const openDemo = async (page) => {
  await page.getByRole('button', { name: '데모 보기' }).click()
  await page.getByRole('tab', { name: /^전체 6/ }).waitFor()
  await page.getByRole('progressbar').waitFor({ state: 'detached' })
}

const openPair = async (page) => {
  await openDemo(page)
  await page.getByRole('button', { name: '데모-02-보정.jpg 비교 열기' }).click()
  await page.waitForFunction(() => [...document.querySelectorAll('.photo-plane')].every((plane) => plane.querySelector('canvas')?.width > 0 || plane.querySelector('img').naturalWidth > 0))
}

const holdWorkers = (name) => (page) => page.evaluate((held) => {
  const post = Worker.prototype.postMessage
  let passed = 0
  Worker.prototype.postMessage = function (message, ...rest) {
    if (message.name !== held || ++passed <= 5) post.call(this, message, ...rest)
  }
}, name)

const SCREENS = {
  '01-start': async () => {},
  '02-reading': async (page) => {
    await holdWorkers('analyze')(page)
    await page.getByRole('button', { name: '데모 보기' }).click()
    await page.getByRole('progressbar').waitFor()
    await page.waitForTimeout(2500)
  },
  '03-result': openDemo,
  '04-check': async (page) => {
    await openDemo(page)
    await page.getByRole('tab', { name: /짝 확인/ }).click()
    await page.getByRole('button', { name: /^짝 없음/ }).first().click()
  },
  '05-side': openPair,
  '06-split': async (page) => {
    await openPair(page)
    await page.keyboard.press('v')
  },
  '07-zoomed': async (page) => {
    await openPair(page)
    await page.keyboard.press('1')
  },
  '08-redo': async (page) => {
    await openPair(page)
    await page.getByRole('button', { name: '재수정 필요' }).click()
    await page.getByRole('textbox', { name: '메모', exact: true }).fill('왼쪽 소매 주름을 원본처럼')
    await page.getByRole('button', { name: '닫기' }).click()
    await page.getByRole('tab', { name: /재수정/ }).click()
  },
  '09-redo-empty': async (page) => {
    await openDemo(page)
    await page.getByRole('tab', { name: /재수정/ }).click()
  },
  '10-problems': async (page) => {
    await page.getByTestId('files-input').setInputFiles([
      { name: '깨짐.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('broken') },
      { name: '아이폰.HEIC', mimeType: 'image/heic', buffer: Buffer.from('heic') },
    ])
    await page.getByRole('alert').waitFor()
    await page.getByRole('progressbar').waitFor({ state: 'detached' })
  },
}

const app = await serveCompressed(values.build)
const browser = await chromium.launch()
await mkdir(values.out, { recursive: true })

const capture = async (width, theme, name, act) => {
  const context = await browser.newContext({ viewport: SIZES[width], locale: 'ko-KR', colorScheme: theme, reducedMotion: 'reduce', deviceScaleFactor: width === '390' ? 2 : 1 })
  const page = await context.newPage()
  await page.goto(app.url)
  await act(page)
  await page.mouse.move(0, 0)
  await page.evaluate(() => document.activeElement?.blur())
  await page.waitForTimeout(500)
  await page.screenshot({ path: path.join(values.out, `${name}-${width}-${theme}.png`) })
  await context.close()
}

try {
  await Promise.all(Object.keys(SIZES).flatMap((width) => ['light', 'dark'].map(async (theme) => {
    for (const [name, act] of Object.entries(SCREENS)) await capture(width, theme, name, act)
  })))
} finally {
  await browser.close()
  app.close()
}
