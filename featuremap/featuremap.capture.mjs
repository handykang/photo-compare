const openDemo = async (page) => {
  await page.getByRole('button', { name: '데모 보기' }).click()
  await page.getByRole('tab', { name: /^전체/ }).waitFor()
}

const openPair = async (page) => {
  await openDemo(page)
  await page.getByRole('button', { name: '데모-02-보정.jpg 비교 열기' }).click()
  await page.waitForFunction(() => [...document.querySelectorAll('.photo-plane')].every((plane) => plane.querySelector('canvas')?.width > 0 || plane.querySelector('img').naturalWidth > 0))
}

const requestRedo = async (page) => {
  await openPair(page)
  await page.getByRole('button', { name: '재수정 필요' }).click()
  await page.getByRole('textbox', { name: '메모', exact: true }).fill('왼쪽 소매 주름을 원본처럼')
  await page.getByRole('button', { name: '닫기' }).click()
  await page.getByRole('tab', { name: /재수정/ }).click()
}

const after = (steps) => ({ afterOpen: ({ page }) => steps(page) })

export default {
  baseUrl: 'http://127.0.0.1:4187',
  theme: 'light',
  cards: {
    result: after(openDemo),
    check: after(async (page) => {
      await openDemo(page)
      await page.getByRole('tab', { name: /짝 확인/ }).click()
    }),
    side: after(openPair),
    split: after(async (page) => {
      await openPair(page)
      await page.getByRole('button', { name: '분할 보기' }).click()
    }),
    redo: after(requestRedo),
  },
}
