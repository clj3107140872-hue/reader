// 进度恢复离屏验收：代码伪装里保存的位置，重新打开后必须还是同一段。
// READER_ACCEPTANCE=1 让窗口离屏；PORTABLE_EXECUTABLE_DIR 指向临时目录。
// Usage: node scripts/acceptance-progress-restore.cjs

const { spawn, execFileSync } = require('node:child_process')
const { connect: connectTcp } = require('node:net')
const { createWriteStream } = require('node:fs')
const { mkdtemp, mkdir, readFile, rm, writeFile } = require('node:fs/promises')
const { tmpdir } = require('node:os')
const { join } = require('node:path')

const ROOT = join(__dirname, '..')
const CDP_LIST = 'http://127.0.0.1:9222/json/list'
const BOOK_ID = 'accept-progress01'
const CHAPTER_COUNT = 8
const PARAGRAPHS_PER_CHAPTER = 30

const SETTINGS = {
  version: 1,
  theme: 'light',
  themeMode: 'day',
  readingMode: 'scroll',
  slacking: {
    disguise: 'code',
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
          '这是一段用来验收进度恢复的正文，长度足够让它在注释带里自然折行。'.repeat(2)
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
    title: '验收进度恢复',
    normalizedTitle: '验收进度恢复',
    sourceFileName: '验收进度恢复.txt',
    fileHash: 'acc-progress-hash',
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
  // 回到第 6 章第一段：这一段的标题只有一行，旧的 64px 对齐会把注释带
  // 停在上一章末尾，于是恢复出来的位置会退到第 5 章。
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

/**
 * The main process logs its resolved data dir at startup. Asserting it points
 * at the temp directory proves a regression cannot silently write the fake
 * book into the real `data/`.
 */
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
  return { evaluate, close: () => ws.close() }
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

/** The paragraph rendered on the band's first line, as the reader sees it. */
function bandTopExpression() {
  return `(() => {
    const scroller = document.querySelector('.vscode-comment-scroll')
    if (!scroller) return null
    const rect = scroller.getBoundingClientRect()
    const x = rect.left + rect.width / 2
    const y = rect.top + 9
    const element = document.elementsFromPoint(x, y).find((node) => node.closest('[data-paragraph-index]'))
    const paragraph = element ? element.closest('[data-paragraph-index]') : null
    if (!paragraph) return { chapterIndex: null, paragraphIndex: null, text: '' }
    return {
      chapterIndex: Number(paragraph.dataset.chapterIndex),
      paragraphIndex: Number(paragraph.dataset.paragraphIndex),
      text: (paragraph.textContent ?? '').slice(0, 24)
    }
  })()`
}

async function readSavedProgress(dataDir) {
  const file = join(dataDir, 'books', BOOK_ID, 'progress.json')
  const stored = JSON.parse(await readFile(file, 'utf8'))
  return stored.progress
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
    tempDir = await mkdtemp(join(tmpdir(), 'reader-acceptance-progress-'))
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

    // The user reads with a two-line comment band; seed that preference before
    // the reader window is created so it starts with the same layout.
    await page.evaluate("localStorage.setItem('reader.codeCommentLines', '2')")

    await page.evaluate("document.querySelector('.card-open').click()")
    page.close()
    page = await connect(await waitForBookPage())

    await waitFor(
      page,
      `(() => {
        const band = document.querySelector('.vscode-comment-band')
        const scroller = document.querySelector('.vscode-comment-scroll')
        if (!band || !scroller) return false
        if (Math.round(band.getBoundingClientRect().height) !== 38) return false
        return !!document.querySelector('[data-chapter-section="4"]')
      })()`,
      '代码伪装阅读器没有以两行注释带打开'
    )
    // Wait past the 500ms save debounce and the window-slide correction.
    await new Promise((resolve) => setTimeout(resolve, 1500))

    const saved = await readSavedProgress(dataDir)
    const top = await page.evaluate(bandTopExpression())
    console.log('打开后保存的位置：', JSON.stringify(saved))
    console.log('注释带第一行显示：', JSON.stringify(top))

    if (saved.chapterIndex !== 5 || saved.paragraphIndex !== 0) {
      throw new Error(
        `重新打开后进度退到了第 ${saved.chapterIndex + 1} 章第 ${saved.paragraphIndex + 1} 段，` +
          `应停在第 6 章第 1 段（第一行：${JSON.stringify(top)}）`
      )
    }
    console.log('PASS 章节开头的进度不会回跳')

    // Mid-chapter restore must land on exactly the same paragraph too.
    await page.evaluate(
      `window.api.saveProgress(${JSON.stringify(BOOK_ID)}, ${JSON.stringify(progressFor(6, 10))})`
    )
    await new Promise((resolve) => setTimeout(resolve, 800))
    await page.evaluate('location.reload()')
    await waitFor(
      page,
      `(() => {
        const scroller = document.querySelector('.vscode-comment-scroll')
        if (!scroller || Math.round(document.querySelector('.vscode-comment-band')?.getBoundingClientRect().height ?? 0) !== 38) return false
        return !!document.querySelector('[data-chapter-section="6"]')
      })()`,
      '重载后代码伪装阅读器没有恢复'
    )
    await new Promise((resolve) => setTimeout(resolve, 1500))
    const savedMid = await readSavedProgress(dataDir)
    const topMid = await page.evaluate(bandTopExpression())
    console.log('章节中间恢复后保存的位置：', JSON.stringify(savedMid))
    console.log('注释带第一行显示：', JSON.stringify(topMid))
    if (savedMid.chapterIndex !== 6 || savedMid.paragraphIndex !== 10) {
      throw new Error(
        `章节中间恢复后进度变成第 ${savedMid.chapterIndex + 1} 章第 ${savedMid.paragraphIndex + 1} 段，` +
          `应停在第 7 章第 11 段（第一行：${JSON.stringify(topMid)}）`
      )
    }
    console.log('PASS 章节中间的进度不会漂移')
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
