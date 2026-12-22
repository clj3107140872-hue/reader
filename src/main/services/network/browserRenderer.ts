import { BrowserWindow } from 'electron'
import { NetworkError } from './httpClient'
import type { PageRenderer, RenderedPage } from './sourceReader'

/** Same Chrome UA as smart import so sites serve the page a browser sees. */
const RENDER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
const RENDER_PARTITION = 'persist:network-render'
const POLL_MS = 300
const SETTLE_MS = 1500
const DEFAULT_TIMEOUT_MS = 20_000
const IDLE_CLOSE_MS = 60_000

export interface RenderCallOptions {
  /** Content signature; null while the page is not ready yet. */
  ready?: (page: RenderedPage) => string | null
  signal?: AbortSignal
  timeoutMs?: number
}

/**
 * Loads a page in a hidden Electron window so the site's own scripts run
 * (including browser proofs that a plain HTTP client cannot complete), then
 * returns the rendered DOM. A single hidden window is reused against a
 * persistent session so cookies and proofs survive from chapter to chapter.
 */
export class ElectronBrowserRenderer implements PageRenderer {
  private window: BrowserWindow | null = null
  private chain: Promise<void> = Promise.resolve()
  private idleTimer: NodeJS.Timeout | null = null
  private sessionConfigured = false
  private disposed = false

  render(url: string, options: RenderCallOptions = {}): Promise<RenderedPage> {
    // One hidden window can only show one page at a time; serializing also
    // keeps the site's cookies and proof state consistent between calls.
    const run = (): Promise<RenderedPage> => this.doRender(url, options)
    const result = this.chain.then(run, run)
    this.chain = result.then(
      () => undefined,
      () => undefined
    )
    return result
  }

  dispose(): void {
    this.disposed = true
    this.clearIdle()
    const win = this.window
    this.window = null
    if (win && !win.isDestroyed()) win.destroy()
  }

  private clearIdle(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer)
    this.idleTimer = null
  }

  private scheduleIdle(): void {
    this.clearIdle()
    if (this.disposed) return
    this.idleTimer = setTimeout(() => {
      this.idleTimer = null
      const win = this.window
      this.window = null
      if (win && !win.isDestroyed()) win.destroy()
    }, IDLE_CLOSE_MS)
    this.idleTimer.unref?.()
  }

  private ensureWindow(): BrowserWindow {
    if (this.window && !this.window.isDestroyed()) return this.window
    const win = new BrowserWindow({
      show: false,
      width: 1280,
      height: 900,
      skipTaskbar: true,
      webPreferences: {
        partition: RENDER_PARTITION,
        backgroundThrottling: false,
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false
      }
    })
    const ses = win.webContents.session
    if (!this.sessionConfigured) {
      this.sessionConfigured = true
      ses.setUserAgent(RENDER_USER_AGENT, 'zh-CN,zh;q=0.9')
      ses.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))
      ses.on('will-download', (event) => event.preventDefault())
    }
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.on('closed', () => {
      if (this.window === win) this.window = null
    })
    this.window = win
    return win
  }

  private async doRender(url: string, options: RenderCallOptions): Promise<RenderedPage> {
    if (this.disposed) throw new NetworkError('请求已取消', 'network')
    const { ready, signal, timeoutMs = DEFAULT_TIMEOUT_MS } = options
    if (signal?.aborted) throw new NetworkError('请求已取消', 'network')
    this.clearIdle()
    const win = this.ensureWindow()
    const contents = win.webContents
    let timer: NodeJS.Timeout | null = null
    let rejectAbort: ((error: Error) => void) | null = null
    const aborted = new Promise<never>((_resolve, reject) => {
      rejectAbort = reject
    })
    const handleAbort = (): void => {
      try {
        contents.stop()
      } catch {
        // Window already gone.
      }
      rejectAbort?.(new NetworkError('请求已取消', 'network'))
    }
    signal?.addEventListener('abort', handleAbort, { once: true })
    const deadline = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        try {
          contents.stop()
        } catch {
          // Window already gone.
        }
        reject(new NetworkError('请求超时', 'timeout'))
      }, timeoutMs)
      timer.unref?.()
    })
    try {
      try {
        await Promise.race([win.loadURL(url), aborted, deadline])
      } catch (error) {
        if (error instanceof NetworkError) throw error
        // A redirect or scripted navigation can abort the first load; keep
        // polling as long as the page is still on its way.
        if ((error as { code?: string })?.code !== 'ERR_ABORTED') {
          throw new NetworkError('页面加载失败', 'network')
        }
      }
      let lastSignature: string | null = null
      let finalUrl = contents.getURL() || url
      let settleHtml: string | null = null
      let settleSince = Date.now()
      for (;;) {
        if (this.disposed || win.isDestroyed()) {
          throw new NetworkError('请求已取消', 'network')
        }
        if (signal?.aborted) throw new NetworkError('请求已取消', 'network')
        let sample = ''
        try {
          const value = await Promise.race([
            contents.executeJavaScript('document.documentElement.outerHTML', true),
            aborted,
            deadline
          ])
          if (typeof value === 'string') sample = value
        } catch (error) {
          if (error instanceof NetworkError) throw error
          // The renderer may be between documents; poll again until deadline.
        }
        if (sample) {
          finalUrl = contents.getURL() || finalUrl
          if (ready) {
            const signature = ready({ url: finalUrl, html: sample })
            if (signature !== null && signature === lastSignature) {
              return { url: finalUrl, html: sample }
            }
            lastSignature = signature
          } else {
            if (sample !== settleHtml) {
              settleHtml = sample
              settleSince = Date.now()
            } else if (Date.now() - settleSince >= SETTLE_MS) {
              return { url: finalUrl, html: sample }
            }
          }
        }
        await Promise.race([
          new Promise<void>((resolve) => setTimeout(resolve, POLL_MS)),
          aborted,
          deadline
        ])
      }
    } catch (error) {
      if (error instanceof NetworkError) throw error
      throw new NetworkError('页面加载失败', 'network')
    } finally {
      if (timer) clearTimeout(timer)
      if (signal) signal.removeEventListener('abort', handleAbort)
      if (!this.disposed) this.scheduleIdle()
    }
  }
}
