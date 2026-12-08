import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import SourceImportDialog from '../src/renderer/src/components/SourceImportDialog'

describe('SourceImportDialog', () => {
  it('opens on smart import and keeps the other import methods', () => {
    const html = renderToStaticMarkup(
      <SourceImportDialog onClose={() => {}} onImported={() => {}} />
    )
    expect(html).toContain('智能导入')
    expect(html).toContain('粘贴 JSON')
    expect(html).toContain('选择文件')
    expect(html).toContain('从链接导入')
    expect(html).toContain('class="modal-button" disabled="">智能识别并导入</button>')
  })
})
