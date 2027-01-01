import { resizeByArea, type Plane } from './plane.ts'

const DHASH_WIDTH = 9
const DHASH_HEIGHT = 8
const DCT_SIZE = 32
const PHASH_SIZE = 8
const HASH_BITS = 128
const COSINES = Array.from({ length: PHASH_SIZE + 1 }, (_, frequency) =>
  Float64Array.from({ length: DCT_SIZE }, (__, i) => Math.cos(((2 * i + 1) * frequency * Math.PI) / (2 * DCT_SIZE))))

export function perceptualHash(luma: Plane): Uint32Array {
  const bits = [...differenceBits(luma), ...frequencyBits(luma)]
  const words = new Uint32Array(HASH_BITS / 32)
  bits.forEach((isSet, i) => {
    if (isSet) words[i >> 5]! |= 1 << (i & 31)
  })
  return words
}

export function hammingDistance(a: Uint32Array, b: Uint32Array): number {
  return countBitsOfFour(a[0]! ^ b[0]!, a[1]! ^ b[1]!, a[2]! ^ b[2]!, a[3]! ^ b[3]!)
}

export function countBitsOfFour(a: number, b: number, c: number, d: number): number {
  const first = countsPerNibble(a) + countsPerNibble(b)
  const second = countsPerNibble(c) + countsPerNibble(d)
  const perByte = (first & 0x0f0f0f0f) + ((first >>> 4) & 0x0f0f0f0f) + (second & 0x0f0f0f0f) + ((second >>> 4) & 0x0f0f0f0f)
  return Math.imul(perByte, 0x01010101) >>> 24
}

function countsPerNibble(value: number): number {
  const perPair = value - ((value >>> 1) & 0x55555555)
  return (perPair & 0x33333333) + ((perPair >>> 2) & 0x33333333)
}

function differenceBits(luma: Plane): boolean[] {
  const small = resizeByArea(luma, DHASH_WIDTH, DHASH_HEIGHT)
  const bits: boolean[] = []
  for (let y = 0; y < DHASH_HEIGHT; y++) {
    for (let x = 0; x < DHASH_WIDTH - 1; x++) {
      const i = y * DHASH_WIDTH + x
      bits.push(small.data[i]! < small.data[i + 1]!)
    }
  }
  return bits
}

function frequencyBits(luma: Plane): boolean[] {
  const small = resizeByArea(luma, DCT_SIZE, DCT_SIZE)
  const coefficients: number[] = []
  for (let v = 0; v < PHASH_SIZE; v++) {
    for (let u = 1; u <= PHASH_SIZE; u++) {
      let sum = 0
      for (let y = 0; y < DCT_SIZE; y++) {
        const cy = COSINES[v]![y]!
        for (let x = 0; x < DCT_SIZE; x++) {
          sum += small.data[y * DCT_SIZE + x]! * cy * COSINES[u]![x]!
        }
      }
      coefficients.push(sum)
    }
  }
  const median = coefficients.toSorted((a, b) => a - b)[coefficients.length / 2]!
  return coefficients.map((value) => value > median)
}
