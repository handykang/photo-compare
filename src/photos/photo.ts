export interface Photo {
  readonly id: string
  readonly file: File
  readonly width: number
  readonly height: number
  readonly thumbnailUrl: string
}

export type ProblemReason = 'unsupported' | 'unreadable' | 'duplicate'

export interface PhotoProblem {
  readonly name: string
  readonly reason: ProblemReason
}
