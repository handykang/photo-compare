import { createRandom } from '../matching/random.ts'

export interface Pose {
  readonly lean: number
  readonly turn: number
  readonly leftArm: number
  readonly rightArm: number
  readonly smile: number
  readonly shift: number
}

export interface PortraitScene {
  readonly seed: number
  readonly pose: Pose
}

export const REST_POSE: Pose = { lean: 0, turn: 0, leftArm: 0.35, rightArm: 0.35, smile: 0.5, shift: 0 }

const BACKDROPS = [
  ['#d9d2c7', '#b9afa1'],
  ['#c5d0d1', '#8fa3a6'],
  ['#e3cfc4', '#c49f8e'],
  ['#cfd3c2', '#9aa287'],
  ['#d3cbd9', '#9d91ab'],
  ['#dcdcda', '#a9a9a6'],
] as const
const OUTFITS = ['#2f3e46', '#7a3b2e', '#f1ece2', '#3f5a46', '#c98b3c', '#5a4a6f'] as const
const HAIR = ['#1d1614', '#3b2417', '#6d4527', '#0f1216'] as const
const SKIN = ['#e9bf9f', '#d9a27d', '#b67c58', '#f0cdb2'] as const
const PATTERNS = ['stripe', 'check', 'dot', 'plain'] as const

type Context = OffscreenCanvasRenderingContext2D

export function drawPortrait(context: Context, width: number, height: number, { seed, pose }: PortraitScene) {
  const random = createRandom(seed * 7919 + 13)
  const pick = <T,>(items: readonly T[]): T => items[Math.floor(random() * items.length)]!
  const unit = Math.min(width, height) / 100
  context.save()
  drawRoom(context, width, height, unit, random, pick(BACKDROPS))
  context.translate(width * (0.38 + random() * 0.24) + pose.shift * unit, height)
  context.scale(unit * (0.9 + random() * 0.25), unit * (0.9 + random() * 0.25))
  drawPerson(context, { outfit: pick(OUTFITS), hair: pick(HAIR), skin: pick(SKIN), pattern: pick(PATTERNS), hasLongHair: random() > 0.5 }, pose)
  context.restore()
  addGrain(context, width, height, seed)
}

function drawRoom(context: Context, width: number, height: number, unit: number, random: () => number, [light, dark]: readonly [string, string]) {
  const wall = context.createRadialGradient(width * 0.45, height * 0.35, unit * 10, width * 0.5, height * 0.5, width * 0.75)
  wall.addColorStop(0, light)
  wall.addColorStop(1, dark)
  context.fillStyle = wall
  context.fillRect(0, 0, width, height)
  drawWindow(context, width * (0.06 + random() * 0.08), height * 0.12, unit * (18 + random() * 8), unit * (30 + random() * 12), unit)
  drawPlant(context, width * (0.84 + random() * 0.08), height * 0.96, unit, random)
  drawShelf(context, width * (0.68 + random() * 0.06), height * (0.2 + random() * 0.1), unit, random)
}

function drawWindow(context: Context, x: number, y: number, width: number, height: number, unit: number) {
  context.fillStyle = 'rgb(255 255 255 / 0.42)'
  context.fillRect(x, y, width, height)
  context.strokeStyle = 'rgb(60 50 45 / 0.45)'
  context.lineWidth = unit * 0.7
  context.strokeRect(x, y, width, height)
  context.beginPath()
  context.moveTo(x + width / 2, y)
  context.lineTo(x + width / 2, y + height)
  context.moveTo(x, y + height * 0.4)
  context.lineTo(x + width, y + height * 0.4)
  context.stroke()
}

function drawPlant(context: Context, x: number, y: number, unit: number, random: () => number) {
  for (let i = 0; i < 16; i++) {
    const angle = -Math.PI / 2 + (random() - 0.5) * 1.9
    const length = unit * (16 + random() * 26)
    context.save()
    context.translate(x, y - unit * 12)
    context.rotate(angle)
    context.fillStyle = `hsl(${110 + random() * 40} ${22 + random() * 16}% ${24 + random() * 20}%)`
    context.beginPath()
    context.ellipse(length * 0.6, 0, length * 0.42, unit * (1.6 + random() * 2.2), 0, 0, Math.PI * 2)
    context.fill()
    context.restore()
  }
  context.fillStyle = '#8b5e45'
  context.beginPath()
  context.moveTo(x - unit * 8, y - unit * 13)
  context.lineTo(x + unit * 8, y - unit * 13)
  context.lineTo(x + unit * 6, y + unit * 5)
  context.lineTo(x - unit * 6, y + unit * 5)
  context.fill()
}

function drawShelf(context: Context, x: number, y: number, unit: number, random: () => number) {
  context.fillStyle = '#6e4f3a'
  context.fillRect(x, y, unit * 30, unit * 1.4)
  let offset = unit
  while (offset < unit * 26) {
    const bookWidth = unit * (1.6 + random() * 2.4)
    const bookHeight = unit * (7 + random() * 6)
    context.fillStyle = `hsl(${random() * 360} ${18 + random() * 25}% ${35 + random() * 35}%)`
    context.fillRect(x + offset, y - bookHeight, bookWidth, bookHeight)
    offset += bookWidth + unit * 0.3
  }
}

