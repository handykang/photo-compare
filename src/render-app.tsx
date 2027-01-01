import { StrictMode } from 'react'
import { renderToString } from 'react-dom/server'
import { App } from './app/app.tsx'

export function renderApp(): string {
  return renderToString(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}
