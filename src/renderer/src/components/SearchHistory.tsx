import type { ReactElement } from 'react'

/** 最近搜过的书名/作者：点一下直接重搜，也可以单条删除或清空。 */
export default function SearchHistory({
  items,
  onPick,
  onRemove,
  onClear
}: {
  items: string[]
  onPick: (keyword: string) => void
  onRemove: (keyword: string) => void
  onClear: () => void
}): ReactElement | null {
  if (items.length === 0) return null
  return (
    <div className="search-history" aria-label="最近搜索">
      <span className="search-history-label">最近搜索</span>
      <div className="search-history-list">
        {items.map((item) => (
          <span className="search-history-chip" key={item}>
            <button
              type="button"
              className="search-history-term"
              title={item}
              onClick={() => onPick(item)}
            >
              {item}
            </button>
            <button
              type="button"
              className="search-history-remove"
              aria-label={`删除搜索记录：${item}`}
              onClick={() => onRemove(item)}
            >
              ×
            </button>
          </span>
        ))}
      </div>
      <button type="button" className="search-history-clear" onClick={onClear}>
        清空
      </button>
    </div>
  )
}
