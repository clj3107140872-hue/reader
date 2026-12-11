import { useEffect, useRef, useState } from 'react'
import type { ReactElement } from 'react'
import type { NetworkSearchGroup, NetworkSearchItem } from '../../../core/booksource/model'
import type { NetworkSearchDone, NetworkSearchPayload } from '../../../shared/api'
import SearchHistory from '../components/SearchHistory'
import ThemeToggle from '../components/ThemeToggle'
import { coverStyle } from '../covers'
import { errorText } from '../errors'
import {
  addSearchHistory,
  clearSearchHistory,
  loadSearchHistory,
  removeSearchHistory
} from '../searchHistory'

function qualityGrade(score: number): string {
  if (score >= 75) return 'good'
  if (score >= 50) return 'mid'
  return 'bad'
}

function coverText(title: string): string {
  return title.trim().slice(0, 1) || '书'
}

function SearchIcon({ large }: { large?: boolean }): ReactElement {
  return (
    <svg
      className={large ? 'network-icon large' : 'network-icon'}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.6-3.6" />
    </svg>
  )
}

export function NetworkSearchGroupView({
  group,
  expanded,
  onToggle,
  onAdd,
  onOpen,
  adding
}: {
  group: NetworkSearchGroup
  expanded: boolean
  onToggle: () => void
  onAdd: (item: NetworkSearchItem) => void
  onOpen: (shelfId: string) => void
  adding: string | null
}) {
  const best = group.items.find((item) => item.sourceId === group.bestSourceId) ?? group.items[0]
  const others = group.items.filter((item) => item !== best)
  const renderItem = (item: NetworkSearchItem, compact = false): ReactElement => {
    const key = `${item.sourceId}:${item.bookUrl}`
    const shelfId = item.shelfId
    return (
      <div key={`${item.sourceId}:${item.bookUrl}`} className={compact ? 'network-result compact' : 'network-result'}>
        {!compact && (
          <div className="network-cover" style={coverStyle(item.title)} aria-hidden="true">
            <span>{coverText(item.title)}</span>
          </div>
        )}
        <div className="network-result-main">
          <div className="network-result-title">
            <span className="network-result-name">{item.title}</span>
            {item.author && <span className="network-result-author">{item.author}</span>}
            {item.starred && <span className="tag star">标星</span>}
            {item.inShelf && <span className="tag">已在书架</span>}
          </div>
          {compact ? (
            <div className="network-result-sub">
              来源：{item.sourceName} · 评分 {item.qualityScore.toFixed(1)}
              {item.lastChapter ? ` · 最新：${item.lastChapter}` : ''}
            </div>
          ) : (
            <div className="network-result-meta">
              <span className="network-source-badge">{item.sourceName}</span>
              <span className={`network-score ${qualityGrade(item.qualityScore)}`}>
                评分 {item.qualityScore.toFixed(1)}
              </span>
              {item.lastChapter && (
                <span className="network-latest">最新：{item.lastChapter}</span>
              )}
            </div>
          )}
          {item.intro && <p className="network-result-intro">{item.intro}</p>}
        </div>
        {shelfId ? (
          <button className="network-add" onClick={() => onOpen(shelfId)}>打开</button>
        ) : item.inShelf ? (
          <button className="network-add" disabled>已在书架</button>
        ) : (
          <button
            className="network-add"
            disabled={adding === key}
            onClick={() => onAdd(item)}
          >
            {adding === key ? '加入中…' : '加入书架'}
          </button>
        )}
      </div>
    )
  }
  return (
    <article className="network-group">
      {renderItem(best)}
      {others.length > 0 && (
        <div className="network-others-wrap">
          <button className="network-others" onClick={onToggle}>
            {expanded ? '收起其他来源' : `其他来源 ${others.length}`}
            <span className={expanded ? 'network-chevron open' : 'network-chevron'} aria-hidden="true">
              ▾
            </span>
          </button>
          {expanded && <div className="network-others-list">{others.map((item) => renderItem(item, true))}</div>}
        </div>
      )}
    </article>
  )
}

