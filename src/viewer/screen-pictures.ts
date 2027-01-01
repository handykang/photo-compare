import type { Size } from '../geometry.ts'
import { canDecodeReduced, decodePhoto } from '../photos/decode-photo.ts'
import type { Photo } from '../photos/photo.ts'

const DECODES_AT_ONCE = 4
const WHOLE_DECODES_AT_ONCE = 2
const SPARE_SCALE = 1.3

export interface ScreenPicture {
  readonly canvas: HTMLCanvasElement
  readonly scale: number
}

export class ScreenPictures {
  readonly #onReady: () => void
  readonly #ready = new Map<string, ScreenPicture>()
  readonly #decoding = new Set<string>()
  #wanted: readonly Photo[] = []
  #screen: Size = { width: 1, height: 1 }

  constructor(onReady: () => void) {
    this.#onReady = onReady
  }

  of({ id }: Photo): ScreenPicture | null {
    return this.#ready.get(id) ?? null
  }

  want(photos: readonly Photo[], screen: Size) {
    this.#wanted = photos
    this.#screen = screen
    const ids = new Set(photos.map(({ id }) => id))
    for (const id of this.#ready.keys()) if (!ids.has(id)) this.#drop(id)
    this.#decodeNext()
  }

  close() {
    this.want([], this.#screen)
  }

  #decodeNext() {
    const limit = canDecodeReduced() ? DECODES_AT_ONCE : WHOLE_DECODES_AT_ONCE
    for (const photo of this.#wanted) {
      if (this.#decoding.size >= limit) return
      if (!this.#ready.has(photo.id) && !this.#decoding.has(photo.id)) void this.#decode(photo)
    }
  }

  async #decode(photo: Photo) {
    this.#decoding.add(photo.id)
    const picture = await drawForScreen(photo, this.#screen).catch(nothingDrawn)
    this.#decoding.delete(photo.id)
    if (this.#wanted.some(({ id }) => id === photo.id)) {
      this.#ready.set(photo.id, picture)
      this.#onReady()
    } else release(picture)
    this.#decodeNext()
  }

  #drop(id: string) {
    release(this.#ready.get(id)!)
    this.#ready.delete(id)
  }
}

async function drawForScreen({ file, width, height }: Photo, screen: Size): Promise<ScreenPicture> {
  const shownScale = Math.min(1, (screen.width * devicePixelRatio) / width, (screen.height * devicePixelRatio) / height)
  const { picture } = await decodePhoto(file, await file.arrayBuffer(), Math.max(width, height) * shownScale)
  const scale = Math.min(picture.width / width, shownScale * SPARE_SCALE)
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(width * scale)
  canvas.height = Math.round(height * scale)
  const context = canvas.getContext('2d', { colorSpace: screenColorSpace() })!
  context.imageSmoothingQuality = 'high'
  context.drawImage(picture, 0, 0, canvas.width, canvas.height)
  picture.close()
  return { canvas, scale }
}

function screenColorSpace(): PredefinedColorSpace {
  return matchMedia('(color-gamut: p3)').matches ? 'display-p3' : 'srgb'
}

function nothingDrawn(): ScreenPicture {
  return { canvas: document.createElement('canvas'), scale: 0 }
}

function release({ canvas }: ScreenPicture) {
  canvas.remove()
  canvas.width = 0
  canvas.height = 0
}
