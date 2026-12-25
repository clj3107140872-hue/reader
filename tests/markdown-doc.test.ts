import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { MARKDOWN_FILE, highlightMarkdown } from '../src/renderer/src/reader/markdownDoc'

/** The user's live work document; the disguise is a 1:1 copy of it. */
const WORK_DOC = 'D:\\Project Files\\TastekCloud\\CLAUDE.md'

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
  it('keeps the latest work-doc structure instead of an older copy', () => {
    // The previous copy (67 lines) predates the 2026-12-09 section and was
    // restored by accident; these markers make that revert fail loudly.
    expect(MARKDOWN_FILE.length).toBe(75)
    expect(MARKDOWN_FILE[0]).toBe('# 塔石云项目工作区（TastekCloud）')
    expect(MARKDOWN_FILE).toContain('## 前后端需求子任务拆分（项目补充，2026-11-30）')
    expect(MARKDOWN_FILE).toContain('## 云效工作项书写（项目补充，2026-12-09）')
    expect(MARKDOWN_FILE).toContain('## 分支管理（项目补充）')
    expect(MARKDOWN_FILE[MARKDOWN_FILE.length - 1]).toContain('收尾时再全量核对一次')
    expect(MARKDOWN_FILE.every((line) => !line.includes('\n') && !line.includes('\r'))).toBe(true)
  })

  it('matches the live work document 1:1 when it is available', () => {
    // LOCAL-ONLY guard: the work doc exists only on this machine. After it
    // changes, re-copy it into MARKDOWN_FILE; never commit the copy.
    if (!existsSync(WORK_DOC)) return
    const live = readFileSync(WORK_DOC, 'utf8').split(/\r?\n/)
    while (live.length > 0 && live[live.length - 1] === '') live.pop()
    expect(MARKDOWN_FILE).toEqual(live)
  })
})
