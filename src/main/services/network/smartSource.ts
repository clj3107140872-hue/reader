import { load } from 'cheerio'
import type { CheerioAPI } from 'cheerio'
import type { AnyNode } from 'domhandler'
import { evaluateRule, applyTemplate } from '../../../core/booksource/rules'
import {
  absoluteUrl,
  parseBookInfoPage,
  parseSearchPage,
  parseTocPage,
  sourceRules
} from '../../../core/booksource/parse'

/**
 * 傻瓜书源：给定任意小说网站地址（首页或书籍页），抓几页真实 HTML，
 * 推断出「阅读」格式的书源规则。生成结果只使用本项目规则引擎支持的
 * CSS / Legado 默认规则，不生成 JS。
 */
export interface SmartPage {
  url: string
  html: string
}

export type SmartFetch = (url: string) => Promise<SmartPage>

export interface SmartRenderOptions {
  /** Content signature; null while the page is not ready yet. */
  ready?: (page: SmartPage) => string | null
}

export type SmartRender = (url: string, options?: SmartRenderOptions) => Promise<SmartPage>

export interface SmartSourceOptions {
  /** Browser-backed loader used when chapter text is filled in by scripts. */
  renderPage?: SmartRender
}

export interface SmartSourceReport {
  siteName: string
  siteUrl: string
  sampleTitle: string
  /** 目录里实际解析到的章节数（分页目录只算第一页）。 */
  chapterCount: number
  searchReady: boolean
  warnings: string[]
}

export interface SmartSourceResult {
  definition: Record<string, unknown>
  report: SmartSourceReport
}

const CHAPTER_RE = /第\s*[0-9零一二三四五六七八九十百千万两]+\s*[章节回卷话]/u
const TOC_LINK_RE = /全部章节|章节目录|查看目录|章节列表|目录/u
const NEXT_PAGE_RE = /^(下一页|下一頁|下页|下一批|下一组)$/u
const BUTTON_RE = /^(阅读|开始阅读|立即阅读|加入书架|收藏|详情|查看|最新章节|投票|推荐)$/u
const CONTENT_HINT_RE = /content|chapter|read|article|txt|text|book/i

type Anchor = { node: AnyNode; href: string; text: string }

function clean(value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}

function sameSite(href: string, siteUrl: string): boolean {
  try {
    return new URL(href).host === new URL(siteUrl).host
  } catch {
    return false
  }
}

function normalizedUrl(value: string): string {
  try {
    const url = new URL(value)
    url.hash = ''
    return url.toString().replace(/\/$/, '')
  } catch {
    return value
  }
}

function pathOf(value: string): string {
  try {
    return new URL(value).pathname
  } catch {
    return value
  }
}

function dirOf(value: string): string {
  const path = pathOf(value)
  const index = path.lastIndexOf('/')
  return index >= 0 ? path.slice(0, index + 1) : '/'
}

/** Collapses UUIDs/digits so links from the same list share one pattern. */
function pathPattern(value: string): string {
  return pathOf(value)
    .toLowerCase()
    .replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, ':uuid')
    .replace(/[0-9a-f]{16,}/g, ':hex')
    .replace(/\d+/g, ':n')
}

function anchors($: CheerioAPI, pageUrl: string): Anchor[] {
  const out: Anchor[] = []
  for (const node of $('a').toArray()) {
    const href = absoluteUrl($(node).attr('href') ?? '', pageUrl)
    if (!href) continue
    out.push({ node, href, text: clean($(node).text() || $(node).attr('title') || '') })
  }
  return out
}

function chapterAnchors($: CheerioAPI, pageUrl: string): Anchor[] {
  const seen = new Set<string>()
  return anchors($, pageUrl).filter((anchor) => {
    if (!CHAPTER_RE.test(anchor.text)) return false
    if (seen.has(anchor.href)) return false
    seen.add(anchor.href)
    return true
  })
}

