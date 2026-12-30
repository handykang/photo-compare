const SYSTEM_FILES = new Set(['thumbs.db', 'desktop.ini'])

export async function collectDroppedFiles(transfer: DataTransfer): Promise<File[]> {
  const entries = [...transfer.items].flatMap((item) => (item.kind === 'file' ? (item.webkitGetAsEntry() ?? []) : []))
  if (entries.length === 0) return withoutSystemFiles([...transfer.files])
  const nested = await Promise.all(entries.map(readEntry))
  return withoutSystemFiles(nested.flat())
}

export function withoutSystemFiles(files: File[]): File[] {
  return files.filter(({ name }) => !name.startsWith('.') && !SYSTEM_FILES.has(name.toLowerCase()))
}

export async function readEntry(entry: FileSystemEntry): Promise<File[]> {
  try {
    if (entry.isFile) return [await fileOf(entry as FileSystemFileEntry)]
    const children = await readWholeDirectory((entry as FileSystemDirectoryEntry).createReader())
    const nested = await Promise.all(children.map(readEntry))
    return nested.flat()
  } catch {
    return [unreadablePlaceholder(entry.name)]
  }
}

function unreadablePlaceholder(name: string): File {
  return new File([], name)
}

function fileOf(entry: FileSystemFileEntry): Promise<File> {
  return new Promise((resolve, reject) => entry.file(resolve, reject))
}

async function readWholeDirectory(reader: FileSystemDirectoryReader): Promise<FileSystemEntry[]> {
  const all: FileSystemEntry[] = []
  for (;;) {
    const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject))
    if (batch.length === 0) return all
    all.push(...batch)
  }
}
