# 项目工作约束

- 正式产品名：茂智云仓 · 腈纶仓储管理系统；简称：茂智腈纶仓；英文：Maozhi Acrylic Fiber WMS。业务品类为腈纶，中文不得误写为亚克力。
- 本项目四端全新实现。`docs/references` 与旧项目绝对路径均只读；不得复制旧业务源码。
- 基础多用户（041 起）：保留身份验证、操作日志、数据校验、备份恢复；只区分**管理员 admin / 仓管员 operator** 两种角色，管理员可建/停用/重置仓管员账号；仍**不建立多租户、组织权限、复杂 RBAC 或权限点配置、多级审批**（见 `docs/MULTI_USER_SPEC.md` 与 `DECISION_LOG`「基础多用户 041」）。**多货主不是多租户**：货主是单用户内的货物/货权维度，不是登录或数据隔离主体。
- 货主 = 来货方，客户 = 收货方。原「供应商」档案改称货主；界面、纸单、导出、错误提示一律只显示「货主」，零「供应商」；货主编码 `S` + 4 位是内部标识，界面不展示（`docs/MULTI_OWNER_SPEC.md` §2、§18 C3/C30；取代原供应商命名与「编码辅助展示」对货主的适用）。
- 入库按明细行二选一计量：**按包/吨**（录包数 + 本行总吨数）或**按件重**（逐件录人工单件重量，件数自动统计，精度 100 克）；两种模式都**不扫码**、都**不用统一件重推算总重量**（取代「入库只录包数和总吨数」旧表述，§18 C1/C23）。
- 批次/等级纳入首版：批次身份 = 货主 + 商品 + 批号，等级是批次属性；序列号、件级追溯、标签打印仍不做（§18 C4）。
- 端侧作业：PDA 与微信小程序功能对等，都用于查库存、看入库/出库单、对出库单扫码或选件重桶，并回传 Web。PDA 是 M71 小屏、实体扫码、可离线，必须无网作业并在联网后自动上传；小程序是手机、相机扫码、在线实时、大屏适合件重桶。**没有“纸单扫码”流程**；两端都只形成预填/作业结果，不确认库存、不扣库存，Web 是唯一确认点（`docs/DEVICE_ENDPOINT_SPEC.md`）。
- 端侧扫码/件重桶只写作业结果；结束扫码或提交选择不是出库。出库数量以 Web 经办人直接采用本趟有效装车明细、调整或手填后确认的实发为准，扫码/选桶不参与库存计算；库存只能通过 Web 明确确认链路，在同一事务中写扣减、流水与审计。
- 每条扫码记录 UUID 与正文不可变；重试保留原 UUID/正文；不静默丢弃离线或冲突记录。
- 当前仅本地合成数据。不要配置生产连接、执行生产写入、删除历史数据或修改 warehouse 系统。
- 不明确的业务规则写入 `docs/IMPLEMENTATION_PLAN.md`；真实业务冲突或库存正确性风险才阻断相关工作。
- 常规技术决策直接实现、测试；不为常规实现反复请求批准。
- 文档必须区分代码完成、构建通过、模拟器验证与实体设备/生产验收。
- `docs/references/handoff/figma/` 为废弃设计，禁止引用、禁止作为视觉或布局依据；UI 以旧系统信息架构 + Ant Design Pro 设计语言为准。

## 决策台账

- 任何新决定必须同时更新 `docs/DECISION_LOG.md` 与对应规格，只改对话或代码不算数。
- 推翻旧决定时，旧行改为「已废弃」并注明被谁取代，不删除历史行。
- 开工前先查台账：本批涉及的规则是否仍是「生效」。

## 界面与文案约束

- 界面只显示业务中文：状态、类型、结果、渠道、原因一律按 `docs/UX_STANDARDS.md` 的映射表显示，禁止直接展示库值（open/frozen/success/UUID/内部 ID）。唯一例外：已登录的审计详情「原始数据」折叠区可展示脱敏原始值与追踪号；列表及其他详情区不得展示。
- 不硬编码：颜色只用 theme token；阈值、分页、超时、导出上限只用常量；文案集中在文案表，不散落页面。
- 页面标题左侧统一 16px 线性图标（`@ant-design/icons`），不使用 emoji、不放大、不加底色。
- 每页最多 1 个主操作；危险操作不与主操作并排且需二次确认；勾选/批量切换不得造成表格位移。
- 组件不够用时按「官方 → 成熟 UI 库 → 自定义」评估：优先用官方 antd 6.7 + ProComponents；官方不足时评估成熟 UI 库/无样式库（Radix、Ark UI、React Aria、TanStack Table、dnd-kit 等，须经用户批准并登记台账）；最后才自封装到 `apps/web/src/components/ui/`。官方已有 layout/header/菜单/表格等能力时，不得自写替代。整套设计系统（MUI、Mantine、shadcn）默认不混用。新库必须先出选型对比、经用户批准并登记台账，统一封装后页面才可用，页面不得直接依赖第三方组件库；图表复用现有 ECharts 封装，不画没有数据依据的趋势。
- 查 antd 本体能力优先用本地 `@ant-design/cli`（`antd info/demo/token --version 6.7.0`）；仓库未安装时用 `npx --yes @ant-design/cli@<版本>`（版本与 antd 主版本匹配），改完运行 `antd lint`（同样可用 npx 等价调用）；离线时以本地 `node_modules/antd` 类型与官方文档为准。
- ProComponents 优先读本地 `node_modules/@ant-design/pro-components/guidelines/`（当前 3.1.15-9）；本地不够再查官方 `https://pro-components.antdigital.dev/llms-full.txt`，以本地类型为准。
- 页面规范以 `docs/` 下的 `*_SPEC.md` 与 `docs/UX_STANDARDS.md` 为准；实现超出规格范围时先更新规格再写代码。
- `docs/DOMAIN_RULES.md` 为业务规则总纲，优先级高于各批次实现方案。

## 会话边界与交接

- 主会话常驻当队长：只读核对、定计划、派发、汇总，不写产品代码；产品代码由本批团队成员在其派发合同范围内执行。
- 一批一队：每批开工时新建团队，批后归档；成员每批都是新的执行上下文，不复用上一批成员。
- 每批开工前**第一步只读，不改代码**，必须完成以下核对并写出结论（队长执行；成员以队长派发的合同与交接材料为准）：
  1. `git log --oneline -5` 与当前分支，确认起点 commit；
  2. `ls apps/api/migrations` 确认下一个迁移编号；
  3. 读 `docs/IMPLEMENTATION_PLAN.md` 批次表，确认本批编号、前置、不做项；
  4. 读 `docs/DECISION_LOG.md`，列出与本批相关的「生效」决定；
  5. 读本批规格与最近一次验收记录。
- 核对后先由队长输出一份「本批理解」，包含：范围、涉及文件、必须守住的不变量、明确不做的事、预计提交数；**等用户确认后再动代码**，确认结果写入派发合同。
- 队长每 3 批做一次交接刷新：重读四样交接材料、核对批次表与台账中的「生效」决定、重述当前规则；刷新不等于换会话，也不替代每批的只读核对。
- 合并与推送仍须用户确认：队长只汇总证据与验收数字，不自行 merge 或 push。
- 不得凭会话记忆或成员记忆重建规则；规格以文档为准，文档没写的先问，不猜。
- 红线（任何会话都不得违反）：
  - 不迁移历史单据、不承接未完成单据（老 ERP 单据一律不迁移；多货主的「历史单据补默认货主」只指本系统存量数据回填）；
  - 扫码不参与库存，库存只认 Web 经办人直接采用本趟有效装车明细、调整或手填后确认的逐行/逐桶实发；PDA/小程序的扫码或选件重桶只是预填/作业结果，不得成为扣减依据；
  - 端侧不确认库存、不扣库存；PDA 与小程序功能对等，都只提交作业结果给 Web；没有“扫码纸单”流程；具体口径见 `docs/DEVICE_ENDPOINT_SPEC.md`；
  - 单据/库存/流水不得有无货主行；新单不预选默认货主，必须显式选择；界面零「供应商」，不展示货主编码；
  - 批次/等级纳入首版，序列号/件级追溯与标签打印仍不做；
  - `frozen` 仅兼容历史，不得新增写入；
  - 默认不引入新 UI 库/字体，颜色与间距只用 token；确需新组件/新库时，按「官方 antd/ProComponents → 成熟 UI 库/无样式库（经用户批准并登记）→ 最后自定义」评估，经用户批准并登记 `docs/DECISION_LOG.md` 后引入，一次只引一个、全站复用，页面不得直接依赖第三方组件库；官方已有 layout/header/菜单等能力时不得自写替代；
  - 不扩大本批范围；发现必须扩大时停下报告。
- 产品入口：`docs/PRODUCT_MASTER.md` 先回答“做什么、现在做到哪、下一步做什么”，再按索引到专项规格；它是产品导航，不替代上述四样，也不承载字段级实现。没有规格或与现有规格冲突时，先补/改规格再写代码。
- 交接材料只有四样：`AGENTS.md`、批次表、决策台账、本批规格；不依赖对话记忆。成员开工前只读这四样加派发合同；队长跨批时同样只认材料，不认记忆。

## Agent 思考档位（reasoning effort）规范

- 本规范适用于所有 AgentTeams 成员与子 Agent。建队、加成员必须显式传入 `reasoning_effort`，**禁止空白继承队长档位**；队长在计划/合同中逐成员列出档位，用户确认后才派发。
- 常设默认档位：
  - 规格/requirements 门禁、后端实现、Web 实现、独立验证、独立评审：`high`；
  - registrar/L3 收口、纯文档与机械整理：`low`（最多 `medium`）；
  - 队长：`high`；只有架构设计、事故复盘等明确高风险争议才临时 `max`。
- `max` 不是常设档位：只允许单个任务、经用户事先明确批准，并在任务合同与批次台账写明理由；每批最多一个；**不得给整个角色或全队设置 max**。
- 不以“质量”为由默认升 max。独立评审的价值来自独立性、检查清单、定向测试与证据，不靠堆档位。
- 发现档位继承/未声明、额度异常或成本明显放大，立即停下报告并修正计划，不得带病派发。
- 修订记录：2026-12-07 因 P5-3 全队继承 max 放大成本，登记本规范；历史批次不追溯，后续批次必须执行。

## 验证与证据