/** Some sites render chapter links with href="javascript:;" and JS handlers. */
function hasScriptChapterLinks($: CheerioAPI): boolean {
  return $('a').toArray().some((node) => {
    if (!CHAPTER_RE.test(clean($(node).text()))) return false
    const href = $(node).attr('href') ?? ''
    return !href || /^javascript:/i.test(href)
  })
}

function mostCommon(values: string[]): { value: string; count: number } | null {
  const counts = new Map<string, number>()
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1)
  let best: { value: string; count: number } | null = null
  for (const [value, count] of counts) {
    if (!best || count > best.count) best = { value, count }
  }
  return best
}

function looksLikeBookPage($: CheerioAPI, pageUrl: string): boolean {
  const chapters = chapterAnchors($, pageUrl)
  if (chapters.length < 3) return false
  const dirs = chapters.map((chapter) => dirOf(chapter.href))
  const common = mostCommon(dirs)
  const prefixShare = (common?.count ?? 0) / chapters.length
  const h1 = clean($('h1').first().text())
  const tocLink = anchors($, pageUrl).some((anchor) => TOC_LINK_RE.test(anchor.text))
  return prefixShare >= 0.8 || (Boolean(h1) && tocLink)
}

function fetchOrNull(fetchPage: SmartFetch, url: string): Promise<SmartPage | null> {
  return fetchPage(url).catch(() => null)
}

/** Picks a book link from a homepage by grouping same-pattern links. */
async function findSampleBook(
  fetchPage: SmartFetch,
  home: SmartPage
): Promise<{ page: SmartPage; $: CheerioAPI } | null> {
  const $ = load(home.html)
  const groups = new Map<string, { count: number; urls: string[] }>()
  for (const anchor of anchors($, home.url)) {
    if (!sameSite(anchor.href, home.url)) continue
    if (!anchor.text || anchor.text.length > 30) continue
    if (CHAPTER_RE.test(anchor.text) || TOC_LINK_RE.test(anchor.text)) continue
    if (BUTTON_RE.test(anchor.text)) continue
    if (normalizedUrl(anchor.href) === normalizedUrl(home.url)) continue
    const pattern = pathPattern(anchor.href)
    if (!/book|novel|:uuid|:n/.test(pattern)) continue
    const group = groups.get(pattern) ?? { count: 0, urls: [] }
    group.count++
    if (group.urls.length < 6 && !group.urls.includes(anchor.href)) group.urls.push(anchor.href)
    groups.set(pattern, group)
  }
  const ranked = [...groups.entries()]
    .filter(([pattern]) => !/search|sort|rank|category|login|user|top|list|bookcase/.test(pattern))
    .sort((a, b) => b[1].count - a[1].count)
  // A noisy pattern (navigation, category chips) can have more links than the
  // real book links, so try a couple of URLs from each group rather than
  // spending every candidate on the top group.
  const candidates = ranked.flatMap(([, group]) => group.urls.slice(0, 2)).slice(0, 6)
  for (const url of candidates) {
    const page = await fetchOrNull(fetchPage, url)
    if (!page) continue
    const $page = load(page.html)
    // Listing pages also carry an h1 and "latest chapter" links from many
    // books; only a page whose chapters share one book directory qualifies.
    if (looksLikeBookPage($page, page.url) && clean($page('h1').first().text())) {
      return { page, $: $page }
    }
  }
  return null
}

function pickTitle($: CheerioAPI, pageUrl: string): string {
  const og = clean($('meta[property="og:novel:book_name"]').attr('content') ?? '')
  if (og) return og
  const h1 = clean($('h1').first().text())
  if (h1) return h1
  const ogTitle = clean($('meta[property="og:title"]').attr('content') ?? '')
  if (ogTitle) return ogTitle
  const title = clean($('title').text())
  return title.split(/[_|—–-]/)[0]?.trim() ?? ''
}

