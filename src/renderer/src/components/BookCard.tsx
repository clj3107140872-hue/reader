import { useEffect, useState } from 'react'
import type { LibraryEntry } from '../../../core/model'
import { useBookCover } from '../hooks/useBookCover'
import { readingState } from '../shelf'
import { PaperIcon, PaperLandscape } from './PaperArt'

interface BookCardProps {
  entry: LibraryEntry
  print: number
  featured?: boolean
  onOpen: () => void
  onMenu: (entry: LibraryEntry, x: number, y: number) => void
  selectable: boolean
  selected: boolean
  onToggle: () => void
  sourceMissing: boolean
  downloadProgress?: { done: number; total: number }
}

function BookLocation({ entry, featured }: { entry: LibraryEntry; featured: boolean }) {
  const state = readingState(entry)
  const [chapter, setChapter] = useState('')
  useEffect(() => {
    setChapter('')
    if (state !== 'reading') return
    let current = true
    void window.api.libraryPosition(entry.id, featured).then((position) => {
      if (!current || !position) return
      setChapter(position.title?.trim() || `第 ${position.index + 1} 章`)
    }).catch(() => {
      // A missing progress file or catalog should not prevent opening the book.
    })
    return () => { current = false }
  }, [entry.id, entry.lastReadAt, entry.chapterCount, featured, state])

  if (state === 'finished') return <><PaperIcon name="done" size={14} />已读完</>
  if (state === 'unread') return <>未读</>
  return (
    <>
      {chapter && <><span className="paper-chapter" title={chapter}>{chapter}</span><span>·</span></>}
      <span>{entry.progressPercent}%</span>
    </>
  )
}

export default function BookCard({
  entry, print, featured = false, onOpen, onMenu, selectable, selected,
  onToggle, sourceMissing, downloadProgress
}: BookCardProps) {
  const cover = useBookCover(entry.hasCover ? entry.id : null)
  const duplicates = entry.stats.suspectedDuplicateChapters
  const warning = sourceMissing ? '书源已删除' : duplicates > 0 ? `疑似重复章节 ${duplicates}` : ''
  const download = downloadProgress && `下载中 ${downloadProgress.done}/${downloadProgress.total}`

  return (
    <article
      className={`card paper-book${featured ? ' paper-feature' : ''}${selected ? ' is-selected' : ''}`}
      onContextMenu={(event) => {
        event.preventDefault()
        if (!selectable) onMenu(entry, event.clientX, event.clientY)
      }}
    >
      <button
        className="card-open paper-open"
        onClick={selectable ? onToggle : onOpen}
        aria-pressed={selectable ? selected : undefined}
        title={entry.title}
      >
        {featured && <PaperLandscape />}
        {(!featured || cover) && (
          <span className="paper-cover" aria-hidden="true">
            {cover ? <img src={cover} alt="" /> : (
              <svg viewBox="0 0 72 100"><use href={`#paper-print-${print}`} /></svg>
            )}
          </span>
        )}
        {featured && <span className="paper-kicker"><PaperIcon name="mark" size={14} />上次阅读</span>}
        <span className="paper-title">{entry.title}</span>
        {entry.author && <span className="paper-author">{entry.author}</span>}
        <span className="paper-location">
          <BookLocation entry={entry} featured={featured} />
        </span>
        {download && <span className="paper-download">{download}</span>}
        {featured && <span className="paper-resume">继续阅读 <PaperIcon name="arrow" size={16} /></span>}
        {selectable && (
          <span className="paper-check" aria-hidden="true">
            {selected && <PaperIcon name="check" size={15} />}
          </span>
        )}
      </button>
      {!selectable && (
        <button
          className={`card-more paper-manage${warning ? ' has-warning' : ''}`}
          aria-label={`管理《${entry.title}》${warning}`}
          title={warning || '书籍管理'}
          onClick={(event) => {
            const rect = event.currentTarget.getBoundingClientRect()
            onMenu(entry, rect.right, rect.bottom)
          }}
        >
          <PaperIcon name={warning ? 'warn' : 'more'} size={18} />
        </button>
      )}
    </article>
  )
}
