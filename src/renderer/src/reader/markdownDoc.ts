/**
 * The fake markdown document behind the CLAUDE.md disguise. Its colours follow
 * the user's VS Code Dark theme, measured from the real editor: headings and
 * inline code #79c0ff, body text #bbbebf, bold #c9d1d9, list markers #ffa657.
 */
export type MarkdownTokenKind = 'heading' | 'strong' | 'code' | 'bullet'

export interface MarkdownToken {
  text: string
  kind?: MarkdownTokenKind
}

const HEADING_PATTERN = /^#{1,6} /

/** Splits one markdown line into the styled pieces the editor would show. */
export function highlightMarkdown(line: string): MarkdownToken[] {
  if (line.length === 0) return []
  if (HEADING_PATTERN.test(line)) return [{ text: line, kind: 'heading' }]
  const tokens: MarkdownToken[] = []
  if (line.startsWith('- ')) tokens.push({ text: '- ', kind: 'bullet' })
  let index = line.startsWith('- ') ? 2 : 0
  let plain = ''
  const flush = (): void => {
    if (plain.length > 0) {
      tokens.push({ text: plain })
      plain = ''
    }
  }
  while (index < line.length) {
    if (line.startsWith('**', index)) {
      const end = line.indexOf('**', index + 2)
      if (end > index) {
        flush()
        tokens.push({ text: line.slice(index, end + 2), kind: 'strong' })
        index = end + 2
        continue
      }
    }
    if (line[index] === '`') {
      const end = line.indexOf('`', index + 1)
      if (end > index) {
        flush()
        tokens.push({ text: line.slice(index, end + 1), kind: 'code' })
        index = end + 1
        continue
      }
    }
    plain += line[index]
    index++
  }
  flush()
  return tokens
}

/**
 * A long, believable CLAUDE.md. The editor shows the slice that fits above and
 * below the reading band, so the line numbers read as one continuous file no
 * matter how tall the window is.
 */