function siteNameOf($: CheerioAPI, pageUrl: string): string {
  const og = clean($('meta[property="og:site_name"]').attr('content') ?? '')
  if (og) return og
  const title = clean($('title').text())
  const tail = title.split(/[_|—–]/).map((part) => part.trim()).filter(Boolean).pop()
  if (tail && tail.length <= 20) return tail
  try {
    return new URL(pageUrl).host.replace(/^www\./, '')
  } catch {
    return '智能书源'
  }
}

/** CSS selector candidates for one element, most specific first. */
function selectorCandidates($: CheerioAPI, node: AnyNode): string[] {
  const out: string[] = []
  const $node = $(node)
  const tag = (node as { tagName?: string }).tagName?.toLowerCase() ?? 'a'
  const ownId = $node.attr('id')
  const ownClass = ($node.attr('class') ?? '').split(/\s+/).filter(Boolean)[0]
  if (ownId) out.push(`#${ownId}`)
  if (ownClass) out.push(`${tag}.${ownClass}`, `.${ownClass}`)
  let descendant = tag
  let parent = $node.parent()
  for (let depth = 0; depth < 6 && parent.length > 0; depth++) {
    const parentTag = (parent[0] as { tagName?: string }).tagName?.toLowerCase() ?? ''
    const id = parent.attr('id')
    const cls = (parent.attr('class') ?? '').split(/\s+/).filter(Boolean)[0]
    if (id) out.push(`#${id} ${descendant}`)
    if (cls) out.push(`.${cls} ${descendant}`)
    if (depth >= 1) out.push(descendant)
    descendant = parentTag ? `${parentTag} ${descendant}` : descendant
    parent = parent.parent()
  }
  // Prefer stable id/class anchors over generic tag paths such as "dd a".
  const rank = (selector: string): number =>
    selector.includes('#') ? 0 : selector.startsWith('.') || selector.includes(' .') ? 1 : 2
  return [...new Set(out)].sort((a, b) => rank(a) - rank(b))
}

function hrefsOf($: CheerioAPI, selector: string, pageUrl: string): string[] | null {
  try {
    return $(selector)
      .toArray()
      .map((node) => absoluteUrl($(node).attr('href') ?? '', pageUrl))
  } catch {
    return null
  }
}

/**
 * A link selector like `#pager a` often matches only the wanted link on the
 * page we analysed, but the same pager on later pages also has a "上一页"
 * sibling. Adding :contains(link text) keeps it pointed at the same link.
 */
function textScopedSelector(selector: string, text: string): string | null {
  if (!text) return null
  const last = selector.trim().split(/\s+/).pop() ?? ''
  if (!/^[a-z][a-z0-9]*$/i.test(last)) return null
  return `${selector}:contains(${JSON.stringify(text)})`
}

/** A single-link rule such as `text.查看全部章节 >>@href`. */
function singleLinkRule(
  $: CheerioAPI,
  pageUrl: string,
  anchor: Anchor
): string | null {
  const wanted = normalizedUrl(anchor.href)
  for (const selector of selectorCandidates($, anchor.node)) {
    const hrefs = hrefsOf($, selector, pageUrl)
    if (!hrefs || hrefs.length === 0) continue
    if (!hrefs.every((href) => normalizedUrl(href) === wanted)) continue
    const scoped = textScopedSelector(selector, anchor.text)
    if (scoped) {
      const scopedHrefs = hrefsOf($, scoped, pageUrl)
      if (
        scopedHrefs &&
        scopedHrefs.length === 1 &&
        normalizedUrl(scopedHrefs[0]) === wanted
      ) {
        return `${scoped}@href`
      }
    }
    return `${selector}@href`
  }
  const text = anchor.text.replace(/@/g, '')
  if (text) {
    const rule = `text.${text}@href`
    const values = evaluateRule(rule, { kind: 'html', html: $.html(), url: pageUrl }, {
      baseUrl: pageUrl
    }).values
    if (values.some((value) => normalizedUrl(absoluteUrl(value, pageUrl)) === wanted)) {
      return rule
    }
  }
  return null
}

