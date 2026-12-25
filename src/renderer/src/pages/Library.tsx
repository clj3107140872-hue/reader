import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { DownloadProgress } from '../../../core/booksource/model'
import type { LibraryEntry } from '../../../core/model'
import type {
  BackupInfo,
  FindMergesResult,
  ImportSummary,
  ImportSuspect,
  MergeCandidate,
  ReprocessResult
} from '../../../shared/api'
import BookCard from '../components/BookCard'
import BookInfo from '../components/BookInfo'
import ChapterMarkerDialog from '../components/ChapterMarkerDialog'
import CleaningDialog from '../components/CleaningDialog'
import EncodingDialog from '../components/EncodingDialog'
import { PaperIcon, PaperPrints, printCount } from '../components/PaperArt'
import ShelfHeader from '../components/ShelfHeader'
import Modal from '../components/Modal'
import { filters, shelfPrints, shelfView, sortLabels, type ShelfFilter, type SortMode } from '../shelf'
import { errorText } from '../errors'
import { useFileDrop } from '../hooks/useFileDrop'

// Restore the shelf once when navigating back from a book in this window.
let returnView: { filter: ShelfFilter; query: string; sort: SortMode; scroll: number } | null = null

interface MergeTally {
  merged: number
  skipped: number
  failed: number
  warnings: string[]
}

type BatchKind = 'delete' | 'reclean' | 'resplit'

const BATCH_LABELS: Record<BatchKind, string> = {
  delete: '删除',
  reclean: '重新清洗',
  resplit: '重新切章'
}

function limitedJoin(items: string[], limit = 3): string {
  if (items.length <= limit) return items.join('；')
  return `${items.slice(0, limit).join('；')}；另 ${items.length - limit} 项`
}

function filesText(files: string[]): string {
  return files.length > 0 ? files.join('、') : '未知文件'
}

function backupReasonLabel(backup: BackupInfo): string {
  if (backup.reason === 'merge') return '合并前'
  if (backup.reason === 'reclean') return '重新清洗前'
  if (backup.reason === 'resplit') return '重新切章前'
  if (backup.reason === 'encoding') return '切换编码前'
  return '自动备份'
}

function backupTime(iso: string): string {
  const date = new Date(iso)
  return Number.isNaN(date.getTime())
    ? iso
    : date.toLocaleString('zh-CN', { hour12: false })
}

type Dialog =
  | { kind: 'source'; entry: LibraryEntry }
  | { kind: 'delete'; entry: LibraryEntry }
  | { kind: 'reclean'; entry: LibraryEntry }
  | { kind: 'resplit'; entry: LibraryEntry }
  | { kind: 'markers'; entry: LibraryEntry }
  | { kind: 'encoding'; entry: LibraryEntry }
  | { kind: 'convert'; entry: LibraryEntry }
  | { kind: 'cleaning'; bookId: string | null; tab: 'report' | 'rules' }

interface ToastAction {
  label: string
  run: () => void
}

const STAGE_LABELS: Record<string, string> = {
  reading: '读取中',
  parsing: '解析中',
  writing: '写入中',
  done: '完成'
}

function clampMenu(x: number, y: number): { x: number; y: number } {
  return {
    x: Math.max(8, Math.min(x, window.innerWidth - 214)),
    y: Math.max(40, Math.min(y, window.innerHeight - 396))
  }
}