/** 搜索完成后的提示与动作状态；单独导出以便按完成计数做行为测试。 */
export function searchDoneNotice(
  done: NetworkSearchDone,
  scope: 'quality' | 'all'
): { message: string; failed: boolean; cancelled: boolean } {
  if (done.cancelled) return { message: '已取消搜索', failed: false, cancelled: true }
  const failed =
    done.searched > 0 && done.succeeded === 0 && done.empty === 0 && done.failed > 0
  if (failed) {
    return {
      message: `搜索失败：${done.failed} 个书源都没有返回结果，请检查网络后重试`,
      failed: true,
      cancelled: false
    }
  }
  if (done.groups.length === 0) {
    return {
      message:
        scope === 'all' ? '没有找到这本书' : '没有找到这本书，可以换全量书源再试',
      failed: false,
      cancelled: false
    }
  }
  return { message: '', failed: false, cancelled: false }
}

export function NetworkSearchNotice({
  message,
  retry,
  searchAll,
  onRetry,
  onSearchAll
}: {
  message: string
  /** All sources failed (or the search itself errored): offer 重试, not full search. */
  retry: boolean
  /** A genuine zero-result quality search: offer the full-source rerun. */
  searchAll: boolean
  onRetry: () => void
  onSearchAll: () => void
}) {
  if (!message && !retry && !searchAll) return null
  return (
    <div className="network-notice">
      {message && <p className="hint">{message}</p>}
      {retry && (
        <button type="button" className="link-button" onClick={onRetry}>
          重试
        </button>
      )}
      {searchAll && (
        <button type="button" className="link-button" onClick={onSearchAll}>
          用全量书源再搜一次
        </button>
      )}
    </div>
  )
}