function shapeOf($: CheerioAPI, node: AnyNode): string {
  const parts: string[] = []
  let current = $(node)
  for (let depth = 0; depth < 3 && current.length > 0; depth++) {
    parts.push(((current[0] as { tagName?: string }).tagName ?? '').toLowerCase())
    current = current.parent()
  }
  return parts.join('>')
}

/**
 * A list rule selecting the chapter anchors. A TOC often contains a few
 * non-"第N章" entries (番外/公告), so accept a few extra anchors as long as
 * they look like siblings of the real chapters.
 */
function chapterListSelector(
  $: CheerioAPI,
  pageUrl: string,
  chapters: Anchor[]
): string | null {
  const wanted = new Set(chapters.map((chapter) => normalizedUrl(chapter.href)))
  // Book pages often show "最新章节" in a separate block above the main TOC.
  // Use the shape shared by most chapter anchors, not whichever came first.
  const shapeCounts = new Map<string, number>()
  for (const chapter of chapters) {
    const shape = shapeOf($, chapter.node)
    shapeCounts.set(shape, (shapeCounts.get(shape) ?? 0) + 1)
  }
  let referenceShape = ''
  let referenceCount = 0
  for (const [shape, count] of shapeCounts) {
    if (count > referenceCount) {
      referenceShape = shape
      referenceCount = count
    }
  }
  const referenceChapters = chapters.filter(
    (chapter) => shapeOf($, chapter.node) === referenceShape
  )
  const extraLimit = Math.max(5, Math.ceil(wanted.size * 0.05))
  const candidates = referenceChapters
    .slice(0, 3)
    .flatMap((chapter) => selectorCandidates($, chapter.node))
  for (const selector of [...new Set(candidates)]) {
    let nodes
    try {
      nodes = $(selector).toArray()
    } catch {
      continue
    }
    if (nodes.length === 0) continue
    const hrefs = nodes.map((node) => absoluteUrl($(node).attr('href') ?? '', pageUrl))
    if (hrefs.some((href) => !href)) continue
    const unique = new Set(hrefs.map(normalizedUrl))
    if (unique.size < wanted.size) continue
    if (![...wanted].every((href) => unique.has(href))) continue
    if (unique.size > wanted.size + extraLimit) continue
    if (!nodes.every((node) => shapeOf($, node) === referenceShape)) continue
    return selector
  }
  return null
}

function findTocLink($: CheerioAPI, pageUrl: string): Anchor | null {
  let best: { anchor: Anchor; score: number } | null = null
  for (const anchor of anchors($, pageUrl)) {
    if (!TOC_LINK_RE.test(anchor.text)) continue
    if (normalizedUrl(anchor.href) === normalizedUrl(pageUrl)) continue
    const score =
      anchor.text.includes('全部章节') ? 5
        : anchor.text.includes('章节目录') ? 4
          : anchor.text.includes('章节列表') ? 3
            : anchor.text.includes('查看目录') ? 2
              : 1
    if (!best || score > best.score) best = { anchor, score }
  }
  return best?.anchor ?? null
}

function findNextPage($: CheerioAPI, pageUrl: string): Anchor | null {
  return (
    anchors($, pageUrl).find(
      (anchor) => NEXT_PAGE_RE.test(anchor.text) && !CHAPTER_RE.test(anchor.text)
    ) ?? null
  )
}

/** Finds the reading-content element and returns a unique CSS selector. */
function contentSelector($: CheerioAPI): string | null {
  const scored: { selector: string; chinese: number; links: number }[] = []
  const seen = new Set<AnyNode>()
  const add = (node: AnyNode): void => {
    if (seen.has(node)) return
    seen.add(node)
    const $node = $(node)
    const text = $node.text()
    const chinese = (text.match(/[一-鿿]/g) ?? []).length
    if (chinese < 300) return
    const linkText = $node.find('a').toArray().reduce((sum, link) => sum + $(link).text().length, 0)
    if (linkText / Math.max(1, text.length) > 0.15) return
    for (const selector of selectorCandidates($, node)) {
      try {
        if ($(selector).length === 1) {
          scored.push({ selector, chinese, links: $node.find('a').length })
          break
        }
      } catch {
        // Invalid selector candidate; try the next one.
      }
    }
  }
  const hinted = $('div, article, section, td').toArray().filter((node) => {
    const $node = $(node)
    return CONTENT_HINT_RE.test(`${$node.attr('id') ?? ''} ${$node.attr('class') ?? ''}`)
  })
  for (const node of hinted) add(node)
  if (scored.length === 0) {
    for (const node of $('div, article, section, td').toArray()) add(node)
  }
  scored.sort((a, b) => {
    if (a.links !== b.links) return a.links - b.links
    return b.chinese - a.chinese
  })
  return scored[0]?.selector ?? null
}

