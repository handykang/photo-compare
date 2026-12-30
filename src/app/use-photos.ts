import { useCallback, useEffect, useReducer, useRef } from 'react'
import { Analyzer } from '../analysis/analyzer.ts'
import type { AnalyzedPhoto, ComparedPair, PhotoPair } from '../analysis/protocol.ts'
import { reasonForFailure } from '../photos/image-format.ts'
import type { Photo, PhotoProblem } from '../photos/photo.ts'
import { proposePairs, type ProposedPair } from '../review/board.ts'

export type Progress = { readonly step: 'reading'; readonly done: number; readonly total: number } | { readonly step: 'matching'; readonly share: number }

interface PhotosState {
  readonly photos: readonly Photo[]
  readonly proposed: readonly ProposedPair[]
  readonly problems: readonly PhotoProblem[]
  readonly progress: Progress | null
  readonly hasFailed: boolean
}

type PhotosAction =
  | { type: 'progressed'; progress: Progress }
  | { type: 'finished'; photos: readonly Photo[]; proposed: readonly ProposedPair[]; problems: readonly PhotoProblem[] }
  | { type: 'problemsDismissed' }
  | { type: 'cleared' }
  | { type: 'failed' }

const EMPTY: PhotosState = { photos: [], proposed: [], problems: [], progress: null, hasFailed: false }

export function usePhotos() {
  const [state, dispatch] = useReducer(reduce, EMPTY)
  const session = useRef<PhotoSession | null>(null)

  useEffect(
    () => () => {
      session.current?.close()
      session.current = null
    },
    [],
  )

  const currentSession = useCallback(() => {
    if (!session.current || session.current.isClosed) session.current = new PhotoSession(dispatch)
    return session.current
  }, [])
  const comparePair = useCallback((pair: PhotoPair): Promise<ComparedPair> => currentSession().compare(pair), [currentSession])

  return {
    ...state,
    addFiles: (files: readonly File[]) => {
      if (files.length > 0) currentSession().add(files)
    },
    comparePair,
    dismissProblems: () => dispatch({ type: 'problemsDismissed' }),
    clearPhotos: () => {
      session.current?.close()
      session.current = null
      dispatch({ type: 'cleared' })
    },
  }
}

class PhotoSession {
  readonly #analyzer = new Analyzer()
  readonly #dispatch: (action: PhotosAction) => void
  readonly #photos = new Map<string, Photo>()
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
    const added: AnalyzedPhoto[] = []
    let done = 0
    this.#dispatch({ type: 'progressed', progress: { step: 'reading', done, total: files.length } })
    await this.#analyzer.analyze(files, (file, result) => {
      if (this.#isClosed) return
      if (!result) problems.push({ name: file.name, reason: reasonForFailure(file) })
      else if (this.#photos.has(result.id)) problems.push({ name: file.name, reason: 'duplicate' })
      else {
        this.#photos.set(result.id, { id: result.id, file, width: result.width, height: result.height, thumbnailUrl: URL.createObjectURL(result.thumbnail) })
        added.push(result)
      }
      this.#dispatch({ type: 'progressed', progress: { step: 'reading', done: ++done, total: files.length } })
    })
    if (this.#isClosed) return
    const compared = await this.#analyzer.match(added, (share) => this.#dispatch({ type: 'progressed', progress: { step: 'matching', share } }))
    const photos = [...this.#photos.values()].toSorted((x, y) => (x.id < y.id ? -1 : 1))
    this.#dispatch({ type: 'finished', photos, proposed: proposePairs(photos, compared), problems })
  }
}

function reduce(state: PhotosState, action: PhotosAction): PhotosState {
  switch (action.type) {
    case 'progressed':
      return { ...state, progress: action.progress, hasFailed: false }
    case 'finished':
      return { photos: action.photos, proposed: action.proposed, problems: [...state.problems, ...action.problems], progress: null, hasFailed: false }
    case 'problemsDismissed':
      return { ...state, problems: [] }
    case 'cleared':
      return EMPTY
    case 'failed':
      return { ...EMPTY, hasFailed: true }
  }
}