- 验证手段必须与改动类型匹配，不为“留证据”扩大改动面。
- **纯文案 / 纯样式批次**：验证 = 旧词命中数为 0 + 单测 + 构建；**不要求截图**，不新建、不重写测试框架，不改冒烟测试的数据来源。
- **版式 / 间距 / 颜色 / 布局 / 组件视觉变化**：给 1440 截图；UI 改版批次给 1440 + 1280。
- **设备相关改动**：只在明确要求时做实体设备冒烟；模拟器验证需注明不等于现场验收。
- 截图只存 `.local/evidence/`，不进 Git。
- 任何“为了截图而改测试基础设施”的方案（隔离包名、MediaStore 写入、shell 截图管道等）必须先说明成本并获批，不得默认实施。
- 不得为了产出截图而向开发样本库写入数据；确需写入时先说明并获批准。
- **完整 E2E 必须带证据**：主套件失败保留 trace/error-context/screenshot/JSON 报告，E2E API `LOG_LEVEL=info` 并落 `.local/e2e-artifacts/`（不进 Git）；没有证据的失败按「不可归因」处理。
- **flaky 台账**：首跑失败与重试通过必须登记 `docs/E2E_FLAKE_LEDGER.md`（首跑/重试/隔离/repeat5/证据）；仅重试通过不算通过，禁止用 retries 刷绿；关闭标准见下文「L3 失败诊断与重跑纪律」与台账 §1.1。
- **登录预算**：E2E 非鉴权用例使用服务级会话，单轮 HTTP `/api/v1/auth/login` ≤6；identity 与 workbench AuthGate 保留登录链路覆盖。

### 测试预检分层 L0/L1/L2/L3（2026-11-30 生效）

调整的只是**什么时候跑、跑哪一部分**，不删测试、不降覆盖；详见 `docs/DECISION_LOG.md`「测试预检 L0/L1/L2/L3（生效）」。本表取代「测试分层与验证节奏（2026-11-28）」的时机表，旧表保留为历史。

| 层级 | 时机 | 跑什么 |
|---|---|---|
| L0 静态预检 | 每次改动后、提交前 | `npm run check:preflight`：typecheck + 文案静态扫描 + 设计 token + hover tooltip；不启动浏览器 |
| L1 影响 E2E | 每次改动后、提交前 | `npm run test:e2e:impact -- --base=<ref>`：按 `tests/e2e/impact-map.json` 只跑受影响 spec；日常 `--base=HEAD`，批次收口 `--base=origin/master` |
| L2 批次收口 | 每批收口 | `npm run build` + 定向 API/单测 + L1 受影响 E2E；**不跑完整 `npm run test`、不跑完整 E2E** |
| L3 合并队列 | 合并 master 前（用户批准合并前的最后一道门） | 完整 `npm run test` 与完整 `npm run test:e2e`（主套件 + 目录套件**分别执行、分别记录、分别判定**）**各一次**；硬门禁；同一 SHA 同一条件只允许一次常规 L3、每批最多 2 次 L3（第 3 次须队长/用户批准并登记台账）；见「L3 失败诊断与重跑纪律」与「团队测试预算与防重跑」 |
| 纯文档/文案批 | — | L0 + 构建；**不跑 E2E**，沿用上一轮完整证据并注明 HEAD |
| 迁移相关 | L2 | 加 up/down 演练、owner 空值/指纹检查、聚合差核对 |
| 夜间/发布前 | — | 完整单测 + 完整 E2E |

**四层定义（2026-12-01 补充；只调「什么时候跑、跑哪一部分」，不删测试、不降覆盖）**：

- **L0 静态预检**：不启浏览器、不连数据库，代价秒级；只拦类型、文案、token 与悬停提示这类静态回归。通过 L0 不代表功能正确。
- **L1 影响 E2E**：按变更路径（`git diff` 含删除 + 未跟踪文件）选受影响 spec，只验证「本批可能影响的面」；无映射 fail closed。通过 L1 不代表未受影响的面没坏。
- **L2 批次收口**：批次交付前的可重复门槛 = 构建 + 定向单测 + L1 受影响 E2E；**不跑完整 test/完整 E2E**。通过 L2 只说明本批范围，不构成合并证据。
- **L3 合并队列**：合并前的**测试硬门禁** = 完整 `npm run test` + 完整 `npm run test:e2e`（主套件与目录套件分别执行）。**一次常规 L3 = 一个 SHA、一个条件（同命令/参数/worker/库口径）的一次运行**；通过后不得同 SHA 原样重跑；通过也不等于 flaky 已关闭或可合并（见下文「L3 失败诊断与重跑纪律」）。

- **impact-map 无映射 fail closed**：`npm run test:e2e:impact` 遇到未映射路径会列出路径并 exit 1，不得改为跳过或退回 smoke；新增/改名 spec 或新增目录必须同步 `tests/e2e/impact-map.json`（单测校验全部 spec 均被映射）。
- **L0 文案扫描**：只扫 `apps/web/src` 的 TS/TSX 字符串、模板片段与 JSX 文本（注释/标识符不参与），命中 `UX_STANDARDS` §11.6 禁用词即失败并给 `file:line`；`scripts/copy/allowlist.json` 只放已批准业务词（字段配置/自定义字段/待接入积木报表）与登记存量（legacy），新增豁免必须写明原因；文案清理批用 `npm run check:copy -- --strict` 把存量计入失败。
- **L0 token 基线**：`scripts/design-tokens/allowlist.json` 的 `B0` 条目是 2026-11-30 登记的基线遗留（AF-WLS-5，非本批引入，待 UI token 批清理）；`B0` 只用于已核对的基线，不得用它给新增裸值开口子。
- **L3 后只允许 docs 变化**：L3 通过后若改产品/测试代码，必须落新 SHA 并**再做一次新 L3**；旧「按 impact-map 重跑受影响 E2E 后决定是否重新全量」不再作为 L3 仍通过的依据（团队批次执行边界见 `docs/TEAM_TEST_GOVERNANCE.md` §5/TB-5）。
- 全量失败先冻结证据并按「L3 失败诊断与重跑纪律」缩小复现，失败项与本批无关时记录抖动；**不得用再次全量碰绿**。文档-only 批不得声称跑过 E2E。

### L3 失败诊断与重跑纪律（2026-12-01 生效）

P3-0a/b 收口的教训：同一批代码在 R9 连续两次完整 E2E 均 390 passed + 1 failed（第二次失败的 FL-11 既未修复也未隔离），第三次 R10 仅文档收尾后全量未复现即变绿；而 L3 变绿时 FL-11 仍开放、目录套件在失败的轮次里根本没跑。为防止「用重跑次数换绿灯」、把 L3 通过误读为 flake 已解决或可合并，固化以下纪律（详见 `docs/DECISION_LOG.md`「测试治理与 L3 失败诊断（生效）」）：

- **同 SHA 同条件只允许一次常规 L3**：完整 test + 完整 E2E 在同一代码 SHA、同一命令与参数（`retries=0`、同 worker、同端口/临时库口径）下只跑一次常规 L3；失败后不得原样重跑，修复须落新 SHA 后重做 L3（见「修复后新 SHA 再做 L3」）。L3 通过后只允许 docs 变化；产品/测试代码再改，按上文「L3 后只允许 docs 变化」处理。
- **失败冻结证据**：失败立即冻结（不覆盖）：trace / error-context / 截图 / JSON 报告 / API 日志，复制到 `.local/evidence/<轮次>/`（不进 Git）；同时登记 `docs/E2E_FLAKE_LEDGER.md`：轮次、日期、SHA、分支、工作区是否干净、命令、首跑数字、失败用例与断言、证据路径、**主套件与目录套件各自是否运行**。
- **保留上下文缩小复现**：从全量缩到单 spec → 单用例 → `--repeat-each=N`，并保留原始上下文（同机、同数据集、同 worker/限流）才叫隔离；必须给出复现次数/通过数（如 `6/10`），不得用再一次全量代替缩小复现。
- **根因分类**：必须归入 产品 / 测试 / 环境 / 共享状态 之一并写判定理由与证据；归不进去写「不可归因」，**不可归因的失败不得合并**。
- **修复后新 SHA 再做 L3**：产品修复或测试修复都必须落成新提交（新 SHA），并在新 SHA 上重做 L3；不得在同一 SHA 上用重跑代替修复，也不得事后把失败轮改记为通过。
- **禁止同 SHA 反复全量碰绿**：不允许同一 SHA 连续多次跑完整套件直到出现绿灯；确需再跑必须有新提交或用户明确批准，并在台账写明「为何再跑」。
- **主/目录独立记录**：主套件与目录套件分别运行、分别记录、分别判定（`npm run test:e2e` 不因主套件失败跳过目录套件）；任一套件失败即 L3 未通过，不得相互抵销，也不得只报合计或只报主套件。
- **FL 关闭标准**：`首跑 / 重试 / 隔离 / repeat5 / 证据` 五列齐备，且产品修复或测试修复后 repeat5 通过（如 `20/20`；环境项须证实消除并有同机/基线对比）；仅一次重跑通过、或一次全量没复现，**都不得关闭**；关闭时写修复提交与通过次数，历史行只增不删。
- **测试代码修改须单独说明**：为让 L3 通过而改 spec/helper/断言/时序时，先证明「是测试问题而非产品问题」（旧写法稳定失败的复现数据），再说明改动前后复现率、调用方回归范围、是否降低覆盖；**禁止**删断言、加固定 sleep、加 retries、fixme 或放宽阈值来掩盖。测试代码改动与产品改动同等进评审、同等登记台账。
- **三个结论分离**：① **L3 是否通过**（SHA、命令、数字）；② **失败/flaky 是否可归因、是否关闭**（台账状态）；③ **是否可合并**（用户批准 + 验收记录 + 证据边界）。三者不得互相替代——**L3 通过 ≠ flaky 已解决 ≠ 可合并**。
- **合并需用户明确批准**：队长只汇总上述三个结论与证据，不自行 merge/push；「L3 绿」不是合并授权，用户明确批准后才能合并。

### 团队测试预算与防重跑（2026-12-06 生效）

把 P5-2 已验证有效的执行边界固化为团队硬规则；详细说明、清单与台账模板见 [docs/TEAM_TEST_GOVERNANCE.md](docs/TEAM_TEST_GOVERNANCE.md)，台账条目见 `docs/DECISION_LOG.md` TB-1…TB-13。**不改变 L0/L1/L2/L3 定义、测试内容与覆盖**，只约束谁在何时跑哪一层、最多几次、失败如何缩小复现。

**用户澄清（2026-12-06）**：①**全量必须跑，不是可选项**——L3 的完整 test + 完整 E2E（主/目录分别）是正确性门禁，不得以节省时间为由跳过、削减或只跑一部分，也不得把 L3 通过写成可省略；②**L3 未通过不得合并**——产品/测试/环境问题都必须定位，既有 FL 例外也须用户明确批准，禁止带病提交/合并与 retries 刷绿；③**不把全量当调试回路**——实现/评审用定向测试 + L1 + 评审 + 验收例建立高置信，L3 失败一次就冻结/分类/隔离并新 SHA，不是同 SHA 反复全量；不要求一次就绿，但每次失败必须说明根因、修复、新 SHA 再 L3。