/** Chapter text loaded by JavaScript leaves the content container empty. */
function looksScriptRendered($: CheerioAPI): boolean {
  if ($('script').length === 0) return false
  const hinted = $('div, article, section, td').toArray().some((node) => {
    const $node = $(node)
    return CONTENT_HINT_RE.test(`${$node.attr('id') ?? ''} ${$node.attr('class') ?? ''}`)
  })
  if (!hinted) return false
  const $visible = load($('body').html() ?? '')
  $visible('script, style, noscript').remove()
  return ($visible.text().match(/[一-鿿]/g) ?? []).length < 400
}

/** Chapter-content signature on a browser-rendered page; null until it lands. */
function renderedChapterReady(page: SmartPage): string | null {
  const $ = load(page.html)
  const selector = contentSelector($)
  if (!selector || looksScriptRendered($)) return null
  const chinese = ($(selector).text().match(/[一-鿿]/g) ?? []).length
  return chinese >= 300 ? `${selector}:${chinese}` : null
}

interface SearchForm {
  action: string
  method: 'GET' | 'POST'
  inputName: string
  hidden: [string, string][]
}

function findSearchForm($: CheerioAPI, pageUrl: string): SearchForm | null {
  for (const form of $('form').toArray()) {
    const $form = $(form)
    const inputs = $form.find('input').toArray()
    const textInput = inputs.find((input) => {
      const type = ($(input).attr('type') ?? 'text').toLowerCase()
      const name = $(input).attr('name')
      return Boolean(name) && ['text', 'search', ''].includes(type)
    })
    if (!textInput) continue
    const inputName = $(textInput).attr('name')
    if (!inputName) continue
    const action = absoluteUrl($form.attr('action') || pageUrl, pageUrl)
    if (!action) continue
    const method = ($form.attr('method') ?? 'get').toLowerCase() === 'post' ? 'POST' : 'GET'
    const hidden: [string, string][] = []
    for (const input of inputs) {
      if (($(input).attr('type') ?? '').toLowerCase() !== 'hidden') continue
      const name = $(input).attr('name')
      if (!name) continue
      hidden.push([name, $(input).attr('value') ?? ''])
    }
    return { action, method, inputName, hidden }
  }
  return null
}

