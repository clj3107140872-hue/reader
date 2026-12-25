// CLAUDE.md 伪装离屏验收：直接以正文开头（无假 Tab/面包屑）、超长行按 VS Code
// 规则折行且行号不重复、正文带不遮住行号列、配色与两行正文带都要像 VS Code，
// 并且重新打开后进度仍停在同一段。README 里的验收约定同 acceptance-progress-restore.cjs。
// Usage: node scripts/acceptance-markdown-disguise.cjs

const { spawn, execFileSync } = require('node:child_process')
const { connect: connectTcp } = require('node:net')
const { createWriteStream, writeFileSync } = require('node:fs')
const { mkdtemp, mkdir, readFile, rm, writeFile } = require('node:fs/promises')
const { tmpdir } = require('node:os')
const { join } = require('node:path')

const ROOT = join(__dirname, '..')
const CDP_LIST = 'http://127.0.0.1:9222/json/list'
const BOOK_ID = 'accept-markdown01'
const CHAPTER_COUNT = 8
const PARAGRAPHS_PER_CHAPTER = 30
const SHOT_PATH = join(tmpdir(), 'reader-markdown-acceptance.png')
const SHOT_ZOOM_PATH = join(tmpdir(), 'reader-markdown-acceptance-zoom.png')

const SETTINGS = {
  version: 1,
  theme: 'light',
  themeMode: 'day',
  readingMode: 'scroll',
  slacking: {
    disguise: 'markdown',
    opacity: 1,
    alwaysOnTop: false,
    bossKey: '',
    bossKeyAction: 'hide'
  },
  typography: {
    fontFamily: "'Microsoft YaHei UI', 'Microsoft YaHei', sans-serif",
    fontSize: 18,
    lineHeight: 1.8,
    paragraphSpacing: 0.8,
    pagePadding: 32,
    maxContentWidth: 860
  },
  cleaning: { enabled: true, disabledBuiltinIds: [] },
  window: { width: 800, height: 940, maximized: false },
  network: { enabled: false, autoCheckOnOpen: false }
}

function fixtureBook() {
  const chapters = []
  const texts = []
  for (let chapter = 0; chapter < CHAPTER_COUNT; chapter++) {
    const paragraphs = []
    for (let paragraph = 0; paragraph < PARAGRAPHS_PER_CHAPTER; paragraph++) {
      paragraphs.push(
        `第${chapter + 1}章第${paragraph + 1}段：` +
          '这是一段用来验收 CLAUDE.md 伪装的正文，长度足够让它在正文带里自然折行。'.repeat(2)
      )
    }
    const text = paragraphs.join('\n\n')
    texts.push(text)
    chapters.push({
      index: chapter,
      title: `第${chapter + 1}章 测试章节${chapter + 1}`,
      level: 'chapter',
      titleHash: `hash-${chapter}-of-${CHAPTER_COUNT}`,
      startLine: chapter * 100,
      charCount: text.length,
      simhash: `sim-${chapter}`,
      flags: {}
    })
  }
  return { chapters, texts }
}

function progressFor(chapterIndex, paragraphIndex) {
  return {
    chapterKey: `hash-${chapterIndex}-of-${CHAPTER_COUNT}`,
    chapterIndex,
    paragraphIndex,
    percent: Math.round((chapterIndex / CHAPTER_COUNT) * 10000) / 100,
    updatedAt: new Date().toISOString()
  }
}