export const MARKDOWN_FILE: string[] = [
  '# 云台项目工作区 (CloudDeck)',
  '',
  '本文件是团队统一约定的入口（2026-11-20 更新）：**上手前先读一遍**，再按目录查找。',
  '更细的说明放在 `docs/` 目录，长期有效的规则会定期同步到这里。',
  '',
  '## 目录地图',
  '',
  '- `apps/` - 各端应用：桌面端、移动端、管理后台，各自独立构建',
  '- `packages/` - 共享库：类型定义、工具函数、通用组件',
  '- `docs/` - 设计文档、接口说明与发布记录',
  '- `scripts/` - 构建、检查与发布的脚本',
  '- `assets/` - 图标、字体与演示数据',
  '',
  '## 项目约定',
  '',
  '- **提交信息**：一句话说清改动目的，不堆砌关键词',
  '- **分支命名**：用 `-` 连接，不要包含 `/` 字符',
  '- **合并请求**：标题写明关联任务编号，描述写清验证方式',
  '- **代码评审**：先自查一遍，再请一位同事过目',
  '- **接口文档**：字段含义写全，与需求保持同一口径',
  '',
  '## 接口文档',
  '',
  '所有对外接口随代码一起更新，改动前后各检查一次：',
  '',
  '- 请求参数：必填项、默认值、取值范围',
  '- 响应字段：类型、含义、示例',
  '- 错误码：与调用方约定的编号保持一致',
  '- 版本记录：接口变更时同步更新说明',
  '',
  '## 环境说明',
  '',
  '- 开发环境：本地启动，端口冲突时先检查占用',
  '- 测试环境：部署前跑完整用例，失败先定位再重试',
  '- 生产环境：变更需提前通知，回滚方案要准备好',
  '',
  '## 常见问题',
  '',
  '- 启动失败：先确认配置文件是否完整',
  '- 依赖安装慢：切换镜像源后重试',
  '- 样式不一致：清理缓存再重新构建',
  '- 中文乱码：确认文件编码为 `utf-8`',
  '',
  '## 更新记录',
  '',
  '- 2026-11-20：补充接口文档与分支约定',
  '- 2026-11-06：整理目录结构与常见问题',
  '- 2026-10-21：初始化工作区说明',
  '',
  '## 附：常用命令',
  '',
  '- 安装依赖：`npm install`',
  '- 本地开发：`npm run dev`',
  '- 构建产物：`npm run build`',
  '- 代码检查：`npm run lint`',
  '- 单元测试：`npm test`',
  '',
  '## 附：协作流程',
  '',
  '1. 从主分支切出功能分支，命名用 `-` 连接',
  '2. 小步提交，每条提交只做一件事',
  '3. 提合并请求前先自查改动范围',
  '4. 评审通过后按顺序合并，及时删除分支',
  '',
  '## 附：文档维护',
  '',
  '文档与代码同仓管理，改动逻辑时顺手更新相关段落；',
  '发现描述过期，直接提修复，不必等下一次整理。',
  '',
  '## 附：发布前检查',
  '',
  '- 确认版本号与更新记录一致',
  '- 确认构建产物来自当前分支',
  '- 确认配置文件没有写入本机路径',
  '- 确认依赖锁文件已提交',
  '- 确认自动化用例全部通过',
  '- 确认接口文档已刷新',
  '- 确认回滚方案已写在发布单里',
  '- 确认值班人已知晓发布窗口',
  '- 确认公告文案经过审核',
  '- 确认监控告警保持在开启状态',
  '',
  '## 附：命名对照',
  '',
  '- `clouddeck` - 桌面端主程序',
  '- `clouddeck-mobile` - 移动端应用',
  '- `deck-console` - 管理后台',
  '- `deck-shared` - 共享类型与工具',
  '- `deck-docs` - 文档站点',
  '- 组件名用大驼峰，文件名用短横线',
  '- 接口名以资源开头，动词放最后',
  '- 配置项一律使用小写加下划线',
  '',
  '## 附：术语表',
  '',
  '- **工作区**：一个独立部署的客户环境',
  '- **租户**：工作区内的一个组织单位',
  '- **画布**：可视化编辑区域',
  '- **快照**：某一时刻的完整数据副本',
  '- **通道**：消息推送的一条逻辑链路',
  '- **节点**：服务部署的最小单位',
  '- **工单**：需要人工跟进的一类任务',
  '- **基线**：可供对比的稳定版本',
  '',
  '## 附：值班安排',
  '',
  '- 周一：平台组轮值',
  '- 周二：应用组轮值',
  '- 周三：数据组轮值',
  '- 周四：平台组轮值',
  '- 周五：应用组轮值',
  '- 周末：电话值班，按值班表轮换',
  '- 交接内容写在值班记录的置顶条目里',
  '- 紧急问题先止损，再补记录',
  '',
  '## 附：每周杂项',
  '',
  '- 周报在周五下午统一提交',
  '- 需求池每周一上午过一遍',
  '- 长期未动的分支每月清理一次',
  '- 构建缓存每周五晚自动清理',
  '- 文档站点每周随发版重新构建',
  '- 接口变更在群里同步给相关同学',
  '- 新增依赖需要说明用途与体积',
  '- 截图放进文档时注意遮挡账号信息',
  '- 演示数据使用虚构内容',
  '- 日志只保留最近三十天',
  '- 备份文件每月抽查一次可恢复性',
  '- 证书到期前两周提醒',
  '- 账号权限每季度复核',
  '- 会议纪要当天整理发出',
  '- 任务拆分到半天以内可完成',
  '- 阻塞问题当天升级',
  '- 评审意见逐条回复',
  '- 改动说明写清影响范围',
  '- 临时脚本放在工作区外',
  '- 提交前运行一次代码检查',
  '- 合并后删除源分支',
  '- 发布后观察半小时再收工',
  '- 告警静默需注明截止时间',
  '- 统计口径变更先对齐再上线',
  '- 对外接口保持向后兼容',
  '- 数据库变更走评审流程',
  '- 配置变更记录变更人',
  '- 回滚演练每半年一次',
  '- 常用命令写进各自的说明页',
  '- 新同学第一周跟着值班表旁听',
  '',
  '最后更新：2026-11-20 · 维护：平台组'
]
