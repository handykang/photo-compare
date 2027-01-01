import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { staticFirstScreen } from './build/static-first-screen.ts'

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), staticFirstScreen()],
  resolve: { alias: { '@': `${import.meta.dirname}/src` } },
  build: { target: 'es2023', modulePreload: { polyfill: false } },
  worker: { format: 'es' },
  test: { environment: 'node', include: ['src/**/*.test.ts'], setupFiles: ['src/test-setup.ts'] },
})
