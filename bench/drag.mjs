import { drawSynthetic } from '../e2e/support/synthetic.mjs'
import { analyzeInApp, launchMeasured, percentile } from './support.mjs'

const MOVES = 180
const files = process.argv.slice(2)
const app = await launchMeasured({ channel: 'chromium', args: ['--use-angle=metal', '--enable-gpu-rasterization'] })

try {
  const photos = files.length > 0 ? files : await drawSynthetic(app.browser, ({ createPair }) => createPair({ brightness: 1.1, saturation: 1.1 }, { width: 5800, height: 3869 }))
  const { page } = await analyzeInApp(app, photos)
  await page.getByRole('button', { name: /비교 열기/ }).click()
  await page.waitForFunction(() => [...document.querySelectorAll('.photo-plane > img')].every((image) => image.complete && image.naturalWidth > 0))
  await page.keyboard.press('v')
  const stage = await page.getByTestId('stage').boundingBox()
  const middle = { x: stage.x + stage.width / 2, y: stage.y + stage.height / 2 }
  const rows = {}
  for (const [zoom, key] of [['맞춤', '0'], ['100%', '1']]) {
    await page.keyboard.press(key)
    await page.waitForTimeout(600)
    rows[`${zoom} 바 끌기`] = await dragAndTime(page, middle, middle.y)
    if (key === '1') rows[`${zoom} 사진 끌기`] = await dragAndTime(page, { x: middle.x - 250, y: middle.y }, middle.y)
  }
  console.table(rows)
  console.log(await page.evaluate(() => {
    const gl = new OffscreenCanvas(1, 1).getContext('webgl')
    return gl ? gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL) : 'GPU 없음'
  }))
} finally {
  await app.close()
}

async function dragAndTime(page, from, y) {
  const session = await page.context().newCDPSession(page)
  const drawn = []
  session.on('Tracing.dataCollected', ({ value }) => drawn.push(...value.filter(({ name }) => name === 'DrawFrame').map(({ ts }) => ts / 1000)))
  await page.mouse.move(from.x, y)
  await page.mouse.down()
  await session.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['disabled-by-default-devtools.timeline.frame', 'devtools.timeline.frame'] } })
  await page.evaluate(() => {
    window.frameTimes = []
    const tick = (now) => {
      window.frameTimes.push(now)
      window.frameRequest = requestAnimationFrame(tick)
    }
    window.frameRequest = requestAnimationFrame(tick)
  })
  for (let i = 0; i < MOVES; i++) await page.mouse.move(from.x + Math.sin(i / 12) * 220, y)
  const scripted = await page.evaluate(() => {
    cancelAnimationFrame(window.frameRequest)
    return window.frameTimes
  })
  const finished = new Promise((resolve) => session.once('Tracing.tracingComplete', resolve))
  await session.send('Tracing.end')
  await finished
  await page.mouse.up()
  const [script, draw] = [gaps(scripted), gaps(drawn)]
  return { '프레임 수': script.length, '중앙값 ms': show(script, 0.5), 'p95 ms': show(script, 0.95), '최대 ms': show(script, 1), '그리기 수': draw.length, '그리기 p95 ms': show(draw, 0.95), '그리기 최대 ms': show(draw, 1) }
}

function gaps(times) {
  return times.toSorted((first, second) => first - second).slice(1).map((time, i, later) => time - (i === 0 ? Math.min(...times) : later[i - 1]))
}

function show(values, share) {
  return values.length > 0 ? Number(percentile(values, share).toFixed(1)) : null
}