export default function Library({
  onOpen,
  onOpenSources,
  onOpenNetworkSearch,
  networkEnabled = true,
  night = false,
  onToggleTheme
}: {
  onOpen: (bookId: string) => void
  onOpenSources?: () => void
  onOpenNetworkSearch?: () => void
  networkEnabled?: boolean
  night?: boolean
  onToggleTheme?: () => void
}) {
  const [entries, setEntries] = useState<LibraryEntry[]>([])
  const [toast, setToast] = useState<{ id: number; text: string; action?: ToastAction } | null>(null)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState('')
  const [sort, setSort] = useState<SortMode>(returnView?.sort ?? 'recent')
  const [query, setQuery] = useState(returnView?.query ?? '')
  const [shelfFilter, setShelfFilter] = useState<ShelfFilter>(returnView?.filter ?? 'all')
  const [loaded, setLoaded] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [menu, setMenu] = useState<{ entry: LibraryEntry; x: number; y: number } | null>(null)
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [actionBusy, setActionBusy] = useState(false)
  const [mergeQueue, setMergeQueue] = useState<ImportSuspect[]>([])
  const [selectionMode, setSelectionMode] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [batchConfirm, setBatchConfirm] = useState<BatchKind | null>(null)
  const [batch, setBatch] = useState<{ kind: BatchKind; total: number; done: number } | null>(null)
  const [mergeCandidates, setMergeCandidates] = useState<MergeCandidate[]>([])
  const [mergeTally, setMergeTally] = useState<MergeTally>({
    merged: 0,
    skipped: 0,
    failed: 0,
    warnings: []
  })
  const [findingMerges, setFindingMerges] = useState(false)
  const [mergeTotal, setMergeTotal] = useState(0)
  const [backups, setBackups] = useState<BackupInfo[]>([])
  const [backupConfirm, setBackupConfirm] = useState<string | null>(null)
  const [backupBusy, setBackupBusy] = useState(false)
  const [sourceIds, setSourceIds] = useState<Set<string>>(new Set())
  const [sourcesLoaded, setSourcesLoaded] = useState(false)
  const [downloads, setDownloads] = useState<Record<string, DownloadProgress>>({})
  const [downloading, setDownloading] = useState<Set<string>>(new Set())
  const [convertNext, setConvertNext] = useState<Dialog | null>(null)
  const busyRef = useRef(false)

  const notify = (text: string, action?: ToastAction): void =>
    setToast({ id: Date.now(), text, action })

  const { matches, counts, latest } = useMemo(
    () => shelfView(entries, shelfFilter, query, sort), [entries, shelfFilter, query, sort]
  )
  const prints = useMemo(() => shelfPrints(entries, printCount), [entries])
  const featured = selectionMode ? undefined : latest
  const grid = featured ? matches.filter((book) => book.id !== featured.id) : matches

  const enterSelection = (): void => {
    setMenu(null)
    setSelectionMode(true)
    setSelected(new Set())
  }

  const exitSelection = (): void => {
    setSelectionMode(false)
    setSelected(new Set())
    setMergeCandidates([])
    setMergeTotal(0)
    setMergeTally({ merged: 0, skipped: 0, failed: 0, warnings: [] })
  }

  const toggleSelected = (id: string): void => {
    if (actionBusy) return
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  // The grid includes the featured book in selection mode. All counts, dialogs
  // and destructive operations use the same intersection with the current view.
  const selectedEntries = grid.filter((book) => selected.has(book.id))
  const selectedCount = selectedEntries.length
  const allSelected = grid.length > 0 && selectedCount === grid.length
  const toggleSelectAll = (): void => {
    if (actionBusy || !selectionMode) return
    setSelected(allSelected ? new Set() : new Set(grid.map((book) => book.id)))
  }

  const changeFilter = (filter: ShelfFilter): void => {
    if (filter === shelfFilter) return
    setShelfFilter(filter)
    setSelected(new Set())
  }

  const changeQuery = (value: string): void => {
    setQuery(value)
    setSelected(new Set())
  }

  const runBatch = async (kind: BatchKind): Promise<void> => {
    const targets = selectedEntries
    if (targets.length === 0) return
    if (busyRef.current) {
      notify('正在导入，请稍候')
      return
    }
    if (actionBusy) return
    setBatchConfirm(null)
    setActionBusy(true)
    let done = 0
    const failures: string[] = []
    const kept: string[] = []
    const skippedNetwork =
      kind === 'delete' ? 0 : targets.filter((entry) => entry.format === 'network').length
    const runnable =
      kind === 'delete' ? targets : targets.filter((entry) => entry.format !== 'network')

    for (let index = 0; index < runnable.length; index++) {
      const entry = runnable[index]
      setBatch({ kind, total: runnable.length, done: index + 1 })
      try {
        if (kind === 'delete') {
          await window.api.removeBook(entry.id)
        } else {
          const result =
            kind === 'reclean'
              ? await window.api.recleanBook(entry.id)
              : await window.api.resplitBook(entry.id)
          if (result.warning) kept.push(entry.title)
        }
        done += 1
      } catch (reason) {
        failures.push(`《${entry.title}》：${errorText(reason)}`)
      }
    }

    setBatch(null)
    setActionBusy(false)
    const keptText =
      kept.length > 0
        ? `；保持原样 ${kept.length} 本：${limitedJoin(kept.map((title) => `《${title}》`))}`
        : ''
    const failureText =
      failures.length > 0
        ? `；失败 ${failures.length} 本：${limitedJoin(failures)}`
        : ''
    const skippedText =
      skippedNetwork > 0 ? `；已跳过 ${skippedNetwork} 本未转本地的网络书` : ''
    const summary =
      failures.length > 0
        ? `${BATCH_LABELS[kind]}完成 ${done} 本${keptText}${failureText}${skippedText}`
        : `${BATCH_LABELS[kind]}完成，共 ${done} 本${keptText}${skippedText}`
    notify(summary)
    if (kind === 'delete') exitSelection()
    try {
      await refresh()
    } catch (reason) {
      notify(`${summary}；书架刷新失败：${errorText(reason)}`)
    }
  }

  const finishMerge = (remaining: MergeCandidate[], tally: MergeTally): void => {
    setMergeCandidates(remaining)
    if (remaining.length > 0) return
    setMergeTotal(0)
    const warnings = tally.warnings.length > 0 ? `；${limitedJoin(tally.warnings)}` : ''
    const summary = `判断合并完成：合并 ${tally.merged} 对、跳过 ${tally.skipped} 对、失败 ${tally.failed} 对${warnings}`
    notify(summary)
    setMergeTally({ merged: 0, skipped: 0, failed: 0, warnings: [] })
    void refresh().catch((reason) =>
      notify(`${summary}；书架刷新失败：${errorText(reason)}`)
    )
  }

  const findMerges = async (): Promise<void> => {
    if (selectedCount < 2) {
      notify('请至少勾选 2 本书')
      return
    }
    if (busyRef.current) {
      notify('正在导入，请稍候')
      return
    }
    setActionBusy(true)
    setFindingMerges(true)
    try {
      const result: FindMergesResult = await window.api.findMerges(selectedEntries.map((entry) => entry.id))
      if (result.candidates.length === 0) {
        notify(
          result.warnings.length > 0
            ? `${limitedJoin(result.warnings)}；没有发现可能是同一本书的候选`
            : '没有发现可能是同一本书的候选'
        )
        return
      }
      if (result.warnings.length > 0) notify(limitedJoin(result.warnings))
      setMergeTally({ merged: 0, skipped: 0, failed: 0, warnings: [] })
      setMergeTotal(result.candidates.length)
      setMergeCandidates(result.candidates)
    } catch (reason) {
      notify(`判断合并失败：${errorText(reason)}`)
    } finally {
      setFindingMerges(false)
      setActionBusy(false)
    }
  }

  const skipCandidate = (): void => {
    if (actionBusy) return
    if (mergeCandidates.length === 0) return
    const tally = { ...mergeTally, skipped: mergeTally.skipped + 1 }
    setMergeTally(tally)
    finishMerge(mergeCandidates.slice(1), tally)
  }

  const confirmCandidate = async (): Promise<void> => {
    const candidate = mergeCandidates[0]
    if (!candidate) return
    setActionBusy(true)
    try {
      const existingEntries = await window.api.libraryList()
      const existing = new Set(existingEntries.map((entry) => entry.id))
      if (!existing.has(candidate.targetId) || !existing.has(candidate.sourceId)) {
        notify(`《${candidate.targetTitle}》或《${candidate.sourceTitle}》已不在书架，已跳过这一对`)
        const tally = { ...mergeTally, skipped: mergeTally.skipped + 1 }
        setMergeTally(tally)
        finishMerge(mergeCandidates.slice(1), tally)
        return
      }

      for (const id of [candidate.targetId, candidate.sourceId]) {
        const entry = existingEntries.find((item) => item.id === id)
        if (entry?.format !== 'network') continue
        if (entry.downloadState !== 'complete') {
          notify(`《${entry.title}》未下载全本，已跳过这一对`)
          const tally = { ...mergeTally, skipped: mergeTally.skipped + 1 }
          setMergeTally(tally)
          finishMerge(mergeCandidates.slice(1), tally)
          return
        }
        await window.api.convertToLocal(id)
      }

      const result = await window.api.mergeBooks(candidate.targetId, candidate.sourceId)
      setSelected((current) => {
        const next = new Set(current)
        next.delete(candidate.sourceId)
        return next
      })
      const warnings = result.warning
        ? [...mergeTally.warnings, result.warning]
        : mergeTally.warnings
      const tally = { ...mergeTally, merged: mergeTally.merged + 1, warnings }
      setMergeTally(tally)
      finishMerge(mergeCandidates.slice(1), tally)
    } catch (reason) {
      notify(`合并失败：${errorText(reason)}`)
      const tally = { ...mergeTally, failed: mergeTally.failed + 1 }
      setMergeTally(tally)
      finishMerge(mergeCandidates.slice(1), tally)
    } finally {
      setActionBusy(false)
    }
  }

  const refresh = async (): Promise<void> => {
    setEntries(await window.api.libraryList())
    setLoadError('')
    setLoaded(true)
  }

  useLayoutEffect(() => {
    if (!loaded || !returnView) return
    window.scrollTo(0, returnView.scroll)
    returnView = null
  }, [loaded])

  const loadShelf = (): void => {
    void refresh().catch((reason) => setLoadError(errorText(reason)))
  }

  useEffect(() => {
    loadShelf()
    void window.api
      .getStartupNotice()
      .then((notice) => {
        if (notice.libraryRestored) notify('书库索引损坏，已从备份恢复')
      })
      .catch(() => {})
    return window.api.onImportProgress((payload) => {
      setProgress(`正在处理：${payload.fileName} · ${STAGE_LABELS[payload.stage] ?? payload.stage}`)
    })
  }, [])

  useEffect(() => {
    void window.api
      .sourceList()
      .then((items) => {
        setSourceIds(new Set(items.map((item) => item.id)))
        setSourcesLoaded(true)
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    const offProgress = window.api.onDownloadProgress((payload) => {
      setDownloads((current) => ({ ...current, [payload.bookId]: payload }))
    })
    const offDone = window.api.onDownloadDone((payload) => {
      setDownloads((current) => {
        const next = { ...current }
        delete next[payload.bookId]
        return next
      })
      setDownloading((current) => {
        const next = new Set(current)
        next.delete(payload.bookId)
        return next
      })
      if (payload.cancelled) notify('已取消下载')
      else if (payload.failedChapters.length > 0) {
        notify(`下载完成，但有 ${payload.failedChapters.length} 章失败，可再次点击继续`)
      } else notify('已下载全本')
      void refresh()
    })
    return () => {
      offProgress()
      offDone()
    }
  }, [])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), toast.action ? 8000 : 5000)
    return () => window.clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    if (!menu) return
    const handleKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setMenu(null)
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [menu])

  useEffect(() => {
    if (!selectionMode) return
    const handleKey = (event: KeyboardEvent): void => {
      if (actionBusy) return
      if (event.key !== 'Escape') return
      if (dialog || mergeQueue.length > 0 || batchConfirm || mergeCandidates.length > 0) return
      exitSelection()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [selectionMode, actionBusy, dialog, batchConfirm, mergeQueue.length, mergeCandidates.length])

  const applySummary = async (summary: ImportSummary): Promise<void> => {
    if (summary.canceled) return
    const parts: string[] = []
    if (summary.imported > 0) parts.push(`成功导入 ${summary.imported} 本`)
    if (summary.duplicates.length > 0) parts.push(`已在书库：${limitedJoin(summary.duplicates)}`)
    if (summary.errors.length > 0) parts.push(`失败：${limitedJoin(summary.errors)}`)
    if (summary.warnings.length > 0) parts.push(`提示：${limitedJoin(summary.warnings)}`)
    const latest = summary.importedBooks[summary.importedBooks.length - 1]
    notify(
      parts.length > 0 ? parts.join(' ｜ ') : '没有导入任何文件',
      latest
        ? {
            label: '查看清洗报告',
            run: () => setDialog({ kind: 'cleaning', bookId: latest.id, tab: 'report' })
          }
        : undefined
    )
    if (summary.suspects.length > 0) setMergeQueue(summary.suspects)
    await refresh()
  }

  const runImport = async (task: () => Promise<ImportSummary>): Promise<void> => {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    setProgress('')
    try {
      await applySummary(await task())
    } catch (reason) {
      notify(`导入失败：${errorText(reason)}`)
    } finally {
      busyRef.current = false
      setBusy(false)
      setProgress('')
    }
  }

  const handleImport = (): Promise<void> => runImport(() => window.api.chooseAndImport())

  const pendingMerge = mergeQueue[0] ?? null

  const confirmMerge = async (): Promise<void> => {
    if (!pendingMerge) return
    setActionBusy(true)
    try {
      const result = await window.api.mergeBooks(pendingMerge.id, pendingMerge.sourceId)
      setMergeQueue((queue) => queue.filter((item) => item.sourceId !== pendingMerge.sourceId))
      notify(
        `已合并为《${result.title}》，共 ${result.chapterCount} 章${
          result.warning ? `；${result.warning}` : ''
        }`
      )
      await refresh()
    } catch (reason) {
      notify(`合并失败：${errorText(reason)}`)
    } finally {
      setActionBusy(false)
    }
  }

  const skipMerge = (): void => {
    if (actionBusy) return
    setMergeQueue((queue) => queue.slice(1))
  }

  const stopMerge = (): void => {
    if (actionBusy) return
    finishMerge([], mergeTally)
  }

  const importPaths = async (paths: string[]): Promise<void> => {
    if (busyRef.current) {
      notify('正在导入，请稍候')
      return
    }
    await runImport(() => window.api.importPaths(paths))
  }

  const dragging = useFileDrop((paths) => {
    if (selectionMode) {
      notify('选择模式下不能导入，请先退出选择')
      return
    }
    if (dialog || pendingMerge || batchConfirm || mergeCandidates.length > 0 || actionBusy) return
    void importPaths(paths)
  })

  const confirmDelete = async (entry: LibraryEntry): Promise<void> => {
    setActionBusy(true)
    try {
      await window.api.removeBook(entry.id)
      setDialog(null)
      notify(`已删除《${entry.title}》`)
      await refresh()
    } catch (reason) {
      notify(`删除失败：${errorText(reason)}`)
    } finally {
      setActionBusy(false)
    }
  }

  const openSource = async (entry: LibraryEntry): Promise<void> => {
    setDialog({ kind: 'source', entry })
    setBackups([])
    setBackupConfirm(null)
    if (entry.format === 'network') return
    try {
      setBackups(await window.api.listBackups(entry.id))
    } catch (reason) {
      setBackups([])
      notify(`读取备份失败：${errorText(reason)}`)
    }
  }

  const closeSource = (): void => {
    if (backupBusy) return
    setBackupConfirm(null)
    setDialog(null)
  }

  const confirmRestore = async (entry: LibraryEntry, name: string): Promise<void> => {
    if (backupBusy) return
    setBackupBusy(true)
    try {
      const result = await window.api.restoreBackup(entry.id, name)
      setBackupConfirm(null)
      setDialog(null)
      await refresh().catch(() => {})
      notify(result.restoredSource ? '已恢复备份，被合并的源书也已恢复' : '已恢复到所选备份')
    } catch (reason) {
      notify(`恢复失败：${errorText(reason)}`)
    } finally {
      setBackupBusy(false)
    }
  }

  const confirmReprocess = async (
    entry: LibraryEntry,
    kind: 'reclean' | 'resplit'
  ): Promise<void> => {
    setActionBusy(true)
    try {
      const result =
        kind === 'reclean'
          ? await window.api.recleanBook(entry.id)
          : await window.api.resplitBook(entry.id)
      setDialog(null)
      const label = kind === 'reclean' ? '重新清洗' : '重新切章'
      const detail =
        kind === 'reclean'
          ? `移除广告 ${result.stats.adLinesRemoved} 行，合并重复段 ${result.stats.duplicateParagraphsMerged} 处`
          : `共 ${result.chapterCount} 章`
      const markedAction: ToastAction | undefined =
        kind === 'resplit' && result.warning
          ? {
              label: '手动标记',
              run: () => setDialog({ kind: 'markers', entry })
            }
          : undefined
      notify(
        `已${label}《${entry.title}》：${detail}${result.warning ? `；${result.warning}` : ''}`,
        markedAction
      )
      await refresh()
    } catch (reason) {
      notify(`${kind === 'reclean' ? '重新清洗' : '重新切章'}失败：${errorText(reason)}`)
    } finally {
      setActionBusy(false)
    }
  }

  // A fully downloaded network book is converted to a local book before any
  // local-only edit; an incomplete one is refused with a notice.
  const openLocalDialog = (entry: LibraryEntry, next: Dialog): void => {
    if (entry.format !== 'network') {
      setDialog(next)
      return
    }
    if (entry.downloadState !== 'complete') {
      notify('未下载全本，无法执行这个操作')
      return
    }
    setConvertNext(next)
    setDialog({ kind: 'convert', entry })
  }

  const closeConvert = (): void => {
    if (actionBusy) return
    setConvertNext(null)
    setDialog(null)
  }

  const confirmConvert = async (entry: LibraryEntry): Promise<void> => {
    setActionBusy(true)
    try {
      await window.api.convertToLocal(entry.id)
    } catch (reason) {
      notify(`转换失败：${errorText(reason)}`)
      return
    } finally {
      setActionBusy(false)
    }
    const next = convertNext
    setConvertNext(null)
    setDialog(next)
    notify('已转为本地书')
    void refresh().catch((reason) => notify(`书架刷新失败：${errorText(reason)}`))
  }

  const runUpdateToc = async (entry: LibraryEntry): Promise<void> => {
    try {
      const result = await window.api.updateToc(entry.id)
      notify(result.added > 0 ? `目录已更新，新增 ${result.added} 章` : '目录已是最新')
      await refresh()
    } catch (reason) {
      notify(`更新目录失败：${errorText(reason)}`)
    }
  }

  const handleMarkersApplied = (entry: LibraryEntry, result: ReprocessResult): void => {
    setDialog(null)
    notify(
      `已按标记切分《${entry.title}》：共 ${result.chapterCount} 章${
        result.warning ? `；${result.warning}` : ''
      }`
    )
    void refresh().catch((reason) => notify(`书架刷新失败：${errorText(reason)}`))
  }

  const handleEncodingApplied = (entry: LibraryEntry, result: ReprocessResult): void => {
    setDialog(null)
    notify(
      `已切换编码并重新解析《${entry.title}》：共 ${result.chapterCount} 章${
        result.warning ? `；${result.warning}` : ''
      }`
    )
    void refresh().catch((reason) => notify(`书架刷新失败：${errorText(reason)}`))
  }

  const handleCleaningApplied = (result: ReprocessResult): void => {
    setDialog(null)
    const title = entries.find((entry) => entry.id === result.id)?.title ?? '这本书'
    notify(
      `已清洗《${title}》：移除广告 ${result.stats.adLinesRemoved} 行，合并重复段 ${result.stats.duplicateParagraphsMerged} 处`
    )
    void refresh().catch((reason) => notify(`书架刷新失败：${errorText(reason)}`))
  }

  const locked = busy || actionBusy || !!dialog || !!pendingMerge || !!batchConfirm ||
    mergeCandidates.length > 0 || !!menu
  const section = query.trim() ? '搜索结果' : shelfFilter !== 'all'
    ? filters[shelfFilter] + '书籍'
    : featured ? '其余藏书' : '全部藏书'

  const bookCard = (entry: LibraryEntry, primary = false) => (
    <BookCard
      key={entry.id}
      entry={entry}
      print={prints.get(entry.id) ?? 0}
      featured={primary}
      selectable={selectionMode}
      selected={selected.has(entry.id)}
      onToggle={() => toggleSelected(entry.id)}
      sourceMissing={sourcesLoaded && entry.format === 'network' &&
        !!entry.sourceId && !sourceIds.has(entry.sourceId)}
      downloadProgress={downloads[entry.id]}
      onOpen={() => {
        if (busyRef.current) return notify('正在导入，请稍候')
        if (locked || selectionMode) return
        returnView = { filter: shelfFilter, query, sort, scroll: window.scrollY }
        onOpen(entry.id)
      }}
      onMenu={(target, x, y) => {
        if (busyRef.current) return notify('正在导入，请稍候')
        if (locked || selectionMode) return
        setMenu({ entry: target, ...clampMenu(x, y) })
      }}
    />
  )
  const mergePosition = mergeTotal > 0 ? mergeTotal - mergeCandidates.length + 1 : 0
  const confirmBackup = backupConfirm
    ? backups.find((backup) => backup.name === backupConfirm)
    : null

  return (
    <div className="app library-page">
      <PaperPrints />
      <div className="paper-top">
        <ShelfHeader
          counts={counts}
          filter={shelfFilter}
          onFilter={changeFilter}
          query={query}
          onQuery={changeQuery}
          locked={locked}
          importing={busy}
          selecting={selectionMode}
          onSelect={enterSelection}
          onExit={exitSelection}
          onImport={() => void handleImport()}
          onRules={() => setDialog({ kind: 'cleaning', bookId: null, tab: 'rules' })}
          networkEnabled={networkEnabled}
          onNetworkSearch={onOpenNetworkSearch}
          onSources={onOpenSources}
          night={night}
          onToggleTheme={onToggleTheme}
        />
        {selectionMode && (
          <div className="batch-bar">
            <span role="status">已选 {selectedCount} / {grid.length} 本</span>
            <button disabled={locked || !grid.length} onClick={toggleSelectAll}>
              {allSelected ? '取消全选' : '全选当前结果'}
            </button>
            <button disabled={selectedCount < 2 || locked} onClick={() => void findMerges()}>
              {findingMerges ? '判断中…' : '判断合并'}
            </button>
            <button
              disabled={selectedCount === 0 || locked}
              onClick={() => setBatchConfirm('reclean')}
            >
              重新清洗
            </button>
            <button
              disabled={selectedCount === 0 || locked}
              onClick={() => setBatchConfirm('resplit')}
            >
              重新切章
            </button>
            <button
              className="danger"
              disabled={selectedCount === 0 || locked}
              onClick={() => setBatchConfirm('delete')}
            >
              删除
            </button>
          </div>
        )}
      </div>
      {progress && <p className="hint">{progress}</p>}
      {batch && (
        <p className="hint">
          {BATCH_LABELS[batch.kind]} 第 {batch.done}/{batch.total} 本
        </p>
      )}
      {toast && (
        <div className="toast" role="status">
          <span>{toast.text}</span>
          {toast.action && (
            <button
              className="toast-action"
              onClick={() => {
                const action = toast.action
                setToast(null)
                action?.run()
              }}
            >
              {toast.action.label}
            </button>
          )}
        </div>
      )}
      {dragging && !dialog && !pendingMerge && !selectionMode && (
        <div className="drop-overlay">松开鼠标，导入书籍</div>
      )}

      {loadError ? (
        <section className="paper-empty">
          <p role="alert">书架读取失败，{loadError}</p>
          <button onClick={loadShelf}>重新加载</button>
        </section>
      ) : !loaded ? (
        <p className="hint">正在打开书架…</p>
      ) : entries.length === 0 ? (
        <section className="paper-empty">
          <PaperIcon name="shelf" size={42} />
          <h2>书架还是空的</h2>
          <p>拖入 TXT 或 EPUB 文件，开始阅读。</p>
          <button onClick={() => void handleImport()} disabled={locked}>导入本地书</button>
          {onOpenNetworkSearch && networkEnabled && (
            <button onClick={onOpenNetworkSearch} disabled={locked}>搜索网络书</button>
          )}
        </section>
      ) : (
        <main>
          {featured && bookCard(featured, true)}
          <div className="paper-heading">
            <h2 aria-live="polite">{section}<small>{grid.length} 本</small></h2>
            <label className="paper-sort">
              {sortLabels[sort]} <PaperIcon name="down" size={14} />
              <select disabled={locked} value={sort} aria-label="排序方式"
                onChange={(event) => setSort(event.target.value as SortMode)}>
                {(Object.keys(sortLabels) as SortMode[]).map((key) => (
                  <option key={key} value={key}>{sortLabels[key]}</option>
                ))}
              </select>
            </label>
          </div>
          {grid.length ? (
            <div className="paper-grid">{grid.map((entry) => bookCard(entry))}</div>
          ) : !featured ? (
            <section className="paper-empty">
              <p>{query.trim() ? '没有找到匹配的书' : '这里暂时没有书'}</p>
              <button disabled={locked} onClick={() => { changeQuery(''); changeFilter('all') }}>
                查看全部藏书
              </button>
            </section>
          ) : null}
        </main>
      )}

      {menu && (
        <>
          <div className="card-menu-backdrop" onClick={() => setMenu(null)} />
          <div className="card-menu" style={{ left: menu.x, top: menu.y }} role="menu">
            {menu.entry.format === 'network' && (
              <>
                <button
                  disabled={actionBusy}
                  onClick={() => {
                    setMenu(null)
                    void runUpdateToc(menu.entry)
                  }}
                >
                  更新目录
                </button>
                {downloading.has(menu.entry.id) || Boolean(downloads[menu.entry.id]) ? (
                  <button
                    onClick={() => {
                      setMenu(null)
                      void window.api.cancelDownload(menu.entry.id)
                    }}
                  >
                    取消下载
                  </button>
                ) : (
                  <button
                    disabled={actionBusy}
                    onClick={() => {
                      setMenu(null)
                      setDownloading((current) => new Set(current).add(menu.entry.id))
                      void window.api.downloadAll(menu.entry.id).catch((reason) => {
                        setDownloading((current) => {
                          const next = new Set(current)
                          next.delete(menu.entry.id)
                          return next
                        })
                        setDownloads((current) => {
                          const next = { ...current }
                          delete next[menu.entry.id]
                          return next
                        })
                        notify(`下载失败：${errorText(reason)}`)
                        void refresh().catch(() => {})
                      })
                    }}
                  >
                    下载全本
                  </button>
                )}
                <button
                  disabled={menu.entry.downloadState !== 'complete' || actionBusy}
                  title={
                    menu.entry.downloadState !== 'complete' ? '未下载全本，无法转为本地书' : undefined
                  }
                  onClick={() => {
                    setConvertNext(null)
                    setDialog({ kind: 'convert', entry: menu.entry })
                    setMenu(null)
                  }}
                >
                  {menu.entry.downloadState === 'complete'
                    ? '转为本地书…'
                    : '转为本地书（需下载全本）'}
                </button>
              </>
            )}
            <button
              onClick={() => {
                void openSource(menu.entry)
                setMenu(null)
              }}
            >
              书籍详情
            </button>
            <button
              onClick={() => {
                setDialog({ kind: 'cleaning', bookId: menu.entry.id, tab: 'report' })
                setMenu(null)
              }}
            >
              清洗报告…
            </button>
            <button
              onClick={() => {
                openLocalDialog(menu.entry, { kind: 'reclean', entry: menu.entry })
                setMenu(null)
              }}
            >
              重新清洗
            </button>
            <button
              onClick={() => {
                openLocalDialog(menu.entry, { kind: 'resplit', entry: menu.entry })
                setMenu(null)
              }}
            >
              重新切章
            </button>
            <button
              onClick={() => {
                openLocalDialog(menu.entry, { kind: 'markers', entry: menu.entry })
                setMenu(null)
              }}
            >
              标记章节…
            </button>
            {menu.entry.format !== 'epub' &&
              menu.entry.format !== 'network' &&
              (menu.entry.sourceName ? (
                <button disabled title="网络书转换后不支持切换编码">
                  切换编码…
                </button>
              ) : (
                <button
                  onClick={() => {
                    setDialog({ kind: 'encoding', entry: menu.entry })
                    setMenu(null)
                  }}
                >
                  切换编码…
                </button>
              ))}
            <button
              className="danger"
              onClick={() => {
                setDialog({ kind: 'delete', entry: menu.entry })
                setMenu(null)
              }}
            >
              删除
            </button>
          </div>
        </>
      )}

      {pendingMerge && (
        <Modal
          title="可能是同一本书"
          onClose={skipMerge}
          footer={
            <>
              <button className="modal-button ghost" disabled={actionBusy} onClick={skipMerge}>
                先不合并
              </button>
              <button
                className="modal-button"
                disabled={actionBusy}
                onClick={() => void confirmMerge()}
              >
                {actionBusy ? '合并中…' : `合并到《${pendingMerge.title}》`}
              </button>
            </>
          }
        >
          <p>
            《{pendingMerge.sourceTitle}》与《{pendingMerge.title}》有{' '}
            {(pendingMerge.overlap * 100).toFixed(0)}% 的章节内容重叠，可能是一本书的不同分卷。
          </p>
          <dl className="info-list">
            <dt>源书</dt>
            <dd>
              {filesText(pendingMerge.sourceFiles)}（{pendingMerge.sourceChapterCount} 章）
            </dd>
            <dt>目标书</dt>
            <dd>
              {filesText(pendingMerge.targetFiles)}（{pendingMerge.targetChapterCount} 章）
            </dd>
          </dl>
          <p className="modal-note">合并后会保留阅读进度和书签，并自动备份原书数据。</p>
        </Modal>
      )}

      {mergeCandidates[0] && (
        <Modal
          title={mergeTotal > 0 ? `判断合并（第 ${mergePosition}/${mergeTotal} 对）` : '判断合并'}
          onClose={skipCandidate}
          footer={
            <>
              <button className="modal-button ghost" disabled={actionBusy} onClick={stopMerge}>
                停止判断
              </button>
              <button className="modal-button ghost" disabled={actionBusy} onClick={skipCandidate}>
                跳过
              </button>
              <button
                className="modal-button"
                disabled={actionBusy}
                onClick={() => void confirmCandidate()}
              >
                {actionBusy ? '合并中…' : `合并到《${mergeCandidates[0].targetTitle}》`}
              </button>
            </>
          }
        >
          <p>
            《{mergeCandidates[0].targetTitle}》 ⇄ 《{mergeCandidates[0].sourceTitle}》 · 章节重叠{' '}
            {(mergeCandidates[0].overlap * 100).toFixed(0)}%
          </p>
          <dl className="info-list">
            <dt>源书</dt>
            <dd>
              {filesText(mergeCandidates[0].sourceFiles)}（{mergeCandidates[0].sourceChapterCount}{' '}
              章）
            </dd>
            <dt>目标书</dt>
            <dd>
              {filesText(mergeCandidates[0].targetFiles)}（{mergeCandidates[0].targetChapterCount}{' '}
              章）
            </dd>
          </dl>
          <p>
            将《{mergeCandidates[0].sourceTitle}》合并到《{mergeCandidates[0].targetTitle}》。
          </p>
          <p className="modal-note">合并后会保留阅读进度和书签，并自动备份原书数据。</p>
        </Modal>
      )}

      {dialog?.kind === 'cleaning' && (
        <CleaningDialog
          key={dialog.bookId ?? 'rules'}
          bookId={dialog.bookId}
          initialTab={dialog.tab}
          notify={notify}
          onClose={() => setDialog(null)}
          onApplied={handleCleaningApplied}
        />
      )}

      {dialog?.kind === 'source' && (
        <Modal
          title="书籍详情"
          onClose={closeSource}
          footer={
            <button className="modal-button" disabled={backupBusy} onClick={closeSource}>
              关闭
            </button>
          }
        >
          <BookInfo entry={dialog.entry} />
          {dialog.entry.format !== 'network' && <h3 className="backup-heading">可恢复的备份</h3>}
          {dialog.entry.format === 'network' ? null : backups.length === 0 ? (
            <p className="modal-note">没有可恢复的备份。合并、重新清洗或重新切章后会自动留一份。</p>
          ) : (
            <ul className="backup-list">
              {backups.map((backup) => (
                <li key={backup.name}>
                  <div>
                    <strong>
                      {backupReasonLabel(backup)}
                      {backup.sourceTitle ? ` · 含《${backup.sourceTitle}》` : ''}
                    </strong>
                    <span>
                      {backupTime(backup.createdAt)} · {backup.chapterCount} 章
                    </span>
                  </div>
                  <button
                    className="modal-button ghost"
                    disabled={backupBusy}
                    onClick={() => setBackupConfirm(backup.name)}
                  >
                    恢复
                  </button>
                </li>
              ))}
            </ul>
          )}
          {confirmBackup && (
            <div className="backup-confirm">
              <p>
                恢复到 {backupTime(confirmBackup.createdAt)} 的备份？当前章节、进度和书签会被覆盖；
                当前状态也会自动留一份备份。
              </p>
              <div className="backup-confirm-actions">
                <button
                  className="modal-button ghost"
                  disabled={backupBusy}
                  onClick={() => setBackupConfirm(null)}
                >
                  取消
                </button>
                <button
                  className="modal-button danger"
                  disabled={backupBusy}
                  onClick={() => void confirmRestore(dialog.entry, confirmBackup.name)}
                >
                  {backupBusy ? '恢复中…' : '确认恢复'}
                </button>
              </div>
            </div>
          )}
        </Modal>
      )}

      {dialog?.kind === 'delete' && (
        <Modal
          title="删除书籍"
          onClose={() => setDialog(null)}
          footer={
            <>
              <button className="modal-button ghost" onClick={() => setDialog(null)}>
                取消
              </button>
              <button
                className="modal-button danger"
                disabled={actionBusy}
                onClick={() => void confirmDelete(dialog.entry)}
              >
                {actionBusy ? '删除中…' : '删除'}
              </button>
            </>
          }
        >
          <p>确定删除《{dialog.entry.title}》吗？</p>
          <p className="modal-note">
            会移除书架记录和软件内的书籍数据；你导入的原始文件不会被删除。
          </p>
        </Modal>
      )}

      {dialog?.kind === 'convert' && (
        <Modal
          title="转为本地书"
          onClose={closeConvert}
          footer={
            <>
              <button className="modal-button ghost" disabled={actionBusy} onClick={closeConvert}>
                取消
              </button>
              <button
                className="modal-button"
                disabled={actionBusy}
                onClick={() => void confirmConvert(dialog.entry)}
              >
                转为本地书
              </button>
            </>
          }
        >
          <p>将把已缓存正文写成普通 TXT 书，之后可重新清洗、重新切章和合并。</p>
          <p>网络来源信息会保留为来源标记，但不再自动更新目录或下载。</p>
        </Modal>
      )}

      {dialog?.kind === 'reclean' && (
        <Modal
          title="重新清洗"
          onClose={() => setDialog(null)}
          footer={
            <>
              <button className="modal-button ghost" onClick={() => setDialog(null)}>
                取消
              </button>
              <button
                className="modal-button"
                disabled={actionBusy}
                onClick={() => void confirmReprocess(dialog.entry, 'reclean')}
              >
                {actionBusy ? '处理中…' : '重新清洗'}
              </button>
            </>
          }
        >
          <p>将按当前内置清洗规则重新处理《{dialog.entry.title}》。</p>
          <p className="modal-note">原数据会自动备份，阅读进度和书签保留。</p>
        </Modal>
      )}

      {dialog?.kind === 'resplit' && (
        <Modal
          title="重新切章"
          onClose={() => setDialog(null)}
          footer={
            <>
              <button className="modal-button ghost" onClick={() => setDialog(null)}>
                取消
              </button>
              <button
                className="modal-button"
                disabled={actionBusy}
                onClick={() => void confirmReprocess(dialog.entry, 'resplit')}
              >
                {actionBusy ? '处理中…' : '重新切章'}
              </button>
            </>
          }
        >
          <p>将重新识别源文件中的章节标题并切分《{dialog.entry.title}》。</p>
          <p className="modal-note">
            识别不到至少 3 个章节标题时会保持原样。原数据会自动备份，阅读进度和书签保留。
          </p>
        </Modal>
      )}

      {dialog?.kind === 'markers' && (
        <ChapterMarkerDialog
          bookId={dialog.entry.id}
          title={dialog.entry.title}
          notify={notify}
          onClose={() => setDialog(null)}
          onApplied={(result) => handleMarkersApplied(dialog.entry, result)}
        />
      )}

      {dialog?.kind === 'encoding' && (
        <EncodingDialog
          entry={dialog.entry}
          notify={notify}
          onClose={() => setDialog(null)}
          onApplied={(result) => handleEncodingApplied(dialog.entry, result)}
        />
      )}

      {batchConfirm === 'delete' && (
        <Modal
          title="批量删除"
          onClose={() => setBatchConfirm(null)}
          footer={
            <>
              <button className="modal-button ghost" onClick={() => setBatchConfirm(null)}>
                取消
              </button>
              <button
                className="modal-button danger"
                disabled={actionBusy || busy || selectedCount === 0}
                onClick={() => void runBatch('delete')}
              >
                删除
              </button>
            </>
          }
        >
          <p>
            将删除所选的 {selectedCount} 本书
          </p>
          <ul className="paper-delete-list">
            {selectedEntries.map((entry) => <li key={entry.id}>{entry.title}</li>)}
          </ul>
          <p className="modal-note">
            会移除书架记录、软件内的书籍数据和备份；你导入的原始文件不会被删除。
          </p>
        </Modal>
      )}

      {batchConfirm === 'reclean' && (
        <Modal
          title="批量重新清洗"
          onClose={() => setBatchConfirm(null)}
          footer={
            <>
              <button className="modal-button ghost" onClick={() => setBatchConfirm(null)}>
                取消
              </button>
              <button
                className="modal-button"
                disabled={actionBusy || busy || selectedCount === 0}
                onClick={() => void runBatch('reclean')}
              >
                重新清洗
              </button>
            </>
          }
        >
          <p>将按当前内置清洗规则重新处理选中的 {selectedEntries.length} 本书。</p>
          <p className="modal-note">原数据会自动备份，阅读进度和书签保留。</p>
        </Modal>
      )}

      {batchConfirm === 'resplit' && (
        <Modal
          title="批量重新切章"
          onClose={() => setBatchConfirm(null)}
          footer={
            <>
              <button className="modal-button ghost" onClick={() => setBatchConfirm(null)}>
                取消
              </button>
              <button
                className="modal-button"
                disabled={actionBusy || busy || selectedCount === 0}
                onClick={() => void runBatch('resplit')}
              >
                重新切章
              </button>
            </>
          }
        >
          <p>将重新识别源文件中的章节标题并切分选中的 {selectedEntries.length} 本书。</p>
          <p className="modal-note">
            识别不到至少 3 个章节标题的书会保持原样。原数据会自动备份，阅读进度和书签保留。
          </p>
        </Modal>
      )}
    </div>
  )
}
