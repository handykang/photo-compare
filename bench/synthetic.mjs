import { contentIdOf } from '../src/analysis/content-id.ts'
import { drawSynthetic } from '../e2e/support/synthetic.mjs'
import { analyzeInApp, launchMeasured } from './support.mjs'

const CASES = ['color', 'crop', 'tilt', 'resize', 'mixed', 'blackwhite', 'quarter-turn', 'heavy-crop', 'unpaired-burst', 'lonely-burst', 'expression-only']
const PARALLEL = 3
const seeds = (process.argv[2] ?? '11,12').split(',').map(Number)

const app = await launchMeasured()
const jobs = CASES.flatMap((name) => seeds.map((seed) => ({ name, seed })))
const totals = new Map(CASES.map((name) => [name, { '정답 짝': 0, '확정·맞음': 0, '확정·틀림': 0, '확인 필요·맞음': 0, '확인 필요·틀림': 0, '짝 없음으로 놓침': 0 }]))
let external = 0

async function measure({ name, seed }) {
  const files = await drawSynthetic(app.browser, ({ createCase }, input) => createCase(input.name, input.seed), { name, seed })
  const shotOf = new Map(await Promise.all(files.map(async (file) => [await contentIdOf(new Blob([file.buffer])), file.name.replace(/\.\w+$/, '')])))
  const shots = [...shotOf.values()]
  const expected = shots.length - new Set(shots).size
  const result = await analyzeInApp(app, files.map((file, i) => ({ ...file, name: `${i}.jpg` })))
  await result.context.close()
  const total = totals.get(name)
  const found = { right: 0 }
  for (const { ids, needsCheck } of result.pairs) {
    const isRight = shotOf.get(ids[0]) === shotOf.get(ids[1])
    total[`${needsCheck ? '확인 필요' : '확정'}·${isRight ? '맞음' : '틀림'}`]++
    if (isRight) found.right++
  }
  total['정답 짝'] += expected
  total['짝 없음으로 놓침'] += expected - found.right
  external += result.external
}

try {
  await Promise.all(Array.from({ length: PARALLEL }, async () => {
    while (jobs.length > 0) await measure(jobs.shift())
  }))
  console.table(Object.fromEntries(totals))
  console.log(`외부 요청 ${external + app.outside.length}건, seed ${seeds.join(', ')}`)
} finally {
  await app.close()
}
