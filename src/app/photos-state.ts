import type { Photo, PhotoProblem } from '../photos/photo.ts'
import type { ProposedPair } from '../review/board.ts'

export type Progress = { readonly step: 'reading'; readonly done: number; readonly total: number } | { readonly step: 'matching'; readonly share: number }

export interface PhotosState {
  readonly photos: readonly Photo[]
  readonly proposed: readonly ProposedPair[]
  readonly problems: readonly PhotoProblem[]
  readonly progress: Progress | null
  readonly hasFailed: boolean
}

export type PhotosAction =
  | { type: 'progressed'; photos: readonly Photo[]; proposed: readonly ProposedPair[]; progress: Progress }
  | { type: 'finished'; photos: readonly Photo[]; proposed: readonly ProposedPair[]; problems: readonly PhotoProblem[] }
  | { type: 'problemsDismissed' }
  | { type: 'cleared' }
  | { type: 'failed' }

export const EMPTY: PhotosState = { photos: [], proposed: [], problems: [], progress: null, hasFailed: false }

export function reduce(state: PhotosState, action: PhotosAction): PhotosState {
  switch (action.type) {
    case 'progressed':
      return { ...state, photos: action.photos, proposed: action.proposed, progress: action.progress, hasFailed: false }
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
