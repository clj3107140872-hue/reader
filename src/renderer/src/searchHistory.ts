/** 搜书历史：最近成功发起的搜索词，存在 localStorage。 */

export const SEARCH_HISTORY_KEY = 'reader.networkSearchHistory'
export const SEARCH_HISTORY_LIMIT = 10

export interface KeyValueStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

function defaultStorage(): KeyValueStorage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

/** Storage may contain anything (old format, hand edits); keep only clean strings. */
export function sanitizeHistory(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const result: string[] = []
  for (const item of value) {
    if (typeof item !== 'string') continue
    const text = item.trim()
    if (!text) continue
    const key = text.toLocaleLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    result.push(text)
    if (result.length >= SEARCH_HISTORY_LIMIT) break
  }
  return result
}

export function loadSearchHistory(storage: KeyValueStorage | null = defaultStorage()): string[] {
  if (!storage) return []
  try {
    const raw = storage.getItem(SEARCH_HISTORY_KEY)
    if (!raw) return []
    return sanitizeHistory(JSON.parse(raw))
  } catch {
    return []
  }
}

function save(storage: KeyValueStorage | null, items: string[]): string[] {
  if (storage) {
    try {
      storage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(items))
    } catch {
      // Storage full or unavailable: history just does not persist.
    }
  }
  return items
}

/** Adds the keyword to the front (case-insensitive dedupe) and caps the list. */
export function addSearchHistory(
  keyword: string,
  storage: KeyValueStorage | null = defaultStorage()
): string[] {
  const text = keyword.trim()
  if (!text) return loadSearchHistory(storage)
  const key = text.toLocaleLowerCase()
  const rest = loadSearchHistory(storage).filter((item) => item.toLocaleLowerCase() !== key)
  return save(storage, [text, ...rest].slice(0, SEARCH_HISTORY_LIMIT))
}

export function removeSearchHistory(
  keyword: string,
  storage: KeyValueStorage | null = defaultStorage()
): string[] {
  const key = keyword.trim().toLocaleLowerCase()
  return save(
    storage,
    loadSearchHistory(storage).filter((item) => item.toLocaleLowerCase() !== key)
  )
}

export function clearSearchHistory(storage: KeyValueStorage | null = defaultStorage()): void {
  if (!storage) return
  try {
    storage.removeItem(SEARCH_HISTORY_KEY)
  } catch {
    // Ignore: nothing to clear if storage is unavailable.
  }
}