1. **全量只属 L3**：T2/T3/T4/T5/T6/T7 禁止 `npm run test` 全量与 `npm run test:e2e` 全量；只跑任务合同的定向命令。
2. **T5 只做 L2**：`check:preflight` + `build` + 定向 API/单测 + `test:e2e:impact --base=origin/master` 受影响 spec；本批有迁移时加 up/down/再 up、旧库 409、指纹核对与预览重建。
3. **T6/T7 只读评审**：最多单 spec/单用例复现（必要时 `--repeat-each=5`），禁止用重跑全量代替评审，禁止改产品/测试代码。
4. **T8 才跑 L3**：在最终稳定 SHA 上完整 `npm run test` 与完整 `npm run test:e2e` 各一次；主套件、目录套件分别执行、分别记录、分别判定。
5. **次数与 SHA**：同 SHA 同条件只允许一次常规 L3；每批最多 2 次 L3，第 3 次须队长/用户批准并在测试台账写原因；L3 后只允许 docs 变化，产品/测试代码再改必须新 SHA 再做新 L3。
6. **失败处理**：先冻结 trace/截图/JSON/API 日志，再分类 产品/测试/环境/共享状态；隔离到单 spec→单用例→`--repeat-each=5` 并记录通过数；测试/环境修复只重跑受影响面，产品修复走定向 + L1；禁止 retries/sleep/fixme/放宽断言掩盖。
7. **单跑者与串行**：L2 由 T5、L3 由 T8；同一时间只允许一个重负载；先清理 4313/5176/4312/5175 残留进程与 `maozhi_test_*` 临时库；`retries=0`、`workers=1`。
8. **impact-map 先行**：新增/改名 spec、目录或夹具先同步 `tests/e2e/impact-map.json`；L1 无映射 fail closed，不得跳过或退回 smoke。
9. **测试运行台账**：每次 L2/L3/隔离复现登记 SHA、执行人、层级、命令、范围、结果、用时、证据、是否 L3；主/目录分开写；台账放 `.local/`，不进 Git。
10. **测试代码修改**：先证明旧写法稳定失败，再说明改动前后复现率、调用方回归、是否降低覆盖；测试改动与产品改动同等评审/登记；禁止用重试或放宽断言掩盖。

### P6 组级 L3 与合并候选冻结（2026-12-08 生效）

P6 是一个**合并发布单元**（P6-1…P6-5 累计），不按子批各自合并 master。执行边界如下；详细清单与台账模板见 [docs/TEAM_TEST_GOVERNANCE.md](docs/TEAM_TEST_GOVERNANCE.md) §15，台账条目见 `docs/DECISION_LOG.md` P6G-1…P6G-10。**不改变 L0/L1/L2/L3 的测试内容与覆盖**，只约束组级时机、候选冻结与失败重跑。**P6 组级以本节为准；第 3 条对 P6 取代前文「L3 后只允许 docs 变化」——closeout 文档必须先入候选 SHA，组级 L3 通过后不得再追加任何提交（含 docs）。**

1. **子批只做冒烟 + 定向验证**：P6-1…P6-5 各子批只跑 `check:preflight` + `build` + 定向 API/单测 + 受影响 E2E（L1）+ 独立验证/评审；**禁止**在子批内跑完整 `npm run test`/完整 `npm run test:e2e`，不得把子批 L2 当组级 L3。
2. **组末一次完整 P6 组级 L3**：所有 P6 子批完成后，在一个**包含 P6-1～P6-5 累计代码**的 P6 合并候选 SHA 上跑一次完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别执行、分别记录、分别判定；`retries=0`、`workers=1`、独立临时库）。任一失败即组级 L3 未通过。
3. **closeout 文档必须在候选 SHA 内**：验收记录、测试台账、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、页面计数/决策回写等收口文档，必须随候选 SHA 一并提交；不得在 L3 通过后追加任何提交（含 docs）。若必须改，落新 SHA 并重做完整组级 L3；不得只跑受影响 E2E 替代。
4. **失败先冻结再精准重跑**：失败立即冻结 trace/截图/JSON/API 日志，分类 产品/测试/环境/共享状态，缩小到单 spec→单用例→`--repeat-each=5` 并记录通过数；**repeat5 通过不覆盖首次失败**，不得据此关闭 FL 或宣称通过。
5. **修复后新 SHA 完整 L3**：产品/测试/环境修复都必须落新提交；修复后在**新 SHA** 上重做**完整**组级 L3，不得只重跑失败用例后宣称通过；同 SHA 同条件只允许一次常规组级 L3，禁止反复全量碰绿。
6. **三个结论分离**：组级 L3 是否通过（SHA/命令/数字）、FL 是否可归因/关闭（台账）、是否可合并（用户批准 + 验收 + 证据边界）不得互相替代；**组级 L3 通过 ≠ FL 关闭 ≠ 可合并**。
7. **合并仍需用户明确批准**：队长只汇总三个结论与证据，不自行 merge/push；不私自合并/push 任一 P6 子批。

### P7 组级 L3 与合并候选冻结（2026-12-09 生效）

P7 是一个**合并发布单元**（P7-1 工作台 `/` + P7-2 数据看板 `/dashboard` 累计），不按页各自合并 master。执行边界如下；详细清单与台账模板见 [docs/TEAM_TEST_GOVERNANCE.md](docs/TEAM_TEST_GOVERNANCE.md) §16，台账条目见 `docs/DECISION_LOG.md` P7G-1…P7G-10 与 P7C-1…P7C-5。**不改变 L0/L1/L2/L3 的测试内容与覆盖**，只约束组级时机、候选冻结与失败重跑。**P7 组级以本节为准；第 3 条对 P7 取代前文「L3 后只允许 docs 变化」——closeout 文档必须先入候选 SHA，组级 L3 通过后不得再追加任何提交（含 docs）。**

1. **子批只做冒烟 + 定向验证**：P7-1/P7-2 子批只跑 `check:preflight` + `build` + 定向 API/单测 + 受影响 E2E（L1）+ 独立验证/评审；**禁止**在子批内跑完整 `npm run test`/完整 `npm run test:e2e`，不得把子批 L2 当组级 L3。
2. **组末一次完整 P7 组级 L3**：两页完成后，在一个**包含 P7-1+P7-2 累计代码**的 P7 合并候选 SHA 上跑一次完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别执行、分别记录、分别判定；`retries=0`、`workers=1`、独立临时库；先清端口与 `maozhi_test_*`）。任一失败即组级 L3 未通过。
3. **closeout 文档必须在候选 SHA 内**：验收记录、测试台账、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、页面计数/决策回写等收口文档，必须随候选 SHA 一并提交；不得在 L3 通过后追加任何提交（含 docs）。若必须改，落新 SHA 并重做完整组级 L3；不得只跑受影响 E2E 替代。
4. **失败先冻结再精准重跑**：失败立即冻结 trace/截图/JSON/API 日志到 `.local/evidence/<轮次>/`，分类 产品/测试/环境/共享状态，缩小到单 spec→单用例→`--repeat-each=5` 并记录通过数；**repeat5 通过不覆盖首次失败**，不得据此关闭 FL 或宣称通过。
5. **修复后新 SHA 完整 L3**：产品/测试/环境修复都必须落新提交；修复后在**新 SHA** 上重做**完整**组级 L3，不得只重跑失败用例后宣称通过；同 SHA 同条件只允许一次常规组级 L3，禁止反复全量碰绿。
6. **三个结论分离**：组级 L3 是否通过（SHA/命令/数字）、FL 是否可归因/关闭（台账）、是否可合并（用户批准 + 验收 + 证据边界）不得互相替代；**组级 L3 通过 ≠ FL 关闭 ≠ 可合并**。
7. **合并仍需用户明确批准**：队长只汇总三个结论与证据，不自行 merge/push；不私自合并/push 任一 P7 子批。

### P8 组级 L3 与合并候选冻结（2026-12-09 生效）

P8 是一个**合并发布单元**（P8-L 列表与预览 + P8-F 表单与基础资料 + P8-D 详情与确认累计），不按子批各自合并 master。执行边界如下；详细清单与台账模板见 [docs/TEAM_TEST_GOVERNANCE.md](docs/TEAM_TEST_GOVERNANCE.md) §17，台账条目见 `docs/DECISION_LOG.md` P8L-*/P8F-*/P8D-*/P8A-*/P8G-*。**不改变 L0/L1/L2/L3 的测试内容与覆盖**，只约束组级时机、候选冻结与失败重跑。**P8 组级以本节为准；第 3 条对 P8 取代前文「L3 后只允许 docs 变化」——closeout 文档必须先入候选 SHA，组级 L3 通过后不得再追加任何提交（含 docs）。**

1. **子批只做冒烟 + 定向验证**：P8-L/F/D 各子批只跑 `check:preflight` + `build` + 定向 API/单测 + 定向 E2E + 独立验证/评审；**禁止**在子批内跑完整 `npm run test`/完整 `npm run test:e2e`，不得把子批 L2 当组级 L3。
2. **契约路径触发 all 的处理**：`packages/contracts/` 在 `tests/e2e/impact-map.json` 映射为 `all`；若 `test:e2e:impact --base=origin/master` 因此展开全量，子批改用任务合同列出的定向 spec 集（inbound/outbound/list/selection/columns/export/batch/detail/shipment）并在验证记录写明命令与清单；全量只留组级 L3，不得用「全量重跑」代替定向。`impact-map` 无映射仍 fail closed。
3. **组末一次完整 P8 组级 L3**：三卡完成后，在一个**包含 P6+P7+P8 累计代码**的 P8 合并候选 SHA 上跑一次完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别执行、分别记录、分别判定；`retries=0`、`workers=1`、独立临时库；先清 4313/5176/4312/5175 与 `maozhi_test_*`）。任一失败即组级 L3 未通过。
4. **closeout 文档必须在候选 SHA 内**：验收记录、测试台账、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、页面计数/决策回写等收口文档，必须随候选 SHA 一并提交；**不得在 L3 通过后追加任何提交（含 docs）**。若必须改，落新 SHA 并重做完整组级 L3；不得只跑受影响 E2E 替代。
5. **失败先冻结再精准重跑**：失败立即冻结 trace/截图/JSON/API 日志到 `.local/evidence/<轮次>/`，分类 产品/测试/环境/共享状态，缩小到单 spec→单用例→`--repeat-each=5` 并记录通过数；**repeat5 通过不覆盖首次失败**，不得据此关闭 FL 或宣称通过。
6. **修复后新 SHA 完整 L3**：产品/测试/环境修复都必须落新提交；修复后在**新 SHA** 上重做**完整**组级 L3，不得只重跑失败用例后宣称通过；同 SHA 同条件只允许一次常规组级 L3，禁止反复全量碰绿。
7. **三个结论分离**：组级 L3 是否通过（SHA/命令/数字）、FL 是否可归因/关闭（台账）、是否可合并（用户批准 + 验收 + 证据边界）不得互相替代；**组级 L3 通过 ≠ FL 关闭 ≠ 可合并**。
8. **合并仍需用户明确批准**：队长只汇总三个结论与证据，不自行 merge/push；不私自合并/push 任一 P8 子批。