async function writeFixture(tempDir) {
  const dataDir = join(tempDir, 'data')
  const bookDir = join(dataDir, 'books', BOOK_ID)
  await mkdir(join(bookDir, 'chapters'), { recursive: true })
  const { chapters, texts } = fixtureBook()
  await writeFile(join(dataDir, 'settings.json'), JSON.stringify(SETTINGS, null, 2), 'utf8')
  const entry = {
    id: BOOK_ID,
    title: '验收 Markdown 伪装',
    normalizedTitle: '验收 Markdown 伪装',
    sourceFileName: '验收 Markdown 伪装.txt',
    fileHash: 'acc-markdown-hash',
    encoding: 'utf8',
    importedAt: new Date().toISOString(),
    lastReadAt: null,
    chapterCount: CHAPTER_COUNT,
    progressPercent: 0,
    stats: { adLinesRemoved: 0, duplicateParagraphsMerged: 0, suspectedDuplicateChapters: 0 }
  }
  await writeFile(
    join(dataDir, 'library.json'),
    JSON.stringify({ version: 1, entries: [entry] }, null, 2),
    'utf8'
  )
  await writeFile(
    join(bookDir, 'meta.json'),
    JSON.stringify(
      {
        version: 1,
        id: BOOK_ID,
        title: entry.title,
        encoding: 'utf8',
        chapters,
        createdAt: new Date().toISOString()
      },
      null,
      2
    ),
    'utf8'
  )
  for (let chapter = 0; chapter < CHAPTER_COUNT; chapter++) {
    const name = `${String(chapter).padStart(5, '0')}.txt`
    await writeFile(join(bookDir, 'chapters', name), texts[chapter], 'utf8')
  }
  await writeFile(
    join(bookDir, 'progress.json'),
    JSON.stringify({ progress: progressFor(5, 0), bookmarks: [] }, null, 2),
    'utf8'
  )
  return dataDir
}

/** Any successful TCP connect means the debugging port is already taken. */
function portInUse(port, timeoutMs = 1000) {
  return new Promise((resolve) => {
    let settled = false
    const socket = connectTcp({ host: '127.0.0.1', port })
    const finish = (value) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      socket.destroy()
      resolve(value)
    }
    const timer = setTimeout(() => finish(false), timeoutMs)
    socket.once('connect', () => finish(true))
    socket.once('error', () => finish(false))
  })
}

async function tailLog(logPath, lines = 20) {
  try {
    const text = await readFile(logPath, 'utf8')
    return text.split(/\r?\n/).slice(-lines).join('\n')
  } catch {
    return ''
  }
}

async function pageTargets() {
  const response = await fetch(CDP_LIST, { signal: AbortSignal.timeout(1000) })
  if (!response.ok) return []
  const list = await response.json()
  return list.filter((target) => target.type === 'page')
}

async function waitForApp({ child, logPath, timeoutMs = 120000 }) {
  let exit = null
  const onExit = (code, signal) => {
    exit = { code, signal }
  }
  child.once('exit', onExit)
  const deadline = Date.now() + timeoutMs
  try {
    while (Date.now() < deadline) {
      if (exit) {
        throw new Error(
          `开发进程提前退出（code=${exit.code} signal=${exit.signal}），日志末尾：\n${await tailLog(logPath)}`
        )
      }
      let text = ''
      try {
        text = await readFile(logPath, 'utf8')
      } catch {
        // 日志文件还没建好。
      }
      if (text.includes('Cannot start http server for devtools')) {
        throw new Error(`9222 调试端口被其他实例占用，本次启动未能接管，日志末尾：\n${await tailLog(logPath)}`)
      }
      if (text.includes('DevTools listening on ws://127.0.0.1:9222/')) {
        const targets = await pageTargets().catch(() => [])
        const target = targets.find((item) => !item.url.includes('bookId=')) ?? targets[0]
        if (target) return target
      }
      await new Promise((resolve) => setTimeout(resolve, 500))
    }
  } finally {
    child.removeListener('exit', onExit)
  }
  throw new Error(`开发窗口在 ${timeoutMs / 1000} 秒内没有打开 9222 调试端口`)
}

async function assertTempDataDir(tempDir, timeoutMs = 15000) {
  const expected = join(tempDir, 'data')
  const appLog = join(expected, 'logs', 'app.log')
  const deadline = Date.now() + timeoutMs
  let text = ''
  while (Date.now() < deadline) {
    try {
      text = await readFile(appLog, 'utf8')
    } catch {
      text = ''
    }
    if (text.includes(`data=${expected}`)) return
    await new Promise((resolve) => setTimeout(resolve, 300))
  }
  throw new Error(`应用没有使用临时数据目录：${appLog} 里没有 data=${expected}`)
}

