// 复现：卷轴模式连续下滚到章节末尾时，视图/进度是否被弹回上方。
// READER_ACCEPTANCE=1 让窗口离屏；PORTABLE_EXECUTABLE_DIR 指向临时目录。
// Usage: node scripts/acceptance-scroll-jump.cjs

const { spawn, execFileSync } = require('node:child_process')
const { connect: connectTcp } = require('node:net')
const { createWriteStream } = require('node:fs')
const { mkdtemp, mkdir, readFile, rm, writeFile } = require('node:fs/promises')
const { tmpdir } = require('node:os')
const { join } = require('node:path')

const ROOT = join(__dirname, '..')
const CDP_LIST = 'http://127.0.0.1:9222/json/list'
const BOOK_ID = 'accept-scroll-jump01'
const CHAPTER_COUNT = 12
const PARAGRAPHS_PER_CHAPTER = 24
const START_CHAPTER = 3

const SETTINGS = {
  version: 1,
  theme: 'light',
  themeMode: 'day',
  readingMode: 'scroll',
  slacking: {
    disguise: 'none',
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
    // Chapter 3 is tall while chapter 5 is tiny: sliding the window near the
    // end of chapter 4 then removes far more content than it adds, the browser
    // clamps scrollTop, and the old correction counted that shrink twice.
    const count =
      chapter === 2 ? 260 : chapter === 4 ? 3 : PARAGRAPHS_PER_CHAPTER + ((chapter * 7) % 22)
    for (let paragraph = 0; paragraph < count; paragraph++) {
      paragraphs.push(
        `第${chapter + 1}章第${paragraph + 1}段：` +
          '这是一段用来验收滚动跳转的正文，长度足够让它在页面里自然折行，并且每次长度略有不同。'.repeat(
            1 + ((chapter + paragraph) % 3)
          )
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
  const entry = {
    id: BOOK_ID,
    title: '验收滚动跳转',
    normalizedTitle: '验收滚动跳转',
    sourceFileName: '验收滚动跳转.txt',
    fileHash: 'acc-scroll-hash',
    encoding: 'utf8',
    importedAt: new Date().toISOString(),
    lastReadAt: null,
    chapterCount: CHAPTER_COUNT,
    progressPercent: 0,
    stats: { adLinesRemoved: 0, duplicateParagraphsMerged: 0, suspectedDuplicateChapters: 0 }
  }
  await writeFile(join(dataDir, 'settings.json'), JSON.stringify(SETTINGS, null, 2), 'utf8')

  // REAL_SOURCE=<book dir> copies a real book's chapter files (read-only) so
  // the exact chapter layout that misbehaves can be replayed in the temp dir.
  const realSource = process.env.REAL_SOURCE
  if (realSource) {
    const meta = JSON.parse(await readFile(join(realSource, 'meta.json'), 'utf8'))
    const chapters = meta.chapters
    await writeFile(join(bookDir, 'meta.json'), JSON.stringify(meta, null, 2), 'utf8')
    for (let index = 0; index < chapters.length; index++) {
      const name = `${String(index).padStart(5, '0')}.txt`
      const text = await readFile(join(realSource, 'chapters', name), 'utf8')
      await writeFile(join(bookDir, 'chapters', name), text, 'utf8')
    }
    const first = chapters[0]
    entry.title = meta.title
    entry.normalizedTitle = meta.title
    entry.sourceFileName = `${meta.title}.txt`
    entry.chapterCount = chapters.length
    entry.fileHash = 'acc-real-copy'
    void first
    await writeFile(
      join(dataDir, 'library.json'),
      JSON.stringify({ version: 1, entries: [entry] }, null, 2),
      'utf8'
    )
    // The user's saved spot: chapter 238 paragraph 225 (chapter 239 is short).
    await writeFile(
      join(bookDir, 'progress.json'),
      JSON.stringify(
        {
          progress: {
            chapterKey: chapters[237].titleHash,
            chapterIndex: 237,
            paragraphIndex: 225,
            percent: 83.22,
            updatedAt: new Date().toISOString()
          },
          bookmarks: []
        },
        null,
        2
      ),
      'utf8'
    )
    return dataDir
  }

  const { chapters, texts } = fixtureBook()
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
  // Start mid-chapter, with the tall chapter behind and the tiny one ahead.
  await writeFile(
    join(bookDir, 'progress.json'),
    JSON.stringify({ progress: progressFor(START_CHAPTER, 20), bookmarks: [] }, null, 2),
    'utf8'
  )
  return dataDir
}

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

/** What the reader's own probe would report at the top of the viewport. */
const probeExpression = `(() => {
  const scroller = document.querySelector('.reader-scroll')
  if (!scroller) return null
  const rect = scroller.getBoundingClientRect()
  const x = rect.left + rect.width / 2
  const y = rect.top + Math.min(88, rect.height / 2)
  const element = document.elementsFromPoint(x, y).find((node) => node.closest('[data-paragraph-index]'))
  const paragraph = element ? element.closest('[data-paragraph-index]') : null
  return {
    chapterIndex: paragraph ? Number(paragraph.dataset.chapterIndex) : null,
    paragraphIndex: paragraph ? Number(paragraph.dataset.paragraphIndex) : null,
    scrollTop: scroller.scrollTop,
    scrollHeight: scroller.scrollHeight,
    clientHeight: scroller.clientHeight,
    sections: Array.from(scroller.querySelectorAll('[data-chapter-section]')).map((s) => s.dataset.chapterSection)
  }
})()`

async function main() {
  if (await portInUse(9222)) {
    throw new Error('9222 已有实例在运行（端口有响应），先关闭开发实例再跑验收')
  }
  let tempDir = null
  let log = null
  let child = null
  let page = null
  try {
    tempDir = await mkdtemp(join(tmpdir(), 'reader-acceptance-scroll-'))
    await writeFixture(tempDir)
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

    await page.evaluate("document.querySelector('.card-open').click()")

    // Normal mode opens the reader in the same window (no disguise swap).
    const startChapter = process.env.REAL_SOURCE ? 237 : START_CHAPTER
    await waitFor(
      page,
      `(() => {
        const scroller = document.querySelector('.reader-scroll')
        if (!scroller) return false
        return !!document.querySelector('[data-chapter-section="${startChapter}"]')
      })()`,
      `阅读器没有停在起始章节（${startChapter}）`
    )
    await new Promise((resolve) => setTimeout(resolve, 1500))

    // Probe the point the app itself uses, then wheel down like a reader.
    const box = await page.evaluate(`(() => {
      const scroller = document.querySelector('.reader-scroll')
      const rect = scroller.getBoundingClientRect()
      return { x: Math.round(rect.left + rect.width / 2), y: Math.round(rect.top + rect.height / 2) }
    })()`)

    // Trace every backward scrollTop assignment with its stack so the code
    // path that yanks the reader back is visible.
    await page.evaluate(`(() => {
      const scroller = document.querySelector('.reader-scroll')
      if (!scroller || scroller.__traced) return
      scroller.__traced = true
      const desc = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop')
      const origGet = desc.get
      const origSet = desc.set
      window.__scrollTrace = []
      Object.defineProperty(scroller, 'scrollTop', {
        configurable: true,
        get() { return origGet.call(this) },
        set(value) {
          const from = origGet.call(this)
          if (value < from - 2) {
            window.__scrollTrace.push({
              from: Math.round(from),
              to: Math.round(value),
              stack: (new Error().stack || '').split('\\n').slice(1, 7).join(' | ')
            })
          }
          return origSet.call(this, value)
        }
      })
    })()`)

    let last = null
    let regressions = 0
    let maxOrder = -1
    let maxChapter = 0
    let seenTrace = 0
    const trace = []
    let stall = 0
    for (let step = 0; step < 600; step++) {
      await page.send('Input.dispatchMouseEvent', {
        type: 'mouseWheel',
        x: box.x,
        y: box.y,
        deltaX: 0,
        deltaY: 100
      })
      await new Promise((resolve) => setTimeout(resolve, 120))
      const probe = await page.evaluate(probeExpression)
      if (!probe || probe.chapterIndex === null) continue
      const order = probe.chapterIndex * 1000 + probe.paragraphIndex
      trace.push({ step, ...probe })
      if (order < maxOrder - 3) {
        regressions++
        console.log(
          `回退 #${regressions}: step=${step} 位置 ${last.chapterIndex + 1}-${last.paragraphIndex + 1} -> ` +
            `${probe.chapterIndex + 1}-${probe.paragraphIndex + 1}, scrollTop ${Math.round(last.scrollTop)} -> ${Math.round(probe.scrollTop)}, ` +
            `sections=[${probe.sections.join(',')}]`
        )
        const writes = await page.evaluate('window.__scrollTrace || []')
        for (const write of writes.slice(seenTrace)) {
          console.log(`  scrollTop 写入 ${write.from} -> ${write.to}: ${write.stack}`)
        }
        seenTrace = writes.length
        if (regressions >= 8) break
      }
      if (order > maxOrder) maxOrder = order
      if (probe.chapterIndex > maxChapter) maxChapter = probe.chapterIndex
      if (last && Math.abs(probe.scrollTop - last.scrollTop) < 0.5 && probe.scrollHeight === last.scrollHeight) {
        stall++
        if (stall > 30) break
      } else {
        stall = 0
      }
      last = probe
    }

    console.log(`滚轮步数：${trace.length}，最远到第 ${maxChapter + 1} 章，回退次数：${regressions}`)
    if (trace.length > 0) {
      const finalProbe = trace[trace.length - 1]
      console.log(
        `结束位置：第 ${finalProbe.chapterIndex + 1} 章第 ${finalProbe.paragraphIndex + 1} 段，` +
          `scrollTop=${Math.round(finalProbe.scrollTop)}/${Math.round(finalProbe.scrollHeight - finalProbe.clientHeight)}，` +
          `渲染章节=[${finalProbe.sections.join(',')}]`
      )
      if (finalProbe.chapterIndex <= startChapter) {
        throw new Error(`滚轮无法离开第 ${startChapter + 1} 章，进度被弹回`)
      }
    }
    if (regressions > 0) {
      throw new Error(`下滚过程中出现 ${regressions} 次位置回退`)
    }
    console.log('PASS 连续下滚没有回跳')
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