**P8 执行现状（2026-12-09 T9/T24）**：P8-L `eac4ad6c`、P8-F `ec43040b`、P8-D `eb011ac1`（修复 `01454156`/`f3f340d8`/`33f1000b`/`0e297c79`/`e9a366a9`/`093d941c`/`099e945f`）完成，最终子批 HEAD `099e945f`；子批 L2（T18 定向 161/161、P8 API 5/5）、T20/T22 复核与 T10/T14 设计理念审计均通过。三次组级 L3 未通过（R1 测试漂移 + FL-05/FL-09；R2 owner 目录首屏/共享状态；R3 API 单测全局命名锁共享状态），均为测试侧、无新增产品缺陷。T23 隔离修复 `a157457c`（P8 分支 `e309be31`）后，用户批准第 4 次 L3（预算例外，登记 `DECISION_LOG` P8C-9）。closeout docs 入候选后由 `master@d01b3505` 重建 `codex/p8-inbound-outbound-candidate-r4` 并 `--no-ff` 合并（含 P6+P7+P8+T23+docs），对 R4 跑完整 test + 完整 E2E 主/目录各一次；数字/证据只落 `.local`。R4 通过后候选冻结、不追加提交；失败不再自动第 5 次；未合并/未 push，合并与预览需用户批准。详见 `docs/P8_ACCEPTANCE.md`、`DECISION_LOG` P8C-1…P8C-9。

### P9 组级 L3 与合并候选冻结（2026-12-10 生效）

P9 是一个**合并发布单元**（P9-1 明细+收发存 + P9-2 流水+库龄 + P9-3 周转+盘点差异累计 + `/statements` 独立保留），不按子批各自合并 master。执行边界如下；详细清单与台账模板见 [docs/TEAM_TEST_GOVERNANCE.md](docs/TEAM_TEST_GOVERNANCE.md) §19，台账条目见 `docs/DECISION_LOG.md` P9R-1…P9R-9。**不改变 L0/L1/L2/L3 的测试内容与覆盖**，只约束组级时机、候选冻结与失败重跑。**P9 组级以本节为准；第 3 条对 P9 取代前文「L3 后只允许 docs 变化」——closeout 文档必须先入候选 SHA，组级 L3 通过后不得再追加任何提交（含 docs）。**

1. **子批只做冒烟 + 定向验证**：T2（API）、T3/T4/T5（Web 三子批）、T6（子批 L2）、T7/T8（评审）只跑 `check:preflight` + `build` + 定向 API/单测 + 定向 E2E + 独立验证/评审；**禁止**在子批内跑完整 `npm run test`/完整 `npm run test:e2e`，不得把子批 L2 当组级 L3。若 `packages/contracts/` 使 impact-map 展开 `all`，子批改用合同定向 spec 集并记录清单；全量只留组级 L3。
2. **组末一次完整 P9 组级 L3**：T3/T4/T5 完成且 T6/T7/T8 通过后，在一个**包含 P6+P7+P8+P9 累计代码 + closeout docs** 的 P9 合并候选 SHA 上跑一次完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别执行、分别记录、分别判定；`retries=0`、`workers=1`、独立临时库；先清 4313/5176/4312/5175 与 `maozhi_test_*`）。任一失败即组级 L3 未通过。
3. **closeout 文档必须在候选 SHA 内**：验收记录、测试台账、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、页面计数/决策回写等收口文档，必须随候选 SHA 一并提交；**不得在 L3 通过后追加任何提交（含 docs）**。若必须改，落新 SHA 并重做完整组级 L3；不得只跑受影响 E2E 替代。
4. **失败先冻结再精准重跑**：失败立即冻结 trace/截图/JSON/API 日志到 `.local/evidence/<轮次>/`，分类 产品/测试/环境/共享状态，缩小到单 spec→单用例→`--repeat-each=5` 并记录通过数；**repeat5 通过不覆盖首次失败**，不得据此关闭 FL 或宣称通过。
5. **修复后新 SHA 完整 L3**：产品/测试/环境修复都必须落新提交；修复后在**新 SHA** 上重做**完整**组级 L3，不得只重跑失败用例后宣称通过；同 SHA 同条件只允许一次常规组级 L3，禁止反复全量碰绿。
6. **三个结论分离**：组级 L3 是否通过（SHA/命令/数字）、FL 是否可归因/关闭（台账）、是否可合并（用户批准 + 验收 + 证据边界）不得互相替代；**组级 L3 通过 ≠ FL 关闭 ≠ 可合并**。
7. **合并仍需用户明确批准**：队长只汇总三个结论与证据，不自行 merge/push；不私自合并/push 任一 P9 子批，也不私自 push 候选。

**P9 执行现状（2026-12-10 T22）**：P9 六报表 + `/statements` 独立保留实现完成，最终子批 HEAD `5c20918c`（分支 `codex/p9-reports`）；T6/T12 子批 L2 与 F1 复核、T7/T16 后端评审、T8/T14/T18 Web 与六页设计审计均通过（六页 aligned、principle gap 0、无 blocker/high/medium；N-05 图表页首屏 <4 行/§0.2/§0.5 文字与 N-06 count-variance 1280 固定列过宽为 low acceptable deviation，见 `.local/p9-visual-audit.md` 与 `P9_ACCEPTANCE` §5）。P7 工作台/看板补审保持 aligned + 2 acceptable deviation、无 principle gap。候选 `codex/p9-candidate` 从 `master@60a55bc2` `--no-ff` 合并 `codex/p9-reports`（`acaf7d96`）+ closeout docs（`5fafba67`）+ T19 impact-map（`7d3eaa06`）+ T21 测试 drift（`95d3c80e`）；实测 **38 path / 14 hideInMenu / 22 侧栏 / 7 报表**，迁移 114（最新 057）与 master 零 diff，无写链/权限变化。组级 L3：**R1 `5fafba67` 未通过**（impact-map 缺 2 spec，测试侧）；**R2 `7d3eaa06` 未通过**（单测 1034/1034 通过；E2E 主 546/558、目录 19/20；7 条确定性测试 drift + FL-09/11/13 同族/共享状态/catalog teardown，无新增产品缺陷）；T21 修复 7 条 drift + variance 隔离后，**用户批准 A 做第 3 次完整 L3（预算例外，P9R-14）**，在含 T21 的新候选 SHA 上执行一次完整 test + E2E 主/目录。R3 若仅剩 FL-09/11/13 与 catalog teardown 既有例外，按用户 A 记原始数字、不写全绿、不关 FL，候选可冻结交付；新增产品/确定性缺陷则停止报告；不再自动第 4 次。执行数字/证据只落 `.local/p9-test-ledger.md` 与 `.local/evidence/p9-l3-r3/`（不进 Git）。**候选冻结、未合并/未 push；合并与预览需用户明确批准；L3 通过 ≠ FL 关闭 ≠ 可合并。**

### P10 组级 L3 与合并候选冻结（2026-12-10 生效）

P10 是**一个合并发布单元**（**列表默认视图 LIST-DEFAULT-VIEW**：每用户/每页最多一个显式默认视图，覆盖 `/inbound`、`/outbound`、`/audit`、`/stock/query` 与 6 张报表共 10 页），不按子批各自合并 master。执行边界如下；详细清单与台账模板见 [docs/TEAM_TEST_GOVERNANCE.md](docs/TEAM_TEST_GOVERNANCE.md) §20，台账条目见 `docs/DECISION_LOG.md` P10-1…P10-14。**不改变 L0/L1/L2/L3 的测试内容与覆盖**，只约束组级时机、候选冻结与失败重跑。**P10 组级以本节为准；第 3 条对 P10 取代前文「L3 后只允许 docs 变化」——closeout 文档必须先入候选 SHA，组级 L3 通过后不得再追加任何提交（含 docs）。**

1. **子批只做冒烟 + 定向验证**：P10-1（公共能力：`use-list-views` 默认/重命名/失效解析、`use-list-state` 入口参数、顶部条、双外壳菜单、文案表）、P10-2（10 页逐页接入与报表壳插槽）、P10-3（测试同步 + 设计审计）只跑 `check:preflight` + `build` + 定向单测 + `test:e2e:impact --base=origin/master` 受影响 spec + 独立验证/评审；**禁止**在子批内跑完整 `npm run test`/完整 `npm run test:e2e`，不得把子批 L2 当组级 L3。若 `packages/contracts/` 使 impact-map 展开 `all`，子批改用任务合同定向 spec 集并记录清单；全量只留组级 L3。
2. **组末一次完整 P10 组级 L3**：全部子批完成、独立验证/评审与设计理念审计通过后，在一个**包含 P6+P7+P8+P9+P10 累计代码 + 全部 closeout docs** 的 P10 合并候选 SHA 上跑一次完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别执行、分别记录、分别判定；`retries=0`、`workers=1`、独立临时库；先清 4313/5176/4312/5175 与 `maozhi_test_*`）。任一失败即组级 L3 未通过。基线默认 `master 6ade9c3b`（P9 已合并）；本批工作区 `.local/p10-work`、分支 `codex/p10-list-default-view`。
3. **closeout 文档必须在候选 SHA 内**：验收记录、测试台账、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`PAGE_INVENTORY`/页面计数、`DECISION_LOG` 回写、设计审计结论与指针，必须随候选 SHA 一并提交；**不得在 L3 通过后追加任何提交（含 docs）**。若必须改，落新 SHA 并重做完整组级 L3；不得只跑受影响 E2E 替代。
4. **失败先冻结再精准重跑**：失败立即冻结 trace/截图/JSON/API 日志到 `.local/evidence/p10-l3/<轮次>/`（不进 Git），分类 产品/测试/环境/共享状态，缩小到单 spec→单用例→`--repeat-each=5` 并记录通过数；**repeat5 通过不覆盖首次失败**，不得据此关闭 FL 或宣称通过。
5. **修复后新 SHA 完整 L3**：产品/测试/环境修复都必须落新提交；修复后在**新 SHA** 上重做**完整**组级 L3，不得只重跑失败用例后宣称通过；同 SHA 同条件只允许一次常规组级 L3，每批默认最多 2 次、第 3 次须队长/用户批准并登记原因；禁止反复全量碰绿。
6. **三个结论分离**：组级 L3 是否通过（SHA/命令/数字）、FL 是否可归因/关闭（台账）、是否可合并（用户批准 + 验收 + 证据边界）不得互相替代；**组级 L3 通过 ≠ FL 关闭 ≠ 可合并**。数字/证据只落 `.local/p10-test-ledger.md` 与 `.local/evidence/`。
7. **范围与不变量**：P10 **Web-only**——`apps/api`、`packages/contracts`、`apps/api/migrations` 零 diff（迁移 114/最新 057）；**不新增路由（含隐藏）/侧栏项/权限点/写链**，保持 **38 path / 14 hideInMenu / 侧栏 22 / 报表分析 7**；不改现有保存视图 key/结构/`WEB_LIST_VIEW_SCHEMA_VERSION`，默认名用独立 key `b6b-list-default-view:${identity}:${kind}:v1`；不做逐字段默认、静默记忆上次、组织级/跨设备默认、P11/P12；超范围先停下报告。
8. **合并仍需用户明确批准**：队长只汇总三个结论与证据，不自行 merge/push；不私自合并/push 任一 P10 子批或候选；预览重建需用户明确要求。