async function connect(target) {
  const ws = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      try {
        ws.close()
      } catch {
        // 连接还没建立。
      }
      reject(new Error('CDP WebSocket 握手超时'))
    }, 10000)
    ws.onopen = () => {
      clearTimeout(timer)
      resolve()
    }
    ws.onerror = (event) => {
      clearTimeout(timer)
      reject(new Error(`CDP WebSocket 连接失败：${event?.message ?? '未知错误'}`))
    }
  })
  let nextId = 0
  const send = (method, params) =>
    new Promise((resolve, reject) => {
      const id = ++nextId
      const timer = setTimeout(() => reject(new Error('CDP timeout')), 30000)
      const onMessage = (event) => {
        const message = JSON.parse(event.data)
        if (message.id !== id) return
        clearTimeout(timer)
        ws.removeEventListener('message', onMessage)
        resolve(message)
      }
      ws.addEventListener('message', onMessage)
      ws.send(JSON.stringify({ id, method, params }))
    })
  const evaluate = async (expression) => {
    const response = await send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true
    })
    const exception = response.result?.exceptionDetails
    if (exception) {
      throw new Error(exception.exception?.description ?? exception.text ?? '页面执行失败')
    }
    return response.result?.result?.value
  }
  return { evaluate, send, close: () => ws.close() }
}

/**
 * Waits for the reading window (the one with bookId) to satisfy an expression.
 * The window is recreated when the disguise changes frame, so the old CDP
 * connection may die mid-wait; this reconnects to whichever target exists.
 */
async function waitForWindow(expression, label, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs
  let lastError = null
  while (Date.now() < deadline) {
    const targets = await pageTargets().catch(() => [])
    for (const target of targets.filter((item) => String(item.url).includes('bookId='))) {
      let probe = null
      try {
        probe = await connect(target)
        if (await probe.evaluate(expression)) return probe
      } catch (error) {
        lastError = error
      }
      try {
        probe?.close()
      } catch {
        // 连接可能已经关闭。
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 400))
  }
  throw new Error(`${label}（等待超时）${lastError ? `：${lastError.message}` : ''}`)
}

async function waitFor(page, expression, label, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const value = await page.evaluate(expression)
      if (value) return value
    } catch {
      // 重载期间上下文暂时不可用。
    }
    await new Promise((resolve) => setTimeout(resolve, 300))
  }
  throw new Error(`${label}（等待超时）`)
}

async function waitForBookPage(timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const target = (await pageTargets().catch(() => [])).find((item) =>
      String(item.url).includes('bookId=')
    )
    if (target) return target
    await new Promise((resolve) => setTimeout(resolve, 300))
  }
  throw new Error('打开书籍后没有出现带 bookId 的阅读窗口')
}

