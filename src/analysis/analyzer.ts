import type { PhotoFeatures } from '../matching/features.ts'
import { shortlist } from '../matching/shortlist.ts'
import { pairKey } from '../pair-key.ts'
import { canDecodeReduced } from '../photos/decode-photo.ts'
import type { AnalyzedPhoto, ComparedPair, PhotoPair, ScannedPair } from './protocol.ts'
import { WorkerPool, WorkerStoppedError } from './worker-pool.ts'
import AnalysisWorker from './worker.ts?worker&inline'

const MAX_WORKERS = 6
const MAX_WORKERS_DECODING_WHOLE = 3
const CORES_LEFT_FOR_SCREEN = 2
const PAIRS_PER_SCAN = 64
const PAIRS_PER_COMPARE = 4
const EARLY_CANDIDATES = 3
const EARLY_INLIERS = 20

export type Reading = AnalyzedPhoto | 'unreadable' | 'duplicate'

export interface AnalysisWatcher {
  readonly onRead: (file: File, reading: Reading) => void
  readonly onEarlyCompared: (compared: readonly ComparedPair[]) => void
  readonly onProgress: (share: number) => void
}

export class Analyzer {
  readonly #features = new Map<string, PhotoFeatures>()
  readonly #scanned: ScannedPair[] = []
  readonly #compared = new Map<string, ComparedPair>()
  readonly #pools = new Set<WorkerPool>()
  #isClosed = false

  async add(files: readonly File[], { onRead, onEarlyCompared, onProgress }: AnalysisWatcher): Promise<ComparedPair[]> {
    return this.#withPool(Math.min(files.length, workersForAlbum()), [...this.#features.keys()], async (pool) => {
      await Promise.all(files.map(async (file) => {
        const reading = await this.#read(pool, file)
        onRead(file, reading)
        if (typeof reading === 'string') return
        const neighbours = await this.#scanAgainstOthers(pool, reading)
        if (neighbours.length === 0) return
        await this.#compareAll(pool, neighbours)
        onEarlyCompared([...this.#compared.values()])
      }))
      const promising = this.#promisingPairs()
      await this.#compareAll(pool, promising, onProgress)
      return promising.map((pair) => this.#compared.get(keyOf(pair))!)
    })
  }

  async compare(pair: PhotoPair): Promise<ComparedPair> {
    const ordered = inFixedOrder(pair)
    const known = this.#compared.get(keyOf(ordered))
    if (known) return known
    await this.#withPool(1, [ordered.a, ordered.b], (pool) => this.#compareAll(pool, [ordered]))
    return this.#compared.get(keyOf(ordered))!
  }

  close() {
    this.#isClosed = true
    for (const pool of this.#pools) pool.close()
  }

  async #withPool<Result>(size: number, ids: readonly string[], work: (pool: WorkerPool) => Promise<Result>): Promise<Result> {
    if (this.#isClosed) throw new WorkerStoppedError('closed')
    const pool = new WorkerPool(size, () => new AnalysisWorker())
    this.#pools.add(pool)
    try {
      pool.tellAll('learn', ids.map((id) => [id, this.#features.get(id)!]))
      return await work(pool)
    } finally {
      pool.close()
      this.#pools.delete(pool)
    }
  }

  async #read(pool: WorkerPool, file: File): Promise<Reading> {
    const photo = await pool.run('analyze', file).catch(nullIfUnreadable)
    if (!photo) return 'unreadable'
    return this.#features.has(photo.id) ? 'duplicate' : photo
  }

  async #scanAgainstOthers(pool: WorkerPool, { id, features }: AnalyzedPhoto): Promise<ScannedPair[]> {
    const pairs = [...this.#features.keys()].map((other) => inFixedOrder({ a: other, b: id }))
    this.#features.set(id, features)
    pool.tellAll('learn', [[id, features]])
    const scanned = (await Promise.all(chunksOf(pairs, PAIRS_PER_SCAN).map((chunk) => pool.run('scan', chunk, 'now')))).flat()
    this.#scanned.push(...scanned)
    return scanned
      .filter(({ agreement }) => agreement.inliers >= EARLY_INLIERS)
      .toSorted((x, y) => y.agreement.inliers - x.agreement.inliers)
      .slice(0, EARLY_CANDIDATES)
  }

  async #compareAll(pool: WorkerPool, pairs: readonly (PhotoPair | ScannedPair)[], onProgress?: (share: number) => void) {
    const chunks = chunksOf(pairs.filter((pair) => !this.#compared.has(keyOf(pair))), PAIRS_PER_COMPARE)
    let done = 0
    await Promise.all(chunks.map(async (chunk) => {
      for (const compared of await pool.run('compare', chunk, 'now')) this.#compared.set(keyOf(compared), compared)
      onProgress?.(++done / chunks.length)
    }))
  }

  #promisingPairs(): ScannedPair[] {
    const ids = [...this.#features.keys()].toSorted()
    const indexOf = new Map(ids.map((id, i) => [id, i]))
    const scanned = this.#scanned.toSorted((x, y) => (keyOf(x) < keyOf(y) ? -1 : 1))
    const edges = scanned.map((pair) => ({ ...pair, a: indexOf.get(pair.a)!, b: indexOf.get(pair.b)! }))
    return shortlist(ids.length, edges).map((edge) => ({ ...edge, a: ids[edge.a]!, b: ids[edge.b]! }))
  }
}

function workersForAlbum(): number {
  return Math.max(1, Math.min(canDecodeReduced() ? MAX_WORKERS : MAX_WORKERS_DECODING_WHOLE, navigator.hardwareConcurrency - CORES_LEFT_FOR_SCREEN))
}

function nullIfUnreadable(error: unknown): null {
  if (error instanceof WorkerStoppedError) throw error
  return null
}

function chunksOf<Item>(items: readonly Item[], size: number): Item[][] {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size))
}

function inFixedOrder({ a, b }: PhotoPair): PhotoPair {
  return a < b ? { a, b } : { a: b, b: a }
}

function keyOf({ a, b }: PhotoPair): string {
  return pairKey(a, b)
}
