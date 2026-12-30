import { FolderOpen, ImagePlus } from 'lucide-react'
import { useRef, type ChangeEvent } from 'react'
import { Button } from '@/components/motion/button/base'
import { withoutSystemFiles } from '../photos/collect-files.ts'
import { IconButton } from './icon-button.tsx'

const ACCEPTED = 'image/*,.heic,.heif'

interface FileButtonsProps {
  readonly look: 'large' | 'icon'
  readonly onFiles: (files: File[]) => void
}

export function FileButtons({ look, onFiles }: FileButtonsProps) {
  const filesInput = useRef<HTMLInputElement>(null)
  const folderInput = useRef<HTMLInputElement>(null)
  const takeFiles = ({ currentTarget }: ChangeEvent<HTMLInputElement>) => {
    onFiles(withoutSystemFiles([...(currentTarget.files ?? [])]))
    currentTarget.value = ''
  }
  const openFiles = () => filesInput.current?.click()
  const openFolder = () => folderInput.current?.click()
  return (
    <>
      <input ref={filesInput} type="file" multiple accept={ACCEPTED} hidden aria-label="사진 파일" data-testid="files-input" onChange={takeFiles} />
      <input ref={folderInput} type="file" multiple webkitdirectory="" hidden aria-label="사진 폴더" data-testid="folder-input" onChange={takeFiles} />
      {look === 'large' ? (
        <>
          <Button size="lg" onClick={openFolder}>
            <FolderOpen className="size-4" aria-hidden />
            폴더 선택
          </Button>
          <Button size="lg" variant="outline" onClick={openFiles}>
            <ImagePlus className="size-4" aria-hidden />
            사진 선택
          </Button>
        </>
      ) : (
        <>
          <IconButton label="폴더 추가" icon={<FolderOpen className="size-4" />} onClick={openFolder} />
          <IconButton label="사진 추가" icon={<ImagePlus className="size-4" />} onClick={openFiles} />
        </>
      )}
    </>
  )
}
