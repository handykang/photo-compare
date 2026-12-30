import { shortlist } from '../matching/shortlist.ts'
import type { AnalyzedPhoto, ComparedPair, PhotoPair, ScannedPair } from './protocol.ts'
import { WorkerPool, WorkerStoppedError } from './worker-pool.ts'
import AnalysisWorker from './worker.ts?worker&inline'

const MAX_WORKERS = 3
const PAIRS_PER_TASK = 24

export class Analyzer {
  readonly #pool = new WorkerPool(Math.max(1, Math.min(MAX_WORKERS, navigator.hardwareConcurrency - 1)), () => new AnalysisWorker())
  readonly #learned: string[] = []
  readonly #scanned: ScannedPair[] = []
  readonly #compared = new Map<string, ComparedPair>()

  async analyze(files: readonly File[], onDone: (file: File, result: AnalyzedPhoto | null) => void) {
    await this.#pool.spread(files, async (file, lane) => {
      onDone(file, await this.#pool.run(lane, 'analyze', file).catch(nullIfUnreadable))
    })
  }

  async match(added: readonly AnalyzedPhoto[], onProgress: (share: number) => void): Promise<ComparedPair[]> {
    await this.#pool.runOnAll('learn', added.map(({ id, features }) => ({ id, features })))
    const unscanned = added.flatMap(({ id }, i) => [...this.#learned, ...added.slice(0, i).map((photo) => photo.id)].map((other) => inFixedOrder({ a: other, b: id })))
    this.#learned.push(...added.map(({ id }) => id))
    this.#scanned.push(...(await this.#inChunks('scan', unscanned, () => {})))
    const promising = this.#promisingPairs().filter((pair) => !this.#compared.has(keyOf(pair)))
    for (const pair of await this.#inChunks('compare', promising, onProgress)) this.#compared.set(keyOf(pair), pair)
    return [...this.#compared.values()]
  }

  async compare(pair: PhotoPair): Promise<ComparedPair> {
    const ordered = inFixedOrder(pair)
    const cached = this.#compared.get(keyOf(ordered))
    if (cached) return cached
    const [compared] = await this.#pool.run(0, 'compare', [ordered])
    this.#compared.set(keyOf(ordered), compared!)
    return compared!
  }

  close() {
    this.#pool.close()
  }

  #promisingPairs(): ScannedPair[] {
    const indexOf = new Map(this.#learned.map((id, i) => [id, i]))
    const scanned = this.#scanned.toSorted((x, y) => (keyOf(x) < keyOf(y) ? -1 : 1))
    const edges = scanned.map((pair) => ({ ...pair, a: indexOf.get(pair.a)!, b: indexOf.get(pair.b)! }))
    return shortlist(this.#learned.length, edges).map((edge) => ({ ...edge, a: this.#learned[edge.a]!, b: this.#learned[edge.b]! }))
  }

  async #inChunks<Name extends 'scan' | 'compare'>(name: Name, pairs: readonly (Name extends 'scan' ? PhotoPair : ScannedPair)[], onProgress: (share: number) => void) {
    const chunks = Array.from({ length: Math.ceil(pairs.length / PAIRS_PER_TASK) }, (_, i) => pairs.slice(i * PAIRS_PER_TASK, (i + 1) * PAIRS_PER_TASK))
    const results: (Name extends 'scan' ? ScannedPair : ComparedPair)[] = []
    let done = 0
    await this.#pool.spread(chunks, async (chunk, lane) => {
      const output = await this.#pool.run(lane, name, chunk as never)
      results.push(...(output as typeof results))
      onProgress(++done / chunks.length)
    })
    return results
  }
}

function nullIfUnreadable(error: unknown): null {
  if (error instanceof WorkerStoppedError) throw error
  return null
}

function inFixedOrder({ a, b }: PhotoPair): PhotoPair {
  return a < b ? { a, b } : { a: b, b: a }
}

function keyOf({ a, b }: PhotoPair): string {
  return `${a}|${b}`
}
