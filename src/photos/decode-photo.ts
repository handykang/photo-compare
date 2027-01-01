import type { Size } from '../geometry.ts'
import { jpegSizeOf } from './jpeg-size.ts'

const JPEG_SCALE_STEPS = 8

export interface DecodedPhoto {
  readonly picture: ImageBitmap
  readonly size: Size
}

export async function decodePhoto(file: Blob, bytes: ArrayBuffer, enoughEdge: number): Promise<DecodedPhoto> {
  return (await decodeReduced(bytes, enoughEdge)) ?? (await decodeWhole(file))
}

async function decodeWhole(file: Blob): Promise<DecodedPhoto> {
  const picture = await createImageBitmap(file)
  return { picture, size: { width: picture.width, height: picture.height } }
}

async function decodeReduced(bytes: ArrayBuffer, enoughEdge: number): Promise<DecodedPhoto | null> {
  const stored = canDecodeReduced() ? jpegSizeOf(bytes) : null
  const reduced = stored && reducedSize(stored, enoughEdge)
  if (!reduced) return null
  const decoder = new ImageDecoder({ data: bytes, type: 'image/jpeg', desiredWidth: reduced.width, desiredHeight: reduced.height })
  try {
    const { image } = await decoder.decode()
    const picture = await createImageBitmap(image).finally(() => image.close())
    const isTurned = picture.width > picture.height !== stored.width > stored.height
    return { picture, size: isTurned ? { width: stored.height, height: stored.width } : stored }
  } catch {
    return null
  } finally {
    decoder.close()
  }
}

export function canDecodeReduced(): boolean {
  return 'ImageDecoder' in globalThis && 'rotation' in VideoFrame.prototype
}

export function reducedSize({ width, height }: Size, enoughEdge: number): Size | null {
  const steps = Math.ceil((enoughEdge * JPEG_SCALE_STEPS) / Math.max(width, height))
  if (steps >= JPEG_SCALE_STEPS) return null
  return { width: Math.ceil((width * steps) / JPEG_SCALE_STEPS), height: Math.ceil((height * steps) / JPEG_SCALE_STEPS) }
}
