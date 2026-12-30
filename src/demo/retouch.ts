export interface Retouch {
  readonly brightness?: number
  readonly contrast?: number
  readonly saturation?: number
  readonly warmth?: number
  readonly softness?: number
  readonly rotation?: number
  readonly crop?: { readonly x: number; readonly y: number; readonly size: number }
  readonly outputScale?: number
}

const FULL_FRAME = { x: 0, y: 0, size: 1 } as const

export function retouch(source: OffscreenCanvas, options: Retouch): OffscreenCanvas {
  const { brightness = 1, contrast = 1, saturation = 1, warmth = 0, softness = 0, rotation = 0, crop = FULL_FRAME, outputScale = 1 } = options
  const width = Math.round(source.width * crop.size * outputScale)
  const height = Math.round(source.height * crop.size * outputScale)
  const canvas = new OffscreenCanvas(width, height)
  const context = canvas.getContext('2d')!
  context.imageSmoothingQuality = 'high'
  context.filter = `brightness(${brightness}) contrast(${contrast}) saturate(${saturation}) blur(${softness * outputScale}px)`
  context.scale(outputScale, outputScale)
  context.translate(-crop.x * source.width, -crop.y * source.height)
  context.translate(source.width / 2, source.height / 2)
  context.rotate(rotation)
  context.drawImage(source, -source.width / 2, -source.height / 2)
  context.resetTransform()
  context.filter = 'none'
  if (warmth !== 0) {
    context.globalCompositeOperation = 'soft-light'
    context.fillStyle = warmth > 0 ? `rgb(255 170 90 / ${warmth})` : `rgb(90 150 255 / ${-warmth})`
    context.fillRect(0, 0, width, height)
  }
  return canvas
}
