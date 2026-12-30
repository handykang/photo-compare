import type { ProblemReason } from './photo.ts'

const UNDISPLAYABLE = /\.(heic|heif|raw|cr2|cr3|nef|arw|dng|raf|orf|rw2|tiff?|psd|psb|ai|eps|pdf)$/i
const DISPLAYABLE = /\.(jpe?g|png|webp|avif|gif|bmp)$/i

export function reasonForFailure({ name, type }: Pick<File, 'name' | 'type'>): ProblemReason {
  if (UNDISPLAYABLE.test(name)) return 'unsupported'
  return DISPLAYABLE.test(name) || type.startsWith('image/') ? 'unreadable' : 'unsupported'
}
