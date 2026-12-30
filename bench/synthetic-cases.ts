import { drawPortrait, REST_POSE, type Pose } from '../src/demo/portrait.ts'
import { retouch, type Retouch } from '../src/demo/retouch.ts'
import { createRandom } from '../src/matching/random.ts'

export interface SyntheticPhoto {
  readonly name: string
  readonly blob: Blob
}

const WIDTH = 1500
const HEIGHT = 1000
const SCENES = 6
const SHOTS_PER_SCENE = 3

const GRADES: Retouch[] = [
  { brightness: 1.15, contrast: 1.08, saturation: 1.1, warmth: 0.25 },
  { brightness: 0.88, contrast: 1.15, saturation: 0.7, warmth: -0.2 },
  { brightness: 1.05, contrast: 0.9, saturation: 1.3, softness: 1.2 },
]

const CASES: Record<string, (random: () => number) => Retouch> = {
  color: () => ({}),
  crop: (random) => ({ crop: { x: random() * 0.18, y: random() * 0.18, size: 0.82 } }),
  tilt: (random) => ({ rotation: (random() - 0.5) * 0.12, crop: { x: 0.05, y: 0.05, size: 0.9 } }),
  resize: () => ({ outputScale: 0.45 }),
  mixed: (random) => ({ rotation: (random() - 0.5) * 0.08, crop: { x: random() * 0.12, y: random() * 0.12, size: 0.86 }, outputScale: 0.7 }),
  blackwhite: () => ({ saturation: 0, contrast: 1.35 }),
}

export const CASE_NAMES = [...Object.keys(CASES), 'quarter-turn', 'expression-only', 'heavy-crop', 'unpaired-burst', 'lonely-burst']

export async function createCase(name: string, seed: number): Promise<SyntheticPhoto[]> {
  const random = createRandom(seed)
  const photos: SyntheticPhoto[] = []
  for (let scene = 0; scene < SCENES; scene++) {
    for (let shot = 0; shot < SHOTS_PER_SCENE; shot++) {
      const original = new OffscreenCanvas(WIDTH, HEIGHT)
      const pose = name === 'expression-only' ? { ...REST_POSE, smile: shot * 0.5 } : nextPose(random)
      drawPortrait(original.getContext('2d')!, WIDTH, HEIGHT, { seed: seed * 100 + scene, pose })
      const id = `${scene}.${shot}`
      const isLonely = name === 'lonely-burst'
      if (!isLonely || shot === 0) photos.push({ name: `${id}.original`, blob: await encode(original) })
      if ((name === 'unpaired-burst' && shot === 0) || (isLonely && shot !== 1)) continue
      photos.push({ name: `${id}.edited`, blob: await encode(edit(name, original, shot, random)) })
    }
  }
  return photos
}

export async function createPair(change: Retouch, size = { width: WIDTH, height: HEIGHT }): Promise<SyntheticPhoto[]> {
  const original = new OffscreenCanvas(size.width, size.height)
  drawPortrait(original.getContext('2d')!, size.width, size.height, { seed: 3, pose: REST_POSE })
  return [
    { name: '장면.jpg', blob: await encode(original) },
    { name: '장면-보정.jpg', blob: await encode(retouch(original, change)) },
  ]
}

export interface AlbumPair {
  readonly name: string
  readonly seed: number
  readonly width: number
  readonly height: number
  readonly change: Retouch
}

export async function createAlbum(pairs: readonly AlbumPair[]): Promise<SyntheticPhoto[]> {
  const drawn = await Promise.all(pairs.map(async ({ name, seed, width, height, change }) => {
    const original = new OffscreenCanvas(width, height)
    drawPortrait(original.getContext('2d')!, width, height, { seed, pose: REST_POSE })
    return [
      { name: `${name}.jpg`, blob: await encode(original) },
      { name: `${name}-보정.jpg`, blob: await encode(retouch(original, change)) },
    ]
  }))
  return drawn.flat()
}

export async function createTurnedPair(): Promise<SyntheticPhoto[]> {
  const original = new OffscreenCanvas(WIDTH, HEIGHT)
  drawPortrait(original.getContext('2d')!, WIDTH, HEIGHT, { seed: 3, pose: REST_POSE })
  return [
    { name: '장면.jpg', blob: await encode(original) },
    { name: '장면-보정.jpg', blob: await encode(quarterTurn(retouch(original, GRADES[0]!))) },
  ]
}

function edit(name: string, original: OffscreenCanvas, shot: number, random: () => number): OffscreenCanvas {
  const grade = GRADES[shot % GRADES.length]!
  if (name === 'quarter-turn') return quarterTurn(retouch(original, grade))
  if (name === 'heavy-crop') return retouch(original, { ...grade, crop: { x: 0.2 + random() * 0.1, y: random() * 0.3, size: 0.55 } })
  return retouch(original, { ...grade, ...CASES[name]?.(random) })
}

function nextPose(random: () => number): Pose {
  return {
    lean: (random() - 0.5) * 0.08,
    turn: (random() - 0.5) * 1.6,
    leftArm: 0.1 + random() * 0.7,
    rightArm: 0.1 + random() * 0.7,
    smile: random(),
    shift: (random() - 0.5) * 3,
  }
}

function quarterTurn(source: OffscreenCanvas): OffscreenCanvas {
  const canvas = new OffscreenCanvas(source.height, source.width)
  const context = canvas.getContext('2d')!
  context.translate(source.height, 0)
  context.rotate(Math.PI / 2)
  context.drawImage(source, 0, 0)
  return canvas
}

function encode(canvas: OffscreenCanvas): Promise<Blob> {
  return canvas.convertToBlob({ type: 'image/jpeg', quality: 0.9 })
}
