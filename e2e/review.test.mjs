import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addFiles, counts, openDemo, openPair, startApp } from './support/app.mjs'

const app = startApp()

test('데모를 짝짓고, 확인 필요를 고쳐 잇고, 검수하고, 재수정 글을 복사한다', async () => {
  const { page, context, finish } = await app.open()
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await openDemo(page)
  assert.deepEqual(await counts(page), [6, 3, 0])

  await page.getByRole('tab', { name: /짝 확인/ }).click()
  await page.getByRole('button', { name: /데모-05\.jpg/ }).click()
  await page.getByRole('button', { name: /데모-05-보정\.jpg$/ }).last().click()
  await page.getByRole('button', { name: '잇기' }).click()
  await page.getByRole('button', { name: /^짝 없음 데모-06\.jpg/ }).click()
  await page.getByRole('button', { name: /^짝 없음 데모-06-보정\.jpg/ }).click()
  await page.getByRole('button', { name: '잇기' }).click()
  assert.deepEqual(await counts(page), [6, 1, 0])

  await page.getByRole('tab', { name: /전체/ }).click()
  await openPair(page, '데모-05-보정.jpg')
  await page.getByRole('button', { name: '재수정 필요' }).click()
  await page.getByRole('textbox', { name: '메모', exact: true }).fill('턱선을 원본처럼')
  await page.keyboard.press('Escape')
  await page.getByRole('dialog').waitFor({ state: 'detached' })

  await page.getByRole('tab', { name: /재수정/ }).click()
  await page.getByRole('button', { name: '목록 복사' }).click()
  await page.getByText('복사됨').waitFor()
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), '재수정 요청 1장\n\n1. 데모-05-보정.jpg - 턱선을 원본처럼')
  await finish()
})

test('새로고침하고 같은 파일을 이름만 바꿔 다시 넣어도 검수가 이어지고, 지우면 사라진다', async () => {
  const { page, finish } = await app.open()
  const files = await app.draw(({ createPair }) => createPair({ brightness: 1.1 }))
  await addFiles(page, files)
  await openPair(page, '장면-보정.jpg')
  await page.getByRole('button', { name: '재수정 필요' }).click()
  await page.getByRole('textbox', { name: '메모', exact: true }).fill('손끝')
  await page.getByRole('dialog').getByRole('button', { name: '원본↔수정본 바꾸기' }).click()

  await page.reload()
  const stored = await page.evaluate(() => JSON.stringify(localStorage))
  await page.getByText('저장된 기록 1개 지우기').waitFor()
  await addFiles(page, files.map((file, i) => ({ ...file, name: `새 이름 ${i}.jpg` })))

  assert.doesNotMatch(stored, /장면|jpg|blob|data:/)
  assert.deepEqual(await counts(page), [1, 0, 1])
  await page.getByRole('button', { name: '새 이름 0.jpg 비교 열기' }).waitFor()
  await page.getByText('손끝').waitFor()
  await page.getByRole('button', { name: '저장된 기록 1개 지우기' }).click()
  await page.getByRole('button', { name: '한 번 더 누르면 지움' }).click()
  await page.getByRole('button', { name: '새 이름 1.jpg 비교 열기' }).waitFor()
  assert.deepEqual(await counts(page), [1, 0, 0])
  assert.equal(await page.evaluate(() => localStorage.length), 0)
  await finish()
})

test('짝을 풀면 짝 없음이 되고, 전체 바꾸기는 모든 쌍의 원본과 수정본을 바꾼다', async () => {
  const { page, finish } = await app.open()
  await openDemo(page)
  const names = () => page.getByRole('button', { name: /비교 열기$/ }).evaluateAll((buttons) => buttons.map((button) => button.getAttribute('aria-label')).toSorted())
  const before = await names()

  await page.getByRole('button', { name: '전체 원본↔수정본 바꾸기' }).click()
  await page.getByRole('button', { name: '데모-01.jpg 비교 열기' }).waitFor()
  assert.equal((await names()).filter((name) => before.includes(name)).length, 0)
  await page.getByRole('button', { name: '전체 원본↔수정본 바꾸기' }).click()
  await page.getByRole('button', { name: '데모-01-보정.jpg 비교 열기' }).waitFor()
  assert.deepEqual(await names(), before)

  await page.getByRole('button', { name: '짝 풀기' }).first().click()
  assert.deepEqual(await counts(page), [5, 5, 0])
  await finish()
})

test('재수정 목록에서 넘겨 보다가 판정을 꺼도 비교 화면이 그대로 열려 있다', async () => {
  const { page, finish } = await app.open()
  await openDemo(page)
  await openPair(page, '데모-01-보정.jpg')
  for (const position of ['1/6', '2/6']) {
    await page.getByTestId('position').getByText(position).waitFor()
    await page.getByRole('button', { name: '재수정 필요' }).click()
    await page.keyboard.press('ArrowRight')
  }
  await page.getByRole('button', { name: '닫기' }).click()
  await page.getByRole('tab', { name: /재수정/ }).click()
  await openPair(page, '데모-01-보정.jpg')
  await page.keyboard.press('ArrowRight')

  await page.getByRole('button', { name: '재수정 필요' }).click()

  assert.equal(await page.getByRole('dialog', { name: '데모-02-보정.jpg 비교' }).count(), 1)
  assert.equal(await page.getByTestId('position').innerText(), '2/2')
  await page.getByRole('button', { name: '닫기' }).click()
  await page.getByRole('dialog').waitFor({ state: 'detached' })
  assert.deepEqual(await counts(page), [6, 3, 1])
  await finish()
})

test('한글을 조합하던 중의 Esc는 비교 화면을 닫지 않는다', async () => {
  const { page, finish } = await app.open()
  await openDemo(page)
  await openPair(page, '데모-01-보정.jpg')
  await page.getByRole('textbox', { name: '메모', exact: true }).evaluate((input) =>
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true })))
  await page.keyboard.press('ArrowRight')
  assert.equal(await page.getByTestId('position').innerText(), '2/6')
  await finish()
})
