import { useEffect, useRef, useState } from 'react'
import { createRecordStore, RECORDS_KEY, type ReviewRecords } from '../review/records.ts'

const store = createRecordStore(() => localStorage)

export interface RecordsState {
  readonly records: ReviewRecords
  readonly isSaved: boolean
  readonly changeRecords: (change: (records: ReviewRecords) => ReviewRecords) => void
}

export function useRecords(): RecordsState {
  const [records, setRecords] = useState(() => store.load())
  const [isSaved, setIsSaved] = useState(true)
  const unsaved = useRef<ReviewRecords | null>(null)

  useEffect(() => {
    const reload = ({ key }: StorageEvent) => {
      if (key === RECORDS_KEY || key === null) setRecords(store.load())
    }
    window.addEventListener('storage', reload)
    return () => window.removeEventListener('storage', reload)
  }, [])

  const changeRecords: RecordsState['changeRecords'] = (change) => {
    const next = change(unsaved.current ?? store.load())
    const hasSaved = store.save(next)
    unsaved.current = hasSaved ? null : next
    setIsSaved(hasSaved)
    setRecords(next)
  }

  return { records, isSaved, changeRecords }
}