interface Person {
  readonly outfit: string
  readonly hair: string
  readonly skin: string
  readonly pattern: (typeof PATTERNS)[number]
  readonly hasLongHair: boolean
}

function drawPerson(context: Context, person: Person, pose: Pose) {
  context.save()
  context.rotate(pose.lean)
  if (person.hasLongHair) {
    context.fillStyle = person.hair
    roundedShape(context, -13 + pose.turn * 2, -78, 26, 40, 11)
  }
  drawArm(context, person, -1, pose.leftArm)
  drawArm(context, person, 1, pose.rightArm)
  drawTorso(context, person)
  drawHead(context, person, pose)
  context.restore()
}

function drawArm(context: Context, { outfit, skin }: Person, side: -1 | 1, raise: number) {
  context.save()
  context.translate(side * 16, -41)
  context.rotate(-side * raise * 1.7)
  context.fillStyle = outfit
  roundedShape(context, -4.2, -3, 8.4, 28, 4)
  context.fillStyle = 'rgb(0 0 0 / 0.14)'
  context.fillRect(-4.2, 16, 8.4, 0.8)
  context.fillStyle = skin
  roundedShape(context, -3.2, 24, 6.4, 9, 3.2)
  context.restore()
}

function drawTorso(context: Context, { outfit, skin, pattern }: Person) {
  context.save()
  context.beginPath()
  context.moveTo(-19, 4)
  context.bezierCurveTo(-21, -26, -22, -44, -8, -47)
  context.lineTo(8, -47)
  context.bezierCurveTo(22, -44, 21, -26, 19, 4)
  context.closePath()
  context.fillStyle = outfit
  context.fill()
  context.clip()
  context.fillStyle = outfit === '#f1ece2' ? 'rgb(60 70 90 / 0.4)' : 'rgb(255 255 255 / 0.28)'
  if (pattern === 'stripe' || pattern === 'check') for (let y = -46; y < 4; y += 4) context.fillRect(-24, y, 48, 1.1)
  if (pattern === 'check') for (let x = -22; x < 24; x += 5) context.fillRect(x, -48, 1.1, 54)
  if (pattern === 'dot') {
    for (let y = -45; y < 4; y += 4) {
      for (let x = -22; x < 22; x += 4) {
        context.beginPath()
        context.arc(x + (((y + 45) / 4) % 2) * 2, y, 0.8, 0, Math.PI * 2)
        context.fill()
      }
    }
  }
  context.restore()
  context.fillStyle = skin
  roundedShape(context, -4.5, -54, 9, 11, 4)
}

function drawHead(context: Context, { hair, skin }: Person, { turn, smile }: Pose) {
  context.save()
  context.translate(turn * 1.5, -65)
  context.fillStyle = skin
  context.beginPath()
  context.ellipse(0, 0, 10.5, 13, 0, 0, Math.PI * 2)
  context.fill()
  context.fillStyle = hair
  context.beginPath()
  context.ellipse(0, -6, 11.6, 9.5, 0, Math.PI, Math.PI * 2)
  context.quadraticCurveTo(4, -8 + turn * 2, -11.6, -6)
  context.fill()
  drawFace(context, turn, smile)
  context.restore()
}

function drawFace(context: Context, turn: number, smile: number) {
  const center = turn * 3.2
  context.fillStyle = '#231a17'
  for (const side of [-1, 1]) {
    context.beginPath()
    context.ellipse(center + side * 4.1, -0.5, 1, 1.25, 0, 0, Math.PI * 2)
    context.fill()
    context.fillRect(center + side * 4.1 - 1.9, -4, 3.8, 0.6)
  }
  context.fillStyle = 'rgb(150 70 50 / 0.35)'
  context.fillRect(center - 0.5, 1, 1.1, 3.6)
  context.fillStyle = 'rgb(60 30 20 / 0.5)'
  for (const [x, y] of [[-6, 3.4], [5.6, 4.6], [2.4, 9.4]] as const) {
    context.beginPath()
    context.arc(x + turn, y, 0.35, 0, Math.PI * 2)
    context.fill()
  }
  context.strokeStyle = '#8f3f38'
  context.lineWidth = 0.9
  context.lineCap = 'round'
  context.beginPath()
  context.moveTo(center - 3.4, 6.6)
  context.quadraticCurveTo(center, 6.6 + smile * 4, center + 3.4, 6.6)
  context.stroke()
}

function roundedShape(context: Context, x: number, y: number, width: number, height: number, radius: number) {
  context.beginPath()
  context.roundRect(x, y, width, height, radius)
  context.fill()
}

function addGrain(context: Context, width: number, height: number, seed: number) {
  const random = createRandom(seed + 101)
  const tile = new OffscreenCanvas(256, 256)
  const tileContext = tile.getContext('2d')!
  const image = tileContext.createImageData(256, 256)
  for (let i = 0; i < image.data.length; i += 4) {
    const value = random() * 255
    image.data.set([value, value, value, 16], i)
  }
  tileContext.putImageData(image, 0, 0)
  context.fillStyle = context.createPattern(tile, 'repeat')!
  context.fillRect(0, 0, width, height)
}
