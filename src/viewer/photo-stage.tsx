import { useEffect, useLayoutEffect, useRef, useState, type Ref } from 'react'
import { MoveHorizontal } from 'lucide-react'
import type { ComparedPair, PhotoPair } from '../analysis/protocol.ts'
import type { Photo } from '../photos/photo.ts'
import { PhotoCaption } from '../ui/pair-card.tsx'
import { editedToOriginal } from './alignment.ts'
import { StageController, type StageLayout } from './stage-controller.ts'

interface PhotoStageProps {
  readonly original: Photo
  readonly edited: Photo
  readonly layout: StageLayout
  readonly comparePair: (pair: PhotoPair) => Promise<ComparedPair>
  readonly onZoom: (percent: number) => void
  readonly onController: (controller: StageController | null) => void
}

export function PhotoStage({ original, edited, layout, comparePair, onZoom, onController }: PhotoStageProps) {
  const stage = useRef<HTMLDivElement>(null)
  const originalPane = useRef<HTMLDivElement>(null)
  const editedPane = useRef<HTMLDivElement>(null)
  const originalImage = useRef<HTMLDivElement>(null)
  const editedImage = useRef<HTMLDivElement>(null)
  const bar = useRef<HTMLDivElement>(null)
  const [controller, setController] = useState<StageController | null>(null)

  useLayoutEffect(() => {
    const created = new StageController(
      {
        stage: stage.current!,
        originalPane: originalPane.current!,
        editedPane: editedPane.current!,
        originalImage: originalImage.current!,
        editedImage: editedImage.current!,
        bar: bar.current!,
      },
      onZoom,
    )
    setController(created)
    onController(created)
    return () => {
      onController(null)
      created.dispose()
    }
  }, [onZoom, onController])

  useLayoutEffect(() => controller?.setLayout(layout), [controller, layout])

  useLayoutEffect(() => controller?.showPair(original, editedToOriginal(null, original, edited)), [controller, original, edited])

  useEffect(() => {
    if (!controller) return
    let isCurrent = true
    comparePair({ a: original.id, b: edited.id }).then(
      (compared) => {
        if (isCurrent) controller.placeEdited(editedToOriginal(compared, original, edited))
      },
      () => {},
    )
    return () => {
      isCurrent = false
    }
  }, [controller, comparePair, original, edited])

  return (
    <div ref={stage} className="stage relative min-h-0 flex-1 overflow-hidden bg-stage" data-testid="stage">
      <div ref={originalPane} className="absolute inset-0 overflow-hidden" data-testid="original-pane">
        <PhotoPlane key={original.id} ref={originalImage} photo={original} name="원본" />
        <PhotoCaption>원본</PhotoCaption>
      </div>
      <div ref={editedPane} className="absolute inset-0 overflow-hidden" data-testid="edited-pane">
        <PhotoPlane key={edited.id} ref={editedImage} photo={edited} name="수정본" />
        <span className={layout === 'split' ? '[&>span]:right-2 [&>span]:left-auto' : undefined}>
          <PhotoCaption>수정본</PhotoCaption>
        </span>
      </div>
      <div
        ref={bar}
        role="slider"
        tabIndex={0}
        hidden={layout !== 'split'}
        aria-label="원본과 수정본 경계"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={50}
        className="split-bar"
      >
        <span className="split-handle grid place-items-center rounded-full bg-white text-neutral-900 shadow-[0_1px_6px_rgb(0_0_0/0.45)]">
          <MoveHorizontal className="size-5" aria-hidden />
        </span>
      </div>
    </div>
  )
}

interface PhotoPlaneProps {
  readonly photo: Photo
  readonly name: string
  readonly ref: Ref<HTMLDivElement>
}

function PhotoPlane({ photo, name, ref }: PhotoPlaneProps) {
  const image = useRef<HTMLImageElement>(null)
  useEffect(() => {
    const shown = image.current!
    const url = URL.createObjectURL(photo.file)
    shown.src = url
    return () => {
      shown.removeAttribute('src')
      URL.revokeObjectURL(url)
    }
  }, [photo.file])
  return (
    <div ref={ref} className="photo-plane" style={{ width: photo.width, height: photo.height, backgroundImage: `url(${photo.thumbnailUrl})` }}>
      <img ref={image} alt={`${name} ${photo.file.name}`} draggable={false} decoding="async" />
    </div>
  )
}
