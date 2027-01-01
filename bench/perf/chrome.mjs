import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { chromium } from 'playwright-core'

const run = promisify(execFile)
const UNITS = { KB: 1 / 1024, MB: 1, GB: 1024 }

export async function launchChrome() {
  const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=metal', '--enable-gpu-rasterization'] })
  const session = await browser.newBrowserCDPSession()
  return {
    browser,
    close: () => browser.close(),
    memory: async () => {
      const { processInfo } = await session.send('SystemInfo.getProcessInfo')
      const ids = processInfo.filter(({ type }) => type === 'renderer' || type === 'GPU').map(({ id }) => String(id))
      const { stdout } = await run('footprint', ids, { maxBuffer: 1e8 })
      const total = (label) => [...stdout.matchAll(new RegExp(`${label}: ([\\d.]+) (KB|MB|GB)`, 'g'))].reduce((sum, [, size, unit]) => sum + size * UNITS[unit], 0)
      return { now: Math.round(total('phys_footprint')), peak: Math.round(total('phys_footprint_peak')) }
    },
  }
}

export async function openPage(browser, { init, network, cpu = 1, viewport = { width: 1440, height: 900 } } = {}) {
  const context = await browser.newContext({ locale: 'ko-KR', viewport, deviceScaleFactor: 2 })
  if (init) await context.addInitScript(init)
  const page = await context.newPage()
  const session = await context.newCDPSession(page)
  let received = 0
  await session.send('Network.enable')
  session.on('Network.loadingFinished', ({ encodedDataLength }) => {
    received += encodedDataLength
  })
  if (network) await session.send('Network.emulateNetworkConditions', { offline: false, ...network })
  if (cpu > 1) await session.send('Emulation.setCPUThrottlingRate', { rate: cpu })
  return { page, context, session, received: () => received }
}