**P10 执行现状（2026-12-11 T5）**：P10-1 公共能力 `cbb23e4b`、L2-01 列稳定性修复 `5c32f6db`、T4 评审修复 `a76706a6`/`fed6039f`（docs `a7167078`）完成，最终子批 HEAD **`a7167078`**；T3 独立 L2 首轮未通过（默认视图隐藏列被 ProTable 初始化回显覆盖），T7 复验 **pass**；T4 设计审计 **pass**（10 页 aligned、principle gap 0），T4 评审 needs_revision（F-01/F-02 medium、F-03/F-04 low）经 T8 修复后 T9 复评 **pass**，T9-01…T9-04 为 **low residual**（不阻断，见 `P10_ACCEPTANCE` §6；T9-01 已按实现口径改规格，不改代码）。候选 `codex/p10-candidate` = `master 6ade9c3b` + `--no-ff` 合并 `codex/p10-list-default-view@a7167078` + closeout docs；实测 **38 path / 14 hideInMenu / 侧栏 22 / 报表分析 7**，迁移 **114（最新 057）**，`apps/api`/`packages/contracts`/`apps/api/migrations` 与 `routes.ts`/`sidebar-menu` 零 diff，无新依赖/权限/写链。组级 L3 在最终候选 SHA 上执行**一次**完整 test + 完整 E2E（主/目录分别、`retries=0`、`workers=1`）；数字/证据只落 `.local/p10-test-ledger.md` 与 `.local/evidence/p10-l3/`；**候选冻结、L3 后不追加提交（含 docs）、不合并/不 push**；合并与预览需用户明确批准。详见 `docs/P10_ACCEPTANCE.md`、`docs/DECISION_LOG.md` P10-15/P10-16、`docs/TEAM_TEST_GOVERNANCE.md` §20.5。**R1（`a26de3dd`）组级 L3 未通过**：单测 1034/1034；E2E 主 570 passed/3 failed（1 条 P10 spec 共享状态测试漂移 + 2 条既有 FL-09 54/52 ms）、目录 20/20；T10 `15b0a339` 仅改 `tests/e2e/list-default-view.spec.ts`（唯一车辆号 marker + 过滤后断言，原覆盖保留；repeat 30/30、受影响 9/9、preflight 0，FL-22 关闭）。R2 候选 = `a26de3dd` + `--no-ff` 合并 `15b0a339` + closeout docs；在最终候选 SHA 上做**第 2 次**完整 L3；若仅剩 FL-09 既有例外，按既有例外记原始数字、不写全绿、不关 FL，并报用户决定；**不再自动第 3 次**。

### P11 组级 L3 与合并候选冻结（2026-12-11 生效）

P11 是**一个合并发布单元**（**资料与配置 MASTER-CONFIG-v1**：P11-1 分组 + 基础资料 + `/configuration` 壳与 058；P11-2 业务配置/业务字典/字段配置/编号规则；P11-3 条码目录查询优先 + 管理目录），不按子批各自合并 master。执行边界如下；详细清单与台账模板见 [docs/TEAM_TEST_GOVERNANCE.md](docs/TEAM_TEST_GOVERNANCE.md) §21，台账条目见 `docs/DECISION_LOG.md` P11-1…P11-20。**不改变 L0/L1/L2/L3 的测试内容与覆盖**，只约束组级时机、候选冻结与失败重跑。**P11 组级以本节为准；第 3 条对 P11 取代前文「L3 后只允许 docs 变化」——closeout 文档必须先入候选 SHA，组级 L3 通过后不得再追加任何提交（含 docs）。**

1. **子批只做冒烟 + 定向验证**：P11-1/2/3 各子批只跑 `check:preflight` + `build` + 定向 API/单测 + 定向 E2E（合同列出的 spec 集）+ 独立验证/评审；**禁止**在子批内跑完整 `npm run test`/完整 `npm run test:e2e`，不得把子批 L2 当组级 L3。`apps/web/config/`、`apps/web/src/pages/`、`apps/web/src/components/` 在 `tests/e2e/impact-map.json` 映射为 `all`，P11 必然触发，子批改用任务合同列出的定向 spec 集并写明命令与清单；全量只留组级 L3；`impact-map` 无映射仍 fail closed。
2. **组末一次完整 P11 组级 L3**：三卡完成、独立验证/评审与设计理念审计通过后，在一个**包含 P6+P7+P8+P9+P10+P11 累计代码 + 全部 closeout docs** 的 P11 合并候选 SHA 上跑一次完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别执行、分别记录、分别判定；`retries=0`、`workers=1`、独立临时库；先清 4313/5176/4312/5175 与 `maozhi_test_*`）。任一失败即组级 L3 未通过。基线默认 `master 51fee3fa`（P10 已合并）；本批工作区 `.local/p11-work`、分支 `codex/p11-master-config`。
3. **closeout 文档必须在候选 SHA 内**：验收记录、测试台账、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`PAGE_INVENTORY`/页面计数、`DECISION_LOG` 回写、设计审计结论与指针，必须随候选 SHA 一并提交；**不得在 L3 通过后追加任何提交（含 docs）**。若必须改，落新 SHA 并重做完整组级 L3；不得只跑受影响 E2E 替代。
4. **失败先冻结再精准重跑**：失败立即冻结 trace/截图/JSON/API 日志到 `.local/evidence/p11-l3/<轮次>/`（不进 Git），分类 产品/测试/环境/共享状态，缩小到单 spec→单用例→`--repeat-each=5` 并记录通过数；**repeat5 通过不覆盖首次失败**，不得据此关闭 FL 或宣称通过。
5. **修复后新 SHA 完整 L3**：产品/测试/环境修复都必须落新提交；修复后在**新 SHA** 上重做**完整**组级 L3，不得只重跑失败用例后宣称通过；同 SHA 同条件只允许一次常规组级 L3，每批默认最多 2 次、第 3 次须队长/用户批准并登记原因；禁止反复全量碰绿。
6. **三个结论分离**：组级 L3 是否通过（SHA/命令/数字）、FL 是否可归因/关闭（台账）、是否可合并（用户批准 + 验收 + 证据边界）不得互相替代；**组级 L3 通过 ≠ FL 关闭 ≠ 可合并**。数字/证据只落 `.local/p11-test-ledger.md` 与 `.local/evidence/`。
7. **范围与不变量**：**唯一迁移 058**（`master_options` + 导入 kind/action/skipped 扩展；P12 顺延 059）；保持六组名称与「组 → 项」层级，「资料与配置」3 项；**打印配置（B9 `/print-config`）不在本批**，不新增该路由/侧栏/API/表/占位页；实测计数 **39 path / 15 hideInMenu / 侧栏 22 / 报表分析 7**、迁移 **116 个文件（最新 058）**；不改库存/单据/审计/条码发布/编号发号写链，不新增角色/权限点；不写主工作区；超范围先停下报告。
8. **合并仍需用户明确批准**：队长只汇总三个结论与证据，不自行 merge/push；不私自合并/push 任一 P11 子批或候选；预览重建需用户明确要求。

**P11 执行现状（2026-12-11 T8/T12）**：P11-1/2 后端 `863bb8da`、Web `cdee09a4`、P11-3 条码 `95ef8348`、修复 `4647f177`、T11 `a261d599` 完成；T6 独立 L2 首轮未通过（F-01 high 车辆导出遮蔽、F-02/F-03 medium quality/cf 导出、F-04…F-06 low），T9 修复后 T10 复验 **pass**（主套件 14 spec 65/65、P11 API 10/10、preflight/build/typecheck 0）；T7 Web/UX 评审 **pass** + 设计审计 **aligned**（principle gap 0，2 acceptable deviation、4 low F-01…F-04，见 `P11_ACCEPTANCE` §5）。R1 候选 `ed308695` 完整 L3 **未通过**：单测 1043/1044（`migration-chain.test.ts` 写死 4 次 down，未随 058 补一步；确定性测试 drift），E2E 主 325/582、目录 21/22（R1 worktree node_modules junction 破坏 Umi MFSU，`render is not a function`；同 SHA 真实 node_modules 下 `accounts` 2/2、`catalog-handoff` 1/1 通过 → 环境归因，不登记 FL）。T11 `a261d599` 仅补 `migration-chain.test.ts` 的 058 down（隔离 2/2、受影响链 8/8）。R2 候选 `codex/p11-candidate-r2` = `master 51fee3fa` + `--no-ff` 合并 `a261d599`（`0b2e41ce`）+ closeout docs，含 P6…P11+T11+docs；实测 **39 path / 15 hideInMenu / 侧栏 22 / 报表 7**、迁移 **116 个文件（最新 058）**、B9 `/print-config` 零实现。R2 在 `.local/p11-work` **真实 node_modules**（无 junction、清旧 MFSU cache）执行**第 2 次也是最后一次**完整 test + 完整 E2E（主/目录分别、`retries=0`、`workers=1`、独立临时库），先复制失败附件再隔离；数字/证据只落 `.local/p11-test-ledger.md` 与 `.local/evidence/p11-l3-r2/`；**候选冻结、L3 后不追加提交（含 docs）、不合并/不 push**；合并与预览需用户明确批准；不再自动第 3 次。详见 `docs/P11_ACCEPTANCE.md` §6、`DECISION_LOG` P11-21/P11-22、`TEAM_TEST_GOVERNANCE` §21.5。

### P12 组级 L3 与合并候选冻结（2026-12-11 生效）

