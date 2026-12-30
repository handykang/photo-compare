import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DESKTOP, openDemo, openPair, PHONE, startApp } from './support/app.mjs'

const app = startApp()

for (const [label, viewport] of [['1440', DESKTOP], ['390', PHONE]]) {
  for (const colorScheme of ['light', 'dark']) {
    test(`${label} ${colorScheme}: 모든 화면이 넘치지 않고 조작할 것마다 이름과 충분한 대비가 있다`, async () => {
      const { page, finish } = await app.open({ viewport, colorScheme })
      const found = []
      const inspect = async (screen) => found.push(...(await page.evaluate(inspectScreen)).map((problem) => `${screen}: ${problem}`))

      await inspect('넣기')
      await openDemo(page)
      await inspect('결과')
      await page.getByRole('tab', { name: /짝 확인/ }).click()
      await page.getByRole('button', { name: /^짝 없음/ }).click()
      await inspect('확인 필요')
      await page.getByRole('tab', { name: /전체/ }).click()
      await openPair(page, '데모-02-보정.jpg')
      await inspect('나란히')
      await page.keyboard.press('v')
      await page.getByRole('button', { name: '재수정 필요' }).click()
      await inspect('분할')
      await page.getByRole('button', { name: '닫기' }).click()
      await page.getByRole('tab', { name: /재수정/ }).click()
      await inspect('재수정')

      assert.deepEqual(found, [])
      assert.equal(await page.evaluate(() => document.documentElement.classList.contains('dark')), colorScheme === 'dark')
      await finish()
    })
  }
}

test('테마 버튼으로 바꾼 값은 새로고침해도 남고, 기기 설정과 같게 돌리면 다시 기기를 따른다', async () => {
  const { page, finish } = await app.open({ colorScheme: 'light' })
  const isDark = () => page.evaluate(() => document.documentElement.classList.contains('dark'))
  await page.getByRole('button', { name: '어두운 테마' }).click()
  await page.reload()
  assert.equal(await isDark(), true)
  await page.getByRole('button', { name: '밝은 테마' }).click()
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.getByRole('button', { name: '밝은 테마' }).waitFor()
  assert.equal(await isDark(), true)
  await finish()
})

test('키보드만으로 데모를 열고 비교하고 닫으면 원래 자리로 포커스가 돌아온다', async () => {
  const { page, finish } = await app.open()
  await page.getByRole('button', { name: '데모 보기' }).focus()
  await page.keyboard.press('Enter')
  const card = page.getByRole('button', { name: '데모-03-보정.jpg 비교 열기' })
  await card.waitFor()
  await card.focus()
  await page.keyboard.press('Enter')
  await page.getByRole('dialog').waitFor()
  await page.keyboard.press('Tab')
  assert.equal(await page.evaluate(() => document.activeElement.closest('[role=dialog]') !== null), true)
  await page.keyboard.press('Escape')
  await page.getByRole('dialog').waitFor({ state: 'detached' })
  assert.equal(await card.evaluate((element) => element === document.activeElement), true)
  await finish()
})

function inspectScreen() {
  const problems = []
  const overflow = document.documentElement.scrollWidth - window.innerWidth
  if (overflow > 0) problems.push(`가로로 ${overflow}px 넘침`)
  const root = document.querySelector('[role=dialog]') ?? document.body
  const canvas = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })
  const toRgba = (color) => {
    canvas.clearRect(0, 0, 1, 1)
    canvas.fillStyle = color
    canvas.fillRect(0, 0, 1, 1)
    const [r, g, b, a] = canvas.getImageData(0, 0, 1, 1).data
    return [r, g, b, a / 255]
  }
  const over = ([r, g, b, a], below) => [r, g, b].map((v, i) => v * a + below[i] * (1 - a))
  const backdrop = (element) => {
    const chain = []
    for (let node = element; node; node = node.parentElement) chain.unshift(toRgba(getComputedStyle(node).backgroundColor))
    return chain.reduce((below, color) => over(color, below), [255, 255, 255])
  }
  const luminance = (rgb) => {
    const [r, g, b] = rgb.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  for (const element of root.querySelectorAll('button, input, [role=slider]')) {
    if (!element.checkVisibility()) continue
    const { width, height, left, right } = element.getBoundingClientRect()
    const name = element.getAttribute('aria-label') ?? element.textContent.trim()
    if (!name) problems.push(`이름 없음 ${element.outerHTML.slice(0, 80)}`)
    if (left < -1 || right > window.innerWidth + 1) problems.push(`화면 밖 ${name}`)
    if (element.getAttribute('role') !== 'slider' && (width < 24 || height < 24)) problems.push(`너무 작음 ${name} ${width}x${height}`)
  }
  const texts = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  while (texts.nextNode()) {
    const element = texts.currentNode.parentElement
    if (!texts.currentNode.data.trim() || !element.checkVisibility({ opacityProperty: true }) || element.closest(':disabled, script, style, [aria-hidden=true]')) continue
    const below = backdrop(element)
    const text = over(toRgba(getComputedStyle(element).color), below)
    const [bright, dark] = [luminance(text), luminance(below)].toSorted((x, y) => y - x)
    const contrast = (bright + 0.05) / (dark + 0.05)
    if (contrast < 4.5) problems.push(`대비 ${contrast.toFixed(2)} ${texts.currentNode.data.trim().slice(0, 20)}`)
  }
  return problems
}
