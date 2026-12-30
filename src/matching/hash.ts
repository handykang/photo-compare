import { resizeByArea, type Plane } from './plane.ts'

const DHASH_WIDTH = 9
const DHASH_HEIGHT = 8
const DCT_SIZE = 32
const PHASH_SIZE = 8
export const HASH_BITS = 128

export function perceptualHash(luma: Plane): Uint32Array {
  const bits = [...differenceBits(luma), ...frequencyBits(luma)]
  const words = new Uint32Array(HASH_BITS / 32)
  bits.forEach((isSet, i) => {
    if (isSet) words[i >> 5]! |= 1 << (i & 31)
  })
  return words
}

export function hammingDistance(a: Uint32Array, b: Uint32Array, offsetA = 0, offsetB = 0, words = a.length): number {
  let distance = 0
  for (let i = 0; i < words; i++) distance += countBits(a[offsetA + i]! ^ b[offsetB + i]!)
  return distance
}

function countBits(value: number): number {
  let v = value - ((value >>> 1) & 0x55555555)
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333)
  return Math.imul((v + (v >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24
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
        const cy = Math.cos(((2 * y + 1) * v * Math.PI) / (2 * DCT_SIZE))
        for (let x = 0; x < DCT_SIZE; x++) {
          sum += small.data[y * DCT_SIZE + x]! * cy * Math.cos(((2 * x + 1) * u * Math.PI) / (2 * DCT_SIZE))
        }
      }
      coefficients.push(sum)
    }
  }
  const median = coefficients.toSorted((a, b) => a - b)[coefficients.length / 2]!
  return coefficients.map((value) => value > median)
}