export default function NetworkSearch({
  networkEnabled,
  onBack,
  onAdded,
  onOpenBook,
  night = false,
  onToggleTheme
}: {
  networkEnabled: boolean
  onBack: () => void
  onAdded: () => void
  onOpenBook: (bookId: string) => void
  night?: boolean
  onToggleTheme?: () => void
}) {
  const [keyword, setKeyword] = useState('')
  const [history, setHistory] = useState<string[]>(() => loadSearchHistory())
  const [scope, setScope] = useState<'quality' | 'all'>('quality')
  const [payload, setPayload] = useState<NetworkSearchPayload | null>(null)
  const [sourceEvents, setSourceEvents] = useState<Record<string, string>>({})
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [searching, setSearching] = useState(false)
  const [searchFailed, setSearchFailed] = useState(false)
  const [searchCancelled, setSearchCancelled] = useState(false)
  const [adding, setAdding] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const [toast, setToast] = useState('')
  const requestRef = useRef('')
  const scopeRef = useRef<'quality' | 'all'>('quality')

  useEffect(() => {
    const offSource = window.api.onNetworkSearchSource((event) => {
      if (event.requestId !== requestRef.current) return
      setSourceEvents((current) => ({
        ...current,
        [event.sourceId]:
          event.status === 'error'
            ? `${event.sourceName}：失败（${event.message ?? '未知错误'}）`
            : `${event.sourceName}：${event.count} 条`
      }))
    })
    const offResults = window.api.onNetworkSearchResults((next) => {
      if (next.requestId === requestRef.current) setPayload(next)
    })
    const offDone = window.api.onNetworkSearchDone((done) => {
      if (done.requestId !== requestRef.current) return
      setSearching(false)
      const outcome = searchDoneNotice(done, scopeRef.current)
      setSearchFailed(outcome.failed)
      setSearchCancelled(outcome.cancelled)
      if (outcome.message) setMessage(outcome.message)
      setPayload((current) =>
        current
          ? {
              ...current,
              groups: done.groups,
              searched: done.searched,
              succeeded: done.succeeded,
              empty: done.empty,
              failed: done.failed,
              remaining: 0
            }
          : {
              requestId: done.requestId,
              groups: done.groups,
              searched: done.searched,
              succeeded: done.succeeded,
              empty: done.empty,
              failed: done.failed,
              remaining: 0,
              scope: scopeRef.current
            }
      )
    })
    const offError = window.api.onNetworkSearchError((event) => {
      if (event.requestId !== requestRef.current) return
      setSearching(false)
      setSearchFailed(true)
      setMessage(`搜索失败：${errorText(event.message)}`)
    })
    return () => { offSource(); offResults(); offDone(); offError() }
  }, [])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(''), 2000)
    return () => window.clearTimeout(timer)
  }, [toast])

  const run = async (nextScope: 'quality' | 'all', override?: string): Promise<void> => {
    const text = (override ?? keyword).trim()
    if (!text || searching) return
    if (override !== undefined) setKeyword(text)
    if (!networkEnabled) {
      setMessage('已关闭「允许联网」，请先在设置 → 网络里打开')
      return
    }
    setHistory(addSearchHistory(text))
    const requestId = crypto.randomUUID()
    requestRef.current = requestId
    scopeRef.current = nextScope
    setScope(nextScope)
    setSearching(true)
    setSearchFailed(false)
    setSearchCancelled(false)
    setPayload(null)
    setSourceEvents({})
    setExpanded(new Set())
    setMessage('')
    try {
      const done = await window.api.searchNetwork({ requestId, keyword: text, scope: nextScope })
      if (requestId === requestRef.current) setPayload((current) => current ? { ...current, groups: done.groups } : current)
    } catch (reason) {
      if (requestId === requestRef.current) {
        setSearchFailed(true)
        setMessage(`搜索失败：${errorText(reason)}`)
      }
    } finally {
      if (requestId === requestRef.current) setSearching(false)
    }
  }

  const add = async (item: NetworkSearchItem): Promise<void> => {
    const key = `${item.sourceId}:${item.bookUrl}`
    setAdding(key)
    try {
      const result = await window.api.addNetworkBook({
        sourceId: item.sourceId,
        bookUrl: item.bookUrl,
        title: item.title,
        author: item.author,
        ...(item.intro ? { intro: item.intro } : {}),
        ...(item.kind ? { kind: item.kind } : {}),
        ...(item.lastChapter ? { lastChapter: item.lastChapter } : {})
      })
      setToast(`已加入书架：${item.title}`)
      if (result.warnings.length > 0) {
        // 有降级提示时留在搜索页，否则提示会随页面切换一起消失。
        setMessage(`已加入书架：${item.title}。提示：${result.warnings.join('；')}`)
      } else {
        onAdded()
      }
    } catch (reason) {
      setToast(`加入失败：${errorText(reason)}`)
    } finally {
      setAdding(null)
    }
  }

  const groupCount = payload?.groups.length ?? 0
  const showWelcome = !searching && !payload && !message

  return (
    <div className="app network-page">
      <header className="toolbar">
        <button className="ghost" onClick={onBack}>← 书架</button>
        <h1>网络搜索</h1>
        <div className="toolbar-actions">
          {onToggleTheme && <ThemeToggle night={night} onToggle={onToggleTheme} />}
        </div>
      </header>

      <section className="network-hero">
        <div className="network-hero-copy">
          <p className="network-hero-kicker">全网搜书</p>
          <h2>想看的书，直接搜</h2>
          <p className="network-hero-sub">同时搜索你导入的所有书源，挑最好的来源加入书架。</p>
        </div>
        <form
          className="network-search-bar"
          onSubmit={(event) => { event.preventDefault(); void run(scope) }}
        >
          <div className="network-search-input">
            <SearchIcon />
            <input
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              placeholder="输入书名或作者，例如：诡秘之主"
              autoFocus
            />
          </div>
          <button type="submit" className="network-search-submit" disabled={searching || !keyword.trim()}>
            {searching ? '搜索中…' : '搜索'}
          </button>
          {searching && (
            <button
              type="button"
              className="network-search-cancel"
              onClick={() => void window.api.cancelNetworkSearch(requestRef.current)}
            >
              取消
            </button>
          )}
        </form>
        <div className="network-scope-row">
          <div className="network-scope-switch" role="group" aria-label="搜索范围">
            <button
              type="button"
              className={scope === 'quality' ? 'active' : ''}
              aria-pressed={scope === 'quality'}
              disabled={searching}
              onClick={() => setScope('quality')}
            >
              优质书源
            </button>
            <button
              type="button"
              className={scope === 'all' ? 'active' : ''}
              aria-pressed={scope === 'all'}
              disabled={searching}
              onClick={() => setScope('all')}
            >
              全量书源
            </button>
          </div>
          <span className="network-scope-hint">
            {scope === 'quality' ? '默认只搜优质书源，更快更稳' : '全量搜索较慢，适合冷门书'}
          </span>
        </div>
        <SearchHistory
          items={history}
          onPick={(term) => void run(scope, term)}
          onRemove={(term) => setHistory(removeSearchHistory(term))}
          onClear={() => {
            clearSearchHistory()
            setHistory([])
          }}
        />
        {!networkEnabled && (
          <p className="network-offline-note">
            已关闭「允许联网」，搜索和下载不可用；已缓存章节仍可阅读。
          </p>
        )}
      </section>

      <NetworkSearchNotice
        message={message}
        retry={searchFailed && !searching}
        searchAll={
          !searching &&
          !searchFailed &&
          !searchCancelled &&
          !!payload &&
          payload.scope === 'quality' &&
          payload.groups.length === 0
        }
        onRetry={() => void run(scopeRef.current)}
        onSearchAll={() => void run('all')}
      />

      {searching && (
        <div className="network-progress-card">
          <span className="network-spinner" aria-hidden="true" />
          <div className="network-progress-main">
            <p className="network-progress-title">正在搜索「{keyword.trim()}」…</p>
            <p className="network-progress-sub">
              已搜索 {payload?.searched ?? 0} 个来源 · 成功 {payload?.succeeded ?? 0} 个 ·
              空 {payload?.empty ?? 0} 个 · 失败 {payload?.failed ?? 0} 个
            </p>
          </div>
        </div>
      )}

      {Object.values(sourceEvents).length > 0 && (
        <details className="network-progress">
          <summary>搜索明细</summary>
          <ul>{Object.entries(sourceEvents).map(([id, text]) => <li key={id}>{text}</li>)}</ul>
        </details>
      )}

      {showWelcome && (
        <div className="network-welcome">
          <div className="network-welcome-icon"><SearchIcon large /></div>
          <p className="network-welcome-title">输入书名或作者开始搜书</p>
          <p className="network-welcome-sub">会同时搜索你导入的所有书源，并排好最佳来源。</p>
        </div>
      )}

      {groupCount > 0 && (
        <div className="network-results-head">
          <span>找到 {groupCount} 本书</span>
          <span className="network-results-note">按匹配度与书源质量排序</span>
        </div>
      )}

      <div className="network-results">
        {payload?.groups.map((group) => (
          <NetworkSearchGroupView
            key={group.key}
            group={group}
            expanded={expanded.has(group.key)}
            onToggle={() => setExpanded((current) => {
              const next = new Set(current)
              if (next.has(group.key)) next.delete(group.key)
              else next.add(group.key)
              return next
            })}
            onAdd={(item) => void add(item)}
            onOpen={onOpenBook}
            adding={adding}
          />
        ))}
      </div>
      {!searching && payload && payload.groups.length === 0 && !message && (
        <p className="empty">没有结果。</p>
      )}
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  )
}
