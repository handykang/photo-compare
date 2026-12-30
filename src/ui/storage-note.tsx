import { useEffect, useState } from 'react'
import { Button } from '@/components/motion/button/base'

const CONFIRM_MS = 4000

interface StorageNoteProps {
  readonly count: number
  readonly isSaved: boolean
  readonly onErase: () => void
}

export function StorageNote({ count, isSaved, onErase }: StorageNoteProps) {
  const [isAsking, setIsAsking] = useState(false)
  useEffect(() => {
    if (!isAsking) return
    const timer = setTimeout(() => setIsAsking(false), CONFIRM_MS)
    return () => clearTimeout(timer)
  }, [isAsking])
  const press = () => {
    if (isAsking) onErase()
    setIsAsking(!isAsking)
  }
  return (
    <footer className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 py-6 text-center text-xs text-muted-foreground">
      <p role={isSaved ? undefined : 'alert'}>
        {isSaved ? '검수 상태와 메모만 이 브라우저에 저장 · 사진은 저장 안 함 · 방문 기록을 지우면 사라짐' : '이 브라우저에 저장하지 못함 · 창을 닫으면 검수 내용이 사라짐'}
      </p>
      {count > 0 && (
        <Button variant="outline" size="sm" className="h-9" onClick={press}>
          {isAsking ? '한 번 더 누르면 지움' : `저장된 기록 ${count}개 지우기`}
        </Button>
      )}
    </footer>
  )
}
