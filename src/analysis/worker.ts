import { agreeOnKeypoints } from '../matching/align.ts'
import { comparePhotos } from '../matching/compare.ts'
import { extractFeatures, type PhotoFeatures } from '../matching/features.ts'
import { hammingDistance } from '../matching/hash.ts'
import { lumaFromRgba } from '../matching/plane.ts'
import { contentIdOf } from './content-id.ts'
import { decodePhoto } from '../photos/decode-photo.ts'
import type { AnalysisTasks, AnalyzedPhoto, TaskName, TaskReply, TaskRequest } from './protocol.ts'

const FEATURE_EDGE = 1152
const SAMPLING_EDGE = 1536
const THUMBNAIL_EDGE = 560
const THUMBNAIL_QUALITY = 0.82

const known = new Map<string, PhotoFeatures>()

const handlers: { [Name in TaskName]: (input: AnalysisTasks[Name]['input']) => Promise<AnalysisTasks[Name]['output']> | AnalysisTasks[Name]['output'] } = {
  analyze: analyzePhoto,
  learn: (photos) => {
    for (const [id, features] of photos) known.set(id, features)
    return null
  },
  scan: (pairs) =>
    pairs.map(({ a, b }) => {
      const first = featuresOf(a)
      const second = featuresOf(b)
      return { a, b, hashDistance: hammingDistance(first.hash, second.hash), agreement: agreeOnKeypoints(first.keypoints, second.keypoints) }
    }),
  compare: (pairs) => pairs.map(({ a, b, agreement }) => ({ a, b, ...comparePhotos(featuresOf(a), featuresOf(b), agreement) })),
}

self.addEventListener('message', async ({ data }: MessageEvent<TaskRequest>) => {
  const handle = handlers[data.name] as (input: TaskRequest['input']) => Promise<AnalysisTasks[TaskName]['output']>
  try {
    reply({ ticket: data.ticket, output: await handle(data.input) })
  } catch (error) {
    reply({ ticket: data.ticket, error: String(error) })
  }
})

function reply(message: TaskReply) {
  self.postMessage(message)
}

function featuresOf(id: string): PhotoFeatures {
  const features = known.get(id)
  if (!features) throw new Error(`unknown photo ${id}`)
  return features
}

async function analyzePhoto(file: File): Promise<AnalyzedPhoto> {
  const bytes = await file.arrayBuffer()
  const id = await contentIdOf(bytes)
  const { picture, size } = await decodePhoto(file, bytes, FEATURE_EDGE)
  const sampled = drawScaled(picture, SAMPLING_EDGE)
  picture.close()
  const { data } = sampled.getContext('2d')!.getImageData(0, 0, sampled.width, sampled.height)
  const features = extractFeatures(lumaFromRgba(data, sampled.width, sampled.height), size)
  const thumbnail = await drawScaled(sampled, THUMBNAIL_EDGE).convertToBlob({ type: 'image/jpeg', quality: THUMBNAIL_QUALITY })
  return { id, ...size, thumbnail, features }
}

function drawScaled(source: ImageBitmap | OffscreenCanvas, edge: number): OffscreenCanvas {
  const scale = Math.min(1, edge / Math.max(source.width, source.height))
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(source.width * scale)), Math.max(1, Math.round(source.height * scale)))
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  context.imageSmoothingQuality = 'high'
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(source, 0, 0, canvas.width, canvas.height)
  return canvas
}
