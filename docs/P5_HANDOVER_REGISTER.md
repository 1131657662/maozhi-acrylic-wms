# P5 多货主现场作业与月结交接登记

> 登记日期：2026-12-05。来源为用户提供的三份 Web 补充开发材料。
> 本文件是 **P5 批次的登记与交接索引**，不替代专项规格；实现前仍按 `AGENTS.md` 完成每批「本批理解」。
> 当前范围：**Web 管理端及配套后端 API**。PDA、微信小程序暂缓；积木报表 B9 暂缓集成。

## 1. 交接材料与使用方式

| 文档 | 用途 | 状态 |
|---|---|---|
| [MULTI_OWNER_WORKFLOW_PROPOSAL.md](MULTI_OWNER_WORKFLOW_PROPOSAL.md) | **主交接稿**；第 1、2、4、5 节为已审定规则与验收例，第 6 节为待定项 | 主流程已审定，可分批实施 |
| [MULTI_OWNER_CAPABILITY_AUDIT.md](MULTI_OWNER_CAPABILITY_AUDIT.md) | P5-0/P5-3 对照：货主商品搜索、计量、实发与库存一致性、独立条码目录 | 审查报告；含已复现缺陷与建议 |
| [WEB_OPERATIONS_DESIGN_REVIEW.md](WEB_OPERATIONS_DESIGN_REVIEW.md) | 进出仓之外的页面：工作台跳转、盘点实重、跨月余量、月结、审计、恢复 | 评审建议，按批次采用 |
| [DEVICE_ENDPOINT_SPEC.md](DEVICE_ENDPOINT_SPEC.md) | 双端功能对等、整趟离线、交接规则 | 已生效；实施暂缓 |
| [HANDHELD_PAGE_REVIEW.md](HANDHELD_PAGE_REVIEW.md) / [HANDHELD_STORYBOARD.html](HANDHELD_STORYBOARD.html) | 双端逐页设计稿/并排图稿 | **页面布局评审稿，未定稿** |
| [PRINT_SPEC.md](PRINT_SPEC.md) §「货主月度对账单」 | 月单取数、跨月余量、原版保留 | 需求已确认，B9 暂缓 |
| [HANDHELD_CHANGE_VERIFICATION.md](HANDHELD_CHANGE_VERIFICATION.md) | 闭环核验与补查证据 | 核验记录 |

## 2. 前置顺序

| 顺序 | 批次 | 状态 |
|---|---|---|
| 1 | **P3-1** `stock → stock_aggregate`、`product_id` 键、`stock_legacy` | 已完成并合并 `1041addc`；050 已应用预览 |
| 2 | **P3-2** 完整 `StockBalance`、删除 `stock` 兼容视图、`stock_legacy` 退出日常读 | 已完成并合并 `1704078a`；051 已应用预览 |
| 3 | **P5-0** 实账一致性 | 已完成并合并 `c76e15f0`；052 已应用预览 |
| 4 | **P5-1** 趟次、改货与余量 | **已完成并合并 master `335a2178`（2026-12-06）；053 已应用预览（trips=8，库存指纹 126/4637/1393.1562、legacy 1、journal 846、bucket 0）**；见 [P5_1_ACCEPTANCE.md](./archive/acceptance/P5_1_ACCEPTANCE.md)、[P5_1_SPEC.md](P5_1_SPEC.md)、[P5_1_DESIGN.md](./archive/design/P5_1_DESIGN.md) |
| 5 | **P5-2** 跨月余量与货主对账 | **已合并 master `47a837a7`（2026-12-07，--no-ff）并 push；L3 R3 通过（产品 `bfd5e1b2`，测试 `c53d3057`；单测 993/993、主 456/456、目录 20/20、flaky 0）；054 已应用预览（2026-12-07，用户批准）；FL-17/FL-18 已关闭**；验收 [P5_2_ACCEPTANCE.md](P5_2_ACCEPTANCE.md)、规格 [P5_2_SPEC.md](P5_2_SPEC.md)、设计 [P5_2_DESIGN.md](P5_2_DESIGN.md) |
| 6 | **P5-3** 货主能力档案与独立条码目录 | **已合并 master `912ccc5d`（2026-12-07，--no-ff，FL-09 例外）并 push；L3 R3 @d6a8ee57 单测 1004/1004、目录 20/20、主套件 461/463（仅既有 FL-09）；R2 共享状态失败已修复未复现；FL-09 保持 OPEN（例外≠关闭）；055/056 未应用预览；下一批 P6**；见 [P5_3_SPEC.md](P5_3_SPEC.md)、[P5_3_DESIGN.md](P5_3_DESIGN.md)、[P5_3_ACCEPTANCE.md](P5_3_ACCEPTANCE.md)、`DECISION_LOG` P53-1…19 |
| 7 | Web 全页面串联验收 | 最后 |

专项规格：[P5_0_SPEC.md](P5_0_SPEC.md)（实发空白/未装/待补重量、003→006、归行）、[P5_1_SPEC.md](P5_1_SPEC.md)（趟次/多趟/换车、计划取消/新增规格/加量、结束行待发、006 待归行与加行）、[P5_2_SPEC.md](P5_2_SPEC.md)（业务月月单/版本/快照重印/趟级更正/硬关账分离）、[P5_3_SPEC.md](P5_3_SPEC.md)（货主能力、独立目录、同货主同商品双计量）。

## 3. P5-0 实账一致性（先修会记错账的问题）

| 项 | 要求 | 验收例 |
|---|---|---|
| 实发缺项 | 未填实发量不得自动补 0；区分「本车不发」「已装但实重未定」「实际包吨已齐」 | 余额 1 包/301kg，只填 1 包、吨位留空不得算成 0 包/301kg |
| 未装行 | 明确未装的行不得生成库存变化，也不得因该行盘点暂停挡住其他行发货 | 原单 A/B，只发 A；B 暂停时 A 可发 |
| 同品多行 | 扫码/作业归回原计划行，不按商品汇总平摊；同包不得有效归两个收货方 | 合同乙扫一包，甲显示零；乙行已扫记录选到甲行须提示原行不符 |
| 件重更正 | 合计包吨相同也必须逐桶比对；299/300/301 各 1 包改 300×3 要留下每桶差额 | 三桶件数变化，净变动为零 |
| 商品下拉 | 按当前货主过滤，不跨货主选商品 | 同名商品只出现当前货主 |
| 盘盈归属 | 全仓盘盈发现行归实际货主，不回退默认货主 | 非默认货主盘盈后库存货主正确 |
| 工作台 | 待确认入库/待继续发货分项计数与跳转一致；今日收发按入账时间追到明细 | 0 入库、1 部分发货，点出库只见该 1 笔 |
| 小程序查车 | 连续改搜时旧请求不得覆盖新车号 | A01 响应晚到，输入框 B02 时不得显示 A01 |

边界：只修实账与归行，不改变「Web 唯一确认」「扫码只作作业结果」红线；不改桶键/报表口径。

**小程序查车延期边界（P5-0-D1，OPEN）：** 该缺陷在微信小程序页面层，P5-0 只保证后端查询接口语义正确，不在本批修小程序；小程序解冻/P4-2 时按原复现例修复并验收。P5-0 验收报告单列此延期，不冒充已修。详见 [P5_0_SPEC.md](P5_0_SPEC.md) §7。

## 4. P5-1 趟次、改货与余量

- 一张通知可分多趟提货；同车不同收货方分单；换车、取消原行、追加规格/数量保留原单关系。
- 一趟通常一人负责，偶尔接班；Web/API 与设备规格覆盖原趟交接。
- 上游明确取消某行尾数：**开单仓管员**在 Web 选中原计划行，填原因并「结束本行待发」，无需管理员审批；记录操作人/时间/取消量；不改已确认实发、不产生库存流水；其他行继续待提。
- 整单短关仍按现有管理员权限。
- 空车换车：收到新车号后原单换车，保留旧车号记录；已发过的趟次分别保留车号、日期、数量。
- 待补重量：某行已装但实重未知，整趟存「待补重量」，保留已记明细，补齐后一次确认。
- 本批做 Web + API；PDA/微信实施仍冻结，只做规格与接口兼容。

## 5. P5-2 跨月余量与货主对账

- 业务月对账与内部硬关账分开。
- 11 月通知 100 包、已确认实发 96 包、余 4 包 12 月提：11 月月单只列 96 包；4 包挂原单；12 月实际提走再计。
- 取消的 4 包走「结束行余量」；明确下月提的 4 包保留待提。
- 月单按业务月、货主、已确认事实取数；保留原版及更正版，可重印；停用货主可查原月单；入库+出库双方向（本批验收以出库为主）。
- 按趟更正只影响该趟；不改其他趟日期、车辆、流水和月单；多趟整单日期更正 422，须按趟更正。
- 内部硬关账只阻断本月已发生待入账（待确认入库/活动趟/待归行/未关闭会话）；余量待提只提示、不阻断。
- 积木 B9 暂缓；先定取数合同、版本和原版重印；正式样张后接；`/statements` 为报表分析组独立第 7 入口，不并入 P9 六报表。

## 6. P5-3 货主能力档案与独立条码目录