async function stopApp(child) {
  const deadline = Date.now() + 20000
  while (Date.now() < deadline) {
    try {
      await fetch(CDP_LIST, { signal: AbortSignal.timeout(500) })
    } catch {
      return
    }
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  try {
    execFileSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
  } catch {
    // 进程已经不在了。
  }
}

async function readSavedProgress(dataDir) {
  const file = join(dataDir, 'books', BOOK_ID, 'progress.json')
  const stored = JSON.parse(await readFile(file, 'utf8'))
  return stored.progress
}

/** Everything the disguise claims about itself, read from the live page. */
function disguiseFactsExpression() {
  return `(() => {
    const reader = document.querySelector('.reader')
    const editor = document.querySelector('.vscode-editor')
    const band = document.querySelector('.vscode-comment-band')
    const scroller = document.querySelector('.vscode-comment-scroll')
    const title = document.querySelector('h2.chapter-title')
    const paragraph = document.querySelector('.reader-paragraph')
    const heading = document.querySelector('.md-row .tok-heading')
    const row = document.querySelector('.md-row')
    const rows = Array.from(document.querySelectorAll('.vscode-code-row'))
    const numbers = rows.map((node) => Number(node.querySelector('.vscode-line-number')?.textContent))
    const editorRect = editor ? editor.getBoundingClientRect() : null
    const bandRect = band ? band.getBoundingClientRect() : null
    const color = (node) => (node ? getComputedStyle(node).color : null)
    const fontSize = (node) => (node ? getComputedStyle(node).fontSize : null)
    return {
      title: document.title,
      bodyStyle: document.body.dataset.slacking ?? null,
      readerStyle: reader?.dataset.slacking ?? null,
      hasFakeTab: !!document.querySelector('.md-tab, .md-tabbar, .md-breadcrumb'),
      dragStrip: !!document.querySelector('.code-drag-strip'),
      bandHeight: bandRect ? Math.round(bandRect.height) : null,
      bandTop: bandRect && editorRect ? Math.round(bandRect.top - editorRect.top) : null,
      bandLeft: bandRect && editorRect ? Math.round(bandRect.left - editorRect.left) : null,
      editorHeight: editorRect ? Math.round(editorRect.height) : null,
      bandGutter: !!document.querySelector('.vscode-comment-band .vscode-comment-gutter'),
      numbers,
      rowCount: rows.length,
      wrappedRows: rows.filter((node) => node.getBoundingClientRect().height > 19.5).length,
      oneNumberPerRow: rows.every(
        (node) => node.querySelectorAll('.vscode-line-number').length === 1
      ),
      firstRowText: (rows[0]?.querySelector('.vscode-code-text')?.textContent ?? '').slice(0, 40),
      headingColor: color(heading),
      rowColor: color(row),
      chapterColor: color(title),
      paragraphColor: color(paragraph),
      paragraphFont: fontSize(paragraph),
      paragraphLineHeight: paragraph ? getComputedStyle(paragraph).lineHeight : null,
      scrollTop: scroller ? scroller.scrollTop : null,
      section: scroller?.querySelector('[data-chapter-section="5"]') ? true : false
    }
  })()`
}

/** The paragraph on the reading band's first line. */
function bandTopExpression() {
  return `(() => {
    const scroller = document.querySelector('.vscode-comment-scroll')
    if (!scroller) return null
    const rect = scroller.getBoundingClientRect()
    const x = rect.left + rect.width / 2
    const y = rect.top + 9
    const element = document.elementsFromPoint(x, y).find((node) => node.closest('[data-chapter-section]'))
    const paragraph = element ? element.closest('[data-paragraph-index]') : null
    if (paragraph) {
      return {
        chapterIndex: Number(paragraph.dataset.chapterIndex),
        paragraphIndex: Number(paragraph.dataset.paragraphIndex),
        text: (paragraph.textContent ?? '').slice(0, 24)
      }
    }
    // At a chapter start the band's first line is the chapter title.
    const section = element ? element.closest('[data-chapter-section]') : null
    if (section) {
      return {
        chapterIndex: Number(section.dataset.chapterSection),
        paragraphIndex: 0,
        text: (section.querySelector('.chapter-title')?.textContent ?? '').slice(0, 24)
      }
    }
    return { chapterIndex: null, paragraphIndex: null, text: '' }
  })()`
}

function expectEqual(actual, expected, label) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`${label}：实际 ${JSON.stringify(actual)}，应为 ${JSON.stringify(expected)}`)
  }
}

