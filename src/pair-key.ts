export function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`
}

export function photoIdsOf(key: string): [string, string] {
  return key.split('|') as [string, string]
}
