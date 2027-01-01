import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import type { PhotoPair } from '../analysis/protocol.ts'
import { loadWorkspace, type WorkspaceModule } from './load-workspace.ts'
import type { PhotoSession } from './photo-session.ts'
import { EMPTY, reduce } from './photos-state.ts'

export function usePhotos() {
  const [state, dispatch] = useReducer(reduce, EMPTY)
  const [workspace, setWorkspace] = useState<WorkspaceModule | null>(null)
  const session = useRef<PhotoSession | null>(null)

  useEffect(() => {
    loadWorkspace().catch(() => null)
    return () => session.current?.close()
  }, [])

  const reportFailure = () => dispatch({ type: 'failed' })

  const openSession = (opened: WorkspaceModule) => {
    if (!session.current || session.current.isClosed) session.current = new opened.PhotoSession(dispatch)
    return session.current
  }

  const addFiles = async (files: readonly File[]) => {
    if (files.length === 0) return
    try {
      const opened = workspace ?? (await loadWorkspace())
      setWorkspace(opened)
      openSession(opened).add(files)
    } catch {
      reportFailure()
    }
  }

  const comparePair = useCallback((pair: PhotoPair) => session.current!.compare(pair), [])

  return {
    ...state,
    workspace,
    addFiles,
    reportFailure,
    comparePair,
    dismissProblems: () => dispatch({ type: 'problemsDismissed' }),
    clearPhotos: () => {
      session.current?.close()
      session.current = null
      dispatch({ type: 'cleared' })
    },
  }
}