function searchUrlCandidates(form: SearchForm): string[] {
  // POST 表单需要把关键字放进 body；现有模板引擎只对 URL 编码，先不支持。
  if (form.method === 'POST') return []
  const params = form.hidden.map(
    ([name, value]) => `${encodeURIComponent(name)}=${encodeURIComponent(value)}`
  )
  params.push(`${encodeURIComponent(form.inputName)}={{key}}`)
  const query = `${form.action}${form.action.includes('?') ? '&' : '?'}${params.join('&')}`
  // Many sites use a JS onsubmit that rewrites the GET form into a path such as
  // /book/so/关键词.html. The form's action alone does not reveal that, so try
  // the common path shapes as fallbacks and let the result page verify them.
  const base = form.action.replace(/[?#].*$/, '').replace(/\/$/, '')
  const origin = new URL(form.action).origin
  return [
    query,
    `${base}/{{key}}.html`,
    `${base}/{{key}}/`,
    `${base}/{{key}}`,
    `${origin}/so/{{key}}`,
    `${origin}/search/{{key}}`,
    `${origin}/search/{{key}}.html`,
    `${origin}/search?keyword={{key}}`,
    `${origin}/search?key={{key}}`,
    `${origin}/search?q={{key}}`,
    `${origin}/s?q={{key}}`
  ]
}

function deriveSearch(
  $: CheerioAPI,
  pageUrl: string,
  sample: { url: string; title: string }
): { selector: string; rule: Record<string, unknown> } | null {
  const sampleUrl = normalizedUrl(sample.url)
  const pattern = pathPattern(sample.url)
  const expected = anchors($, pageUrl).filter(
    (anchor) =>
      normalizedUrl(anchor.href) === sampleUrl || pathPattern(anchor.href) === pattern
  )
  if (expected.length === 0) return null
  const nameAnchor =
    expected
      .filter((anchor) => !BUTTON_RE.test(anchor.text) && anchor.text.length >= 2)
      .sort((a, b) => {
        const aMatch = a.text.replace(/\s+/g, '').includes(sample.title.replace(/\s+/g, ''))
        const bMatch = b.text.replace(/\s+/g, '').includes(sample.title.replace(/\s+/g, ''))
        return Number(bMatch) - Number(aMatch) || b.text.length - a.text.length
      })[0] ?? expected[0]
  for (const selector of selectorCandidates($, nameAnchor.node)) {
    let parsed
    try {
      parsed = parseSearchPage(
        { kind: 'html', html: $.html(), url: pageUrl },
        sourceRules({ ruleSearch: { bookList: selector, name: 'text', bookUrl: 'href' } }),
        { baseUrl: pageUrl }
      )
    } catch {
      continue
    }
    if (parsed.length === 0) continue
    if (parsed.some((item) => BUTTON_RE.test(item.title))) continue
    if (!parsed.some((item) => normalizedUrl(item.bookUrl) === sampleUrl)) continue
    return { selector, rule: { bookList: selector, name: 'text', bookUrl: 'href' } }
  }
  return null
}

export async function generateSmartSource(
  fetchPage: SmartFetch,
  inputUrl: string,
  options: SmartSourceOptions = {}
): Promise<SmartSourceResult> {
  const warnings: string[] = []
  const trimmed = inputUrl.trim()
  if (!trimmed) throw new Error('请输入小说网站地址')
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
  let parsedInput: URL
  try {
    parsedInput = new URL(withScheme)
  } catch {
    throw new Error('网址格式不对，请粘贴完整的 http/https 地址')
  }
  if (!/^https?:$/.test(parsedInput.protocol)) throw new Error('只支持 http/https 网址')

  const input = await fetchPage(parsedInput.toString())
  const $input = load(input.html)
  const siteUrl = new URL(input.url).origin + '/'
  const siteName = siteNameOf($input, input.url)

  // 1) 找到一本可用于分析结构的书。
  let book: { page: SmartPage; $: CheerioAPI } | null = null
  if (looksLikeBookPage($input, input.url)) {
    book = { page: input, $: $input }
  } else {
    book = await findSampleBook(fetchPage, input)
  }
  if (!book) {
    throw new Error('没能从这个网站找到书籍页面；请打开一本小说的详情页后再试')
  }
  const sampleTitle = pickTitle(book.$, book.page.url)
  if (!sampleTitle) throw new Error('没能识别书名；请打开具体小说的详情页后再试')

  // 2) 目录：优先用「查看全部章节」这类链接，失败则用详情页本身。
  const bookChapters = chapterAnchors(book.$, book.page.url)
  const tocLink = findTocLink(book.$, book.page.url)
  let tocPage: SmartPage = book.page
  let tocChapters = bookChapters
  let tocRule = ''
  if (tocLink) {
    const fetched = await fetchOrNull(fetchPage, tocLink.href)
    if (fetched) {
      const $toc = load(fetched.html)
      const fetchedChapters = chapterAnchors($toc, fetched.url)
      if (hasScriptChapterLinks($toc) && fetchedChapters.length <= bookChapters.length) {
        // The detail page only lists the latest few chapters; its "全部章节"
        // page is built by JS. Importing the 3-chapter detail page here is
        // exactly the failure users complain about, so stop with a clear hint.
        throw new Error(
          '这个网站的完整目录由脚本动态生成，只能读到详情页的几章；暂时无法自动生成书源，可以换一个网站，或粘贴现成的书源 JSON'
        )
      }
      if (fetchedChapters.length > bookChapters.length) {
        tocPage = fetched
        tocChapters = fetchedChapters
        tocRule = singleLinkRule(book.$, book.page.url, tocLink) ?? ''
        if (!tocRule) warnings.push('没能生成「查看全部章节」规则，更新目录可能不完整')
      } else {
        warnings.push('「查看全部章节」没有读出更多章节，书源只能识别详情页上的几章')
      }
    } else {
      warnings.push('打不开「查看全部章节」，书源只能识别详情页上的几章')
    }
  }
  if (tocChapters.length === 0) {
    if (hasScriptChapterLinks(load(tocPage.html))) {
      throw new Error(
        '这个网站的章节链接由脚本动态生成，暂时无法自动生成书源；可以换一个网站，或粘贴现成的书源 JSON'
      )
    }
    throw new Error('没有在这个网站上找到章节目录，暂时无法生成书源')
  }
  const $toc = load(tocPage.html)
  const chapterList = chapterListSelector($toc, tocPage.url, tocChapters)
  if (!chapterList) {
    throw new Error('目录结构太特殊，没能自动生成章节规则；可以试试其他页面或粘贴书源 JSON')
  }

  // 3) 正文规则：打开第一章看正文容器。有些站点的正文由脚本动态填入，
  //    静态 HTML 里只有空容器；这时用内置浏览器把章节页渲染出来再分析。
  const firstChapter = tocChapters[0]
  const staticChapter = await fetchOrNull(fetchPage, firstChapter.href)
  let chapterPage: SmartPage | null = staticChapter
  let $chapter: CheerioAPI | null = staticChapter ? load(staticChapter.html) : null
  let content = $chapter ? contentSelector($chapter) : null
  let browserRendered = false
  if (!content && options.renderPage) {
    const rendered = await options
      .renderPage(firstChapter.href, { ready: renderedChapterReady })
      .catch(() => null)
    if (rendered) {
      const $rendered = load(rendered.html)
      const renderedContent = contentSelector($rendered)
      if (renderedContent) {
        chapterPage = rendered
        $chapter = $rendered
        content = renderedContent
        browserRendered = true
      }
    }
  }
  if (!chapterPage || !$chapter) throw new Error('打不开第一章，暂时无法生成正文规则')
  if (!content) {
    if (looksScriptRendered($chapter)) {
      throw new Error(
        options.renderPage
          ? '这个网站的章节正文由网页脚本动态加载，内置浏览器也没能读到；可以换一个网站，或粘贴现成的书源 JSON'
          : '这个网站的章节正文由网页脚本动态加载，智能导入读不到；可以换一个网站，或粘贴现成的书源 JSON'
      )
    }
    throw new Error('没能识别正文区域，暂时无法生成书源')
  }
  if (browserRendered) {
    warnings.push('网站正文由网页脚本加载，阅读时会用内置浏览器打开章节页，每章可能多等几秒')
  }

  // 4) 搜索：在首页/书籍页找搜索框，再用书名验证结果页结构。
  let searchUrl = ''
  let searchRule: Record<string, unknown> | null = null
  const sourcesToProbe = [input, book.page]
  const home = await fetchOrNull(fetchPage, siteUrl)
  if (home) sourcesToProbe.push(home)
  let form: SearchForm | null = null
  for (const page of sourcesToProbe) {
    form = findSearchForm(load(page.html), page.url)
    if (form) break
  }
  if (form) {
    const templates = searchUrlCandidates(form)
    if (templates.length === 0) {
      warnings.push('网站搜索使用 POST 表单，暂不支持自动生成搜索')
    } else {
      const keywordVariants = [...new Set([sampleTitle, sampleTitle.slice(0, 4)])].filter(Boolean)
      const sample = { url: book.page.url, title: sampleTitle }
      const render = (template: string, keyword: string): string =>
        applyTemplate(template, { baseUrl: siteUrl, searchKey: keyword }, { encode: true }).text
      search: for (const template of templates) {
        for (const keyword of keywordVariants) {
          const results = await fetchOrNull(fetchPage, render(template, keyword))
          if (!results) continue
          const derived = deriveSearch(load(results.html), results.url, sample)
          if (!derived) continue
          // Negative check: searching for a nonsense keyword through the same
          // URL should not still return the sample book. If it does, the URL
          // is not really searching (e.g. the form is rewritten by JS).
          const noise = await fetchOrNull(fetchPage, render(template, 'zzqx-not-a-book'))
          if (noise) {
            const noiseItems = parseSearchPage(
              { kind: 'html', html: noise.html, url: noise.url },
              sourceRules({ ruleSearch: derived.rule }),
              { baseUrl: siteUrl, searchKey: 'zzqx-not-a-book' }
            )
            const needle = sampleTitle.replace(/\s+/g, '')
            if (noiseItems.some((item) => item.title.replace(/\s+/g, '').includes(needle))) continue
          }
          searchUrl = template
          searchRule = derived.rule
          break search
        }
      }
      if (!searchRule) warnings.push('搜索页结构和预期不一致，暂时只能按书籍地址阅读')
    }
  } else {
    warnings.push('没有找到网站搜索框，暂时只能按书籍地址阅读')
  }

  // 5) 书名规则：能定位到 og:novel / h1 时写入，定位不到就让搜索结果的标题兜底。
  let nameRule = ''
  const ogName = clean(book.$('meta[property="og:novel:book_name"]').attr('content') ?? '')
  const h1 = clean(book.$('h1').first().text())
  if (ogName) nameRule = 'meta[property="og:novel:book_name"]@content'
  else if (h1) nameRule = 'h1@text'

  const nextPage = findNextPage($toc, tocPage.url)
  const nextRule = nextPage ? singleLinkRule($toc, tocPage.url, nextPage) : null

  const definition: Record<string, unknown> = {
    bookSourceName: `${siteName}（智能）`,
    bookSourceUrl: siteUrl,
    bookSourceGroup: '智能导入',
    bookSourceType: 0,
    enabled: true,
    ...(browserRendered ? { renderMode: 'browser' } : {}),
    searchUrl,
    ruleSearch: searchRule ?? {},
    ruleBookInfo: {
      ...(nameRule ? { name: nameRule } : {}),
      ...(tocRule ? { tocUrl: tocRule } : {})
    },
    ruleToc: {
      chapterList,
      chapterName: 'text',
      chapterUrl: 'href',
      ...(nextRule ? { nextTocUrl: nextRule } : {})
    },
    ruleContent: { content: `${content}@html` }
  }

  // 用生成结果回放一次，确认书名/目录/正文都能被自家引擎解析。
  const info = parseBookInfoPage(
    { kind: 'html', html: book.$.html(), url: book.page.url },
    sourceRules(definition),
    { baseUrl: siteUrl, bookUrl: book.page.url }
  )
  const tocParsed = parseTocPage(
    { kind: 'html', html: tocPage.html, url: tocPage.url },
    sourceRules(definition),
    { baseUrl: siteUrl, bookUrl: book.page.url }
  )
  if (tocParsed.chapters.length === 0) {
    throw new Error('生成的目录规则没能解析出章节，暂时无法自动导入')
  }
  if (info.title && !sampleTitle.includes(info.title) && !info.title.includes(sampleTitle)) {
    warnings.push(`书名识别可能有偏差（${info.title}）`)
  }

  return {
    definition,
    report: {
      siteName,
      siteUrl,
      sampleTitle,
      chapterCount: tocParsed.chapters.length,
      searchReady: Boolean(searchRule),
      warnings
    }
  }
}
