import { describe, expect, it } from 'vitest'
import {
  SEARCH_HISTORY_KEY,
  SEARCH_HISTORY_LIMIT,
  addSearchHistory,
  clearSearchHistory,
  loadSearchHistory,
  removeSearchHistory,
  sanitizeHistory
} from '../src/renderer/src/searchHistory'
import type { KeyValueStorage } from '../src/renderer/src/searchHistory'

function memoryStorage(initial?: Record<string, string>): KeyValueStorage & {
  dump: () => Record<string, string>
} {
  const map = new Map(Object.entries(initial ?? {}))
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value)
    },
    removeItem: (key) => {
      map.delete(key)
    },
    dump: () => Object.fromEntries(map)
  }
}

describe('search history', () => {
  it('keeps newest first, trims keywords and dedupes case-insensitively', () => {
    const storage = memoryStorage()
    addSearchHistory('  诡秘之主 ', storage)
    addSearchHistory('剑来', storage)
    addSearchHistory('诡秘之主', storage)

    expect(loadSearchHistory(storage)).toEqual(['诡秘之主', '剑来'])
  })

  it(`caps the list at ${SEARCH_HISTORY_LIMIT} entries`, () => {
    const storage = memoryStorage()
    for (let index = 0; index < SEARCH_HISTORY_LIMIT + 5; index++) {
      addSearchHistory(`书${index}`, storage)
    }
    const history = loadSearchHistory(storage)
    expect(history).toHaveLength(SEARCH_HISTORY_LIMIT)
    expect(history[0]).toBe(`书${SEARCH_HISTORY_LIMIT + 4}`)
  })

  it('ignores blank keywords', () => {
    const storage = memoryStorage()
    addSearchHistory('   ', storage)
    expect(loadSearchHistory(storage)).toEqual([])
  })

  it('recovers from corrupt or non-array stored data', () => {
    expect(loadSearchHistory(memoryStorage({ [SEARCH_HISTORY_KEY]: '{oops' }))).toEqual([])
    expect(loadSearchHistory(memoryStorage({ [SEARCH_HISTORY_KEY]: '"诡秘"' }))).toEqual([])
    expect(sanitizeHistory(['书', 42, '  书 ', '', null])).toEqual(['书'])
  })

  it('removes one keyword and clears all of them', () => {
    const storage = memoryStorage()
    addSearchHistory('剑来', storage)
    addSearchHistory('夜无疆', storage)

    expect(removeSearchHistory(' 夜无疆 ', storage)).toEqual(['剑来'])
    clearSearchHistory(storage)
    expect(loadSearchHistory(storage)).toEqual([])
    expect(storage.dump()[SEARCH_HISTORY_KEY]).toBeUndefined()
  })
})
