import { describe, expect, it } from 'vitest'
import {
  applyTemplate,
  evaluateRule,
  findUnsupportedRule,
  parseUrlOptions,
  selectRuleItems
} from '../src/core/booksource/rules'
import { htmlToParagraphs } from '../src/core/booksource/html'

const htmlDoc = {
  kind: 'html' as const,
  html: '<div class="book"><a href="/b/1">书名</a><span>作者</span></div>',
  url: 'https://example.com/search'
}

describe('booksource rules', () => {
  it('evaluates css, jsonpath, suffixes, fallbacks and regex replacement', () => {
    expect(evaluateRule('a@href', htmlDoc, { baseUrl: 'https://example.com' }).values).toEqual([
      '/b/1'
    ])
    expect(evaluateRule('a@href||span@text', htmlDoc, { baseUrl: 'https://example.com' }).values)
      .toEqual(['/b/1'])
    expect(evaluateRule('a@text&&span@text', htmlDoc, { baseUrl: 'https://example.com' }).values)
      .toEqual(['书名', '作者'])
    expect(
      evaluateRule('a@text##书##小##', htmlDoc, { baseUrl: 'https://example.com' }).values
    ).toEqual(['小名'])
    expect(
      evaluateRule('@json:$.books[*].name', {
        kind: 'json',
        value: { books: [{ name: 'A' }, { name: 'B' }] },
        url: 'https://example.com'
      }, { baseUrl: 'https://example.com' }).values
    ).toEqual(['A', 'B'])
  })

  it('renders templates and marks JS expressions unsupported', () => {
    const ctx = { baseUrl: 'https://example.com', searchKey: '斗破 苍穹', page: 2 }
    expect(applyTemplate('{{baseUrl}}/s?q={{key}}&p={{page}}', ctx, { encode: true }).text)
      .toBe('https://example.com/s?q=%E6%96%97%E7%A0%B4%20%E8%8B%8D%E7%A9%B9&p=2')
    expect(findUnsupportedRule('a@js:return x')).toContain('JS')
    expect(findUnsupportedRule('@json:$.a')).toBeNull()
    expect(findUnsupportedRule('{{(page-1)*20}}')).toContain('JS')
  })

  it('parses URL options from the right and falls back to a plain URL', () => {
    const parsed = parseUrlOptions(
      'https://example.com/s,{"method":"POST","body":"k={{key}}","charset":"gbk"}'
    )
    expect(parsed.url).toBe('https://example.com/s')
    expect(parsed.options.method).toBe('POST')
    expect(parsed.options.body).toBe('k={{key}}')
    expect(parseUrlOptions('https://example.com/s?a=1,2').url).toBe('https://example.com/s?a=1,2')
  })

  it('converts HTML into paragraphs without scripts or styles', () => {
    expect(
      htmlToParagraphs('<div>第一段<br>第二句</div><script>bad()</script><p>第二段</p><style>x{}</style>')
    ).toEqual(['第一段', '第二句', '第二段'])
  })

  it('replaces only the first match when the rule ends with ###', () => {
    const doc = { kind: 'html' as const, html: '<span>书书</span>', url: 'https://example.com' }
    expect(evaluateRule('span@text##书##小###', doc, { baseUrl: 'https://example.com' }).values)
      .toEqual(['小书'])
    expect(evaluateRule('span@text##书##小', doc, { baseUrl: 'https://example.com' }).values)
      .toEqual(['小小'])
  })

  it('falls back to the next alternative when a matched node is empty', () => {
    const doc = {
      kind: 'html' as const,
      html: '<span></span><a>x</a>',
      url: 'https://example.com'
    }
    expect(evaluateRule('span@text||a@text', doc, { baseUrl: 'https://example.com' }).values)
      .toEqual(['x'])
  })

  it('warns and keeps the URL plain when URL options cannot be parsed', () => {
    const parsed = parseUrlOptions('https://example.com/s,{bad json')
    expect(parsed.url).toBe('https://example.com/s,{bad json')
    expect(parsed.warnings).toHaveLength(1)
  })

  it('keeps chapter URL templates unencoded', () => {
    const ctx = { baseUrl: 'https://example.com', chapterUrl: 'https://example.com/ch/1?x=1&y=2' }
    expect(applyTemplate('{{chapter.url}}', ctx, { encode: true }).text)
      .toBe('https://example.com/ch/1?x=1&y=2')
  })

  it('keeps the full document for selector-bearing rules', () => {
    const doc = {
      kind: 'html' as const,
      html: '<html><body><div class="detail"><h1>书</h1></div></body></html>',
      url: 'https://example.com'
    }
    expect(
      evaluateRule('body .detail h1@text', doc, { baseUrl: 'https://example.com' }).values
    ).toEqual(['书'])
  })

  it('accepts bare text/href suffixes and removal regexes', () => {
    const doc = {
      kind: 'html' as const,
      html: '<a href="/c/1">第一章 正文卷</a>',
      url: 'https://example.com'
    }
    expect(evaluateRule('text', doc, { baseUrl: 'https://example.com' }).values).toEqual([
      '第一章 正文卷'
    ])
    expect(evaluateRule('href', doc, { baseUrl: 'https://example.com' }).values).toEqual(['/c/1'])
    expect(evaluateRule('text##正文卷.*', doc, { baseUrl: 'https://example.com' }).values).toEqual([
      '第一章 '
    ])
    expect(evaluateRule('textNodes', doc, { baseUrl: 'https://example.com' }).values).toEqual([
      '第一章 正文卷'
    ])
  })

  it('understands Legado default selector chains', () => {
    const doc = {
      kind: 'html' as const,
      html:
        '<div id="chapterlist"><p><a href="/c/1">第1章</a></p><p><a href="/c/2">第2章</a></p></div>' +
        '<ul class="dir"><li><a>甲</a></li><li><a>乙</a></li></ul>',
      url: 'https://example.com'
    }
    const ctx = { baseUrl: 'https://example.com' }
    expect(evaluateRule('id.chapterlist@p@a@href', doc, ctx).values).toEqual(['/c/1', '/c/2'])
    expect(evaluateRule('class.dir@li@tag.a@text', doc, ctx).values).toEqual(['甲', '乙'])
  })

  it('applies indexes to the chain step they belong to', () => {
    const doc = {
      kind: 'html' as const,
      html:
        '<ul class="x"><li><a>a1</a></li></ul>' +
        '<ul class="x"><li><a>b1</a><a>b2</a></li></ul>',
      url: 'https://example.com'
    }
    expect(
      evaluateRule('class.x.1@li@a.1@text', doc, { baseUrl: 'https://example.com' }).values
    ).toEqual(['b2'])
  })

  it('selects elements by their own text (text. steps)', () => {
    const doc = {
      kind: 'html' as const,
      html:
        '<div class="bookchapter">' +
        '<a href="/toc/1">查看全部章节 &gt;&gt;</a>' +
        '<a href="/book/1">书籍首页</a>' +
        '</div>' +
        '<div id="allchapter">' +
        '<dl><dd><a href="/c/1">第1章 开始</a></dd><dd><a href="/c/2">第2章 继续</a></dd></dl>' +
        '<a class="next" href="/toc/2">下一页</a>' +
        '</div>',
      url: 'https://example.com/book/1'
    }
    const ctx = { baseUrl: 'https://example.com' }
    expect(evaluateRule('text.查看全部章节 >>@href', doc, ctx).values).toEqual(['/toc/1'])
    expect(evaluateRule('text.下一页@href', doc, ctx).values).toEqual(['/toc/2'])
    expect(evaluateRule('id.allchapter@text.下一页@href', doc, ctx).values).toEqual(['/toc/2'])
    expect(
      selectRuleItems('text.第', doc.html).map((item) => item.replace(/<[^>]+>/g, ''))
    ).toEqual(['第1章 开始', '第2章 继续'])
  })

  it('matches text steps inside containers without picking the container itself', () => {
    const doc = {
      kind: 'html' as const,
      html:
        '<div class="result"><div class="author">作者：张三</div></div>' +
        '<div class="result"><div class="author">作者：李四</div></div>',
      url: 'https://example.com'
    }
    expect(
      evaluateRule('text.作者：@text', doc, { baseUrl: 'https://example.com' }).values
    ).toEqual(['作者：张三', '作者：李四'])
  })

  it('reads the content attribute used by og:novel metadata', () => {
    const doc = {
      kind: 'html' as const,
      html:
        '<html><head><meta property="og:novel:book_name" content="示例书名">' +
        '<meta property="og:novel:author" content="示例作者"></head><body></body></html>',
      url: 'https://example.com'
    }
    const ctx = { baseUrl: 'https://example.com' }
    expect(evaluateRule('meta[property="og:novel:book_name"]@content', doc, ctx).values)
      .toEqual(['示例书名'])
    expect(evaluateRule('meta[property="og:novel:author"]@content', doc, ctx).values)
      .toEqual(['示例作者'])
  })

  it('supports index syntax before and after the suffix', () => {
    const doc = {
      kind: 'html' as const,
      html: '<a href="/b/1">1</a><a href="/b/2">2</a><a href="/b/3">3</a>',
      url: 'https://example.com'
    }
    expect(evaluateRule('a@href.0', doc, { baseUrl: 'https://example.com' }).values).toEqual([
      '/b/1'
    ])
    expect(evaluateRule('a@href.-1', doc, { baseUrl: 'https://example.com' }).values).toEqual([
      '/b/3'
    ])
    expect(evaluateRule('a.1@href', doc, { baseUrl: 'https://example.com' }).values).toEqual([
      '/b/2'
    ])
  })
})