P12 是**一个合并发布单元**（P12-1 账号身份后端 + P12-2 系统管理 IA + P12-3 系统维护 4 tabs + P12-6 Web 壳累计；P12-4 小程序端侧、P12-5 PDA 端侧冻结，不在本批），不按子批各自合并 master。执行边界如下；详细清单与台账模板见 [docs/TEAM_TEST_GOVERNANCE.md](docs/TEAM_TEST_GOVERNANCE.md) §22，台账条目见 `docs/DECISION_LOG.md` P12D-1…P12D-18。**不改变 L0/L1/L2/L3 的测试内容与覆盖**，只约束组级时机、候选冻结与失败重跑。**P12 组级以本节为准；第 3 条对 P12 取代前文「L3 后只允许 docs 变化」——closeout 文档必须先入候选 SHA，组级 L3 通过后不得再追加任何提交（含 docs）。**

1. **子批只做冒烟 + 定向验证**：P12-1/2/3/6 各子批只跑 `check:preflight` + `build` + 定向 API/单测 + 定向 E2E（合同列出的 spec 集）+ 独立验证/评审；**禁止**在子批内跑完整 `npm run test`/完整 `npm run test:e2e`，不得把子批 L2 当组级 L3。`apps/web/config/`、`apps/web/src/pages/`、`apps/web/src/components/` 在 `tests/e2e/impact-map.json` 映射为 `all`，P12 可能触发；子批改用任务合同列出的定向 spec 集（`accounts`、`audit-*`、`maintenance`/`maintenance-restore`、`sidebar-ia`、`app-header*`、`header-control-states`、`hover-tooltip` 等）并写明命令与清单；全量只留组级 L3；`impact-map` 无映射仍 fail closed。
2. **组末一次完整 P12 组级 L3**：P12-1/2/3/6 完成、独立验证/评审与设计理念审计通过后，在一个**包含 P6+P7+P8+P9+P10+P11+P12 累计代码 + 全部 closeout docs** 的 P12 合并候选 SHA 上跑一次完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别执行、分别记录、分别判定；`retries=0`、`workers=1`、独立临时库；先清 4313/5176/4312/5175 与 `maozhi_test_*`）。任一失败即组级 L3 未通过。基线默认 `master 2cd9ae8c`（P11 已合并）；本批工作区 `.local/p12-work`、分支 `codex/p12-system-mgmt`。
3. **closeout 文档必须在候选 SHA 内**：验收记录、测试台账、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`PAGE_INVENTORY`/页面计数、`DECISION_LOG` 回写、设计审计结论与指针，必须随候选 SHA 一并提交；**不得在 L3 通过后追加任何提交（含 docs）**。若必须改，落新 SHA 并重做完整组级 L3；不得只跑受影响 E2E 替代。
4. **失败先冻结再精准重跑**：失败立即冻结 trace/截图/JSON/API 日志到 `.local/evidence/p12-l3/<轮次>/`（不进 Git），分类 产品/测试/环境/共享状态，缩小到单 spec→单用例→`--repeat-each=5` 并记录通过数；**repeat5 通过不覆盖首次失败**，不得据此关闭 FL 或宣称通过。
5. **修复后新 SHA 完整 L3**：产品/测试/环境修复都必须落新提交；修复后在**新 SHA** 上重做**完整**组级 L3，不得只重跑失败用例后宣称通过；同 SHA 同条件只允许一次常规组级 L3，每批默认最多 2 次、第 3 次须队长/用户批准并登记原因；禁止反复全量碰绿。
6. **三个结论分离**：组级 L3 是否通过（SHA/命令/数字）、FL 是否可归因/关闭（台账）、是否可合并（用户批准 + 验收 + 证据边界）不得互相替代；**组级 L3 通过 ≠ FL 关闭 ≠ 可合并**。数字/证据只落 `.local/p12-test-ledger.md` 与 `.local/evidence/`。
7. **范围与不变量**：**唯一迁移 059**（`account_wechat_binding`；P12 后 118 文件/59 组/最新 059）；**40 path / 15 hideInMenu / 侧栏 23（2/2/6/7/3/3）/ 报表 7**；不新增隐藏路由/权限点/角色；不改库存/单据/审计写链（审计只加 bind/unbind 事件与 login method）；不改库存切换业务口径/API/写链；**P12-4/P12-5 端侧零改动、不验收**；**B9 `/print-config` 零实现**（将来 41/15/24/7）；不写主工作区；超范围先停下报告。
8. **合并仍需用户明确批准**：队长只汇总三个结论与证据，不自行 merge/push；不私自合并/push 任一 P12 子批或候选；预览重建需用户明确要求。

**P12 执行现状（2026-12-12 T13）**：P12-1 `236ee318`、P12-2/3 `4d7a2c68`、P12-6 `34cd59d1`、测试修复 `4ffdabb8`、requirements docs `856f60d6`、T10 测试修复 `d8e2dbb6`、T12 FL-11 测试修复 `3c164d08` 完成；T5/T9 独立 L2（F-01/F-02 修复并关闭）、T6 Web/UX 评审 **pass** + 设计审计 **aligned**（principle gap 0、3 acceptable deviation；P12-2 操作记录 4 分类/分类列/操作人筛选未落地登记 **acceptable gap low，不宣称完成**；F-02/F-03 low residual）。R1 候选 `bd0e50ff` L3 未通过（主 586/593：5 壳 drift + 2 accounts 冷启动）；T10 后 R2 候选 `912ec84f` L3 未全绿（单测 1054/1054、目录 22/22、主 590/593），失败仅既有 FL-20/FL-09/FL-11，无新增产品/确定性 drift；**用户指示只修 FL-11、FL-09/20 接受既有例外并批准第 3 次完整 L3（预算例外）**。T12 `3c164d08`（仅 2 个 `tests/e2e/`）修 RangePicker 受控 fill 前未 click/focus 的测试交互竞态 + 精确等待并加强断言（旧 5/5 失败、新 5/5 通过、repeat5 5/5、repeat20 20/20、preflight 0），**FL-11 关闭**。**R3 候选 `codex/p12-candidate-r2`**（含 P6…P12+T10+T12+docs）实测 **40 path / 15 hideInMenu / 侧栏 23（2/2/6/7/3/3）/ 报表 7**、迁移 **118 文件（59 组，最新 059）**、P12-4/P12-5 端侧零 diff、B9 `/print-config` 零实现；在 R3 候选 SHA 上执行**第 3 次完整 L3**（主/目录分别、`retries=0`、`workers=1`、独立临时库、真实 node_modules、先清端口与 `maozhi_test_*`、先复制失败附件再隔离）：FL-11 必须不再失败；仅 FL-09/20 则按用户指示接受原始数字、不写全绿、不关 FL、候选可交付；FL-11 复现或新增产品/确定性缺陷则停下报告；不再自动第 4 次。数字/证据只落 `.local/p12-test-ledger.md` 与 `.local/evidence/p12-l3-r3/`；**L3 后不追加提交（含 docs）、不合并/不 push**；合并与预览需用户明确批准。详见 `P12_ACCEPTANCE` §6、`DECISION_LOG` P12D-19…P12D-22、`TEAM_TEST_GOVERNANCE` §22.5。

### 设计理念审计（组级门禁，2026-12-09 生效）

每个 P 组/发布单元在组级 L3 前，必须完成一次**设计理念审计**。参考图是参考，不是像素稿；只审工作流、信息层级、密度、操作主次与组件语言，不要求逐像素一致。详细清单见 [docs/TEAM_TEST_GOVERNANCE.md](docs/TEAM_TEST_GOVERNANCE.md) §18，台账条目见 `docs/DECISION_LOG.md` DA-1…DA-10。

1. **时点与执行者**：组末、组级 L3 之前完成；由非实现者的独立验证/评审成员执行，实现者不得给自己签视觉通过。审计未关闭不得进组级 L3/合并。
2. **参考图非像素标准**：允许因真实数据、业务规则、antd/ProComponents 约束产生的合理偏差；**禁止**为“像参考图”引入新 UI 库/字体、随意改设计系统或做像素级返工。
3. **审计维度**：工作清单扫读性（高频字段/状态/时间/单号层级、信息密度）、信息层级与主次操作、工具栏/结果条/批量栏关系、快速预览 vs 详情分工、表单分组/流程/吸底/唯一主操作/行内校验、详情渐进披露/危险动作分层、组件语言（antd/ProComponents/token）、1440/1280、空/错/加载/禁用/未知态。
4. **三类判定**：`aligned`（意图一致）/ `acceptable deviation`（意图保留，有业务/数据/antd 理由并记录影响）/ `principle gap`（破坏工作流/层级/扫读性）。逐图/逐页矩阵必须带参考图与实现图路径、组件/布局证据。
5. **阻断规则**：`principle gap` 必须修复后才能组级 L3/合并；确因业务约束保留的，须用户明确批准并登记 residual。`acceptable deviation` 不阻断，但必须写理由与影响。**审计通过 ≠ 组级 L3 通过 ≠ 可合并**。
6. **证据**：实现 1440/1280 截图（关键态另存）放 `.local/evidence/<组>-visual/`；审计报告 `.local/<组>-visual-audit.md`（不进 Git）；仓库内验收文档只登记结论与指针；设计稿不作验收证据。
7. **与 L0–L3 关系**：审计不替代 typecheck/build/单测/E2E，不改变 L0/L1/L2/L3 覆盖；修复 principle gap 后按新 SHA 跑受影响验证；组级 L3 后 UI 再改，按新 SHA 重做 L3 并重审受影响页。
8. **过渡范围**：P7 已合并页面（工作台/看板）已在 2026-12-10 由 P9 T1 补审（`.local/p9-visual-audit.md`）：两页 aligned、无 principle gap、2 条 acceptable deviation 转后续 UI 清理；不回滚 P7 合并。P9 六页审计在 P9 组级 L3 前由 T8 执行；P10 及后续每个 P 组均适用；P8 已由 T10 执行（见 `.local/p8-visual-audit.md`）。

## 分支与提交纪律

- 所有功能与修复提交必须落在 `codex/*` 分支，**master 只接受 `--no-ff` 合并提交**；
- 分支在开工时创建，不从已有提交补建；
- 合并前必须：完整测试通过、验收记录已写、用户确认；
- 合并后更新 `IMPLEMENTATION_PLAN` 与 `AUDIT_FINDINGS`，再停止。

## 开发命令

