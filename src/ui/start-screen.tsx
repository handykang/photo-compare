import { Images } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/motion/button/base'
import { FileButtons } from './file-buttons.tsx'

interface StartScreenProps {
  readonly onFiles: (files: File[]) => void
  readonly onDemo: () => Promise<void>
}

export function StartScreen({ onFiles, onDemo }: StartScreenProps) {
  const [isDrawing, setIsDrawing] = useState(false)
  const openDemo = () => {
    setIsDrawing(true)
    void onDemo().finally(() => setIsDrawing(false))
  }
  return (
    <section className="flex flex-1 flex-col items-center justify-center gap-8 rounded-3xl border border-dashed border-foreground/20 px-6 py-20 text-center">
      <Images className="size-10 text-muted-foreground" strokeWidth={1.25} aria-hidden />
      <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">원본과 수정본을 함께 놓으세요</h1>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <FileButtons look="large" onFiles={onFiles} />
      </div>
      <Button variant="ghost" disabled={isDrawing} onClick={openDemo}>
        데모 보기
      </Button>
    </section>
  )
}
