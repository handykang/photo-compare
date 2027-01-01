import { Analyzer } from '../analysis/analyzer.ts'
import type { AnalyzedPhoto, ComparedPair, PhotoPair } from '../analysis/protocol.ts'
import { photoIdsOf } from '../pair-key.ts'
import { reasonForFailure } from '../photos/image-format.ts'
import type { Photo, PhotoProblem } from '../photos/photo.ts'
import { proposePairs } from '../review/propose-pairs.ts'
import { EMPTY, type PhotosAction, type PhotosState } from './photos-state.ts'

const PUBLISH_INTERVAL_MS = 60

export class PhotoSession {
  readonly #analyzer = new Analyzer()
  readonly #dispatch: (action: PhotosAction) => void
  readonly #photos = new Map<string, Photo>()
  #settled: Pick<PhotosState, 'photos' | 'proposed'> = EMPTY
  #queue: Promise<void> = Promise.resolve()
  #isClosed = false

  constructor(dispatch: (action: PhotosAction) => void) {
    this.#dispatch = (action) => {
      if (!this.#isClosed) dispatch(action)
    }
  }

  get isClosed() {
    return this.#isClosed
  }

  add(files: readonly File[]) {
    this.#queue = this.#queue.then(() => this.#read(files)).catch(() => {
      this.#dispatch({ type: 'failed' })
      this.close()
    })
  }

  compare(pair: PhotoPair) {
    return this.#analyzer.compare(pair)
  }

  close() {
    this.#isClosed = true
    this.#analyzer.close()
    for (const { thumbnailUrl } of this.#photos.values()) URL.revokeObjectURL(thumbnailUrl)
    this.#photos.clear()
  }

  async #read(files: readonly File[]) {
    if (this.#isClosed) return
    const problems: PhotoProblem[] = []
    let done = 0
    let found: Pick<PhotosState, 'photos' | 'proposed'> = this.#settled
    const publish = throttled(() => this.#dispatch({ type: 'progressed', ...found, progress: { step: 'reading', done, total: files.length } }))
    publish.now()
    const compared = await this.#analyzer.add(files, {
      onRead: (file, reading) => {
        if (this.#isClosed) return
        if (reading === 'duplicate') problems.push({ name: file.name, reason: 'duplicate' })
        else if (reading === 'unreadable') problems.push({ name: file.name, reason: reasonForFailure(file) })
        else this.#remember(file, reading)
        done++
        publish.soon()
      },
      onEarlyCompared: (early) => {
        found = this.#withEarlyPairs(early)
        publish.soon()
      },
      onProgress: (share) => {
        publish.cancel()
        this.#dispatch({ type: 'progressed', ...found, progress: { step: 'matching', share } })
      },
    })
    publish.cancel()
    if (this.#isClosed) return
    const photos = this.#photosInFixedOrder()
    this.#settled = { photos, proposed: proposePairs(photos, compared) }
    this.#dispatch({ type: 'finished', ...this.#settled, problems })
  }

  #remember(file: File, { id, width, height, thumbnail }: AnalyzedPhoto) {
    this.#photos.set(id, { id, file, width, height, thumbnailUrl: URL.createObjectURL(thumbnail) })
  }

  #withEarlyPairs(compared: readonly ComparedPair[]) {
    const certain = proposePairs(this.#photosInFixedOrder(), compared).filter(({ isConfident }) => isConfident)
    const shownIds = new Set([...this.#settled.photos.map(({ id }) => id), ...certain.flatMap(({ key }) => photoIdsOf(key))])
    return { photos: [...this.#photos.values()].filter(({ id }) => shownIds.has(id)), proposed: [...certain, ...this.#settled.proposed] }
  }

  #photosInFixedOrder() {
    return [...this.#photos.values()].toSorted((x, y) => (x.id < y.id ? -1 : 1))
  }
}

function throttled(work: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined
  const cancel = () => {
    clearTimeout(timer)
    timer = undefined
  }
  return {
    now: work,
    cancel,
    soon: () => {
      timer ??= setTimeout(() => {
        timer = undefined
        work()
      }, PUBLISH_INTERVAL_MS)
    },
  }
}
