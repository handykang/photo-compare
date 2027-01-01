import type { KeypointAgreement } from '../matching/align.ts'
import type { Comparison } from '../matching/compare.ts'
import type { PhotoFeatures } from '../matching/features.ts'

export interface AnalyzedPhoto {
  readonly id: string
  readonly width: number
  readonly height: number
  readonly thumbnail: Blob
  readonly features: PhotoFeatures
}

export interface PhotoPair {
  readonly a: string
  readonly b: string
}

export interface ScannedPair extends PhotoPair {
  readonly hashDistance: number
  readonly agreement: KeypointAgreement
}

export interface ComparedPair extends PhotoPair, Comparison {}

export interface AnalysisTasks {
  analyze: { input: File; output: AnalyzedPhoto }
  learn: { input: readonly (readonly [id: string, features: PhotoFeatures])[]; output: null }
  scan: { input: readonly PhotoPair[]; output: ScannedPair[] }
  compare: { input: readonly (PhotoPair & { agreement?: KeypointAgreement })[]; output: ComparedPair[] }
}

export type TaskName = keyof AnalysisTasks

export type TaskRequest = { [Name in TaskName]: { ticket: number; name: Name; input: AnalysisTasks[Name]['input'] } }[TaskName]

export type TaskReply = { ticket: number; output: AnalysisTasks[TaskName]['output'] } | { ticket: number; error: string }
