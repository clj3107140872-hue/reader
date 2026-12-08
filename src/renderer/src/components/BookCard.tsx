import { useRef } from 'react'
import type { MouseEvent as ReactMouseEvent } from 'react'
import type { LibraryEntry } from '../../../core/model'
import { coverStyle } from '../covers'
import { useBookCover } from '../hooks/useBookCover'
import NetworkBookBadge from './NetworkBookBadge'

interface BookCardProps {
  entry: LibraryEntry
  onOpen: () => void
  onMenu: (entry: LibraryEntry, x: number, y: number) => void
  onHoverStart: (entry: LibraryEntry, rect: DOMRect) => void
  onHoverEnd: () => void
  selectable?: boolean
  selected?: boolean
  onToggle?: () => void
  sourceMissing?: boolean
  downloadProgress?: { done: number; total: number }
}

function coverInitial(title: string): string {
  return title.trim().charAt(0) || '书'
}

export default function BookCard({
  entry,
  onOpen,
  onMenu,
  onHoverStart,
  onHoverEnd,
  selectable = false,
  selected = false,
  onToggle,
  sourceMissing = false,
  downloadProgress
}: BookCardProps) {
  const cardRef = useRef<HTMLElement>(null)
  const cover = useBookCover(entry.hasCover ? entry.id : null)

  const hoverStart = (): void => {
    if (selectable) return
    const rect = cardRef.current?.getBoundingClientRect()
    if (rect) onHoverStart(entry, rect)
  }

  // Soft highlight that follows the cursor across the card.
  const trackGlow = (event: ReactMouseEvent<HTMLElement>): void => {
    const card = cardRef.current
    if (!card) return
    const rect = card.getBoundingClientRect()
    card.style.setProperty('--card-glow-x', `${event.clientX - rect.left}px`)
    card.style.setProperty('--card-glow-y', `${event.clientY - rect.top}px`)
  }

  return (
    <article
      ref={cardRef}
      className={`card${selectable ? ' selectable' : ''}${selected ? ' selected' : ''}`}
      onMouseMove={trackGlow}
      onMouseEnter={hoverStart}
      onMouseLeave={onHoverEnd}
      onFocus={hoverStart}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) onHoverEnd()
      }}
      onContextMenu={(event) => {
        event.preventDefault()
        if (selectable) return
        onMenu(entry, event.clientX, event.clientY)
      }}
    >
      {selectable && (
        <span className="card-check" aria-hidden="true">
          {selected ? '✓' : ''}
        </span>
      )}
      <button
        className="card-open"
        onClick={selectable ? onToggle : onOpen}
        aria-pressed={selectable ? selected : undefined}
      >
        <div className="cover" style={coverStyle(entry.title)}>
          {cover ? <img src={cover} alt="" /> : coverInitial(entry.title)}
        </div>
        <div className="meta">
          <div className="title" title={selectable ? entry.title : undefined}>
            {entry.title}
          </div>
          <div className="sub">
            {entry.format === 'network' ? '网络' : entry.format === 'epub' ? 'EPUB' : 'TXT'} ·{' '}
            {entry.chapterCount} 章
            {entry.format === 'epub' || entry.format === 'network' ? '' : ` · ${entry.encoding}`}
          </div>
          <NetworkBookBadge
            entry={entry}
            sourceMissing={sourceMissing}
            progress={downloadProgress}
          />
          <div className="sub">
            进度 {entry.progressPercent}% · 广告 {entry.stats.adLinesRemoved} 行 · 重复段{' '}
            {entry.stats.duplicateParagraphsMerged}
          </div>
          {entry.stats.suspectedDuplicateChapters > 0 && (
            <div className="sub warn">疑似重复章节 {entry.stats.suspectedDuplicateChapters}</div>
          )}
        </div>
      </button>
      {!selectable && (
        <button
          className="card-more"
          aria-label={`管理《${entry.title}》`}
          onClick={(event) => {
            event.stopPropagation()
            const rect = event.currentTarget.getBoundingClientRect()
            onMenu(entry, rect.right, rect.bottom)
          }}
        >
          ⋯
        </button>
      )}
    </article>
  )
}
