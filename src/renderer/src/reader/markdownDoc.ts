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
 * A 1:1 copy of the user's work CLAUDE.md
 * (`D:\Project Files\TastekCloud\CLAUDE.md`, 75 lines), so the disguise
 * window can sit directly on top of the real editor.
 *
 * LOCAL-ONLY: the text holds internal paths, an internal IP and a coworker's
 * ID. The reader repo is public — never commit or push this file's local
 * change, and never build a public release from it.
 */
export const MARKDOWN_FILE: string[] = [
  "# 塔石云项目工作区（TastekCloud）",
  "",
  "本目录是塔石云项目的统一工作区（2026-10-13 由原 `D:\\Project Files\\CompanyProject` + `D:\\开发需求相关` 整合而成；**旧路径已废弃**；逐文件映射见 `工作台\\迁移校验报告-20261013.txt`）。**Claude 会话请从本目录启动**（通用规则见用户全局 CLAUDE.md）。",
  "",
  "## 目录地图",
  "- `tastek-iot-{api,core,gateway,server}\\` — 后端 4 个 git 仓库（IDEA 工程；本地统一在空闲分支 `dev-clj` / `dev-clj-n`，推送一律走它）",
  "- `ai-knowledge\\`、`graphify-out\\` — 代码知识库与知识图谱（本项目已建图，问代码结构优先走 graphify）",
  "- `文档\\` — `01-需求与设计` / `02-产品资料` / `03-平台界面快照` / `04-交付与汇报`（**结论性文档都在这**）/ `05-其他`（含 2026-10-13 记忆存档）",
  "- `工作台\\` — `脚本\\`（按域：DTU-Modbus / MQTT / 云效 / 前端审计 / 平台运维 / 后端）、`日志\\`、`device_farm\\`（20 台测试设备模拟器，桌面「设备模拟器-启动.bat」一键启停）、`数据快照\\`、`凭据\\`",
  "",
  "## 项目约定",
  "- **本项目敏感路径**（通用要求见用户全局「安全与 Git 红线」）：`工作台\\凭据\\`、`device_farm\\cred*`、`frames\\*.hex`、`modbus_state.json` 等含凭据/密钥。",
  "- 云端（dev）：TDengine 直连 `192.168.0.241:6041`（账号密码见 `工作台\\凭据\\tdengine-dev.txt`）；云效项目 = 塔石云平台；平台契约与台账见 Claude 记忆（本目录启动时自动加载）。",
  "- **环境现状（2026计划， -11-26 用户口径）**：目前真实在运行的只有 dev；测试/生产等环境后续启用时以 dev 为参考初始化，环境数据（系统字典等）不预先补、不以「其他环境未配」为由阻塞工作项关闭。",
  "- **测试环境与部署入口**：dev 平台 / Rancher-K8s / 凭据 / 发布 / 验证统一见 `文档\\04-交付与汇报\\测试环境与部署入口.md`；需要运行验证时按文档执行，不得以「工作区没有地址/入口」跳过。",
  "",
  "## 接口文档（项目补充）",
  "通用要求见用户全局「接口文档规范」和顶层「接口文档 PR 门禁」。本项目：",
  "- 审计脚本：`python -I 工作台\\脚本\\后端\\api_doc_audit.py <仓库>`（ERROR 未清零不得建 PR）。",
  "- 2026-10-30 NEOL-321 教训：需求单里写了字段说明、接口文档为空，前端按文档开发时缺信息；接口说明必须随代码进同一 PR。",
  "- 审计结果进 PR 只写结论句（「接口文档审计通过（ERROR 0）」）；脚本路径、命令输出留在工作台记录，不搬进 PR 描述（SPEC-004 S-009.2）。",
  "",
  "## 字典类配置（项目补充，2026-11-26）",
  "代码引用字典类型（`@Schema` 描述里的「字典类型：xxx」、`DictTypeConstants` 常量、前端 `dictType`）时，字典类型/数据必须在目标环境存在、启用，且数据项与后端枚举一致。字典属**环境初始化数据、不在代码库**，漏配不会被编译/单测/接口文档审计拦住（NEOL-553：`iot_modbus_byte_order` 被文档引用但从未配置，前端取不到选项）。",
  "- **提 PR 前跑**：`python -I 工作台\\脚本\\后端\\dict_type_audit.py`，ERROR 未清零不得建 PR；W1（框架枚举源码不在工作区）可接受。PR 描述只写结论句（「字典审计通过（ERROR 0）」）与本次新增的字典类型清单，不写脚本路径（SPEC-004 S-009.2）。",
  "- **新增/调整字典**：通过系统字典管理接口配置（不直连数据库），配置后回读验证，并在对应工作项评论留证据（类型 id、数据条数、值/label 清单）。",
  "- **前端字典引用**：ui-web 的 `dictType` 引用纳入同一次审计（`--frontend <ui-web/src>`）；页面选项应走字典，不要在常量里硬编码枚举值。",
  "- 历史倒查与统一补漏见工作项 NEOL-554。",
  "",
  "## PR 最终评审（项目补充）",
  "通用流程见顶层「PR 最终评审」。本项目：",
  "- 清单：`工作台\\脚本\\后端\\PR最终评审清单.md`，逐项核对并留证据（命令输出或 文件:行号）；证据留在工作台记录，PR 描述按 SPEC-004 改写成结论句。",
  "- 背景：NEOL-416/417 首轮评审 7 条意见全部成立，且全部可在提交前发现（分页 total 丢失、查询漏 deviceType、分页拉全量产品、共享 VO 加字段、接口描述未同步、重复逻辑）；根因是自查只有编译/单测/文档审计等机械检查，没有评审者视角的语义检查。",
  "",
  "## PR 标题与描述（项目补充，2026-11-21）",
  "公司《云效 Codeup PR 提交规范》SPEC-004 V1.4 是 PR 标题/描述的准绳，原文：`文档\\05-其他\\云效Codeup PR提交规范-SPEC-004-V1.4.pdf`。",
  "- **标题**（S-002）：写交付概括，**不套** `type(scope): subject`；一个工作项多个 PR 时标题末尾加 `（NEOL-xxx）` 并体现分工，**同组每个 PR 都要带**；单个 PR 不加编号；回滚写「回滚 <对象>」。",
  "- **模板**（S-004）：需求类五段 / 缺陷类七段 —— `工作台\\脚本\\后端\\PR模板-需求类.md`、`PR模板-缺陷类.md`；混合 PR 优先拆，确不可拆用需求类模板 + 单列「根因」「修复思路」。",
  "- **不复述工作项**（S-003）：需求背景、验收标准、复现步骤只写一句话简述，口径有变更时写差异。",
  "- **平台能力复用（S-008）**：在「实现思路 / 修复思路」与「改动内容 / 修复内容」写明用了 framework / system / infra / gateway 哪些能力；未复用的写可接受理由（能力缺失 / 语义冲突 / 性能不可接受）；跨服务复用走 Feign 契约，不复制实现。清单：`工作台\\脚本\\后端\\底座仓能力清单.md`，**PR 里只写本次结论，不复制清单**。",
  "- **评审与证据**：独立评审照做（内部门禁），但 PR 里不写轮次/计数/工具（S-009.1），不引用仓外路径（S-009.2）。",
  "- **自检**：建 PR 前跑 `python -I 工作台\\脚本\\后端\\pr_spec_check.py --title \"<标题>\" --desc <描述文件> --type <requirement|defect|mixed>`，ERROR 未清零不得建 PR。",
  "",
  "## PR 跟进循环（项目补充，2026-11-20）",
  "提 PR 后按 `工作台\\脚本\\云效\\PR跟进循环说明.md` 启动 `/loop` 跟进：",
  "- **只跟进本会话自己创建的 PR**（定点轮询「仓库 + PR 编号」），禁止扫他人/他单 PR。",
  "- 轮询：`python -I 工作台\\脚本\\云效\\check_pr_status.py <repo> <localId>`（只读；退出码 0=无变化 / 10=有新评论 / 20=已合并 / 30=已关闭 / 3=出错）。",
  "- 节奏（统一口径）：默认 **30 分钟**一跳；刚推修复提交后 1 小时内可临时 15–20 分钟；夜间/休息日拉长到 60 分钟或停 loop；不低于 5 分钟。",
  "- 已合并 → 自动跑收尾链（验证、工作项回填、分支回收、记忆）；有新评审意见 → 分类处理（明确代码问题自动修复+推送，提问只回复，含糊必停汇报），最多 3 轮。",
  "- 红线：不自动 approve/合并；不 force push；部署人工；**合入后的任务分支收尾时，本地改回空闲名、远端 `dev-clj-neol-<编号>` 直接删除（2026-11-20 用户定规，不必逐次确认）；删除未合入的分支才需确认**；loop 随会话关闭停止，重开需重新启动。",
  "",
  "## 前后端需求子任务拆分（项目补充，2026-11-30）",
  "**需要前端 + 后端配合完成的需求（页面/交互改造、接口联调），一律拆前端、后端子任务，两侧都完成后再点需求完成。**（2026-11-30 会议口径：需求即使只分配到后端，也要建前端子任务。）",
  "- 子任务类型「任务」，挂父需求（parentId），与父需求同迭代（当前迭代）；命名沿用 `<需求编号>.1 前端: WEBPLAT-...`、`<需求编号>.2 后端: ...`。",
  "- 前端子任务责任人王国权（`68f7677bccafad1056d08492`）；后端子任务责任人本人。",
  "- 需求状态：仅一侧完成时保持「开发中」；前后端子任务都完成后才置「已完成」。自动化按 PR 合并置完成的，收尾时按此口径复核。",
  "- 纯一侧需求（无页面消费方的纯后端、无后端改动的纯前端）不拆。",
  "- 后续大需求默认执行，不逐次确认。首批示范：NEOL-506~512 已补前端子任务 NEOL-575~581。",
  "",
  "## 云效工作项书写（项目补充，2026-12-09）",
  "**需求描述必须清晰明了，产品也能一眼看懂。** 后续在云效写工作项时按以下标准：",
  "- **需求**：描述从业务视角讲清背景、问题/目标、范围与验收标准，产品能直接理解，少堆技术细节。",
  "- **需求衍生的任务**：先建需求再建子任务；需求本身同样按上述标准写清楚，子任务挂在该需求下。",
  "- **无法建需求、只能建子任务或缺陷时**：描述先把问题讲清楚（现象、影响、谁受影响、如何判断），再在下方写「解决方式」（怎么修复/怎么验证）。",
  "- 结构建议：缺陷「## 问题 → ## 影响 → ## 期望结果 → ## 解决方式」；验证任务「## 问题 → ## 验证方法 → ## 完成标准」。",
  "- 示范：NEOL-618、NEOL-655、NEOL-656 已于 2026-12-09 按此标准重写。",
  "",
  "## 分支管理（项目补充）",
  "通用流程见顶层「分支管理」。本项目：",
  "- **空闲分支保留上限 5 个（2026-11-19 用户定规）**：`dev-clj`、`dev-clj-2`、`dev-clj-3`、`dev-clj-4`、`dev-clj-5`；不新增 `dev-clj-6` 及以上**空闲名**。上限只约束空闲/保留分支，**工作状态（需求在途）下分支总数超过 5 个是允许的**。",
  "- **开需求优先复用**：先 `git fetch` 核对，池内有与 `origin/main` 一致（或仅落后、可快进）的空闲分支 → 改名 `dev-clj-neol-<云效编号>` 后使用；空闲分支都被占用时，可直接按需求编号新建（工作状态可超 5），但不得用超限编号当空闲名。",
  "- 需求分支：`dev-clj-neol-<云效编号>`（例 `dev-clj-neol-389`）；一个需求多个任务时按任务分别建分支。",
  "- 合入后改回空闲名：优先原号；原号被占则取 1~5 内最小的空号（例 `dev-clj`、`dev-clj-2` 都在用 → `dev-clj-3`）；1~5 都已是空闲分支时不再新增空闲名，该已合入分支按清理处理。**远端任务分支收尾时直接删除，不必再问（2026-11-20 用户定规：合入即删）**；删除未合入分支仍需确认。",
  "- 归档分支：`archive-<说明>-<日期>`（例 `archive-neol-321-cron-20261030`），不占 `dev-clj` 系列名，不合并回 main。",
  "- **每次代码提交后检查空闲分支（2026-11-06 首定，2026-11-19 扩为每次提交后）**：每次提交/推送后（不只收尾）先 `git fetch`，检查 `dev-clj`、`dev-clj-2`~`dev-clj-5`、本地 `main`（`archive-` / `backup-` 前缀跳过）与 `origin/main`；仅落后（`git cherry` 无 `+`）→ 本地快进并推送同名远端分支同步（快进推送属既定流程，不必逐次确认）；有独有提交 → 停下提醒用户，不得自行处理；收尾时再全量核对一次。"
]
