import { useState } from 'react'
import type { ImportSourcesResult } from '../../../core/booksource/model'
import type { SmartSourceReport } from '../../../shared/api'
import Modal from './Modal'
import { errorText } from '../errors'

type Tab = 'smart' | 'json' | 'file' | 'url'

export default function SourceImportDialog({
  onClose,
  onImported
}: {
  onClose: () => void
  onImported: (result: ImportSourcesResult) => void
}) {
  const [tab, setTab] = useState<Tab>('smart')
  const [json, setJson] = useState('')
  const [url, setUrl] = useState('')
  const [siteUrl, setSiteUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<ImportSourcesResult | null>(null)
  const [smart, setSmart] = useState<SmartSourceReport | null>(null)

  const run = async (request: Parameters<typeof window.api.importSources>[0]): Promise<void> => {
    setBusy(true)
    setError('')
    setResult(null)
    setSmart(null)
    try {
      const next = await window.api.importSources(request)
      setResult(next)
      setSmart(next.smart ?? null)
      onImported(next)
    } catch (reason) {
      setError(errorText(reason))
    } finally {
      setBusy(false)
    }
  }

  const submit = (): void => {
    if (tab === 'file') void run({ kind: 'file' })
    else if (tab === 'json') void run({ kind: 'json', json })
    else if (tab === 'url') void run({ kind: 'url', url: url.trim() })
    else void run({ kind: 'smart', url: siteUrl.trim() })
  }

  const disabled =
    busy ||
    (tab === 'json' && !json.trim()) ||
    (tab === 'url' && !url.trim()) ||
    (tab === 'smart' && !siteUrl.trim())

  return (
    <Modal
      title="导入书源"
      wide
      onClose={onClose}
      footer={
        <>
          <button className="modal-button ghost" onClick={onClose}>关闭</button>
          <button className="modal-button" disabled={disabled} onClick={submit}>
            {busy ? (tab === 'smart' ? '正在分析网站…' : '导入中…') : tab === 'smart' ? '智能识别并导入' : '导入'}
          </button>
        </>
      }
    >
      <div className="tabs" role="tablist">
        {([
          ['smart', '智能导入'],
          ['json', '粘贴 JSON'],
          ['file', '选择文件'],
          ['url', '从链接导入']
        ] as const).map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            className={tab === id ? 'active' : ''}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === 'smart' && (
        <div className="smart-import">
          <p className="smart-import-lead">
            把看小说的网址粘贴进来，自动识别目录、正文和搜索，生成一个能直接用的书源。
          </p>
          <input
            className="source-url"
            value={siteUrl}
            onChange={(event) => setSiteUrl(event.target.value)}
            placeholder="https://www.example.com 或某本小说的详情页"
            autoFocus
          />
          <p className="hint">
            网站首页和书籍详情页都可以。生成过程会打开几页做分析，通常需要 10–30 秒。
          </p>
        </div>
      )}
      {tab === 'json' && (
        <textarea
          className="source-json"
          value={json}
          onChange={(event) => setJson(event.target.value)}
          placeholder='粘贴「阅读」书源 JSON，支持单个对象或数组。'
          spellCheck={false}
        />
      )}
      {tab === 'file' && (
        <p className="hint">选择一个「阅读」书源 JSON 文件（只支持文字书源）。</p>
      )}
      {tab === 'url' && (
        <input
          className="source-url"
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          placeholder="https://example.com/sources.json"
        />
      )}
      {tab !== 'smart' && (
        <p className="hint">
          只支持文字书源；使用 JS、XPath、WebView 或登录规则的书源会标记为「部分兼容」。不内置、不推荐任何书源。
        </p>
      )}
      {busy && tab === 'smart' && (
        <p className="hint smart-import-progress">
          正在分析网站结构：找书 → 读目录 → 打开正文 → 测试搜索，请稍候…
        </p>
      )}
      {error && <p className="modal-error">{error}</p>}
      {smart && (
        <div className="smart-report">
          <p className="smart-report-title">
            {result && result.added + result.updated === 0
              ? `没能导入「${smart.siteName}」的书源`
              : `已为「${smart.siteName}」生成书源`}
          </p>
          <p className="smart-report-sub">
            样例书籍：{smart.sampleTitle} · 目录 {smart.chapterCount} 章
            {smart.chapterCount > 0 ? '（分页目录会自动续读）' : ''}
          </p>
          <p className={smart.searchReady ? 'smart-report-ok' : 'smart-report-warn'}>
            {smart.searchReady
              ? '搜索已可用，可以直接在「网络搜索」里搜这个站的书。'
              : '这个站的搜索没能自动识别，可以打开书籍页用「从书籍地址加入书架」。'}
          </p>
          {smart.warnings.length > 0 && (
            <ul className="warn">
              {smart.warnings.map((warning, index) => <li key={index}>{warning}</li>)}
            </ul>
          )}
          {result && result.rejected.length > 0 && (
            <ul className="warn">
              {result.rejected.map((item, index) => (
                <li key={index}>{item.name ?? item.url ?? '未命名'}：{item.reason}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      {result && !smart && (
        <div className="import-result">
          <p>新增 {result.added} 个，更新 {result.updated} 个。</p>
          {result.rejected.length > 0 && (
            <details>
              <summary>{result.rejected.length} 个未导入</summary>
              <ul>
                {result.rejected.map((item, index) => (
                  <li key={index}>{item.name ?? item.url ?? '未命名'}：{item.reason}</li>
                ))}
              </ul>
            </details>
          )}
          {result.warnings.length > 0 && (
            <ul className="warn">{result.warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul>
          )}
        </div>
      )}
    </Modal>
  )
}
