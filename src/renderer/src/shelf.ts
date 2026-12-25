import type { LibraryEntry } from '../../core/model'

export const filters = {
  all: '全部',
  reading: '在读',
  unread: '未读',
  finished: '已读'
}
export type ShelfFilter = keyof typeof filters

export const sortLabels = {
  recent: '最近阅读',
  title: '书名',
  progress: '阅读进度',
  imported: '导入时间'
}
export type SortMode = keyof typeof sortLabels

export function readingState(book: LibraryEntry): Exclude<ShelfFilter, 'all'> {
  if (book.progressPercent >= 100) return 'finished'
  return book.lastReadAt ? 'reading' : 'unread'
}

const sorters: Record<SortMode, (a: LibraryEntry, b: LibraryEntry) => number> = {
  recent: (a, b) => (b.lastReadAt ?? '').localeCompare(a.lastReadAt ?? '') ||
    b.importedAt.localeCompare(a.importedAt),
  imported: (a, b) => b.importedAt.localeCompare(a.importedAt),
  progress: (a, b) => b.progressPercent - a.progressPercent,
  title: (a, b) => a.title.localeCompare(b.title, 'zh-Hans-CN')
}

export function shelfView(
  entries: LibraryEntry[], filter: ShelfFilter, query: string, sort: SortMode
) {
  const term = query.trim().toLocaleLowerCase('zh-Hans-CN')
  const counts = { all: entries.length, reading: 0, unread: 0, finished: 0 }
  const matches = entries.filter((book) => {
    const state = readingState(book)
    counts[state]++
    if (filter !== 'all' && state !== filter) return false
    return !term || [book.title, book.author].some((value) =>
      value?.toLocaleLowerCase('zh-Hans-CN').includes(term)
    )
  }).sort(sorters[sort])
  const latest = !term && filter === 'all' && sort === 'recent'
    ? matches.find((book) => readingState(book) === 'reading')
    : undefined
  return { matches, counts, latest }
}

// Assign from the whole library in import order so filtering, sorting and
// resuming don't reshuffle the artwork. Use every print before repeating one.
export function shelfPrints(entries: LibraryEntry[], printCount: number) {
  const prints = new Map<string, number>()
  const used = new Set<number>()
  const ordered = [...entries].sort((a, b) =>
    a.importedAt.localeCompare(b.importedAt) || a.id.localeCompare(b.id)
  )
  for (const book of ordered) {
    if (used.size === printCount) used.clear()
    let value = 0
    for (const ch of book.id) value = (value * 31 + ch.charCodeAt(0)) >>> 0
    let index = value % printCount
    while (used.has(index)) index = (index + 1) % printCount
    prints.set(book.id, index)
    if (!book.hasCover) used.add(index)
  }
  return prints
}
