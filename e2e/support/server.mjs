import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import path from 'node:path'

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' }
export const BASE_PATH = '/photo-compare/'
const DIST = path.resolve(import.meta.dirname, '../../dist')

export async function serveBuiltApp() {
  const server = createServer(async (request, response) => {
    const { pathname } = new URL(request.url, 'http://localhost')
    const relative = pathname.startsWith(BASE_PATH) ? pathname.slice(BASE_PATH.length) || 'index.html' : null
    const file = relative && path.join(DIST, path.normalize(relative))
    const exists = file?.startsWith(DIST) && (await stat(file).catch(() => null))?.isFile()
    if (!exists) return response.writeHead(404).end()
    response.setHeader('content-type', TYPES[path.extname(file)] ?? 'application/octet-stream')
    createReadStream(file).pipe(response)
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return { url: `http://127.0.0.1:${server.address().port}${BASE_PATH}`, close: () => server.close() }
}