- 本机常驻预览：Web `http://127.0.0.1:5174/inbound`、API `http://127.0.0.1:4311/api/v1/health`。使用 `maozhi_dev_sample` 的独立本地克隆，不复制有效会话、不向源库造数或重置密码；常驻预览使用本机 `.local/fixed-preview.mts`，不启动直连开发库的 `npm run dev`。未经用户明确要求不关闭预览。换分支或改代码后重新构建并在原端口重启；每次报告页面与 API 地址、实际库名、登录账号及来源（演示账号／重置／克隆带入）、服务分支、HEAD 与工作区是否干净。验收登录用本机 `.local/demo-access.txt`，不回显密码、哈希或会话。
- `npm run test`：API 与小程序测试。
- `npm run build`：严格类型检查与 Web 构建。
- `npm run check:preflight`：L0 静态预检 = typecheck + 文案静态扫描 + 设计 token + 裸 DOM title 检查（不启动浏览器）。
- `npm run test:e2e:impact -- --base=<ref>`：L1 影响 E2E = `git diff --name-only` 路径 → `tests/e2e/impact-map.json` → 只跑匹配 spec；无映射 fail closed（列出路径并 exit 1）。
- `npm run test:e2e`：主套件独立临时 MySQL、API 4313 + Web 5176；目录套件 4312/5175。不得复用预览的服务、数据库或登录会话。启动会新建并播种独立临时库，正常结束删除该库（异常终止可能残留 `maozhi_test_*`）。
- `npm run miniapp:prepare`：准备小程序依赖发行资源。
- `npm run openapi`：更新生成契约文档。
- `apps/pda/gradlew.bat -p apps/pda assembleDebug testDebugUnitTest lintDebug`：Android 验证。
- 测试不得连接生产、清理真实作业队列或复用用户数据进行破坏性重置。

修订记录：C13 按已确认决策限定审计原值与追踪号的登录态详情例外，业务列表仍只显示中文。
修订记录：C17 按已确认决策限定审计原值与追踪号的登录态详情例外，业务列表仍只显示中文。
修订记录：2026-11-27 按用户确认登记常驻队长协作模式：主会话常驻当队长、每批新建团队且成员不复用、队长每 3 批做一次交接刷新；取代「每批合并后新开会话」「不跨 3 个批次连续开发」「批次进行中不换会话」三条旧表述。5 项只读核对、本批理解确认、合并与推送确认、红线均不变，见 `docs/DECISION_LOG.md`「常驻队长协作模式（生效）」。
修订记录：2026-11-27 按用户确认登记「UI 组件与外部库引入规则」：默认不引入；确需时按选型顺序评估、经用户批准并登记台账后引入，一次一个、全站复用、页面不得直接依赖；见 `docs/DECISION_LOG.md`「UI 组件与外部库引入规则（生效）」。
修订记录：2026-11-27 按用户确认把组件评估顺序改为「官方 antd/ProComponents → 成熟 UI 库/无样式库（经用户批准并登记）→ 最后自定义」，并明确官方已有 layout/header/菜单等能力时不得自写替代；见 `docs/DECISION_LOG.md`「UI 组件与外部库引入规则（生效）」与「Web 壳改用 ProLayout 官方 mix header（生效）」。
修订记录：2026-11-27 按用户确认补充组件查询方式：antd 本体用 `antd info/demo/token --version 6.7.0` 查、改完运行 `antd lint`；ProComponents 优先读本地 `node_modules/@ant-design/pro-components/guidelines/`（3.1.15-9），不够再查官方 `https://pro-components.antdigital.dev/llms-full.txt`，以本地类型为准；见 `docs/DECISION_LOG.md`「UI 组件与外部库引入规则（生效）」。
修订记录：2026-11-27 按 `docs/MULTI_OWNER_SPEC.md` §18 C1/C3/C4/C5/C25/C26/C27/C30 修订红线，旧表述标「已废弃/被取代」并保留历史：①「入库只录包数和总吨数」由「按包/吨 或 按件重（逐件录人工重量）」两种计量模式取代（C1，不扫码与不用统一件重推算不变）；②「供应商」改称「货主」、界面零供应商、货主编码 `S` 为内部标识不展示（C3/C30）；③批次/等级纳入首版，序列号/件级仍不做（C4）；④小程序由纯只读改为「只对纸单提交发货选择」，不确认、不扣库存（C5）；⑤补充纸单/PDA 通道二选一互斥与「唯一实发=Web 逐行/逐桶录入」（C25/C26/C27）；见 `docs/DECISION_LOG.md`「多货主 P1 文档就绪与 032 交付口径（生效）」与 `docs/P1_1_OWNER_BASE_SPEC.md`。代码、接口、迁移与页面均未实现（最高仍 031，下一号 032 未启用），本修订只改文档。
修订记录：2026-11-28 按用户确认登记「测试分层」到「验证与证据」：每次提交/修复 = 定向单测 + 构建 + 受影响 E2E；合并 master 前完整 test 与完整 E2E 各一次（硬门禁）；纯文档/文案批不跑 E2E、沿用上一轮证据并注明 HEAD；迁移相关加 up/down 演练、owner 空值/指纹与聚合差核对；夜间/发布前全量。只调整「什么时候跑」，不删测试、不降覆盖。见 `docs/DECISION_LOG.md`「测试分层与验证节奏（生效）」；本修订只改文档。
修订记录：2026-11-30 按 E2E P0 止血批复核结果登记「证据留存、flaky 台账、登录预算」到「验证与证据」：完整 E2E 失败必须带 trace/error-context/API 日志（`.local/e2e-artifacts/`，不进 Git）；首跑失败/重试通过必须登记 `docs/E2E_FLAKE_LEDGER.md`（首跑/重试/隔离/repeat5），仅重试通过不算通过；非鉴权 E2E 用服务级会话，单轮 HTTP 登录 ≤6。跑测时机与「硬门禁 = 完整 test + 完整 E2E 各一次」不变。见 `docs/DECISION_LOG.md`「E2E 稳定性 P0 止血与证据/台账门槛（生效）」与 `docs/E2E_P0_ACCEPTANCE.md`；本修订只改文档口径。
修订记录：2026-11-30 按用户「测试预检 L0/L1/L2 落地、最终 L3 只做合并门禁」要求登记「测试预检分层 L0/L1/L2/L3」到「验证与证据」：L0 = `check:preflight`（typecheck + 文案扫描 + 设计 token + hover tooltip，不启浏览器）；L1 = `test:e2e:impact`（impact-map 只跑受影响 spec，无映射 fail closed）；L2 = 批次收口 build + 定向 API/单测 + 受影响 E2E（不跑完整 test/E2E）；L3 = 合并前完整 test + 完整 E2E 各一次（L3 后改代码重跑受影响 E2E；**2026-12-06 注：该句已由 TB-5 取代——L3 后只允许 docs；产品/测试代码再改必须新 SHA 再做新 L3**）；纯文档/迁移/夜间口径继承。取代「测试分层与验证节奏（2026-11-28）」的时机表，历史保留。见 `docs/DECISION_LOG.md`「测试预检 L0/L1/L2/L3（生效）」；本修订只改文档与测试脚本。
修订记录：2026-12-01 按 P3-0a/b 收口复盘（R9 两次 390+1、R10 391+20、L3 绿时 FL-11 仍开放）登记「测试治理与 L3 失败诊断」到「验证与证据」：补 L0/L1/L2/L3 四层定义；L3 增加「同 SHA 同条件只允许一次常规 L3、失败冻结证据、保留上下文缩小复现、根因分类、修复后新 SHA 再做 L3、禁止同 SHA 反复全量碰绿、主/目录独立记录、FL 关闭标准、测试代码修改须单独说明、三个结论分离、合并需用户明确批准」。跑测时机与「完整 test + 完整 E2E 各一次」不变，不删测试、不降覆盖。见 `docs/DECISION_LOG.md`「测试治理与 L3 失败诊断（生效）」与 `docs/E2E_FLAKE_LEDGER.md` §1.1；本修订只改文档，不改产品代码与测试脚本。
修订记录：2026-12-01 按用户设备端口径修正登记「PDA 与小程序功能对等」：两端都能查库存、看入库/出库单、扫码或选件重桶、回传 Web；PDA（Mobydata m71，480×800）可离线、实体扫码、小屏，必须无网作业并联网自动上传；小程序是手机、相机扫码、在线、大屏适合件重桶；**没有扫码纸单**；两端都不确认/不扣库存。旧「纸单/PDA 二选一、小程序只读/只辅助纸单」标废弃，不删历史。见 `docs/DEVICE_ENDPOINT_SPEC.md` 与 `DECISION_LOG`「PDA/小程序端侧作业口径（生效）」。
修订记录：2026-12-01 按用户确认的「基础多用户」目标把「单用户」约束改为「基础双角色（admin/operator）+ 账号管理」：管理员可建/停用/重置仓管员账号，仓管员只保留建单/扫码/清点/确认/盘点；仍不做多租户、组织权限、复杂 RBAC、审批、找回密码、OAuth。迁移 041 回填存量 admin。见 `docs/MULTI_USER_SPEC.md` 与 `DECISION_LOG`「基础多用户 041」（旧「单用户」行已标废弃，历史保留）。
修订记录：2026-12-06 按 P5-2 已验证有效的团队测试纪律登记「团队测试预算与防重跑」到「验证与证据」：全量只属 L3 且 **L3 必须跑全量**（完整 test + 完整 E2E 主/目录分别，不得跳过/削减/只跑一部分）；T2–T7 禁止全量、T5 只做 L2、T6/T7 只读评审、T8 才跑 L3；同 SHA 同条件一次常规 L3、每批最多 2 次、第 3 次须批准并登记；L3 后只允许 docs、代码/测试再改必须新 SHA 新 L3；L3 未通过不得合并（FL 例外须用户批准）；失败冻结/分类/隔离并新 SHA；单跑者串行、清理端口/临时库、retries=0；impact-map 先行；L2/L3/隔离复现登记测试台账；测试代码改动须证明旧写法稳定失败。详细清单见 `docs/TEAM_TEST_GOVERNANCE.md`，台账见 `DECISION_LOG` TB-1…TB-13。本修订只改文档，不改产品代码/测试/迁移，不合并/不 push。

修订记录：2026-12-08 按 P6-4+P6-5 合并发布单元 requirements 门禁登记「P6 组级 L3 与合并候选冻结」到「验证与证据」：P6-1…P6-5 子批只做冒烟 + 定向验证，不跑完整 test/E2E；所有子批完成后，在包含 P6-1～P6-5 累计代码的 P6 合并候选 SHA 上跑一次完整组级 L3；closeout 文档必须在候选 SHA 内，L3 通过后不得追加任何提交（含 docs）；失败冻结/分类/隔离，repeat5 不覆盖首次失败，产品/测试修复落新 SHA 后重做完整组级 L3；同 SHA 不反复全量；主/目录分别记录；组级 L3 通过 ≠ FL 关闭 ≠ 可合并，合并仍需用户明确批准。详见 `docs/TEAM_TEST_GOVERNANCE.md` §15、`docs/DECISION_LOG.md` P6G-1…P6G-10。本修订只改文档，未写产品代码/测试/迁移，未合并/未 push。