- 按货主配置：商品字段/展示、搜索、计量方式、现场作业入口、字段必填与可见性。
- 同一货主不同来货可用不同计量方式；商品级覆盖。
- 条码目录按货主独立导入/版本/解析；不同货主同码可并存；不通用截前三位。
- 用第三家真实货主验收，不能写死「中新扫码、加成选重」。
- 目录只供查资料；库存仍以 Web 确认的业务数据为准。
- **货主简称**：目前是开发建议，数据库无字段；列入 P5-3 评审，不在本登记中视为已确认。
- 同货主同商品两次来货不同计量（包/吨 + 件重）的 API/库存分层验收见 [P5_3_SPEC.md](P5_3_SPEC.md) §5.4，验收例 P53-A1…A7。

**2026-12-07 t1 收口（规格/设计完成，未实现）**

- 规格细化：[P5_3_SPEC.md](P5_3_SPEC.md)；设计：[P5_3_DESIGN.md](P5_3_DESIGN.md)；决策：`DECISION_LOG`「P5-3」P53-1…17。
- **迁移**：拆 **055**（货主能力档案：`owner_capability_versions`/`owner_capability_heads` + 入库/出库单 `capability_version_id`）与 **056**（条码目录 owner 化：`catalog_versions.owner_code/owner_version_no/is_legacy/capability_version_id`、`catalog_owner_heads`、`catalog_entries.product_id/source_product_code`、旧 `catalog_head` 冻结为只读 `catalog_legacy_head`）。现有全局目录**不自动归属**，保持 legacy 只读；管理员可“复制为货主候选”后正常发布，原版本/原文件/扫描事实不变。**P12-1 迁移从 055 顺延 057+**。
- **能力档案**：每货主连续版本 + 当前 head/revision；保存即生效、版本不可变、无回滚；新单绑定建单时版本，旧单不回改。字段可见/必填/可搜索/导出（只收紧）、搜索展示顺序、计量默认+允许+商品覆盖、现场默认、目录启用/列映射/单位/完整码解析。
- **双计量**：A1–A7 以验证现有聚合层/桶层写链与合计为主；本批只修“新行默认未接货主能力”“出库看不到两层可用量”“allowed 未校验”，不改库存键/桶键/`stock_journal`/报表默认口径。
- **独立目录**：同货主完整码唯一、不同货主同码并存、按货主连续版本/原文件/旧版回放；Web 只供查资料/预填，不写库存；不截前三位。
- **页面**：不新增侧栏/路由，保持 P5-2 后 32 path / 18 侧栏 / 报表 5 项；能力配置挂货主页签“作业设置”抽屉，目录按货主是 `/catalog` 页内选择器。
- **验收**：P53-A1…A11 + P53-B1…P53-B7（能力/目录/权限/审计）+ P53-M1/P53-M2（055/056 up/down/回放）；第三家为合成数据、全部经配置/API 建立，不写死中新/加成。
- **未做**：产品代码/测试/迁移、055/056 预览应用、合并/push。

**2026-12-07 t7 集成收口（L3 R1/R2/R3 均未通过硬门禁，不可合并）**

- 验收：[P5_3_ACCEPTANCE.md](P5_3_ACCEPTANCE.md)；失败证据 `.local/evidence/p5-3-t7-l3-r1/`、`p5-3-t7-l3-r2/`、`p5-3-t7-l3-r3/`（不进 Git）；测试台账 `.local/p5-3-test-ledger.md` §10–§15。
- 产品/迁移/契约/Web 字节 **`55474a6a`**（T16 Web 修复）；测试 **`d6a8ee57`**（T19 + T21）；运行期他人 docs-only `79140999`（P53-19）不计入产品字节；worktree 干净、未合并/未 push（分支基于 `1f81cd9d`，领先 origin/master `92f2521` 16 个提交，R3 收口 docs 前）。
- **L3 R1 未通过**（`55474a6a`）：完整单测 **tests 1004 / pass 978 / fail 26 / exit 1**；26 条为旧迁移链/旧库契约测试（T19 `b86d65c7` 修复、T20 pass）；P5-3 功能套件全部通过；E2E 未运行。
- **L3 R2 未通过**（`b86d65c7`，产品/迁移/契约/Web 字节仍 `55474a6a`）：完整单测 **1004/1004 通过（exit 0，58.8 分钟）**；完整 E2E 主套件 **417/463（46 failed，flaky=0，exit 1，69.4 分钟）**，目录套件运行至 **9/20 被会话额度中断、未完成**。首败 `p5-1-trips-plan`（6/7）后级联；**归类共享状态/测试隔离**：`owner-filter.spec.ts:34-39` 永久改共享货主 `preferred_measure_mode=piece_weight`（P1-3 时仅展示列），P5-3（P53-4）起成为新单默认 → 缺桶 422/桶 UI 超时；`p5-3` spec 3 条 `CATALOG_PUBLISH_BLOCKED`（独立 7/7 通过）。隔离：`p5-1` 单跑 **7 passed**；`owner-filter→p5-1` **5 failed/18**（确定性）。失败用例 trace/截图目录被随后隔离运行 `outputDir` 清理覆盖，已如实记录。
- **L3 R3 未通过硬门禁**（`d6a8ee57`，产品/迁移/契约/Web 字节仍 `55474a6a`；T21 修复经 T22 pass；按 T7 派发合同执行第 3 次常规 L3）：完整单测 **1004/1004 通过（exit 0，56.3 分钟）**；完整 E2E **目录 20/20 通过（exit 0，flaky 0，6.0 分钟）**、主套件 **461/463（2 failed，flaky 0，exit 1，57.3 分钟）**，失败仅为既有 **FL-09** `list-ux-a-resize.spec.ts:50` inbound 51 ms/outbound 55 ms 长任务超 50 ms；R2 共享状态级联未复现（p5-1/p5-3 spec 均通过）；FL-09 隔离 repeat5 **10/10 通过、未复现**，保持 OPEN。汇总 `ok=false`、`exitCode=1`；未同 SHA 重跑、未用 retries。
- **A/B/M 证据**：T4 L2 独立验证（@`0ee46b9b`：A1–A11/B1–B7/M1/M2 全 PASS）+ T15/T13/T17/T22 评审 pass + L3 R3 单测中 P5-3 套件全绿且 p5-3 E2E 在全量顺序通过；不替代 L3 硬门禁。
- **下一步**：① 队长/用户决定既有 FL-09 是否按例外处理；② 用户明确批准 055/056 预览应用；③ 用户明确批准合并/push（`--no-ff`）；L3 未通过期间不得合并。
- **055/056 预览未应用**：预览库 `maozhi_preview_ee33f6c8441a55c0` `schema_migrations` 54 条（末条 `054_p52_owner_statements`），无 `catalog_owner_heads`/`catalog_legacy_head`/`owner_capability_*`；服务仍 P5-2 树（`X-Preview-Head=94815dcc`）；指纹 126/4637/1393.1562、journal 846、bucket 0 未变。生产/实体设备未验收。

## 6.1 旧 P5 编号到新批次的任务去向

`MULTI_OWNER_SPEC` §15.5 的旧 P5-1…P5-5 是“报表/盘点/对账/迁移演练”编号，与 2026-12-05 新审定的 P5-0…P5-3 **不是同一套编号**。去向如下，避免开发按旧号重复排期：

| 旧编号 | 旧内容 | 新归属 | 状态 |
|---|---|---|---|
| P5-1 | 报表/看板按货主与层重构、筛选与导出 | P3-2（读模型统一）+ P5-2（月单/跨月） | 报表已并入实桶；跨月月单归 P5-2 |
| P5-2 | 盘点按货主/桶层、同仓串行/锁整仓、调整与差异回写 | P3-0e（桶层/循环盘点）+ P5-0（盘点不挡实发） | 已实现桶盘点/循环盘点；实发挡行归 P5-0 |
| P5-3 | 库龄/周转/对账等式、性能与索引、10 货主隔离样本 | P3-2（读模型）+ P5-2（月单核对）+ P5-3（第三家货主） | 库龄/周转已并入实桶；第三家验收归 P5-3 |
| P5-4 | 迁移校验工具、默认货主数据审计、切换运行手册演练、文档收口 | P1-5/P3-1（已完成部分）+ P3-2（读模型收口） | 迁移校验/演练已有记录；剩余文档随 P3-2/P5 收口 |
| P5-5 | 切换/回滚演练两次、总验收 | P3-1/P3-2（库存底座）+ 最后 Web 全页面串联验收 | 未完成；不得因旧编号存在而重复建批 |

规则：旧编号保留在 `MULTI_OWNER_SPEC` 历史中，不删除；新批次以 P5-0…P5-3 为准，旧 P5-1…P5-5 只作去向追溯。

## 7. 待定项（审定稿 §6）

