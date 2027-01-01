import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type Ref } from 'react'
import { MoveHorizontal } from 'lucide-react'
import type { ComparedPair, PhotoPair } from '../analysis/protocol.ts'
import type { Photo } from '../photos/photo.ts'
import { PhotoCaption } from '../ui/pair-card.tsx'
import { editedToOriginal } from './alignment.ts'
import { ScreenPictures } from './screen-pictures.ts'
import { NONE_FULL, StageController, type StageLayout } from './stage-controller.ts'

interface PhotoStageProps {
  readonly original: Photo
  readonly edited: Photo
  readonly layout: StageLayout
  readonly neighbours: readonly Photo[]
  readonly comparePair: (pair: PhotoPair) => Promise<ComparedPair>
  readonly onZoom: (percent: number) => void
  readonly onController: (controller: StageController | null) => void
}

export function PhotoStage({ original, edited, neighbours, layout, comparePair, onZoom, onController }: PhotoStageProps) {
  const stage = useRef<HTMLDivElement>(null)
  const originalPane = useRef<HTMLDivElement>(null)
  const editedPane = useRef<HTMLDivElement>(null)
  const originalImage = useRef<HTMLDivElement>(null)
  const editedImage = useRef<HTMLDivElement>(null)
  const bar = useRef<HTMLDivElement>(null)
  const pictures = useRef<ScreenPictures | null>(null)
  const [fullPhotos, setFullPhotos] = useState(NONE_FULL)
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
      setFullPhotos,
    )
    setController(created)
    onController(created)
    return () => {
      onController(null)
      created.dispose()
    }
  }, [onZoom, onController])

  const hangReady = useEffectEvent(() => hangPictures(controller, pictures.current, original, edited))

  useLayoutEffect(() => {
    const created = new ScreenPictures(() => hangReady())
    pictures.current = created
    return () => created.close()
  }, [])

  useLayoutEffect(() => {
    hangPictures(controller, pictures.current, original, edited)
  }, [controller, original, edited])

  useEffect(() => {
    if (controller) pictures.current!.want([original, edited, ...neighbours], controller.size)
  }, [controller, original, edited, neighbours])

  useLayoutEffect(() => controller?.setLayout(layout), [controller, layout])

  useLayoutEffect(() => {
    if (!controller) return
    controller.showPair(original, edited)
    let isCurrent = true
    const place = (compared: ComparedPair | null) => {
      if (isCurrent) controller.placeEdited(editedToOriginal(compared, original, edited))
    }
    comparePair({ a: original.id, b: edited.id }).then(place, () => place(null))
    return () => {
      isCurrent = false
    }
  }, [controller, comparePair, original, edited])

  return (
    <div ref={stage} className="stage relative min-h-0 flex-1 overflow-hidden bg-stage" data-testid="stage">
      <div ref={originalPane} className="absolute inset-0 overflow-hidden" data-testid="original-pane">
        <PhotoPlane ref={originalImage} photo={original} isFull={fullPhotos.original} name="원본" />
        <PhotoCaption>원본</PhotoCaption>
      </div>
      <div ref={editedPane} className="absolute inset-0 overflow-hidden" data-testid="edited-pane">
        <PhotoPlane ref={editedImage} photo={edited} isFull={fullPhotos.edited} name="수정본" />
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

function hangPictures(controller: StageController | null, pictures: ScreenPictures | null, original: Photo, edited: Photo) {
  controller?.showPictures(pictures?.of(original) ?? null, pictures?.of(edited) ?? null)
}

interface PhotoPlaneProps {
  readonly photo: Photo
  readonly isFull: boolean
  readonly name: string
  readonly ref: Ref<HTMLDivElement>
}

function PhotoPlane({ photo, isFull, name, ref }: PhotoPlaneProps) {
  const image = useRef<HTMLImageElement>(null)
  useEffect(() => {
    if (!isFull) return
    const shown = image.current!
    const url = URL.createObjectURL(photo.file)
    shown.src = url
    return () => {
      shown.removeAttribute('src')
      URL.revokeObjectURL(url)
    }
  }, [photo.file, isFull])
  return (
    <div ref={ref} className="photo-plane" data-full={isFull || undefined} style={{ width: photo.width, height: photo.height, backgroundImage: `url(${photo.thumbnailUrl})` }}>
      <img key={photo.id} ref={image} alt={`${name} ${photo.file.name}`} width={photo.width} height={photo.height} draggable={false} decoding="async" />
    </div>
  )
}
