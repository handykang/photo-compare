import { createHash } from 'node:crypto'
import { launchChrome, openPage } from './chrome.mjs'
import { albumFiles } from './fixtures.mjs'

const SLOW_4G = { latency: 150, downloadThroughput: (1.6e6 / 8) * 0.9, uploadThroughput: (750e3 / 8) * 0.9 }
const PAIRS = 25
const SETTLE_MS = 2500
const DRAG_MOVES = 120

async function load({ url }, { network, cpu }) {
  const chrome = await launchChrome()
  try {
    const { page, received } = await openPage(chrome.browser, {
      network,
      cpu,
      init: () => {
        const look = () => {
          const button = [...document.querySelectorAll('button')].find(({ textContent }) => textContent.includes('폴더 선택'))
          const isWired = button && Object.keys(button).some((key) => key.startsWith('__reactProps'))
          if (isWired) window.usableAt = performance.now()
          else setTimeout(look, 4)
        }
        look()
      },
    })
    await page.goto(url)
    await page.waitForFunction(() => window.usableAt && performance.getEntriesByName('first-contentful-paint').length > 0)
    await page.waitForTimeout(300)
    const beforeUse = received()
    const times = await page.evaluate(() => ({ painted: performance.getEntriesByName('first-contentful-paint')[0].startTime, usable: window.usableAt }))
    await page.waitForTimeout(network ? 2500 : 500)
    return { '첫 화면 ms': times.painted, '누를 수 있음 ms': times.usable, '누를 수 있을 때까지 전송 KB': beforeUse / 1024, '전체 전송 KB': received() / 1024 }
  } finally {
    await chrome.close()
  }
}

const watchIntake = () => {
  addEventListener('change', () => {
    window.startedAt = performance.now()
  }, { capture: true })
  addEventListener('click', ({ target }) => {
    if (target.closest('button')?.textContent.includes('데모 보기')) window.startedAt = performance.now()
  }, { capture: true })
  const look = () => {
    requestAnimationFrame(look)
    if (!window.startedAt || (window.finishedAt && window.firstPairAt)) return
    const isWorking = document.querySelector('progress') !== null
    window.hasWorked ||= isWorking
    const pairs = [...document.querySelectorAll('[data-pair]')]
    if (!window.firstPairAt && pairs.some((pair) => [...pair.querySelectorAll('img')].every((image) => image.complete && image.naturalWidth > 0))) window.firstPairAt = performance.now()
    if (!window.finishedAt && window.hasWorked && !isWorking && pairs.length > 0) window.finishedAt = performance.now()
  }
  addEventListener('DOMContentLoaded', look)
  new PerformanceObserver((list) => {
    for (const { duration } of list.getEntries()) window.blocked = (window.blocked ?? 0) + duration - 50
  }).observe({ type: 'longtask' })
}

async function addAlbum(page) {
  await page.getByTestId('files-input').setInputFiles(await albumFiles())
  await page.waitForFunction(() => window.finishedAt && window.firstPairAt, null, { timeout: 120_000 })
  return page.evaluate(() => ({
    firstPair: window.firstPairAt - window.startedAt,
    finished: window.finishedAt - window.startedAt,
    blocked: window.blocked ?? 0,
    pairs: document.querySelectorAll('[data-pair]').length,
  }))
}

async function intake({ url }) {
  const chrome = await launchChrome()
  try {
    const { page } = await openPage(chrome.browser, { init: watchIntake })
    await page.goto(url)
    const idle = await chrome.memory()
    const { firstPair, finished, blocked, pairs } = await addAlbum(page)
    const { peak } = await chrome.memory()
    await page.waitForTimeout(2000)
    const { now } = await chrome.memory()
    return { '50장 모두 짝짓기 ms': finished, '첫 쌍이 보임 ms': firstPair, '화면 멈춤 합계 ms': blocked, '찾은 쌍': pairs, '처음 메모리 MB': idle.now, '불러오는 중 최대 메모리 MB': peak, '불러온 뒤 메모리 MB': now }
  } finally {
    await chrome.close()
  }
}

async function demo({ url }) {
  const chrome = await launchChrome()
  try {
    const { page } = await openPage(chrome.browser, { init: watchIntake })
    await page.goto(url)
    await page.waitForTimeout(800)
    await page.getByRole('button', { name: '데모 보기' }).click()
    await page.waitForFunction(() => window.finishedAt)
    return { '데모 결과까지 ms': await page.evaluate(() => window.finishedAt - window.startedAt) }
  } finally {
    await chrome.close()
  }
}

const photosReady = (page) => page.waitForFunction(() => {
  const planes = [...document.querySelectorAll('[role=dialog] .photo-plane')]
  return planes.length >= 2 && planes.every((plane) => plane.querySelector('canvas')?.width > 0 || plane.querySelector('img').naturalWidth > 0)
})

async function watchPixels(session, clip, act) {
  const shots = []
  const shoot = async () => {
    const { data } = await session.send('Page.captureScreenshot', { format: 'jpeg', quality: 80, optimizeForSpeed: true, clip: { ...clip, scale: 0.5 } })
    shots.push({ at: performance.now(), look: createHash('md5').update(data).digest('hex') })
  }
  await shoot()
  const before = shots[0].look
  const startedAt = performance.now()
  const acting = act()
  while (performance.now() - startedAt < SETTLE_MS) await shoot()
  await acting
  const last = shots.at(-1).look
  const changed = shots.find(({ look }) => look !== before)
  const settled = shots.find((_, i) => shots.slice(i).every(({ look }) => look === last))
  return { changed: changed.at - startedAt, settled: settled.at - startedAt, interval: (shots.at(-1).at - startedAt) / (shots.length - 1) }
}

