import { drawPortrait, REST_POSE, type PortraitScene } from './portrait.ts'
import { retouch, type Retouch } from './retouch.ts'

const WIDTH = 1800
const HEIGHT = 1200
const SHOT_AT = Date.UTC(2026, 0, 5, 3)
const EDITED_AT = Date.UTC(2026, 0, 9, 8)

interface DemoShot {
  readonly name: string
  readonly scene: PortraitScene
  readonly edit: Retouch | null
}

const SHOTS: DemoShot[] = [
  { name: '데모-01', scene: { seed: 3, pose: REST_POSE }, edit: { brightness: 1.12, contrast: 1.05, saturation: 1.12, warmth: 0.25 } },
  { name: '데모-02', scene: { seed: 3, pose: { lean: 0.05, turn: 0.7, leftArm: 0.8, rightArm: 0.2, smile: 1, shift: 1 } }, edit: { brightness: 1.1, contrast: 1.08, warmth: 0.2, crop: { x: 0.08, y: 0.05, size: 0.86 } } },
  { name: '데모-03', scene: { seed: 5, pose: { ...REST_POSE, rightArm: 0.9 } }, edit: { brightness: 0.95, contrast: 1.18, saturation: 0.75, warmth: -0.18 } },
  { name: '데모-04', scene: { seed: 8, pose: { ...REST_POSE, turn: -0.6, leftArm: 0.7 } }, edit: { brightness: 1.08, saturation: 1.2, rotation: 0.035, crop: { x: 0.05, y: 0.05, size: 0.9 } } },
  { name: '데모-05', scene: { seed: 11, pose: { ...REST_POSE, smile: 0.1 } }, edit: { brightness: 1.14, saturation: 1.05, warmth: 0.2, softness: 1 } },
  { name: '데모-06', scene: { seed: 11, pose: { ...REST_POSE, smile: 0.35 } }, edit: { brightness: 1.14, saturation: 1.05, warmth: 0.2, softness: 1 } },
  { name: '데모-07', scene: { seed: 14, pose: { ...REST_POSE, lean: -0.04 } }, edit: null },
]

export async function createDemoFiles(): Promise<File[]> {
  const files: File[] = []
  for (const { name, scene, edit } of SHOTS) {
    const canvas = new OffscreenCanvas(WIDTH, HEIGHT)
    drawPortrait(canvas.getContext('2d')!, WIDTH, HEIGHT, scene)
    files.push(await toFile(canvas, `${name}.jpg`, SHOT_AT))
    if (edit) files.push(await toFile(retouch(canvas, edit), `${name}-보정.jpg`, EDITED_AT))
  }
  return files
}

async function toFile(canvas: OffscreenCanvas, name: string, lastModified: number): Promise<File> {
  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.92 })
  return new File([blob], name, { type: 'image/jpeg', lastModified })
}
