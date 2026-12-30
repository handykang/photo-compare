import { useEffect, useEffectEvent, useState } from 'react'
import { collectDroppedFiles } from '../photos/collect-files.ts'

export function DropArea({ onFiles }: { readonly onFiles: (files: File[]) => void }) {
  const [isOver, setIsOver] = useState(false)
  const takeDrop = useEffectEvent(async (transfer: DataTransfer) => onFiles(await collectDroppedFiles(transfer)))

  useEffect(() => {
    const listeners = new AbortController()
    const { signal } = listeners
    const isFileDrag = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false
    window.addEventListener('dragover', (event) => {
      if (!isFileDrag(event)) return
      event.preventDefault()
      setIsOver(true)
    }, { signal })
    window.addEventListener('dragleave', (event) => {
      if (event.relatedTarget === null) setIsOver(false)
    }, { signal })
    window.addEventListener('drop', (event) => {
      if (!isFileDrag(event)) return
      event.preventDefault()
      setIsOver(false)
      void takeDrop(event.dataTransfer!)
    }, { signal })
    return () => listeners.abort()
  }, [])

  if (!isOver) return null
  return (
    <div className="pointer-events-none fixed inset-3 z-50 grid place-items-center rounded-3xl border-2 border-dashed border-foreground/50 bg-background/85 text-lg font-medium">
      여기에 놓기
    </div>
  )
}
