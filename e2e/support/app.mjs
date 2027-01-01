import assert from 'node:assert/strict'
import { after, before } from 'node:test'
import { chromium } from 'playwright-core'
import { serveBuiltApp } from './server.mjs'
import { drawSynthetic } from './synthetic.mjs'

export const DESKTOP = { width: 1440, height: 900 }
export const PHONE = { width: 390, height: 844 }

export function startApp() {
  let browser
  let server
  before(async () => {
    server = await serveBuiltApp()
    browser = await chromium.launch()
  })
  after(async () => {
    await browser?.close()
    server?.close()
  })
  return {
    open: (options = {}) => openApp(browser, server.url, options),
    draw: (draw, argument) => drawSynthetic(browser, draw, argument),
  }
}

export async function openApp(browser, url, options) {
  const context = await browser.newContext({ viewport: DESKTOP, locale: 'ko-KR', reducedMotion: 'reduce', ...options })
  const page = await context.newPage()
  const problems = []
  const outside = []
  page.on('pageerror', (error) => problems.push(String(error)))
  page.on('console', (message) => {
    if (['error', 'warning'].includes(message.type())) problems.push(message.text())
  })
  context.on('request', (request) => {
    if (!request.url().startsWith(url) && !/^(blob|data):/.test(request.url())) outside.push(request.url())
  })
  await page.goto(url)
  await page.locator('#root > *').first().waitFor()
  return {
    page,
    context,
    outside,
    finish: async () => {
      await context.close()
      assert.deepEqual(problems, [])
      assert.deepEqual(outside, [])
    },
  }
}

export async function openDemo(page) {
  await page.getByRole('button', { name: '데모 보기' }).click()
  await page.getByRole('tab', { name: /^전체/ }).waitFor()
  await waitUntilMatched(page)
}

export async function waitUntilMatched(page) {
  await page.getByRole('progressbar').waitFor({ state: 'detached', timeout: 60_000 })
}

export async function openPair(page, name) {
  await page.getByRole('button', { name: `${name} 비교 열기` }).first().click()
  await page.getByRole('dialog').waitFor()
  await photosLoaded(page)
}

export async function photosLoaded(page) {
  await page.waitForFunction(() => {
    const planes = [...document.querySelectorAll('[role=dialog] .photo-plane')]
    return planes.length === 2 && planes.every((plane) => {
      const isLoaded = plane.querySelector('img').naturalWidth > 0
      return plane.hasAttribute('data-full') ? isLoaded : plane.querySelector('canvas')?.width > 0
    })
  })
}

export async function fullPhotosLoaded(page) {
  await page.waitForFunction(() => {
    const planes = [...document.querySelectorAll('[role=dialog] .photo-plane')]
    return planes.length === 2 && planes.every((plane) => plane.hasAttribute('data-full') && plane.querySelector('img').naturalWidth > 0)
  })
}

export async function addFiles(page, files) {
  await page.getByTestId('files-input').setInputFiles(files)
  await page.getByRole('tab', { name: /^전체/ }).or(page.getByRole('alert')).first().waitFor({ timeout: 60_000 })
  await waitUntilMatched(page)
}

export const counts = async (page) => (await page.getByRole('tab').allTextContents()).map((text) => Number(/\d+/.exec(text)[0]))

export const planeMatrix = (page, name) =>
  page.getByTestId(`${name}-pane`).locator('.photo-plane').evaluate((plane) => {
    const { a, b, c, d, e, f } = new DOMMatrix(getComputedStyle(plane).transform)
    return { a, b, c, d, e, f }
  })

export const place = ({ a, b, c, d, e, f }, x, y) => [a * x + c * y + e, b * x + d * y + f]
