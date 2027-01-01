import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { createServer, type Plugin, type Rollup } from 'vite'

const ROOT = path.resolve(import.meta.dirname, '..')

export function staticFirstScreen(): Plugin {
  return {
    name: 'static-first-screen',
    apply: 'build',
    enforce: 'post',
    async generateBundle(_, bundle) {
      const page = bundle['index.html']
      if (page?.type !== 'asset') throw new Error('index.html 없음')
      const stylesheet = Object.values(bundle).find((file) => file.type === 'asset' && file.fileName.endsWith('.css'))
      if (stylesheet?.type !== 'asset') throw new Error('스타일 파일 없음')
      const style = String(stylesheet.source).trim()
      const script = (await readFile(path.join(ROOT, 'src/first-screen.js'), 'utf8')).trim()
      const markup = await renderFirstScreen()
      if (/\sstyle="/.test(markup)) throw new Error('CSP가 막는 style 속성이 첫 화면에 있음')
      page.source = replaceAll(String(page.source), [
        [/<link rel="stylesheet"[^>]*>/, `<style>${style}</style>`],
        [/<script[^>]*data-first-screen[^>]*><\/script>/, `<script>${script}</script>`],
        [/<div id="root"><\/div>/, `<div id="root">${markup}</div>`],
        [/<\/head>/, `<template id="after-start">${preloadLinks(bundle, String(page.source))}</template>\n</head>`],
        [/<head>/, `<head>\n    <meta http-equiv="Content-Security-Policy" content="${contentSecurityPolicy(script, style)}">`],
      ])
      delete bundle[stylesheet.fileName]
    },
  }
}

function preloadLinks(bundle: Rollup.OutputBundle, html: string): string {
  return Object.values(bundle)
    .filter((file) => file.type === 'chunk' && !html.includes(file.fileName))
    .map(({ fileName }) => `<link rel="modulepreload" crossorigin href="./${fileName}">`)
    .join('')
}

function replaceAll(html: string, changes: readonly (readonly [RegExp, string])[]): string {
  return changes.reduce((current, [pattern, replacement]) => {
    if (!pattern.test(current)) throw new Error(`index.html에 ${pattern} 없음`)
    return current.replace(pattern, () => replacement)
  }, html)
}

function contentSecurityPolicy(script: string, style: string): string {
  return [
    "default-src 'none'",
    `script-src 'self' ${hashOf(script)}`,
    'worker-src blob:',
    `style-src 'self' ${hashOf(style)}`,
    "img-src 'self' blob:",
    "connect-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ')
}

function hashOf(source: string): string {
  return `'sha256-${createHash('sha256').update(source).digest('base64')}'`
}

async function renderFirstScreen(): Promise<string> {
  const server = await createServer({ root: ROOT, server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } })
  try {
    const { renderApp } = (await server.ssrLoadModule('/src/render-app.tsx')) as { renderApp: () => string }
    return renderApp()
  } finally {
    await server.close()
  }
}
