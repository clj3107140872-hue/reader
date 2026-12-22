import { describe, expect, it } from 'vitest'
import { generateSmartSource } from '../src/main/services/network/smartSource'
import type { SmartFetch, SmartPage } from '../src/main/services/network/smartSource'
import { evaluateRule } from '../src/core/booksource/rules'

const SITE = 'https://site.test'
const CONTENT = `<div id="content">${'第一段正文内容，主角推开门走了进来。'.repeat(40)}</div>`

/** Routes exact "path?query" keys to fixtures; anything else fails the test. */
function mockFetch(pages: Record<string, string>): SmartFetch {
  return async (url): Promise<SmartPage> => {
    const parsed = new URL(url)
    const key = `${parsed.pathname}${parsed.search}`
    const html = pages[key]
    if (html === undefined) throw new Error(`unexpected fetch: ${url}`)
    return { url: `${SITE}${key}`, html }
  }
}

describe('generateSmartSource', () => {
  it('builds a complete source from a homepage with search and a paginated TOC', async () => {
    const fetchPage = mockFetch({
      '/': `<html><head><title>测试小说网</title></head><body>
        <form method="get" action="/search"><input type="text" name="q"><button>搜索</button></form>
        <div class="books">
          <a href="/book/1">测试之书</a>
          <a href="/book/2">另一本书</a>
          <a href="/book/3">第三本书</a>
        </div>
      </body></html>`,
      '/book/1': `<html><body><h1>测试之书</h1>
        <a href="/book/1/toc">查看全部章节 &gt;&gt;</a>
        <div class="newest">
          <a href="/book/1/900">第900章 最新</a>
          <a href="/book/1/899">第899章 次新</a>
          <a href="/book/1/898">第898章 再次</a>
        </div>
      </body></html>`,
      '/book/1/toc': `<html><body><h1>测试之书 目录</h1>
        <div id="list"><dl>
          <dd><a href="/book/1/1">第1章 开始</a></dd>
          <dd><a href="/book/1/2">第2章 继续</a></dd>
          <dd><a href="/book/1/3">第3章 再来</a></dd>
          <dd><a href="/book/1/4">第4章 还在</a></dd>
          <dd><a href="/book/1/5">第5章 结束</a></dd>
        </dl></div>
        <a id="next" href="/book/1/toc/2">下一页</a>
      </body></html>`,
      '/book/1/1': `<html><body><h1>第1章 开始</h1>${CONTENT}</body></html>`,
      '/search?q=%E6%B5%8B%E8%AF%95%E4%B9%8B%E4%B9%A6': `<html><body>
        <div class="result"><h4><a href="/book/1">测试之书</a></h4></div>
      </body></html>`,
      '/search?q=zzqx-not-a-book': `<html><body><p>没有找到相关书籍</p></body></html>`
    })

    const result = await generateSmartSource(fetchPage, SITE)
    expect(result.report).toMatchObject({
      siteName: '测试小说网',
      sampleTitle: '测试之书',
      chapterCount: 5,
      searchReady: true,
      warnings: []
    })
    expect(result.definition.searchUrl).toBe('https://site.test/search?q={{key}}')
    expect(result.definition.ruleSearch).toMatchObject({
      bookList: '.result h4 a',
      name: 'text',
      bookUrl: 'href'
    })
    expect(result.definition.ruleBookInfo).toMatchObject({
      name: 'h1@text',
      tocUrl: 'text.查看全部章节 >>@href'
    })
    expect(result.definition.ruleToc).toMatchObject({
      chapterList: '#list dl dd a',
      chapterName: 'text',
      chapterUrl: 'href',
      nextTocUrl: '#next@href'
    })
    expect(String(result.definition.ruleContent && (result.definition.ruleContent as Record<string, unknown>).content))
      .toBe('#content@html')
  })

  it('imports a book page directly when it has no TOC link or search box', async () => {
    const fetchPage = mockFetch({
      '/b/9': `<html><body><h1>直接页之书</h1>
        <ul class="chapters">
          <li><a href="/c/9/1">第1章 一</a></li>
          <li><a href="/c/9/2">第2章 二</a></li>
          <li><a href="/c/9/3">第3章 三</a></li>
          <li><a href="/c/9/4">第4章 四</a></li>
        </ul>
      </body></html>`,
      '/c/9/1': `<html><body>${CONTENT}</body></html>`,
      '/': '<html><body><p>首页没有搜索框</p></body></html>'
    })

    const result = await generateSmartSource(fetchPage, `${SITE}/b/9`)
    expect(result.report.sampleTitle).toBe('直接页之书')
    expect(result.report.chapterCount).toBe(4)
    expect(result.report.searchReady).toBe(false)
    expect(result.report.warnings.join('')).toContain('没有找到网站搜索框')
    expect(result.definition.ruleBookInfo).not.toHaveProperty('tocUrl')
    expect(result.definition.searchUrl).toBe('')
  })

  it('skips a category listing page that shows latest chapters and picks a real book', async () => {
    const category = `<a href="/book/class.html">全部分类</a>`
    const books = [1, 2, 3].map((i) => `<a href="/book/${i}">测试之书${i}</a>`).join('')
    const latest = Array.from({ length: 6 }, (_, i) => {
      const book = (i % 3) + 1
      return `<a href="/book/${book}/${100 + i}">第${i + 1}章 最新</a>`
    }).join('')
    const fetchPage = mockFetch({
      '/': `<html><body>${category.repeat(8)}${books}</body></html>`,
      '/book/class.html': `<html><body><h1>小说分类</h1><div class="latest">${latest}</div></body></html>`,
      '/book/1': `<html><body><h1>测试之书1</h1>
        <div class="chapters">
          <a href="/book/1/1">第1章 开始</a>
          <a href="/book/1/2">第2章 继续</a>
          <a href="/book/1/3">第3章 再来</a>
        </div>
        <div class="newest">
          <a href="/book/1/103">第103章 最新</a>
          <a href="/book/1/102">第102章 次新</a>
          <a href="/book/1/101">第101章 再次</a>
        </div>
      </body></html>`,
      '/book/1/1': `<html><body>${CONTENT}</body></html>`
    })

    const result = await generateSmartSource(fetchPage, SITE)
    expect(result.report.sampleTitle).toBe('测试之书1')
  })

  it('explains that script-rendered chapter text cannot be imported', async () => {
    const fetchPage = mockFetch({
      '/': `<html><body>
        <a href="/b/1">脚本正文之书</a><a href="/b/2">另一本</a><a href="/b/3">第三本</a>
      </body></html>`,
      '/b/1': `<html><body><h1>脚本正文之书</h1>
        <div class="chapters">
          <a href="/b/1/1">第1章 一</a>
          <a href="/b/1/2">第2章 二</a>
          <a href="/b/1/3">第3章 三</a>
        </div>
      </body></html>`,
      '/b/1/1': `<html><body><h1>第1章 一</h1>
        <div id="reader" class="read-content"></div>
        <script>fetch('/api/chapter').then((r) => r.text()).then((t) => {
          document.getElementById('reader').innerHTML = t
        })</script>
      </body></html>`
    })

    await expect(generateSmartSource(fetchPage, SITE)).rejects.toThrow('章节正文由网页脚本动态加载')
  })

  it('scopes a next-page link by its text so sibling pager links are ignored', async () => {
    const fetchPage = mockFetch({
      '/': `<html><body>
        <a href="/b/1">翻页之书</a><a href="/b/2">另一本</a><a href="/b/3">第三本</a>
      </body></html>`,
      '/b/1': `<html><body><h1>翻页之书</h1>
        <a href="/b/1/toc">全部目录</a>
        <div class="newest">
          <a href="/b/1/90">第90章 最新</a>
          <a href="/b/1/89">第89章 次新</a>
          <a href="/b/1/88">第88章 再次</a>
        </div>
      </body></html>`,
      '/b/1/toc': `<html><body><h1>翻页之书 目录</h1>
        <div id="list"><dl>
          <dd><a href="/b/1/1">第1章 开始</a></dd>
          <dd><a href="/b/1/2">第2章 继续</a></dd>
          <dd><a href="/b/1/3">第3章 再来</a></dd>
          <dd><a href="/b/1/4">第4章 还在</a></dd>
          <dd><a href="/b/1/5">第5章 结束</a></dd>
        </dl></div>
        <div id="pager"><a href="/b/1/toc/2">下一页</a></div>
      </body></html>`,
      '/b/1/1': `<html><body>${CONTENT}</body></html>`
    })

    const result = await generateSmartSource(fetchPage, SITE)
    expect(result.definition.ruleToc).toMatchObject({
      nextTocUrl: '#pager a:contains("下一页")@href'
    })
    const next = evaluateRule(
      '#pager a:contains("下一页")@href',
      {
        kind: 'html',
        html: '<div id="pager"><a href="/b/1/toc">上一页</a><a href="/b/1/toc/3">下一页</a></div>',
        url: `${SITE}/b/1/toc/2`
      },
      { baseUrl: SITE }
    )
    expect(next.values).toEqual(['/b/1/toc/3'])
  })

  it('uses the browser renderer when chapter text is filled in by scripts', async () => {
    const staticChapter = `<html><body><h1>第1章 一</h1>
      <div id="reader" class="read-content"></div>
      <script>fetch('/api/chapter').then((r) => r.text()).then((t) => {
        document.getElementById('reader').innerHTML = t
      })</script>
    </body></html>`
    const renderedChapter = `<html><body><h1>第1章 一</h1>
      <div id="reader" class="read-content"><p>${'脚本加载的正文内容。'.repeat(50)}</p></div>
      <script>fetch('/api/chapter')</script>
    </body></html>`
    const fetchPage = mockFetch({
      '/': `<html><body>
        <a href="/b/1">脚本正文之书</a><a href="/b/2">另一本</a><a href="/b/3">第三本</a>
      </body></html>`,
      '/b/1': `<html><body><h1>脚本正文之书</h1>
        <div class="chapters">
          <a href="/b/1/1">第1章 一</a>
          <a href="/b/1/2">第2章 二</a>
          <a href="/b/1/3">第3章 三</a>
        </div>
      </body></html>`,
      '/b/1/1': staticChapter
    })
    const renderedUrls: string[] = []
    const renderPage = async (
      url: string,
      options?: { ready?: (page: SmartPage) => string | null }
    ): Promise<SmartPage> => {
      renderedUrls.push(url)
      const page = { url: `${SITE}/b/1/1`, html: renderedChapter }
      expect(options?.ready?.(page)).toBeTruthy()
      return page
    }

    const result = await generateSmartSource(fetchPage, SITE, { renderPage })
    expect(renderedUrls).toEqual([`${SITE}/b/1/1`])
    expect(result.definition.renderMode).toBe('browser')
    expect(result.definition.ruleContent).toEqual({ content: '#reader@html' })
    expect(result.definition.searchUrl).toBe('')
    expect(result.report.searchReady).toBe(false)
    expect(result.report.warnings.join('')).toContain('内置浏览器')
  })

  it('refuses a site whose full TOC is rendered by JavaScript', async () => {
    const fetchPage = mockFetch({
      '/': `<html><body>
        <a href="/x/1">脚本之书</a><a href="/x/2">另一本</a><a href="/x/3">第三本</a>
      </body></html>`,
      '/x/1': `<html><body><h1>脚本之书</h1>
        <a href="/x/1/all">查看全部章节</a>
        <div class="newest">
          <a href="/x/1/90">第90章 最新</a>
          <a href="/x/1/89">第89章 次新</a>
          <a href="/x/1/88">第88章 再次</a>
        </div>
      </body></html>`,
      '/x/1/all': `<html><body><h1>脚本之书 目录</h1>
        <a href="javascript:;">第1章 一</a>
        <a href="javascript:;">第2章 二</a>
        <a href="javascript:;">第3章 三</a>
      </body></html>`
    })

    await expect(generateSmartSource(fetchPage, SITE)).rejects.toThrow('完整目录由脚本动态生成')
  })
})