| 时机 | 待定 |
|---|---|
| Web 开单样例 | 原单只给吨数时，均重反推包数是否可由经办人采用为正式计划量 |
| 库存实账 | 最后一包发完后的「0 包仍有重量」尾差由谁处理、如何交接 |
| 月末首份单前 | 货主正式月单列名/分组/单位/批号等级小计/合计/交付格式（P5-2 只定数据合同/版本/快照，B9 样张后定）；~~内部硬关账对仅有未来待提余量的处理~~ **已定（P5-2）：只提示、不阻断** |
| 双端走查 | M71 离线同机换人身份切换、换机衔接最后一包；查不到条码/件重后的责任与原因登记 |
| P5-3 货主简称 | 是否新增“货主简称”字段与迁移；本批不加，界面仍只显示货主名称/联系人+地址。 |
| P5-3 旧全局目录归属 | 是否对可证明单一货主的旧版自动归属；本批默认不归属，只提供“复制为货主候选”。 |
| P5-3 第三家真实数据 | 本批只用合成第三家；真实货主目录/标签到达后另做样本核对与字段/单位确认。 |

## 8. 登记规则

1. 本文件只登记 P5 范围、顺序、验收例和待定项；字段级 DDL/API/页面另写专项规格。
2. P5-0…P5-3 每批开工前先做「本批理解」，列现状、改动、页面/接口、验收例、留到下一批。
3. 不把 `MULTI_OWNER_CAPABILITY_AUDIT`/`WEB_OPERATIONS_DESIGN_REVIEW`/`HANDHELD_PAGE_REVIEW` 的评审建议直接当已确认需求；需逐条评审后进批次。
4. PDA/微信小程序、积木 B9 未解冻前，不写端侧实现、不接积木。
5. 任何新决定仍同步 `DECISION_LOG` 与对应专项规格；本文件不是决策台账。

## 9. P6-1 交接登记（2026-12-08）

- **P5 已全部收口**（P5-0…P5-3 均已合并 master；见 §2 表）；P6-1 库存三页已在独立 worktree `.local/p6-1-work`（分支 `codex/p6-1-stock-three-pages`，基线 `master@0f24d78f`）完成实现与评审，产品字节 **`dfb139fe`** + T15 测试修复 **`99eee3a1`**，未合并/未 push。
- P6-1 交付：`/stock` 概览、`/stock/query` 查询、`/stock/as-of` 截止三独立路由/侧栏项；旧 `/stock?...` replace 到 `/stock/query?...`；概览 4 KPI/每仓卡/最近 6 变动/提示；查询完整承接 + 仓库条/全筛选汇总/当前页合计/层视图；截止独立 URL/分页/仓库汇总/三 Tabs/待确认不计合计/负数标签；**34 path / 12 hideInMenu / 20 侧栏 / 5 报表**；无迁移、不改库存读模型/写链/权限。
- **L3 R1 未通过**（`dfb139fe`）：完整单测 tests 1010 / pass 1009 / fail 1（exit 1，55.2 分钟），唯一失败 `apps/api/tests/report-interactions.test.ts:108` 旧 `/stock?...` 断言；T15 `99eee3a1` 已修复（仅该测试）。
- **L3 R2 未通过**（`99eee3a1`，第 2 次常规 L3）：单测 **1010/1010 pass（exit 0，54.2 分钟）**；E2E **目录 20/20 pass（exit 0，5.7 分钟）**、**主套件 470 passed + 4 failed / 474（flaky 0，exit 1，55.8 分钟）**。4 条均为测试侧：`p5-2-owner-statements.spec.ts:153` 路由计数 32、`stock-layers.spec.ts:197` 与 `web-list-states.spec.ts:97` 旧空态文案、`web-exports.spec.ts:83` 240 行被 `stock-three-pages` fixture 行（246）污染（隔离 1/1 通过）；未发现产品回归。
- **L3 R3 未通过**（`d8984ce2`，用户批准的第 3 次常规 L3）：T17 修复 R2 的 4 个测试侧问题（仅 `tests/e2e/`）。单测 **1010/1010 pass（exit 0，54.6 分钟）**；E2E **目录 20/20 pass（exit 0，5.7 分钟）**、**主套件 472 passed + 2 failed / 474（flaky 0，exit 1，56.0 分钟）**。2 条为环境/测试时序 flaky：既有 **FL-05** 复发（`inbound-list-toolbar` 焦点）+ 新增 **FL-19**（`stock-as-of` waitForResponse 超时）；隔离均 **5/5 未复现**，按关闭标准不关闭；无产品回归证据。**不可合并、未合并/未 push**；3 次自动 L3 已用尽，失败不再自动第 4 次；后续须用户决定 FL-05/FL-19 例外或新修 + 批准第 4 次 L3。验收 [P6_1_ACCEPTANCE.md](P6_1_ACCEPTANCE.md)、测试台账 `.local/p6-1-test-ledger.md` §2.2。
- 055/056 已应用本地预览（schema 56/末条 056；预览服务仍 P5-3 树 `dd1ad146`，P6-1 未预览）；P6-1 无迁移；生产/实体设备未验收。

- **2026-12-08 合并收口**：用户批准 FL-05/FL-19 例外，P6-1 已合并 master **`86846e87`**（--no-ff）并 push；L3 R3 单测 1010/1010、主 472/474、目录 20/20；FL-05/FL-19 保持 OPEN；3 次 L3 用尽；055/056 预览已应用，P6-1 预览未重建；下一批 P6-2。

## 10. P6-2 交接登记（2026-12-08）