async function main() {
  if (await portInUse(9222)) {
    throw new Error('9222 已有实例在运行（端口有响应），先关闭开发实例再跑验收')
  }
  let tempDir = null
  let log = null
  let child = null
  let page = null
  try {
    tempDir = await mkdtemp(join(tmpdir(), 'reader-acceptance-markdown-'))
    const dataDir = await writeFixture(tempDir)
    const logPath = join(tempDir, 'dev.log')
    log = createWriteStream(logPath)

    const env = { ...process.env }
    delete env.ELECTRON_RUN_AS_NODE
    env.READER_ACCEPTANCE = '1'
    env.PORTABLE_EXECUTABLE_DIR = tempDir
    child = spawn('npm run dev', {
      cwd: ROOT,
      env,
      shell: true,
      stdio: ['ignore', 'pipe', 'pipe']
    })
    child.stdout.pipe(log)
    child.stderr.pipe(log)

    page = await connect(await waitForApp({ child, logPath }))
    await assertTempDataDir(tempDir)
    await waitFor(page, "!!document.querySelector('.toolbar')", '书架没有加载')

    // The user reads with a two-line band; seed that preference before the
    // reader window is created so it starts with the same layout.
    await page.evaluate("localStorage.setItem('reader.codeCommentLines', '2')")

    await page.evaluate("document.querySelector('.card-open').click()")
    page.close()
    page = await connect(await waitForBookPage())

    await waitFor(
      page,
      `(() => {
        const band = document.querySelector('.vscode-comment-band')
        if (!band) return false
        if (Math.round(band.getBoundingClientRect().height) !== 38) return false
        if (document.querySelectorAll('.vscode-code-row').length !== 75) return false
        if (document.querySelector('.md-tab, .md-tabbar, .md-breadcrumb')) return false
        return !!document.querySelector('[data-chapter-section="5"]')
      })()`,
      'CLAUDE.md 伪装没有以两行正文带打开'
    )
    // Wait past the 500ms save debounce and the window-slide correction.
    await new Promise((resolve) => setTimeout(resolve, 1500))

    const facts = await page.evaluate(disguiseFactsExpression())
    console.log('伪装状态：', JSON.stringify(facts, null, 2))

    expectEqual(facts.title, 'CLAUDE.md - Visual Studio Code', '窗口标题')
    expectEqual(facts.bodyStyle, 'markdown', '页面背景伪装')
    expectEqual(facts.readerStyle, 'markdown', '阅读器伪装样式')
    if (facts.hasFakeTab) throw new Error('伪装里不应再有假 Tab/面包屑，正文应直接从顶部开始')
    if (!facts.dragStrip) throw new Error('缺少顶部拖动条，无边框窗口无法移动')
    expectEqual(facts.headingColor, 'rgb(121, 192, 255)', '标题配色')
    expectEqual(facts.rowColor, 'rgb(187, 190, 191)', '正文（假文件）配色')
    expectEqual(facts.chapterColor, 'rgb(121, 192, 255)', '章节标题配色')
    expectEqual(facts.paragraphColor, 'rgb(187, 190, 191)', '正文配色')
    expectEqual(facts.paragraphFont, '14px', '正文字号')
    expectEqual(facts.paragraphLineHeight, '19px', '正文行高')
    // The whole fake file is one continuous column numbered 1..75; word wrap
    // gives a long line extra rows without repeating its number.
    expectEqual(facts.rowCount, 75, '假文件行数')
    expectEqual(
      facts.numbers,
      Array.from({ length: 75 }, (_, index) => index + 1),
      '假文件行号 1..75 连续'
    )
    if (!String(facts.firstRowText).startsWith('# 塔石云项目工作区')) {
      throw new Error(`假文件第一行不是工作文档标题：${JSON.stringify(facts.firstRowText)}`)
    }
    if (!(facts.wrappedRows > 0)) throw new Error('没有一行折行，说明换行没有生效')
    if (!facts.oneNumberPerRow) throw new Error('存在没有行号或行号重复的行')
    // The band covers the text column only; the file's own gutter stays
    // visible, so its numbering reads on across the band without a jump.
    expectEqual(facts.bandLeft, 72, '正文带左边界（让出行号列）')
    expectEqual(facts.bandHeight, 38, '正文带行数')
    if (!(facts.bandTop > 0)) throw new Error(`正文带应从正文行开始，实际 top=${facts.bandTop}`)
    if (facts.bandTop % 19 !== 0) {
      throw new Error(`正文带顶边应落在 19px 行网格上，实际 ${facts.bandTop}`)
    }
    if (!(facts.bandTop + facts.bandHeight <= facts.editorHeight)) {
      throw new Error(
        `正文带超出编辑器：top=${facts.bandTop} height=${facts.bandHeight} editor=${facts.editorHeight}`
      )
    }
    if (facts.bandGutter) {
      throw new Error('markdown 正文带不应再画自己的行号列，假文件行号列应保持可见')
    }

    const saved = await readSavedProgress(dataDir)
    const top = await page.evaluate(bandTopExpression())
    console.log('打开后保存的位置：', JSON.stringify(saved))
    console.log('正文带第一行显示：', JSON.stringify(top))
    if (saved.chapterIndex !== 5 || saved.paragraphIndex !== 0) {
      throw new Error(
        `重新打开后进度退到了第 ${saved.chapterIndex + 1} 章第 ${saved.paragraphIndex + 1} 段，` +
          `应停在第 6 章第 1 段（第一行：${JSON.stringify(top)}）`
      )
    }
    console.log('PASS 位置与标题、配色、行号都符合 CLAUDE.md 伪装')

    // One arrow key moves exactly one band (two lines) in the editor disguise.
    const before = await page.evaluate("document.querySelector('.vscode-comment-scroll').scrollTop")
    await page.send('Input.dispatchKeyEvent', {
      type: 'keyDown',
      key: 'ArrowRight',
      code: 'ArrowRight',
      windowsVirtualKeyCode: 39,
      nativeVirtualKeyCode: 39
    })
    await page.send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key: 'ArrowRight',
      code: 'ArrowRight',
      windowsVirtualKeyCode: 39,
      nativeVirtualKeyCode: 39
    })
    await new Promise((resolve) => setTimeout(resolve, 600))
    const after = await page.evaluate("document.querySelector('.vscode-comment-scroll').scrollTop")
    const expectedStep = facts.bandHeight
    if (Math.round(after - before) !== expectedStep) {
      throw new Error(`方向键应翻动一屏 ${expectedStep}px，实际 ${Math.round(after - before)}px`)
    }
    console.log('PASS 方向键按正文带整屏翻动')

    // Keep a rendered copy of the disguise for inspection (outside the repo).
    try {
      const shot = await page.send('Page.captureScreenshot', { format: 'png' })
      if (shot.result?.data) {
        writeFileSync(SHOT_PATH, Buffer.from(shot.result.data, 'base64'))
        console.log('截图：', SHOT_PATH)
      }
      // A 2x crop around the reading band, where wrapping and gutter
      // continuity are easiest to inspect.
      const zoom = await page.send('Page.captureScreenshot', {
        format: 'png',
        clip: { x: 0, y: 280, width: 520, height: 340, scale: 2 }
      })
      if (zoom.result?.data) {
        writeFileSync(SHOT_ZOOM_PATH, Buffer.from(zoom.result.data, 'base64'))
        console.log('局部截图：', SHOT_ZOOM_PATH)
      }
    } catch (error) {
      console.log('截图失败（不影响验收）：', error.message)
    }

    // Esc leaves the disguise like the other styles; the main process swaps
    // this frameless window for the normal framed one.
    await page.send('Input.dispatchKeyEvent', {
      type: 'keyDown',
      key: 'Escape',
      code: 'Escape',
      windowsVirtualKeyCode: 27,
      nativeVirtualKeyCode: 27
    })
    await page.send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key: 'Escape',
      code: 'Escape',
      windowsVirtualKeyCode: 27,
      nativeVirtualKeyCode: 27
    })
    page.close()
    page = await waitForWindow(
      "!!document.querySelector('.reader') && !document.querySelector('.vscode-editor')",
      'Esc 没有退出伪装'
    )
    console.log('PASS Esc 退出伪装')
  } finally {
    try {
      if (page) await page.evaluate('window.close()')
    } catch {
      // 窗口可能已经销毁。
    }
    try {
      page?.close()
    } catch {
      // 连接可能已经关闭。
    }
    if (child) await stopApp(child)
    if (log) log.end()
    if (tempDir) await rm(tempDir, { recursive: true, force: true, maxRetries: 5 }).catch(() => {})
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
