import { writeFile } from 'node:fs/promises'
import { parseArgs } from 'node:util'
import { serveCompressed } from './server.mjs'
import { SUITES } from './suites.mjs'

const { values } = parseArgs({
  options: {
    build: { type: 'string', multiple: true, default: ['dist=dist'] },
    suite: { type: 'string', multiple: true, default: Object.keys(SUITES) },
    runs: { type: 'string', default: '3' },
    out: { type: 'string' },
  },
})

const builds = await Promise.all(values.build.map(async (option) => {
  const [name, folder] = option.split('=')
  return { name, app: await serveCompressed(folder) }
}))

const results = {}
for (const suite of values.suite) {
  for (let run = 0; run < Number(values.runs); run++) {
    const order = run % 2 === 0 ? builds : builds.toReversed()
    for (const { name, app } of order) {
      for (const [metric, value] of Object.entries(await SUITES[suite](app))) {
        const row = ((results[suite] ??= {})[metric] ??= {})
        ;(row[name] ??= []).push(Number(value.toFixed(1)))
      }
    }
  }
}

for (const { app } of builds) app.close()
if (values.out) await writeFile(values.out, `${JSON.stringify(results, null, 2)}\n`)

const describe = (samples) => {
  const ordered = samples.toSorted((x, y) => x - y)
  return `${ordered[Math.floor(ordered.length / 2)]} (${ordered[0]}~${ordered.at(-1)})`
}
for (const [suite, metrics] of Object.entries(results)) {
  console.log(suite)
  console.table(Object.fromEntries(Object.entries(metrics).map(([metric, byBuild]) => [metric, Object.fromEntries(Object.entries(byBuild).map(([name, samples]) => [name, describe(samples)]))])))
}
