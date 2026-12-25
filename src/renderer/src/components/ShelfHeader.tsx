import { useEffect, useRef, useState } from 'react'
import { filters, type ShelfFilter } from '../shelf'
import { PaperIcon } from './PaperArt'
import ThemeToggle from './ThemeToggle'

interface ShelfHeaderProps {
  counts: Record<ShelfFilter, number>
  filter: ShelfFilter
  onFilter: (filter: ShelfFilter) => void
  query: string
  onQuery: (query: string) => void
  locked: boolean
  importing: boolean
  selecting: boolean
  onSelect: () => void
  onExit: () => void
  onImport: () => void
  onRules: () => void
  networkEnabled: boolean
  onNetworkSearch?: () => void
  onSources?: () => void
  night: boolean
  onToggleTheme?: () => void
}

export default function ShelfHeader({
  counts, filter, onFilter, query, onQuery, locked, importing, selecting, onSelect,
  onExit, onImport, onRules, networkEnabled, onNetworkSearch, onSources, night, onToggleTheme
}: ShelfHeaderProps) {
  const [searching, setSearching] = useState(Boolean(query))
  const [more, setMore] = useState(false)
  const actions = useRef<HTMLDivElement>(null)
  const moreButton = useRef<HTMLButtonElement>(null)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!more) return
    const dismiss = (event: PointerEvent) => {
      if (!actions.current?.contains(event.target as Node)) setMore(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMore(false)
        moreButton.current?.focus()
      }
    }
    window.addEventListener('pointerdown', dismiss)
    window.addEventListener('keydown', escape)
    return () => {
      window.removeEventListener('pointerdown', dismiss)
      window.removeEventListener('keydown', escape)
    }
  }, [more])

  useEffect(() => {
    const search = (event: KeyboardEvent) => {
      if (locked || !event.ctrlKey || event.key.toLowerCase() !== 'f') return
      event.preventDefault()
      setSearching(true)
      setMore(false)
      input.current?.select()
    }
    window.addEventListener('keydown', search)
    return () => window.removeEventListener('keydown', search)
  }, [locked])

  const closeSearch = () => {
    if (query) onQuery('')
    setSearching(false)
  }
  const label = searching ? '关闭搜索' : '搜索书架 (Ctrl+F)'

  return (
    <header className="paper-header toolbar">
      <h1><PaperIcon name="shelf" size={27} />书架</h1>
      <div className="paper-filters" role="group" aria-label="书架筛选">
        {(Object.keys(filters) as ShelfFilter[]).map((key) => (
          <button key={key} aria-pressed={filter === key} disabled={locked} onClick={() => onFilter(key)}>
            {filters[key]} <small>{counts[key]}</small>
          </button>
        ))}
      </div>
      <div className="paper-actions toolbar-actions">
        <button className="paper-tool" disabled={locked} aria-label={label} title={label}
          aria-expanded={searching} onClick={searching ? closeSearch : () => setSearching(true)}>
          <PaperIcon name={searching ? 'close' : 'search'} size={19} />
        </button>
        {onToggleTheme && <ThemeToggle night={night} onToggle={onToggleTheme} />}
        {selecting ? (
          <button className="paper-import" disabled={locked} onClick={onExit}>退出选择</button>
        ) : (
          <>
            <button className="paper-import" disabled={locked} onClick={onImport} title="导入书籍">
              <PaperIcon name="plus" size={16} />{importing ? '导入中…' : '导入'}
            </button>
            <div className="paper-more" ref={actions} onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) setMore(false)
            }}>
              <button ref={moreButton} disabled={locked} className="paper-tool" aria-expanded={more}
                aria-label="更多操作" title="更多操作" onClick={() => setMore(!more)}>
                <PaperIcon name="more" size={19} />
              </button>
              <div className="paper-menu" hidden={!more} onClick={() => setMore(false)}>
                <button disabled={locked || counts.all === 0} onClick={onSelect}>批量选择</button>
                {onNetworkSearch && (
                  <button disabled={locked || !networkEnabled} onClick={onNetworkSearch}
                    title={networkEnabled ? undefined : '联网已关闭，可在书源中开启'}>网络搜索</button>
                )}
                {onSources && <button disabled={locked} onClick={onSources}>书源</button>}
                <button disabled={locked} onClick={onRules}>清洗规则</button>
              </div>
            </div>
          </>
        )}
      </div>
      {searching && (
        <div className="paper-search">
          <PaperIcon name="search" />
          <input ref={input} autoFocus disabled={locked} value={query} placeholder="搜索书名或作者"
            aria-label="搜索书名或作者" onChange={(event) => onQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
                event.stopPropagation()
                closeSearch()
              }
            }} />
          {query && (
            <button disabled={locked} aria-label="清空搜索" onClick={() => {
              onQuery('')
              input.current?.focus()
            }}><PaperIcon name="close" /></button>
          )}
        </div>
      )}
    </header>
  )
}
