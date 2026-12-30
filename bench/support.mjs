import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { chromium } from 'playwright-core'
import { serveBuiltApp } from '../e2e/support/server.mjs'

export async function launchMeasured(launchOptions = {}) {
  const outside = []
  const proxy = createServer((request, response) => {
    outside.push(request.url)
    response.writeHead(502).end()
  })
  proxy.on('connect', (request, socket) => {
    outside.push(request.url)
    socket.end('HTTP/1.1 502 Bad Gateway\r\n\r\n')
  })
  await new Promise((resolve) => proxy.listen(0, '127.0.0.1', resolve))
  const app = await serveBuiltApp()
  const browser = await chromium.launch({ proxy: { server: `http://127.0.0.1:${proxy.address().port}`, bypass: '127.0.0.1' }, ...launchOptions })
  return {
    browser,
    outside,
    url: app.url,
    close: async () => {
      await browser.close()
      app.close()
      proxy.close()
    },
  }
}

export async function analyzeInApp({ browser, url }, files, { trackMemory = false } = {}) {
  const context = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 } })
  const requests = []
  context.on('request', (request) => requests.push(request.url()))
  await context.addInitScript(() => {
    window.comparedPairs = []
    const NativeWorker = window.Worker
    window.Worker = class extends NativeWorker {
      constructor(...input) {
        super(...input)
        this.addEventListener('message', ({ data }) => {
          if (Array.isArray(data.output) && data.output[0]?.detail !== undefined) window.comparedPairs.push(...data.output)
        })
      }
    }
  })
  const page = await context.newPage()
  await page.goto(url)
  const memory = trackMemory ? watchMemory() : null
  const startedAt = performance.now()
  await page.getByTestId('files-input').setInputFiles(files)
  await page.getByRole('progressbar').waitFor()
  await page.getByRole('progressbar').waitFor({ state: 'detached', timeout: 300_000 })
  await page.locator('[data-pair], [aria-label="보기"]').first().waitFor()
  const milliseconds = Math.round(performance.now() - startedAt)
  const peakMegabytes = memory?.stop()
  const pairs = await page.locator('[data-pair]').evaluateAll((cards) =>
    cards.map(({ dataset }) => ({ ids: dataset.pair.split('|'), originalId: dataset.original, needsCheck: dataset.check === 'true' })))
  const compared = await page.evaluate(() => window.comparedPairs.map(({ a, b, score, detail }) => ({ a, b, score, detail })))
  return { page, context, pairs, compared, milliseconds, peakMegabytes, external: requests.filter((address) => !address.startsWith(url) && !/^(blob|data):/.test(address)).length }
}

function watchMemory() {
  let peak = 0
  const sample = () => {
    peak = Math.max(peak, residentMegabytes(process.pid))
  }
  const timer = setInterval(sample, 250)
  return {
    stop: () => {
      clearInterval(timer)
      sample()
      return Math.round(peak)
    },
  }
}

function residentMegabytes(root) {
  const rows = execFileSync('ps', ['-axo', 'pid=,ppid=,rss=']).toString().trim().split('\n').map((row) => row.trim().split(/\s+/).map(Number))
  const family = new Set([root])
  for (let grown = true; grown; ) {
    grown = false
    for (const [pid, parent] of rows) {
      if (!family.has(pid) && family.has(parent)) {
        family.add(pid)
        grown = true
      }
    }
  }
  return rows.reduce((sum, [pid, , rss]) => (family.has(pid) && pid !== root ? sum + rss / 1024 : sum), 0)
}

export function percentile(values, share) {
  const ordered = values.toSorted((x, y) => x - y)
  return ordered[Math.min(ordered.length - 1, Math.floor(share * ordered.length))]
}