修订记录：2026-12-09 按 P7 总览组合并发布单元 requirements/收口登记「P7 组级 L3 与合并候选冻结」到「验证与证据」：P7-1 工作台 + P7-2 数据看板子批只做冒烟 + 定向验证，不跑完整 test/E2E；两页完成后在包含 P7-1+P7-2 累计代码的 P7 合并候选 SHA 上跑一次完整组级 L3；closeout 文档必须在候选 SHA 内，L3 通过后不得追加任何提交（含 docs）；失败冻结/分类/隔离，repeat5 不覆盖首次失败，产品/测试修复落新 SHA 后重做完整组级 L3；同 SHA 不反复全量；主/目录分别记录；组级 L3 通过 ≠ FL 关闭 ≠ 可合并，合并仍需用户明确批准。详见 `docs/TEAM_TEST_GOVERNANCE.md` §16、`docs/DECISION_LOG.md` P7G-1…P7G-10 与 P7C-1…P7C-5。本修订只改文档，未写产品代码/测试/迁移，未合并/未 push。

修订记录：2026-12-09 按 P8 入出库组 requirements 门禁登记「P8 组级 L3 与合并候选冻结」到「验证与证据」：P8-L 列表与预览、P8-F 表单与基础资料、P8-D 详情与确认三张子批卡同分支串行，只做冒烟 + 定向验证；`packages/contracts/` 触发 impact-map `all` 时子批改用合同定向 spec 集，全量只留组级 L3；三卡完成后在含 P6+P7+P8 累计代码的 P8 合并候选 SHA 上跑一次完整组级 L3；closeout 文档必须在候选 SHA 内，L3 通过后不得追加任何提交（含 docs）；失败冻结/分类/隔离，repeat5 不覆盖首次失败，产品/测试修复落新 SHA 后重做完整组级 L3；同 SHA 不反复全量；主/目录分别记录；组级 L3 通过 ≠ FL 关闭 ≠ 可合并，合并仍需用户明确批准。保持 36 path/14 hideInMenu/20 侧栏/5 报表、无迁移、不改库存写链。详见 `docs/INBOUND_OUTBOUND_LIST_REDESIGN.md` §14、`docs/INBOUND_OUTBOUND_TEAM_ALIGNMENT.md` §6、`docs/DECISION_LOG.md` P8G-1…P8G-10、`docs/TEAM_TEST_GOVERNANCE.md` §17。本修订只改文档，未写产品代码/测试/迁移，未合并/未 push。

修订记录：2026-12-09 按用户确认登记「设计理念审计（组级门禁）」到「验证与证据」：每个 P 组/发布单元在组级 L3 前对照参考图与实现页做设计理念审计；参考图非像素标准；按 aligned/acceptable deviation/principle gap 三类判定；principle gap 阻断 L3/合并，acceptable deviation 记录理由与影响；禁止为新 UI 库/像素返工；P7 已合并页面在 P9 L3/Web 全页面验收前补审，P9/P10 及后续组适用。详见 `docs/TEAM_TEST_GOVERNANCE.md` §18、`docs/DECISION_LOG.md` DA-1…DA-10、`.local/p8-visual-audit.md`。本修订只改文档，未写产品代码/测试/迁移，未合并/未 push。

修订记录：2026-12-09 按 P8 入出库组收口在「P8 组级 L3 与合并候选冻结」补执行现状：P8-L `eac4ad6c`、P8-F `ec43040b`、P8-D `eb011ac1` 及修复完成，最终子批 HEAD `099e945f`；子批 L2/复核/设计审计通过；closeout docs 入分支 tip 后由 `master@d01b3505` 重建 `codex/p8-inbound-outbound-candidate` 并 `--no-ff` 合并（含 P6+P7+P8 累计 + docs），在候选 SHA 上跑一次完整组级 L3；数字/证据只落 `.local`，通过后候选冻结、不追加提交（含 docs）；未合并/未 push，合并与预览需用户批准。详见 `docs/P8_ACCEPTANCE.md`、`DECISION_LOG` P8C-1…P8C-6。本修订只改文档，未写产品代码/测试/迁移，未合并/未 push。

修订记录：2026-12-09 按 P8 组级 L3 R1/R2/R3 失败与用户批准第 4 次 L3 更新「P8 执行现状」：R1 测试漂移 + FL-05/FL-09（修复 `358f772d`）、R2 owner 目录首屏/共享状态（修复 `a550701c`）、R3 API 单测全局命名锁共享状态（T23 `a157457c`，P8 分支 `e309be31`），均测试侧、无新增产品缺陷；用户批准 B 重建候选 R4 执行第 4 次完整 L3（预算例外，登记 `DECISION_LOG` P8C-9），失败不再自动第 5 次；未合并/未 push。详见 `docs/P8_ACCEPTANCE.md`、`DECISION_LOG` P8C-7/8/9、`TEAM_TEST_GOVERNANCE` §17.5。

修订记录：2026-12-10 按 P10 LIST-DEFAULT-VIEW requirements 门禁登记「P10 组级 L3 与合并候选冻结」到「验证与证据」：P10 子批（P10-1 公共能力 / P10-2 10 页接入 / P10-3 测试与设计审计）只做冒烟 + 定向验证，禁止完整 test/E2E；全部子批 + 独立验证/评审 + 设计理念审计通过后，在含 **P6+P7+P8+P9+P10** 累计代码 + 全部 closeout docs 的候选 SHA 上跑一次完整组级 L3（主/目录分别、`retries=0`、`workers=1`、独立临时库、先清端口与 `maozhi_test_*`）；closeout 文档必须在候选 SHA 内，L3 通过后不得再追加任何提交（含 docs）；失败冻结/分类/隔离，repeat5 不覆盖首次失败，修复落新 SHA 后重做完整组级 L3；同 SHA 同条件一次、每批默认最多 2 次、第 3 次须队长/用户批准；**L3 通过 ≠ FL 关闭 ≠ 可合并**，合并仍需用户明确批准。P10 **Web-only**：无 API/契约/迁移/权限/写链变化（迁移 114/最新 057），保持 **38 path / 14 hideInMenu / 侧栏 22 / 报表分析 7**，不做逐字段默认/静默记忆/组织级/跨设备默认。详见 `docs/LIST_DEFAULT_VIEW_SPEC.md`、`docs/TEAM_TEST_GOVERNANCE.md` §20、`docs/DECISION_LOG.md` P10-1…P10-14、`docs/WEB_UX_SPEC.md` §14.15。本修订只改文档，未写产品代码/测试/迁移，未合并/未 push。

修订记录：2026-12-11 按 P11 资料与配置 requirements 门禁登记「P11 组级 L3 与合并候选冻结」到「验证与证据」：P11-1（分组 + 基础资料 + `/configuration` 壳与迁移 058）/ P11-2（业务配置：业务字典/字段配置/编号规则）/ P11-3（条码目录查询优先 + 管理目录）三卡同分支串行，只做冒烟 + 定向验证；`apps/web/config/`、`apps/web/src/pages/`、`apps/web/src/components/` 触发 impact-map `all` 时子批改用合同定向 spec 集；组末在含 **P6…P11** 累计代码 + 全部 closeout docs 的候选 SHA 上跑一次完整组级 L3（主/目录分别、`retries=0`、`workers=1`、独立临时库、先清端口与 `maozhi_test_*`）；closeout 文档入候选、**L3 通过后不得再追加任何提交（含 docs）**；失败冻结/分类/隔离、repeat5 不覆盖首次失败、修复落新 SHA 后重做完整 L3；同 SHA 一次、每批默认最多 2 次、第 3 次须批准；**L3 通过 ≠ FL 关闭 ≠ 可合并**。范围：唯一迁移 **058**（字典表 + 导入扩展，P12 顺延 059）；「资料与配置」3 项、预期 **39 path / 15 hideInMenu / 侧栏 22 / 报表 7**；**打印配置（B9 `/print-config`）不在本批**；不改库存/单据/审计/条码发布/编号发号写链，不新增角色/权限点。详见 `docs/TEAM_TEST_GOVERNANCE.md` §21、`docs/DECISION_LOG.md` P11-1…P11-20、`docs/MASTER_CONFIG_TEAM_ALIGNMENT.md` §6、`docs/IMPLEMENTATION_PLAN.md`「P11 资料与配置」。本修订只改文档，未写产品代码/测试/迁移，未合并/未 push。


修订记录：2026-12-11 按 P12 系统管理/账号身份/Web 壳 requirements 门禁登记「P12 组级 L3 与合并候选冻结」到「验证与证据」：P12-1（账号身份后端：渠道 TTL、OpenID 绑定表 059、重置解绑、队列账号、审计）/ P12-2（系统管理 IA：3 入口、账号独立页）/ P12-3（系统维护 4 tabs/URL、默认健康、高级危险区）/ P12-6（Web 壳：208/64 六组、浮层、环境标识 topbar、面包屑带组）只做冒烟 + 定向验证；**P12-4 小程序端侧、P12-5 PDA 端侧冻结，不在本批**；**B9 打印配置排除**。组末在含 **P6…P12** 累计代码 + 全部 closeout docs 的候选 SHA 上跑一次完整组级 L3（主/目录分别、`retries=0`、`workers=1`、独立临时库、先清端口与 `maozhi_test_*`）；closeout 文档入候选、**L3 通过后不得再追加任何提交（含 docs）**；失败冻结/分类/隔离、repeat5 不覆盖首次失败、修复落新 SHA 后重做完整 L3；同 SHA 一次、每批默认最多 2 次、第 3 次须批准；**L3 通过 ≠ FL 关闭 ≠ 可合并**。范围：唯一迁移 **059**（`account_wechat_binding`，118 文件/59 组）；**40 path / 15 hideInMenu / 侧栏 23（2/2/6/7/3/3）/ 报表 7**；baseline `master 2cd9ae8c`；工作区 `.local/p12-work` / 分支 `codex/p12-system-mgmt`；不改库存/单据/审计写链、不改库存切换业务口径/API/写链、不新增角色/权限点；主工作区未改、不合并/不 push。详见 `docs/TEAM_TEST_GOVERNANCE.md` §22、`docs/DECISION_LOG.md` P12D-1…P12D-18、`docs/SYSTEM_MGMT_P12_PLAN.md`。本修订只改文档，未写产品代码/测试/迁移，未合并/未 push。

<claude-mem-context>
# Memory Context

# [maozhi-acrylic-wms] recent context, 2026-12-04 10:20pm GMT+8

No previous sessions found.
</claude-mem-context>
