import { describe, expect, it } from 'vitest'
import { MARKDOWN_FILE, highlightMarkdown } from '../src/renderer/src/reader/markdownDoc'

describe('highlightMarkdown', () => {
  it('marks headings, list dashes, inline code and bold runs', () => {
    expect(highlightMarkdown('## 目录地图')).toEqual([{ text: '## 目录地图', kind: 'heading' }])

    const list = highlightMarkdown('- **提交信息**：写清 `目的`，不堆砌关键词')
    expect(list).toEqual([
      { text: '- ', kind: 'bullet' },
      { text: '**提交信息**', kind: 'strong' },
      { text: '：写清 ' },
      { text: '`目的`', kind: 'code' },
      { text: '，不堆砌关键词' }
    ])

    expect(highlightMarkdown('普通的一行说明')).toEqual([{ text: '普通的一行说明' }])
    expect(highlightMarkdown('')).toEqual([])
  })

  it('leaves an unmatched backtick as plain text', () => {
    expect(highlightMarkdown('只有半截 ` 反引号')).toEqual([{ text: '只有半截 ` 反引号' }])
  })
})

describe('MARKDOWN_FILE', () => {
  it('is long enough to fill a maximally tall editor and holds single lines', () => {
    // The tallest allowed window shows about 110 editor rows plus the band.
    expect(MARKDOWN_FILE.length).toBeGreaterThanOrEqual(120)
    expect(MARKDOWN_FILE.every((line) => !line.includes('\n') && !line.includes('\r'))).toBe(true)
    expect(MARKDOWN_FILE[0].startsWith('# ')).toBe(true)
  })
})