- **P6-2 异常包台账**在独立 worktree `.local/p6-2-work`（分支 `codex/p6-2-exception-ledger`，基线 `master@f7838307`）完成实现与评审：T1 `b31971b0`/`70eb0d67`（docs）、T2 `923cf0b2`（057 + 后端/契约）、T3 `90cb3710`（Web + E2E），最终稳定 SHA **`90cb3710`**，**未合并/未 push**。
- 交付：`/exceptions` 台账重做（tabs 全部/已登记/已作废写 URL；默认本月 + 仓库/原因快捷 + 高级货主/商品关键词 + 生效 chips；有效包数汇总只计未作废；7 列 + 次行 + 单行展开；admin「更多→作废」500px 抽屉、operator 无入口；登记抽屉 720px 两列/原因不预选/`other` 必填/日期禁未来）；历史商品名/规格用 `productNameSnapshot`/`productModelSnapshot`；`productKeyword` 匹配快照名/编码/规格且 `\`/`%`/`_` 字面；作废审计 before 完整原行；**仍 34 path / 12 hideInMenu / 20 侧栏 / 5 报表**；零库存副作用。
- **迁移 057**（`exception_packages.product_model_snapshot`，up 加列 + 按 `master_products.model` 回填、down 只删列、`p62Ready` 旧库 409）**未应用本地预览/样本库/生产**；如需预览验收须用户单独批准应用 057 并重建预览。
- L2：T4 定向 API 4/4 + 定向 E2E 3/3 + 探针 + 独立指纹/审计脚本 + preflight/build 0；T5 后端/契约/迁移评审 pass；T6 Web/UX/IA 评审 pass（3 条 low 非阻断：默认月 chip 关闭无可见效果、重置连带清 status、docs spec 名滞后——后者 T7 已 docs-only 修正）。
- **L3 @ `90cb3710` 通过**：完整单测 **1011/1011 pass（exit 0，58.3 分钟）**；完整 E2E **主套件 474/474 + 目录套件 20/20，failed 0/flaky 0，2/2 exit 0**；`retries=0`、未同 SHA 重跑。**L3 通过 ≠ FL 关闭 ≠ 自动授权合并**；FL-05/09/11/13/14/19 状态按台账保持。验收 [P6_2_ACCEPTANCE.md](P6_2_ACCEPTANCE.md)、台账 `E2E_FLAKE_LEDGER` R36、`.local/p6-2-test-ledger.md` §7。
- 预览（T7 只读）：health 200、`/exceptions` 200；`X-Preview-Head=c8c1a109`（P6-1 树，P6-2 未重建预览）；预览库 schema 56 条、末条 056、`exception_packages` 0 行且无规格快照列（057 未应用）；指纹 126/4637/1393.1562、journal 846、bucket 0、inventory_operations 16 未变。

- **2026-12-08 P6-2 合并收口**：L3 @90cb3710 单测 1011/1011、E2E 主 474/474、目录 20/20，failed=0/flaky=0；合并 master **`cbc52248`**（--no-ff）并 push；057 已应用本地预览（schema 57/末条 057，product_model_snapshot，exception_packages 0 行）；/exceptions 200；库存指纹不变；下一批 P6-3。

## 11. P6-3 交接登记（2026-12-08）

- **P6-3 循环盘点列表/日程**在独立 worktree `.local/p6-3-work`（分支 `codex/p6-3-cycle-list`，基线 `master@6ade3a90`，P6-2 已合并、057 已应用预览）完成实现、独立验证与评审：T1 `6aa62970`（docs：`P3_0E_SPEC` §16、`CYCLE_COUNT_EXCEPTION_REDESIGN` §11、`DECISION_LOG` P63-1…12）、T2 `379d61ec`（Web + E2E）、T6 `59b1667e`（仅 `product-code-hidden` 测试 +3/−1），最终稳定 SHA **`59b1667e`**；L3 R2 原始 474/477 经用户性能例外接受，**P6-3 验收通过；未合并/未 push，合并需用户另行批准**。
- 交付：`/cycle-counts` 重做——顶部日程卡用 `/cycle-counts/due` **全部 items** 列全部启用仓库三态（已到期/未到期/未安排、空值 `—`、6 列、行内新建预填、卡片内滚动/表头固定、无逐仓 Alert、不进工作台待办）；列表 **8 列**（单号/仓库/范围/盘点日期/实盘进度含锁定格/差异/状态/操作；范围第二行层/周期、进度第二行锁定格、差异两行；创建人/时间默认隐藏）；状态 tabs 写 URL（全部无 `status`、不做计数、切 tab 保留筛选/pageSize）；仓库/层/周期三快捷 + 高级日期/单号 + chips/清空/非法回退；进行中「更多→作废」480–520 抽屉二次确认、无行内红字；720px 四段新建抽屉（冲突显示仓库名称不显示编码并禁用提交、日期禁未来、409 兜底）；日程/列表独立空错加载；admin/operator 同权。**仍 34 path / 12 hideInMenu / 20 侧栏 / 5 报表**；不改 API/契约/迁移/库存锁语义/权限；P6-4 详情/读数不做；P6-3 **无迁移**。
- L2：T3 定向 E2E 5/5（新 3 + 旧 2）、路由计数 1/1（34/12/20/5）、定向 API 5/5、独立探针（1440 表内 1136/1136、1280 1002/976、8 表头）；T4 Web/UX/IA 评审 pass（3 条 low 非阻断：1280 26px 与 §16.3 列宽算术冲突、`ellipsis` 无 Tooltip、旧库 409 文案 049 实为 P3-0e）。
- **L3 R1 @ `379d61ec` 未通过**：完整单测 **1011/1011 pass（exit 0，58.5 分钟）**；完整 E2E **主套件 476 passed + 1 failed / 477（flaky 0，exit 1，60.5 分钟）+ 目录套件 20/20（exit 0，6.1 分钟）**，总 exit 1；唯一失败 `product-code-hidden.spec.ts:20`（共享库分页，测试侧），隔离 repeat5 5/5 通过；T6 `59b1667e` 仅测试修复（过滤式定位，UUID 断言未放宽）。证据 `.local/evidence/p6-3-t5-l3-r1/`。
- **L3 R2 @ `59b1667e` 原始未全绿、用户性能例外接受**：完整单测 **1011/1011 pass（exit 0，58.8 分钟）**；完整 E2E **主套件 474 passed + 3 failed / 477（flaky 0，exit 1，60.3 分钟）+ 目录套件 20/20（exit 0，6.3 分钟）**，总 exit 1；3 条失败为 `longtask >50ms`：b6i4 **58 ms**、list-ux inbound/outbound **51/51 ms**；隔离两条 spec ×5 共 20 次 **9 passed / 11 failed**，归类环境/性能阈值（FL-09 同族，新增 FL-20 观察）。**用户 2026-12-08 按 1–8 ms 性能/环境例外接受，P6-3 验收计为通过；原始 474/477 保留、不写成全绿、FL 不关闭、阈值不改。** 失败冻结 `.local/evidence/p6-3-t7-l3-r2/`；`retries=0`、未同 SHA 重跑、未自动加跑第 3 次。FL-05/09/11/13/14/19/20 状态按台账保持。验收 [P6_3_ACCEPTANCE.md](P6_3_ACCEPTANCE.md)、台账 `E2E_FLAKE_LEDGER` R38、`.local/p6-3-test-ledger.md` §2。
- 预览（T5 只读）：health/`/cycle-counts` 200；`X-Preview-Head=8678b275`（P6-2 树，P6-3 未重建预览）；预览库 schema **57 条、末条 057**；指纹 126/4637/1393.1562、journal 846、bucket 0、inventory_operations 16 未变；P6-3 无迁移，预览无需变更。
- **下一步**：用户另行明确批准后由队长 `--no-ff` 合并并同步 origin（合并前说明原始 L3 474/477 与性能例外口径）；合并后更新 `IMPLEMENTATION_PLAN`/`AUDIT_FINDINGS`。P6-4 详情/读数另批；性能阈值项继续跟踪、不因本批例外关闭。

- **2026-12-08 P6-3 合并收口**：L3 单测 1011/1011、主 474/477（3 条 1–8ms longtask 用户例外）、目录 20/20；合并 master **`7c16e0f9`**（--no-ff）并 push；P6-3 Web-only 无迁移；预览重建到 P6-3 head 3f37beee，/cycle-counts 200；FL-09/FL-20 OPEN；下一批 P6-4+P6-5 一个发布单元。
## 12. P6-4+P6-5 交接登记（2026-12-08）

- **P6-4 循环盘点详情/读数 + P6-5 仓库/商品库存详情**作为一个**合并发布单元**在独立 worktree `.local/p6-4-5-work`（分支 `codex/p6-4-5-stock-details`，基线 `master@e1fa431c`，P6-1/P6-2/P6-3 已合并、057 已应用预览）完成：T1 `5e6aa340`（docs：`P3_0E_SPEC` §17、`CYCLE_COUNT_EXCEPTION_REDESIGN` §12/§13、`STOCK_MODULE_REDESIGN_PROPOSAL` §18、`WEB_UX_SPEC` §14.9/§14.10、`DECISION_LOG` P64/P65/P6G、`TEAM_TEST_GOVERNANCE` §15）、T2 `f705199d`（后端/契约）、T3 `159df982`（P6-4 Web）、T4 `e28891e6`（P6-5 Web）、T9 `f0b58f7e`（返回来源/导出/分页/库龄 Tooltip 修复）、T8 `0d689095`（closeout docs）、`73f5946a`（L3 R1 测试侧修复）。最终子批 HEAD **`f0b58f7e`** + docs/测试收口提交；子批 L2 + 两轮评审通过；P6 组级 L3 R1 @ `d8c9890d` **未通过**（2 条测试侧失败，产品零改动），修复后在新候选 r2 上重做完整 L3；closeout 文档入候选，R2 通过后候选冻结、不再追加提交（含 docs）；**未合并/未 push，合并与预览需用户另行明确批准**。
- 交付 P6-4：`/cycle-counts/:id` 详情/读数重做——返回箭头+面包屑、4 KPI（实盘进度/差异行数/差异合计/锁定格数）、三态信息条、紧凑概览、明细未盘/已盘/有差异（零账面为附加标签，零账面实盘>0=有差异（盘盈））、聚合 9 列/桶 11 列且 1280 状态/操作可见、底部操作条（更多→作废 + 唯一 primary「核对差异并回写」）、终态只读、读数按**完整行身份**刷新（新增只读 `GET /cycle-counts/:id/lines/by-key`：聚合 2 键 `ownerCode+productCode`、桶 5 键 `ownerCode+productCode+batchId+grade+pieceWeightGrams`；409 保留输入并刷新已保存值）；只写差异、零差异不写流水、作废只释放 cell，审计沿用现有。
- 交付 P6-5：两条隐藏路由 `/stock/warehouses/:code`、`/stock/products/:code`（不新增侧栏）——仓库详情 4 KPI 全仓汇总、7 列商品表、当前页合计、库龄五档+不可归龄「— + Tooltip 原因」、最近 ≤6 变动、导出当前页、刷新、admin 行内调整/粗位置，分页走 `/web/lists/stock` 服务端 total；商品详情 4 KPI（可发负数「计划缺口」）、仓库分布 7 列、**仅实桶**件重桶明细（不显示 `batchId`/UUID，≤200 `bucketTruncated`）、待发明细只计 `open`+`partially_shipped`（`shipped`=有效已发，≤200 `pendingTruncated`）、最近 ≤6 流水、admin 调整入口；新增只读 `GET /web/stock/warehouses/:code`、`GET /web/stock/products/:code`（同一只读快照、404 中文、商品 `pageSubtotal`）；入口互链/返回来源白名单（`/stock`、`/stock/query`、两详情）保留 query/hash，无 state/非法来源才回 `/stock/query`。
- **计数与不变量**：`routes.ts` **36 path / 14 hideInMenu**、`sidebar-ia` 断言 **20 可见**、报表分析 **5 项**；业务页 34 = 20 侧栏 + 2 页头 + 12 隐藏。**无迁移**（最新仍 057，下一号 058 不动）；无库存写链/锁语义/权限扩展/新审计动作；读接口零写入；无新 UI 库/字体；库存键/桶键/流水结构/报表默认口径未改。
- 验证与评审：T5 独立验证 L2 pass（preflight/build exit 0、定向 API 27/27、定向 E2E 28/28 `retries=0`、admin/operator 探针、1440/1280）；T6 后端/契约评审 pass（OpenAPI 与 ENDPOINTS 内存生成比对同步、定向 API 28/28；4 条 low：F1 `pageSubtotal` 规格已回写 §18.5.2、F2 详情无 total 的 UI 近似、F3 `pendingOutbound` 同行多行 id 重复风险、F4 OpenAPI required 标记限制）；T7/T10 Web 评审 pass（preflight exit 0，文案/token/裸 title 0；T10 独立复跑 `stock-details.spec.ts` 8/8）。剩余 low：P6-4 一例商品两行/190、导出仍当前页 CSV（XLSX/全量登记后续）、库龄档名按吨数、查询行双击延期（需改共享 `BusinessList`）、未使用 `exportHint`/`exportDone`、既有审计「未识别」文案。
- **组级 L3**：R1 @ `d8c9890d` 单测 1018/1018 通过、E2E 主 486/488（2 条测试侧：页头单号 strict mode、仓库条内联 5 项上限）+ 目录 20/20 → 未通过；冻结证据、隔离（3/3 失败确定 / 3/3 隔离通过）、测试修复 `73f5946a`（产品零改动）后，在新候选 `codex/p6-4-5-candidate-r2` 重做完整组级 L3。按 P6G-3，R2 数字与证据只落 `.local/p6-4-5-test-ledger.md` §3 与 `.local/evidence/p6-l3-r2/`（不进 Git），通过后候选冻结；失败则冻结/分类/修复新 SHA/新候选完整 L3，`repeat5` 不覆盖首次失败。FL-05/09/11/13/14/19/20 保持 OPEN，本批不关闭任何 FL。
- 预览：仍为 P6-3 树（health/`/cycle-counts` 200；schema 57/末条 057；指纹 126/4637/1393.1562 未变）；**P6-4/P6-5 无迁移，未重建预览**；合并/预览重建需用户批准。生产与实体设备未验收。

## 13. P7-1+P7-2 交接登记（2026-12-09）

- **P7-1 工作台 `/` + P7-2 数据看板 `/dashboard`** 作为一个**合并发布单元**在独立 worktree `.local/p7-work`（分支 `codex/p7-overview-pages`，基线 `master@ab5fa4b3`，P6-4/P6-5 已合并、P6 完成；057 已应用本地预览）完成：T1 `8e50c7e2`（docs：`OVERVIEW_PAGES_REDESIGN` §9、`WORKBENCH_SPEC`「P7 总览两页最终态」、`WEB_UX_SPEC` §14.11/§14.12、`PAGE_INVENTORY`、`PRODUCT_MASTER`、`IMPLEMENTATION_PLAN`、`DECISION_LOG` P7G/P71/P72、`OVERVIEW_UI_OPTIMIZATION_PLAN` §8、`OVERVIEW_PAGES_TEAM_ALIGNMENT` §6）、T2 `398253bb`（P7-1 Web）、T3 `667d27b7`（P7-2 Web）、T4 子批独立验证 L2、T5 Web/UX/IA 评审 pass、T6 closeout docs `8061f932` + 候选 R1 `ab8b5e25`、T7 修复 `a0b334b7`、T8 候选 R2 + 组级 L3/收口。P7 分支最终 tip **`a0b334b7`**（含 T6 docs 与 T7 修复）；**未合并/未 push，合并与预览需用户另行明确批准**。
- 交付 P7-1：今天先处理摘要条（超时→待确认入库→待发货→盘点，纯导航）、4 KPI（仅今日收发带 14 天迷你线，待确认/盘点「无历史数据，不计算环比」+ `ⓘ`）、待办 2×2 每组 ≤3 条 + 查看全部 N 且组标题各带筛选、14 天趋势（Y 轴吨 4 档、X 轴 1440 7/1280 5 刻度、悬停包吨净额、汇总+每日明细）、最近操作 5 + 查看全部、车号 6 + 查看全部弹层（≤10 与上限说明）、快捷 4、专用空态、六区块骨架 + 区块级重试、数据行一行 + `ⓘ`、零「供应商」；1440 页高 1945px、1280/1440 无页面横滚、仍单 `GET /web/dashboard`。
- 交付 P7-2：本期 4 KPI + 一句结论（`comparison`/`aging` 前端派生、不新增接口、不可验证不造句）、每块一行元数据、两列重排、Top 前 5（1440 三列/1280 两列，保留 10 条与查看全部）、库龄/周转不可验证 120px 紧凑说明 + 报表入口、默认按星期负载 7 柱 + 折叠 183 日热力、单据时效紧凑、统计方式文案、页头刷新不改 URL/筛选；1440 scrollHeight 2246px、1280 2396px 且无横滚、仍单 `GET /web/analysis`。
- **计数与不变量**：`routes.ts` **36 path / 14 hideInMenu**、`sidebar-ia` 断言 **20 可见**、报表分析 **5 项**；`routes.ts`/`sidebar-menu`/`packages/contracts`/`apps/api`（含 migrations）相对 `ab5fa4b3` 零 diff；**无迁移**（最新仍 057，下一号 058 不动）；无 API/契约/路由/侧栏/权限点/审计动作；工作台不改库存/单据/审计写链，看板只读；无新 UI 库/字体。
- 验证与评审：T4 L2 pass（`check:preflight`/build exit 0、定向 E2E **35/35** `retries=0`、定向 API **7/7**、1440/1280 截图与 layout/metrics、计数 36/14/20/5）；T5 Web/UX/IA 评审 pass（独立复跑 `analysis-dashboard.spec.ts` **6/6**、重生成 metrics 2246/2396 无横滚、preflight exit 0）。T5 low 残留：①P7-2 库存周转紧凑卡被等高网格拉伸约 310px@1440（P72-5 字面 ≤160px，内容/原因/入口正确，页高与横滚合规）；②KPI 副行「上期为零/不可验证」重复「上期」；③`check:copy` 1 条 stale「口径」白名单告警（代码 0 命中）。均登记不扩修。
- **组级 L3 与候选**：R1 候选 `codex/p11-candidate`（`master@51fee3fa` + `--no-ff` 合并 `4647f177`（`b62ef185`）+ docs，`ed308695`）完整 L3 **未通过**：单测 **1043/1044**（`apps/api/tests/migration-chain.test.ts:34` 写死 4 次 down，P11 新增 058 后只回退到 055、054 表仍在；确定性测试 drift），E2E 主 **325/582**、目录 **21/22**（R1 候选 worktree node_modules 为 junction，Umi MFSU vendor chunk 解析错误 `render is not a function`；同 SHA 在 `.local/p11-work` 真实 node_modules 下 `accounts` 2/2、`catalog-handoff` 1/1 通过 → **环境归因**，不登记 FL）。T11 `a261d599` 仅修 `migration-chain.test.ts`（补 058 down，不删/不放宽；隔离 2/2、受影响链 8/8）。R2 候选 `codex/p11-candidate-r2` = `master@51fee3fa` + `--no-ff` 合并 `a261d599`（`0b2e41ce`）+ closeout docs；R2 在 `.local/p11-work` **真实 node_modules**（无 junction、清旧 MFSU cache）执行**第 2 次也是本批最后一次**完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别、`retries=0`、`workers=1`、独立临时库、先清 4313/5176/4312/5175 与 `maozhi_test_*`），先复制失败附件再隔离；按 P11-22/§21，执行数字与证据只落 `.local/p11-test-ledger.md` 与 `.local/evidence/p11-l3-r2/`（不进 Git）；**L3 后不追加提交（含 docs）**；失败冻结/分类/隔离、`repeat5` 不覆盖首次失败；**不再自动第 3 次**；**L3 通过 ≠ FL 关闭 ≠ 可合并**。
- 预览：仍为 P6 树（按队长 2026-12-09 口径；health OK、Web 200）；**P7 无迁移，未重建预览**；合并/预览重建需用户批准。生产与实体设备未验收。**下一步**：用户明确批准后由队长 `--no-ff` 合并并同步 origin；合并后更新 `IMPLEMENTATION_PLAN`/`AUDIT_FINDINGS`/预览。

## 14. P8 入库/出库页面 v3 交接登记（2026-12-09）

- **P8-L 列表与预览 + P8-F 表单与基础资料 + P8-D 详情与确认** 作为一个**合并发布单元**在独立 worktree `.local/p8-work`（分支 `codex/p8-inbound-outbound`，基线 `master@d01b3505`，P7 release unit r2 已合并、P6/P7 完成；057 已应用本地预览）完成：T1 `e565fc16`（docs：`INBOUND_OUTBOUND_LIST_REDESIGN` §14、`INBOUND_OUTBOUND_TEAM_ALIGNMENT` §6、`INBOUND_OUTBOUND_UI_OPTIMIZATION_PLAN` §6、`PAGE_REDESIGN_SPEC` P8、`WEB_UX_SPEC` §14.13、`DECISION_LOG` P8L/P8F/P8D/P8A/P8G）、T2 后端 `0b614514`（列表 `summary`/`statusCounts` + 只读 `batch-preview`，修复 `093d941c`）、T3 P8-L Web `eac4ad6c`（修复 `f3f340d8`/`099e945f`/`e9a366a9`）、P8-F Web `ec43040b`、P8-D Web `eb011ac1`（样式收口 `9532557c`/`bb6bd359`，修复 `01454156`/`0e297c79`）、T11 治理 `23f64b4b`；最终子批 HEAD **`099e945f`**。**未合并/未 push，合并与预览需用户另行明确批准。**
- 交付 P8-L：`/inbound`、`/outbound` 列表保留细列/左右冻结/列设置；默认列序 勾选→序号（48px）→单号 连续左固定，登记/建单时间前置、车号/车牌默认可见、状态/操作右固定；日期 `YYYY-MM-DD HH:mm` + 今天/昨天/本周/本月快捷（点击即查，自定义/单端 Enter/失焦提交）；状态 tabs+count（入库 5/出库 7，未识别独立 warning `statusMissing=1`）；结果条全量 `summary`（失败 `—`）、状态 tab 下「全部」计数可信、入库页脚仅一行；选中批量栏原地替换结果条（52px、零位移、8% 浅底 + 2px 内条）、批量导出沿用 ExportPanel、批量撤销一次只读 batch-preview + 840px 逐单表、清空恢复；双击/Space 720px 只读预览（仅 GET、footer 带 `listReturn`、Esc 回原行）、Enter/单号详情、返回恢复筛选/页码/滚动/选中；列表零库存写入、无确认/发货入口。
- 交付 P8-F：入库登记、新建/编辑出库 1440 三列/1280 两列；分组/行号、吸底合计+唯一主操作、草稿/提交锁/未保存/行内校验；下拉搜索/分页/空错停用/底部新建、商品 owner 过滤、切货主/商品/计量模式确认、批次空态新建、件重弹窗 100g、640px 新建抽屉保存后自动选中/回焦、联系档案单抽屉、删除/复制行、最多 50 行。
- 交付 P8-D：入库详情唯一吸底「核对并确认入库」、去空卡/重复确认、摘要六项；出库详情唯一吸底「开始本次发货」→「确认本次发货」、「完成发货」仅待发=0、短关/数量更正/撤销进更多并二次确认、首屏 摘要→商品明细/录入→本次发货→发货记录→趟次折叠、1280/1440 单栏零横滚；发货确认 840px 逐行（待发/本次实发/差异/溢发原因/本趟未装行）、footer 固定、不可遮罩关闭、提交锁/同键重试/409 保留输入；确认/发货仍是唯一库存写入点。
- **API/契约**：列表 `summary` 为当前查询全量、与 items 同一只读事务/快照（出库 documents 与 total 同口径含零明细单；吨→克 BigInt 精确）；`statusCounts` 排除 status/quickStatus/statusMissing facet；聚合失败 `summary/statusCounts=null` + ≤120 字中文 `summaryReason` + `logger.error(event/traceId/route/kind)`，行照常返回；只读 `POST /web/lifecycle/batch-preview`（web+admin、1–50 去重、逐单 allowed/token/packages/weightGrams/originalEffectiveDates/blockers、缺单不整体 404）；`batch-reverse` 逐单事务/幂等/部分成功语义未改；OpenAPI/ENDPOINTS 已重生成。
- **计数与不变量**：`routes.ts` **36 path / 14 hideInMenu**、侧栏 **20**、报表 **5**；`routes.ts`/`sidebar-menu`/auth/`migrations` 相对 `d01b3505` 无 diff；**无迁移**（最新仍 057，下一号 058 不动）；无页面路由/侧栏/权限点；无库存写链/确认口径/审计改动；读接口零写入；无新 UI 库/字体。
- 验证与评审：T18 独立验证 L2 pass（`check:preflight`/build exit 0、P8 API **5/5**、合同 E2E **8/8**、定向 44 spec **161/161** `retries=0`、1440/1280 截图、计数 36/14/20/5）；T20 复核 `093d941c` pass、T22 复核 `099e945f` pass（T19/T21 关闭 T7/T8 findings）；T10/T14 设计理念审计 **PASS**（12 张参考图逐图 aligned/acceptable deviation，B1/B2/H1–H5 关闭，无 blocker/high/principle gap）；残留见 `P8_ACCEPTANCE` §4。B7d/V4 测试侧 flaky 入正式台账；FL-09 保持 OPEN。
- **组级 L3**：T9 closeout docs 入 P8 分支后，由 `master@d01b3505` **重建** `codex/p8-inbound-outbound-candidate` `--no-ff` 合并（候选含 **P6+P7+P8** 累计代码 + docs），在其上跑**一次**完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别、`retries=0`、`workers=1`、独立临时库）。按 P8G-4，L3 执行数字、失败冻结与证据只落 `.local/p8-test-ledger.md` §L3 与 `.local/evidence/p8-l3/`（不进 Git）；通过后候选冻结、不再追加提交（含 docs）；失败终止/分类/修复新 SHA/新候选完整 L3，`repeat5` 不覆盖首次失败。**L3 通过 ≠ FL 关闭 ≠ 可合并。**
- 预览：仍为 P7 树（按队长 2026-12-09 口径）；**P8 无迁移，未重建预览**；合并/预览重建需用户批准。生产与实体设备未验收。**下一步**：用户明确批准后由队长 `--no-ff` 合并并同步 origin；合并后更新 `IMPLEMENTATION_PLAN`/`AUDIT_FINDINGS`/预览。

- **2026-12-09 组级 L3 R1 失败与测试对齐**：候选 `24ed91e4`（`master@d01b3505` + `--no-ff` 合并 P8 分支含 docs）上完整单测通过；完整 E2E 主套件 17 条失败、目录 20/20 → **L3 R1 未通过**。失败冻结 `.local/evidence/p8-l3/`；逐条隔离为 15 条**测试漂移**（P8 规格变更后旧全量 spec 未同步：明细事实 3→4、表单分组标题、状态 chips→tabs、发货明细 1100/140、入库页脚、列表 mock 缺 summary/statusCounts、切货主二次确认、车号 match=exact 提示、列表量>200）与 2 条既有 **FL-05/FL-09**，无新增产品缺陷。测试对齐 `358f772d`（仅 `tests/e2e/`，10 files +46/−28，未删断言/未放宽阈值/未加 retries）；按 P8G-5/6/8 重建候选 `codex/p8-inbound-outbound-candidate-r2`，在 R2 SHA 重做完整组级 L3（数字/证据只落 `.local`）；通过后候选冻结、不追加提交（含 docs）；**未合并/未 push，L3 通过 ≠ FL 关闭 ≠ 可合并**。

- **2026-12-09 组级 L3 R2 失败与夹具修正**：候选 `9755fe51` 上完整单测通过；完整 E2E 主套件 1 条失败、目录 20/20 → **R2 未通过**。唯一失败 `p5-2-owner-statements:445`（停用货主筛选）：全量累计 owner 超出 owner 目录首屏 `pageSize=200`，新建夹具不在虚拟列表可见候选；单独运行通过，归类**共享状态/测试数据量**（owner 目录首屏上限为既有实现），非 P8 产品回归。夹具修正 `a550701c`（仅该 spec +2：选择器内键入夹具名搜索，断言未放宽）；按 T9 合同失败处理重建候选 `codex/p8-inbound-outbound-candidate-r3`，在 R3 SHA 重做完整组级 L3；**未合并/未 push，L3 通过 ≠ FL 关闭 ≠ 可合并**。

- **2026-12-09 组级 L3 R3 失败、T23 与用户批准第 4 次 L3**：候选 `2ad4cf44` 单测 **1023/1024**；唯一失败 `p5-2-trip-date-correction`（期望 200 得 409），根因是月单生成 MySQL 全局命名锁 `p52:statement:*` 与并行 `p5-2-statements` 同月冲突；单独 3/3 通过，**非 P8 产品回归**；单测已失败，E2E 未执行，R3 未通过。T23 修复 `a157457c`（P8 分支 cherry-pick `e309be31`）改为唯一快照夹具、不占锁，原断言保留。用户批准 B：重建候选 R4 执行**第 4 次完整 L3**（P8G 预算例外；失败不再自动第 5 次）；**未合并/未 push**。

## 15. P9 报表分析组交接登记（2026-12-10）

- **P9 六报表 + `/statements` 独立保留**作为一个**合并发布单元**在 worktree `.local/p9-work`（分支 `codex/p9-reports`，基线 `master@60a55bc2`，P8 已完成）完成实现、独立验证与评审：T1 `7c431e3f`（docs：`REPORTS_PAGE_SPEC` §0、`REPORTS_UI_OPTIMIZATION_PLAN` §11、`PAGE_INVENTORY`、`PRODUCT_MASTER`、`IMPLEMENTATION_PLAN`、`DECISION_LOG` P9R-1…9、`TEAM_TEST_GOVERNANCE` §19、`AGENTS.md` P9 段）、T2 `40ea6a14`（API/契约/OpenAPI）、T3 `df21b237`（P9-1 明细+收发存）、T4 `d3d7abdb`（P9-2 流水+库龄）、T5 `f72282fd`（P9-3 周转+盘点差异）、T10 `b4497df8`（删除 monthly 过渡）、T11/T12 `9fbc4af6`（依据链接修复+复核）、T13/T14 `8531c3d2`（F-01…F-08 修复+复评）、T15/T16 `530e0d2b`（F1–F4 修复+复核）、T17/T18 `5c20918c`（N-01…N-04 修复+复评）。最终子批 HEAD **`5c20918c`**，工作区干净；**未合并/未 push，合并与预览需用户另行明确批准**。
- 交付：`/reports/details` 明细（4 KPI、关键列/原单号、对账折叠与异常展开）、`/reports/stock-summary`（5 KPI + 趋势、期初/入库/出库/调整/其他/期末/差额、`groupBy`）、`/reports/stock-ledger`（4 KPI + 12 列 + 行抽屉 + `stock-journal` 导出，复用 `/web/stock/journal`）、`/reports/aging`（4 KPI + 五档堆叠 + 不可归龄）、`/reports/turnover`（4 KPI + ≥2 完整月趋势 + 紧凑态）、`/reports/count-variance`（默认差异、盘盈/盘亏、差异包/吨、准确率、行跳盘点详情、零写）；统一报表壳/面包屑/范围条/筛选 ≤2 行/列设置拖宽持久化/相关分析；`/reports/monthly` 隐藏重定向，退役隐藏 `/stock/journal` 页面路由；`/statements` + `/statements/:id` 独立保留。
- **计数与不变量**：T9 实测 `routes.ts` **38 path / 14 hideInMenu**、侧栏 **2/2/6/7/3/2=22**、报表分析 **7**；`apps/api/migrations` 仍 **114** 个文件（最新 057），与 master 零 diff；无库存/对账写链、无权限点、无新 UI/图表库/字体。
- 验证与评审：子批只做 preflight/build + 定向 API/单测 + 定向 E2E；T6/T12 子批 L2 与 F1 复核、T7/T16 后端评审、T8/T14/T18 Web 与六页设计审计均通过（principle gap 0，无 blocker/high/medium；N-05/N-06 为 low acceptable deviation，见 `P9_ACCEPTANCE` §5）。
- **组级 L3 与候选**：T9 closeout docs 入 P9 分支后，从 `master@60a55bc2` 建 `codex/p9-candidate`，`--no-ff` 合并 `codex/p9-reports`（合并提交 `acaf7d96`）+ closeout docs（`5fafba67`）+ T19 impact-map（`7d3eaa06`）+ T21 测试 drift（`95d3c80e`）。组级 L3：**R1 `5fafba67` 未通过**（impact-map 缺 2 spec，测试侧）；**R2 `7d3eaa06` 未通过**（单测 1034/1034 通过；E2E 主 546/558、目录 19/20；7 条确定性测试 drift + FL-09/11/13 同族/共享状态/catalog teardown，无新增产品缺陷）；T21 修 7 条 drift + variance 隔离后，**用户批准 A 执行第 3 次完整 L3（预算例外，P9R-14）**，在含 T21 的新候选 SHA 上跑一次完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别、`retries=0`、`workers=1`、独立临时库、先清端口与 `maozhi_test_*`）。按 P9R-12/P9R-14，L3 执行数字、失败冻结与证据只落 `.local/p9-test-ledger.md` 与 `.local/evidence/p9-l3-r3/`（不进 Git）；L3 后不追加提交（含 docs）；R3 若仅剩 FL-09/11/13 与 catalog teardown 既有例外，按用户 A 记原始数字、不写全绿、不关 FL，候选可冻结交付；新增产品/确定性缺陷则停止；不再自动第 4 次。**L3 通过 ≠ FL 关闭 ≠ 可合并；既有例外接受 ≠ FL 关闭。**
- 预览：仍为 P8/P7 树；**P9 无迁移，未重建预览**；合并/预览重建需用户批准。生产与实体设备未验收。

## 16. P10 列表默认视图组交接登记（2026-12-11）

- **P10 LIST-DEFAULT-VIEW（显式默认视图）**作为一个**合并发布单元**在 worktree `.local/p10-work`（分支 `codex/p10-list-default-view`，基线 `master@6ade9c3b`，P9 已合并）完成规格、实现、独立验证与评审：T1 `4401a424`（docs：`LIST_DEFAULT_VIEW_SPEC`、`PAGE_INVENTORY`、`PRODUCT_MASTER`、`IMPLEMENTATION_PLAN`、`DECISION_LOG` P10-1…14、`TEAM_TEST_GOVERNANCE` §20、`AGENTS.md` P10 段）；T2 `cbb23e4b`（公共能力 + 10 页接入 + 新 spec）；T6 `5c32f6db`（L2-01 列稳定性修复）；T8 `a76706a6`/`fed6039f`（F-01…F-04 与 A18 会话内存默认）；docs `a7167078`。最终子批 HEAD **`a7167078`**，工作区干净；**未合并/未 push，合并与预览需用户另行明确批准**。
- 交付：每用户/每页（`kind`）最多一个**显式默认视图**（必须是已保存视图、效果等同手动选中）；`URL 显式业务筛选 > 默认视图 > 内置全部`（非筛选键 `page/pageSize/sortBy/direction` + 页面登记键如 stock `layer`）；默认在**首个查询 key** 生效、不改写 URL、判定一次；翻页/改列不退出，改筛选/排序/切状态/应用其它视图/清除则退出并写 URL；双外壳菜单（内置「全部」、`★`+「默认」、重命名/设为默认/取消默认、删除/同名覆盖同步维护）；顶部 32px 常显「默认视图：xxx × / 查看全部」清筛选保留列设置；停用/不存在仓库货主忽略条件并中文常显提示、无法识别回落全部且不自动覆盖；默认 key `b6b-list-default-view:${identity}:${kind}:v1` 与 views key 分离（schemaVersion 仍 1）。覆盖 10 页：`/inbound`、`/outbound`、`/audit`、`/stock/query` + 6 张报表。
- **计数与不变量**：T5 在候选实测 `routes.ts` **38 path / 14 hideInMenu**、侧栏 **2/2/6/7/3/2=22**、报表分析 **7**；`apps/api/migrations` 仍 **114** 个文件（最新 057），`apps/api`/`packages/contracts`/`apps/api/migrations` 与 `routes.ts`/`sidebar-menu` 零 diff；无库存/单据/审计写链、无权限点、无新 UI/库/字体。
- 验证与评审：子批只做 preflight/build + 定向单测 + 定向 E2E + 评审；T3 独立 L2 首轮未通过（默认视图隐藏列被 ProTable 初始化回显覆盖，入库 13→14），T6 修复后 **T7 独立 L2 pass**（preflight/build 0、定向 16/16、impact-map 18/18、独立探针）；**T4 设计审计 pass**（10 页 aligned、principle gap 0、无 blocker/high/medium），T4 评审 needs_revision（F-01/F-02 medium、F-03/F-04 low），T8 修复后 **T9 复评 pass**（独立 15/15 + 探针）；T9-01 已按实现口径改规格（前 200 窗口外按不存在/忽略条件），T9-02/03/04 为 low residual（见 `P10_ACCEPTANCE` §6）。
- **组级 L3 与候选**：closeout docs 入候选分支 `codex/p10-candidate`（`master 6ade9c3b` + `--no-ff` 合并 `codex/p10-list-default-view@a7167078` + docs）；在最终候选 SHA 上执行**一次**完整 `npm run test` + **一次**完整 `npm run test:e2e`（主/目录分别执行、分别记录、分别判定；`retries=0`、`workers=1`、独立临时库、先清 4313/5176/4312/5175 与 `maozhi_test_*`）。按 P10-14/§20，执行数字、失败冻结与证据只落 `.local/p10-test-ledger.md` 与 `.local/evidence/p10-l3/`（不进 Git）；**L3 后不追加提交（含 docs）**；失败冻结/分类/隔离、repeat5 不覆盖首次失败、修复落新 SHA 后重做完整 L3；**L3 通过 ≠ FL 关闭 ≠ 可合并**。
- **R1 与 T10（2026-12-11）**：R1 候选 `a26de3dd` 完整单测 1034/1034；E2E 主 570 passed / 3 failed（1 条 `list-default-view.spec.ts:385` 共享状态测试漂移 + 2 条既有 FL-09 54/52 ms）、目录 20/20 → **未通过**。T10 `15b0a339` 仅改 `tests/e2e/list-default-view.spec.ts`（唯一车辆号 marker 建单+筛选、过滤后 2 行、首行 1 包→降序 5 包；原覆盖保留；repeat 30/30、受影响 9/9、preflight 0），登记并关闭 FL-22（确定性测试缺陷，非产品）。**R2 候选** = `a26de3dd` + `--no-ff` 合并 `15b0a339` + closeout docs；在最终候选 SHA 上做第 2 次完整 L3；若仅剩 FL-09 既有例外，按既有例外记原始数字、不写全绿、不关 FL，并报用户决定；不再自动第 3 次。证据 `.local/p10-test-ledger.md`、`.local/evidence/p10-l3/`（R1 失败截图/trace 有证据缺口，已登记）。
- 预览：仍为 P9 树；**P10 无迁移，未重建预览**；合并/预览重建需用户批准。生产与实体设备未验收。

## 17. P11 资料与配置组交接登记（2026-12-11）

- **P11 资料与配置 MASTER-CONFIG-v1**（P11-1 分组 + 基础资料 + `/configuration` 壳与 058；P11-2 业务配置；P11-3 条码目录）作为一个**合并发布单元**在 worktree `.local/p11-work`（分支 `codex/p11-master-config`，基线 `master@51fee3fa`，P10 已合并）完成规格、实现、独立验证与评审：T1 `5ab553ca`（docs：`MASTER_DATA_SPEC` §15、`CATALOG_PAGE_SPEC` §18、`NUMBERING_SPEC` §7、`WEB_UX_SPEC` §14.16、`PAGE_REDESIGN_SPEC`、`DECISION_LOG` P11-1…P11-20、`TEAM_TEST_GOVERNANCE` §21、`AGENTS.md` P11 段）、T3 后端 `863bb8da`、T2 Web `cdee09a4`、T4 条码 `95ef8348`、T9 修复 `4647f177`。最终子批 HEAD **`4647f177`**，工作区干净；**未合并/未 push，合并与预览需用户另行明确批准**。
- 交付：`/master-data` 6 页签（字段配置迁出、商品行内 720px 批次抽屉、页签启用计数/跨资料搜索/数据质量条、6 类导入导出、停用引用摘要、1280 默认列，旧 `?tab=custom-fields` 重定向）；`/configuration` 3 页签（字典 4 类 CRUD 无删除/被引用停用/使用次数/存量映射、字段配置、编号 RK/CK/GZ 只读，旧 `/system/document-numbering` 重定向）；`/catalog` 查询优先 + `?manage=1` 960px 管理目录（上传/差异/发布/版本/交接/旧目录），权限不扩大、不新增路由；商品表单四字段字典下拉与历史豁免；唯一迁移 **058**（`master_options` + 导入 kind/action/skipped），P12 顺延 059。
- **计数与不变量**：实测 `routes.ts` **39 path / 15 hideInMenu**、侧栏 **2/2/6/7/3/2=22**、报表分析 **7**；`apps/api/migrations` **116 个文件（58 组，最新 058）**、无 059；**B9 `/print-config` 零实现**（无路由/侧栏/API/表/占位页）；无库存/单据/审计/条码发布/编号发号写链变化、无新角色/权限点、无新 UI 库/字体。
- 验证与评审：T6 独立 L2 首轮失败（F-01 high 车辆导出 `:id` 遮蔽、F-02/F-03 medium quality/cf 导出、F-04…F-06 low）；T9 `4647f177` 修复后 **T10 复验 pass**（主套件 14 spec **65/65**、P11 API **10/10**、preflight/build/typecheck 0，无新增 blocker/high/medium）；**T7 Web/UX 评审 pass + 设计审计 aligned**（18 页面/状态、1440/1280；principle gap 0，2 acceptable deviation、4 low residual，见 `P11_ACCEPTANCE` §5 与 `.local/p11-visual-audit.md`）。
- **组级 L3 与候选**：closeout docs 入候选分支 `codex/p11-candidate`（`master@51fee3fa` + `--no-ff` 合并 `4647f177`（`b62ef185`）+ docs）；在候选 SHA 上执行**一次**完整 `npm run test` + **一次**完整 `npm run test:e2e`（主/目录分别执行、分别记录、分别判定；`retries=0`、`workers=1`、独立临时库、先清 4313/5176/4312/5175 与 `maozhi_test_*`）。按 P11-21/§21，执行数字、失败冻结与证据只落 `.local/p11-test-ledger.md` 与 `.local/evidence/p11-l3/`（不进 Git）；**L3 后不追加提交（含 docs）**；失败冻结/分类/隔离、`repeat5` 不覆盖首次失败、修复落新 SHA 后重做完整 L3；**L3 通过 ≠ FL 关闭 ≠ 可合并**。
- 预览：仍为 P10 树；**P11 有迁移 058，未应用也未重建预览**；合并/预览重建（含 058 应用）需用户明确批准。生产与实体设备未验收。**下一步**：用户明确批准后由队长 `--no-ff` 合并并同步 origin；合并后更新 `IMPLEMENTATION_PLAN`/`AUDIT_FINDINGS`/预览。

## 18. P12 系统管理/账号身份/Web 壳组交接登记（2026-12-11）

- **P12 系统管理/账号身份/Web 壳**（P12-1 账号身份后端 + P12-2 系统管理 IA + P12-3 系统维护 4 tabs + P12-6 Web 壳；P12-4 小程序端侧/P12-5 PDA 端侧冻结、B9 排除）作为一个**合并发布单元**在 worktree `.local/p12-work`（分支 `codex/p12-system-mgmt`，基线 `master@2cd9ae8c`，P11 已合并）完成规格、实现、独立验证与评审：T1 `856f60d6`（16 份 requirements/设计/台账 docs）、T2 P12-1 `236ee318`、T3 P12-2/3 `4d7a2c68`、T4 P12-6 `34cd59d1`、T8 测试修复 `4ffdabb8`、T10 测试修复 `d8e2dbb6`、T12 FL-11 测试修复 `3c164d08`。最终子批 HEAD **`856f60d6`**；R1 候选 `codex/p12-candidate` = `master@2cd9ae8c` + `--no-ff` 合并（`b099832d`）+ closeout docs `bd0e50ff`；R2 候选 `codex/p12-candidate-r2` = R1 + T10 + R2 docs `912ec84f`；R3 候选 = R2 + T12 `3c164d08` + R3 docs；**未合并/未 push，合并与预览需用户另行明确批准**。
- 交付：系统管理 3 入口（`/audit`、`/system/accounts` 新增 admin 独立页、`/maintenance?tab=health|backup|period|advanced` 默认 health）；账号页新建/改角色/停用启用/重置（全端失效 + 小程序重新绑定）/解绑微信且不显示 OpenID；operator 侧栏只保留操作记录、直达 403；维护备份/期间复用、库存切换高级危险区默认折叠；Web 壳展开 208 六组/仅当前组展开、折叠 64 六分组图标 + 官方浮层（hover/focus/click/键盘/触摸）、环境 chip topbar、面包屑带组、无全局搜索/新建；P12-1 渠道 TTL、OpenID 绑定 059、队列归属（异账号 409 零写入）、审计脱敏、旧库 409。
- **计数与不变量**：实测 `routes.ts` **40 path / 15 hideInMenu**、侧栏 **2/2/6/7/3/3=23**、报表分析 **7**；`apps/api/migrations` **118 个文件（59 组，最新 059）**；**P12-4/P12-5 端侧零 diff、B9 `/print-config` 零实现**；无新角色/权限点、无库存/单据写链改动（审计只加 bind/unbind 与 login method）；无新 UI 库/字体。
- 验证与评审：T5 独立 L2 首轮 F-01 medium（impact-map 缺 shell 映射 fail closed）+ F-02 low（账号三态未入 spec），T8 `4ffdabb8` 修复后 **T9 复验 pass**（定向 API 17/17、E2E 17/17、impact-map 单测 18/18、preflight/build 0）；**T6 Web/UX 评审 pass + 设计审计 aligned**（principle gap 0、3 acceptable deviation；F-01 操作记录 4 分类/分类列/操作人筛选未落地登记 acceptable gap low、F-02/F-03 low residual，见 `P12_ACCEPTANCE` §5 与 `.local/p12-visual-audit.md`）。
- **组级 L3 R1/R2 与 R3 候选**：R1（`bd0e50ff`）单测 **1054/1054**、目录 **22/22**、主 **586/593**（5 条壳同步测试 drift + 2 条 accounts 冷启动；隔离 17/5、3/3）→ 未通过；T10 `d8e2dbb6` 修复后 R2（`912ec84f`）单测 **1054/1054**、目录 **22/22**、主 **590/593**，失败仅既有 **FL-20**（102ms，隔离 5/5 未复现）、**FL-09**（51ms，隔离 0/5+3/5）、**FL-11**（日期预设，隔离 4/5），无新增产品/确定性 drift。**用户指示（2026-12-12）**：只修 FL-11，FL-09/20 接受既有例外，并批准第 3 次完整 L3（预算例外）。T12 `3c164d08`（仅 2 个 `tests/e2e/`）修复 RangePicker 受控 fill 前未 click/focus 的测试交互竞态 + 精确等待新范围并加强断言（旧 helper CPU 节流 5/5 失败、新 5/5 通过、reports-charts 8/8、turnover repeat5 5/5、repeat20 20/20、preflight 0），**FL-11 按测试修复关闭**。**R3 候选**在真实 node_modules 上执行**第 3 次完整 L3**（主/目录分别、`retries=0`、`workers=1`、独立临时库、先清端口与 `maozhi_test_*`、先复制失败附件再隔离）：FL-11 必须不再失败；若只剩 FL-09/20 按用户指示接受原始数字、不写全绿、不关 FL、候选可交付；FL-11 复现或新增产品/确定性缺陷则停下报告；不再自动第 4 次。执行数字/证据只落 `.local/p12-test-ledger.md` 与 `.local/evidence/p12-l3-r3/`（不进 Git）；**L3 后不追加提交（含 docs）**；**L3 通过 ≠ FL 关闭 ≠ 可合并**。
- 预览：仍为 P11 树；**P12 有迁移 059，未应用也未重建预览**；合并/预览重建（含 059 应用）需用户明确批准。生产与实体设备未验收。**下一步**：用户明确批准后由队长 `--no-ff` 合并并同步 origin；合并后更新 `IMPLEMENTATION_PLAN`/`AUDIT_FINDINGS`/预览。
