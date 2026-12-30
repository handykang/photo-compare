const ID_BYTES = 16

export async function contentIdOf(file: Blob): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()))
  return [...digest.subarray(0, ID_BYTES)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}