async function viewer({ url }) {
  const chrome = await launchChrome()
  try {
    const { page, session } = await openPage(chrome.browser, { init: watchIntake })
    await page.goto(url)
    await addAlbum(page)
    const clip = { x: 0, y: 380, width: 1440, height: 120 }
    const opened = await watchPixels(session, clip, () => page.evaluate(() => document.querySelector('[data-pair] > button').click()))
    const steps = []
    for (let i = 0; i < 5; i++) steps.push(await watchPixels(session, clip, () => page.keyboard.press('ArrowRight')))
    const middle = (key) => steps.map((step) => step[key]).toSorted((x, y) => x - y)[2]
    return { '쌍을 열어 선명해짐 ms': opened.settled, '다음 쌍이 나타남 ms': middle('changed'), '다음 쌍이 선명해짐 ms': middle('settled'), '화면 확인 간격 ms': middle('interval') }
  } finally {
    await chrome.close()
  }
}

async function dragFrames(page, session, from, y) {
  const drawn = []
  const collect = ({ value }) => drawn.push(...value.filter(({ name }) => name === 'DrawFrame').map(({ ts }) => ts / 1000))
  session.on('Tracing.dataCollected', collect)
  await page.mouse.move(from, y)
  await page.mouse.down()
  await session.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['disabled-by-default-devtools.timeline.frame', 'devtools.timeline.frame'] } })
  for (let i = 0; i < DRAG_MOVES; i++) await page.mouse.move(from + Math.sin(i / 12) * 220, y)
  const finished = new Promise((resolve) => session.once('Tracing.tracingComplete', resolve))
  await session.send('Tracing.end')
  await finished
  session.off('Tracing.dataCollected', collect)
  await page.mouse.up()
  const times = drawn.toSorted((x, z) => x - z)
  const gaps = times.slice(1).map((time, i) => time - times[i]).toSorted((x, z) => x - z)
  return { middle: gaps[Math.floor(gaps.length / 2)], p95: gaps[Math.floor(gaps.length * 0.95)], longest: gaps.at(-1) }
}

async function drag({ url }) {
  const chrome = await launchChrome()
  try {
    const { page, session } = await openPage(chrome.browser, { init: watchIntake })
    await page.goto(url)
    const files = (await albumFiles()).slice(0, 6)
    await page.getByTestId('files-input').setInputFiles(files)
    await page.waitForFunction(() => window.finishedAt)
    await page.evaluate(() => document.querySelector('[data-pair] > button').click())
    await photosReady(page)
    await page.keyboard.press('v')
    const stage = await page.getByTestId('stage').boundingBox()
    const [x, y] = [stage.x + stage.width / 2, stage.y + stage.height / 2]
    await page.waitForTimeout(1200)
    const fitted = await dragFrames(page, session, x, y)
    await page.keyboard.press('1')
    await page.waitForTimeout(1200)
    const actual = await dragFrames(page, session, x, y)
    const panned = await dragFrames(page, session, x - 250, y)
    return {
      '맞춤 바 끌기 p95 ms': fitted.p95, '맞춤 바 끌기 최대 ms': fitted.longest,
      '100% 바 끌기 p95 ms': actual.p95, '100% 바 끌기 최대 ms': actual.longest,
      '100% 사진 끌기 p95 ms': panned.p95, '100% 사진 끌기 최대 ms': panned.longest,
    }
  } finally {
    await chrome.close()
  }
}

async function memory({ url }) {
  const chrome = await launchChrome()
  try {
    const { page } = await openPage(chrome.browser, { init: watchIntake })
    await page.goto(url)
    await addAlbum(page)
    await page.evaluate(() => document.querySelector('[data-pair] > button').click())
    const walk = async () => {
      for (const key of ['ArrowRight', 'ArrowLeft']) {
        for (let i = 1; i < PAIRS; i++) {
          await page.keyboard.press(key)
          await photosReady(page)
          await page.waitForTimeout(100)
        }
      }
      return chrome.memory()
    }
    const first = await walk()
    await walk()
    const third = await walk()
    await page.waitForTimeout(3000)
    const resting = await chrome.memory()
    await page.getByRole('button', { name: '닫기' }).click()
    await page.getByRole('button', { name: '사진 비우기' }).click()
    await page.waitForTimeout(3000)
    const cleared = await chrome.memory()
    return { '한 번 오간 뒤 MB': first.now, '세 번 오간 뒤 MB': third.now, '잠시 쉰 뒤 MB': resting.now, '넘겨 보는 중 최대 MB': third.peak, '비운 뒤 MB': cleared.now }
  } finally {
    await chrome.close()
  }
}

export const SUITES = {
  load: (app) => load(app, { network: undefined, cpu: 1 }),
  'load-slow': (app) => load(app, { network: SLOW_4G, cpu: 4 }),
  demo,
  intake,
  viewer,
  drag,
  memory,
}
