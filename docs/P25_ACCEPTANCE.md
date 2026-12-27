# P25 库存查询页信息架构与件重明细优化（验收矩阵）

> 状态：**2026-12-27 最终验收：A01–A11 通过；A12 按用户批准的 FL-20 一次性例外接受（R3 原始未通过：主 E2E 840 passed/1 failed，唯一失败为既有 FL-20 outbound 104ms>50ms；不把 R3 记作通过/全绿，FL-20 保持 OPEN）。** R1/R2 失败与修复、T29/T30 复核见 §5/§6；已合并 master `e984e5d5` 并推送 `origin/master`（2026-12-27，远端核对一致）。
> 规格：[P25_SPEC.md](P25_SPEC.md)；决策：`DECISION_LOG` P25-1…P25-23；批次：`IMPLEMENTATION_PLAN` P25；只读核查：`.local/stock-query-readonly-verification.md`（不进 Git）。
> 基线：`master@f1a275c8`，分支 `codex/p25-stock-query-ux`，worktree `.local/p25-work`。无迁移；预期页面计数 45 path / 15 hideInMenu / 侧栏 28（2/2/6/4/7/4/3）/ 报表分析 7 不变。

## 1. 验收项

| 编号 | 验收内容 | 通过条件（全部满足才算通过） | 证据槽 | 状态 |
| --- | --- | --- | --- | --- |
| A01 范围/不变量 | 批次与改动边界 | 分支 `codex/p25-stock-query-ux`、基线 `f1a275c8`；无迁移（仍 134 SQL/67 组/068）；路由/侧栏/权限/角色/依赖/字体不减不增；`apps/api` 改动仅 `/stock/buckets` 只读 `rowScope` 及其契约/OpenAPI/测试 | `git diff --stat/--name-only`、`git diff --check`、生成物 diff | 通过 |
| A02 主表首屏 | 推荐列集、列宽、首屏可见 | 1440×960（侧栏展开）与 1280×800（侧栏收起）下，推荐布局初始无横向滚动即完整看到商品、仓库、货主、库存包数、重量、待发、可发、库龄、操作；表体可用宽与列宽预算核对；1440 ≥7、1280 ≥5 条真实数据行（不含表头/合计/分页） | `.local/evidence/p25/` 截图 + DOM 宽度/行数量测；列宽表 | 通过 |
| A03 列偏好与推荐动作 | 新/老用户/默认视图三态 | 无偏好用户得新推荐布局；老用户 `show/order/fixed/width` 保留不自动改；主动“应用推荐核对布局”先确认（文案明确会重置列显隐、顺序、固定状态、宽度）、只改 `stock` 列偏好，不改筛选/排序/显示方案/客户图字段/保存视图/默认视图；默认视图激活时禁用并说明，不自动清默认；取消不写；保存视图 key/schema/version 不变 | 浏览器请求记录、首屏/偏好存储前后、确认文案截图、老用户回归 | 通过 |
| A04 展开行 | 摘要式展开、无长清单 | 仅非 `split` 行可展开，一次仅一行；`split` 行展开按钮禁用/无数据请求且仍可开行抽屉；展开时只显示分层摘要/聚合粗位置摘要/最近 3 条流水/查看件重明细入口（按钮 N 为行按件重登记件数，不额外请求桶分组数）；无逐桶长清单和重复操作；`split` 桶层/聚合行不得出现以聚合层为目标的“更新粗位置”；1440/1280 无左侧大片空白；目标高度 ≤260px 且下一条主行仍可见；15/50/200 桶高度不变；无第三层纵向滚动；必要信息未因压低高度被裁 | 1440/1280 默认与展开截图、split 多行不展开/无 422/无错层入口探针、行高/可见行/条数探针 | 通过 |
| A05 抽屉范围 | 分仓核对/件重明细各守其范围 | 行内 `核对` 默认分仓页，`更多→查看件重明细`/展开按钮默认件重页；分仓核对沿用当前筛选上下文 + 目标 owner/product（有 warehouse/layer/batch/grade 等筛选则受其限）；件重明细严格当前行（仓+货主+商品，分行再加批号/等级/件重）；页签页显式范围说明；不混入范围外行；不打开的页签不加载其数据 | 用例凭据流/请求参数/DOM 范围；`stock-gap-drawer` 与件重明细截图 | 通过 |
| A06 主动应用与状态保持 | 打开/关闭/页签切换/主动按钮行为分离 | 打开、切页签、正常关闭和 Esc 不改主表筛选/URL/页码/排序/勾选/展开/滚动；关闭回触发按钮焦点；仅点击“选择此款全部匹配仓库”才按既有 patch 改变查询（目标 owner/product、清 warehouse/warehouseCodes、page=1、view/split 清空、planGap 清空、其余保留）；请求/URL/滚动/选中证据一致 | Playwright 前后 URL/DOM/滚动/焦点记录；现有应用用例 | 通过 |
| A07 `rowScope` API | 只读精确行范围 | `/stock/buckets` 新可选 `rowScope`；未传行为不变；严格校验非法 JSON/未知键/越界/类型错误为 422；`warehouseCode`/`ownerCode`/`productCode` 精确；有值 `batchNo`/`grade` 精确等值；显式 `null` 分别按 `b.batch_id IS NULL`/`b.grade IS NULL`；`pieceWeightGrams` 按整数克精确；所有条件 AND；`total`/`summary`/分页/排序只覆盖该范围；停用货主按显式货主范围；不修改数据、无迁移、无写链；OpenAPI/ENDPOINTS 同步且机器 schema 将 `rowScope` 声明为字符串（非嵌套对象） | API/契约单测：批号前缀/子串碰撞（如 `A` vs `AB`）、有/无批号、有/无等级、不同仓/货主/商品/件重、空值与分页/排序/汇总一致、旧参数行为回归；OpenAPI diff；请求/响应日志 | 通过 |
| A08 件重抽屉数据与缓存 | 行级准确、无上一行占位 | 从首行打开件重明细，结果只含该行范围；总数/件数/重量与服务端 summary 对应，和行/主表数据能核对；切换行/范围不短暂显示上一行数据；不把 `keepPreviousData` 用于范围查询；打开前不请求桶；每页一次/不逐行；写后失效沿用现有；权限只读/管理员写入口均正确 | 网络瀑布、查询键/缓存探针、两行切换截图/状态、定向 E2E | 通过 |
| A09 汇总口径与查询状态 | 两个合计清楚、无新条件+旧结果 | 顶部可见“当前筛选合计（全部 N 条）”、表底“当前页合计（本页 N 条）”；稳定状态同响应；筛选/层/视图/分行范围变化未返回时不显示上一轮旧 summary/总数/行/表底；仅分页/排序/手动刷新可保留旧表 + 明确加载；合法空/有效 0/加载/失败可区分；不增加全仓总计；144 条/50 条正常差异 | 延迟响应注入（如延迟 `/web/lists/stock`）前后 DOM、截图、请求数；空/0/失败/加载四态 E2E；`stockPageTotals` 单测 | 通过 |
| A10 工具栏/滚动/视觉 | 去重收敛不压首屏 | “查看全部流水”移出视图切换组并放结果工具栏；统计说明/统计范围合并去重，无重复“视图”；层/视图控件与操作分组清楚；首屏 7/5 行、行高与列预算不回归；**P25-15：1280×800 的库存查询保底 5 行、表底合计与分页在 scrollY=0 首屏可见；1440×960 仍 7 行；保留表体主纵向滚动与稳定表头/表底/分页**；无 chip 与单筛选 chip 的 1280×800 均须 5 行且表底合计/分页在 scrollY=0 首屏可见、pager 底距 ≥15px；T23 footer 69→41，1280 页脚下方约 67px PageShell 留白（额外页面滚动约 21px 无 chip / 47px 带 chip）为残余；14px 主体不降（库龄“不可归龄”警示也保持 14px）；0 值/等宽/选中反馈有 token 证据；库龄仍五档无实际天数 | 1440/1280 默认/筛选加载/空态截图；滚动/高度/表底/pager 可见探针；对比度/ token 扫描；设计审计 | 通过 |
| A11 既有能力回归 | 不破坏现有工作流 | 选择/跨搜索已选/只看已选/清空/客户库存图/并排核对/按已选查截止/导出/调整库存确认/更新粗位置/全量桶层/显示方案/保存视图/默认视图/流水/分页排序等既有定向回归通过；不改写/删旧断言，交互变化按本规格显式同步 | 定向 E2E 清单与结果、Web/API 单测、旧测试更新说明、独立验证/评审报告 | 通过 |
| A12 证据与收口 | 可复核、过程合规 | `npm run check:preflight`、`build`、`openapi`（如契约变）、定向 API/Web 单测、受影响 E2E 与结果落档；新增/改名 spec 已入 `impact-map`；**1440×960 与 1280×800 均需真实截图/量测**（默认、展开、抽屉两页签、默认视图禁用、筛选加载/失败/空态；不得把 1440 图命名为 1280）；非实现者设计审计/评审；最终候选含全部 closeout docs 后按用户批准执行完整 L3（不对子批跑全量）；不写生产/样本库；合并/推送须用户另行明确批准（已获批准）；未重建预览 | `.local/p25-test-ledger.md`、`.local/evidence/p25/**`、验证/评审/审计报告、最终 L3 数字 | 通过（用户 FL-20 例外；L3 R3 原始未全绿） |

## 2. 重点边界用例（实现与验收须逐项覆盖）

1. **range 精确性**
   - 同一 owner+product 下存在批号 `A` 与 `AB`，`rowScope {batchNo:"A"}` 只返回 A，不返回 AB；当前旧 `batchNo=A` 模糊筛选的既有行为不被悄悄改变。
   - 无批号桶：行 `batchNo=null`，必须返回且只返回 `batch_id IS NULL` 的桶；不得因 LEFT JOIN 将缺主档批次算入，也不得省略批号条件返回所有批次。
   - 无等级桶：`grade=null` 只返回 `grade IS NULL`；有等级值精确匹配；`grade` 缺席（若行不带该维度）表示不筛选等级，不是空等级。
   - `pieceWeightGrams` 精确克值；不经过前端 kg 二次换算。
   - 同一商品/仓库不同 owner，以及同 owner/商品不同仓，其他范围不混入。
2. **合计与分页**：20/50/100/200 下 `total`、`summary.pieces/weightGrams`、当前页 rows、排序和最后页一致；空范围返回 0 与空数组，不 500；line count 只计实桶/合格商品/未删。
3. **安全/契约**：非法 JSON、未知键、空串、错误类型、超长只读参数 422；不降级为忽略 unknown；所有值为参数化 SQL；不因 `rowScope` 改 owner 的既有默认范围造成停用货主隐藏（显式范围应可查）。
4. **缓存**：行 A 的缓存键与行 B 不同；切换范围/分页时没有上一行展示；关闭再开同范围可复用；不把商品级缓存用于不同 batch/grade/piece scope。
5. **加载/合计**：延迟响应期间筛选范围变化不出现旧 `2350.6874/144` 为新条件结果；失败/空/有效 0/加载四态，导出/选择/分页动作状态合理。
6. **兼容**：现有 `/stock/buckets` 无 `rowScope` 请求、全量桶层视图、旧板层/列设置/保存视图/默认视图、E2E 对旧行为全部不回归；`operator` 不获得写入口。
7. **视口**：1440×960、1280×800 的默认、展开（含 200 桶的夹具或等价证明）、抽屉、默认视图覆盖、筛选加载/合计/空态；不能只看 1440。
8. **数据/权限**：测试仅用隔离临时库/已有夹具；不向 `maozhi_dev_sample`/常驻预览/生产写入；不显示 UUID/内部 ID/货主编码/内部追踪号。

## 3. 收口要求

- 实现/验证/评审分工；实现者不自签设计审计。
- 优先 `npm run check:preflight` + 定向单测/契约 + `npm run build` + 受影响 E2E（L1）；子批不得跑完整 `npm run test`/`npm run test:e2e`；最终完整 L3 只在包含 P25 累计代码与全部 closeout docs 的候选 SHA 上、经用户批准后执行。
- 现有 FL 例外不继承；首次失败先冻结证据、分类、缩小复现、修复落新 SHA；不得用重试/放宽阈值掩盖。
- 最终状态由后续实现/验证回填；本 requirements 阶段未通过任何行为验收。

## 4. 2026-12-26 收口回填（L3 R1 前记录；R1 失败与修复见 §5）

- **状态**：实现、独立验证与最终复审/设计审计完成。`T15` 复审 **verdict=PASS**，无 blocker/high/medium 产品 finding；设计审计 **principle gap 0**。`A01–A11` 通过；`A12` 仅剩最终 L3/最终验收收口。
- **修复闭环**：T6 首轮评审发现 R-01（split 展开重复 pair 422）/R-02（split 错层粗位置入口）/R-03（1280 证据）等，经 T7/T7A/T8 修复，T9 又发现 V-04（1280 表底/分页被 7 行保底挤出）后由 T11/T12 修复，T13 独立复验通过、T15 终审 PASS；R-01…R-07、V-01…V-04 全部关闭。最终 V-04 口径见 P25-15。
- **最终代码/测试提交**：`7a62c72b`（最终代码状态还含 `0c1d96c0` API、`61c69c32` Web、`cbd43d8f` OpenAPI 修正、`f7fa06ca` split/固定列/14px 修复、`67ff76bf` 1280 5 行保底；docs 收口见后续候选提交）。未合并、未 push、未重建常驻预览。
- **独立验证（T14，@ `578bbff4` 代码+测试 @ `7a62c72b`）**：`check:preflight` exit0 81.8s（Web1003/新增0、TSX556/裸title0）；`build` exit0 141.2s；rowScope+OpenAPI 18/18；Web 定向 69/69；`P25 E2E` 18/18（284.9s，0 flaky，workers=1/retries=0）；关键回归 17/17；22 张真实截图尺寸校验全通过。1440×960：7 完整行、行高57、body 386→785、summary 785→854、pager 870→894、doc961。1280×800：5 完整行、rowHeight57、body 386→671、summary 671→740、pager 756→780、doc847（47px 为已登记 PageShell 底部留白，表底/分页均在首屏）。无横滚、9 列宽 180/108/100/92/96/90/90/140/92、14px 不可归龄完整无裁切。
- **独立评审/设计审计（T15，@ `578bbff4` + T8/T13 测试工作树，测试后提交为 `7a62c72b`，无代码差异）**：报告 `.local/p25-review-r3.md`、`.local/p25-visual-audit-r3.md`，证据 `.local/evidence/p25/reviewer-r3-*`；评审自写只读探针 2 passed；V-04、R-01…R-07、V-01…V-04 全闭合；设计 principle gap 0（AD-01…AD-09 为 acceptable deviation，含 AD-08 的 1280 底部 47px、AD-09 行高44→57使首屏 8/6→7/5）。browser 证据真实 1280/1440。
- **残余**：`FL-28` 已由 T16 关闭（`b9c72bfd` 仅给 P17 单条旧用例加显式 60s，不改全局配置/断言/产品/sleep/retries；T16 `--repeat-each=5` 5/5、`stock-three-pages` 整文件默认配置 36/36（5.6m）；旧 30s 失败/60s 隔离证据归档；详见 `E2E_FLAKE_LEDGER` FL-28 关闭段）。`L-02`（A03 browser apply 用例未带自定义 fixed/未断言新固定文案；真实 `mergeColumns` 单测与文案已覆盖）为 low；L3 R1 已执行且未通过，修复见 §5；R2/R3 结果见 §6。T8/T13 的 E2E 已提交为 `7a62c72b`，T16 超时治理为 `b9c72bfd`。
- **证据指针**：`.local/p25-verification-r3.md`、`.local/p25-review-r3.md`、`.local/p25-visual-audit-r3.md`、`.local/evidence/p25/verifier-r3-*`、`.local/evidence/p25/reviewer-r3-*`、`.local/p25-test-ledger.md`（不进 Git）。
- **结论边界**：A01–A11 通过不等于最终验收；A12 待最终 L3；L3 R1 失败已修复，T26 复审 PASS；R2/R3 结果见 §6；**未合并/推送、未预览重建、未用户验收**。最终完整 L3 通过与否、FL 归因/关闭、合并授权三件事保持分离。

## 5. L3 R1 失败与 T19–T26 修复回填（2026-12-26）

- **L3 R1**（用户已批准，候选 `510f4ec5`）：`npm run test` **1354/1354 pass**（exit 0）；`npm run test:e2e` **exit 1**，主套件 **835 passed / 4 failed / 0 flaky**，目录套件 **39/39 pass**；FL-28 P17 在主套件 **21.991s pass**。4 条失败均为 `p25-stock-query.spec.ts`：A02/A10（1440 文档高 989>976，前序遗留 402条/18仓）、V-04（多仓摘要换行，1280 分页出首屏）、A06（夹具行不在默认第1页，407条）、A09（合成仓库 facet 被更多仓库收起）。原始日志/截图/trace 在 `.local/evidence/p25/l3-r1/`，报告 `.local/p25-l3-report.md`。
- **修复链**：T19 `9576ba16` 将“覆盖”次要信息移入统计方式 Tooltip，主摘要保持单行（多货主/多仓）；T20 `b614e28e` 隔离 P25 E2E 夹具/首屏范围，增加 2货主/18仓/399款多仓摘要回归；T21 独立复验确认前四条失败关闭但发现 V-05；T22 因 T21 失败取消；T23 `841b9396` 仅收紧库存查询页脚合计单元格 padding/行高（footer 69→41，14px 字号/两行内容保留）；T24 `9d18ec47` 增加带 `warehouseCodes`/`owner` 单筛选 chip 的 1280/1440 首屏断言与真实尺寸截图，并保留 clean/legacy >400 条与旧回归；T25 独立验证 **PASS**（V-05 关闭，无 blocker/high/medium/low 产品 finding）；T26 复审/设计复评 **PASS**（principle gap 0，V-05 关闭；AD-10 覆盖移入 Tooltip、AD-11 footer 紧凑）。
- **T25 独立结果**：preflight 51.4s/build 81.7s exit0；Web 80/80；P25 clean 20/20、legacy 20/20；旧回归 56/56；独立探针 pass。1280 带 chip：pager **756→780（底距20px）**、footer 699→740、5 行、摘要22单行；无 chip：5 行、pager 730→754、doc821；1440：8 完整行（≥7）或带 chip 7 行，footer/pager 在首屏；覆盖 Tooltip 动态可读；14px 不可归龄完整、列宽 1084、无横滚。T26 独立探针另含 24 条 `warehouseCodes`、216 条 `owner`、4 条件+清空 1 行 chips 等，均通过。
- **残余（不阻断 T26，但 L3 R2 前登记）**：①1280 页脚下方 **约 67px PageShell 留白**（页面额外滚动约 21px 无 chip / 47px 带 chip；表底/分页在 scrollY=0 首屏内），已由 P25-15 记录；②真实长货主/仓库显示名换行（57→75px 行高）或多/长筛选 chips 折两行时可能增加高度，T26 记录为后续边界（本批未修复）；③ AD-10/AD-11、L-02（A03 自定义 fixed 浏览器断言不足；真实 mergeColumns 单测+文案覆盖）为 low/acceptable；④T8/T13 E2E 与 T16 修复均已提交；R2/R3 结果见 §6。
## 6. L3 R2、T29/T30 复核、L3 R3 与最终验收（2026-12-27）

- **L3 R2（候选 `69eec3dd`）未通过**：`npm run test` exit0 6642.3s，**1354/1354 pass**；`npm run test:e2e` exit1 9918.1s，主案 **830 passed / 11 failed / 0 skipped / 0 flaky**，目录 **39/39 pass**（不短路）。P25 spec **20/20**、`stock-three-pages` 36/36；11 条失败全部非 P25 spec（maintenance 2+1、master-search、messages、outbound-bucket-ui、outbound-editor-consistency、p21-container-w2、p24-scan-offline、p24-stock-search、p5-0-ledger-ui）；失败窗口内 p13-wx-integration-work 与 billing-r2-work 并发产物覆盖 23:55–00:42；主套件用时 9054.7s，比 R1 6337.3s 慢 +42.9%。分类：环境/性能时序 + 既有测试共享状态/混合顺序敏感；无 P25 回归证据。R2 原始未通过记录保留。
- **T29/T30 第一阶段隔离复核**：T29 用隔离端口按原混合顺序只跑 11 条：6 passed / 3 failed / 2 invalid（2 条为验证端口 4323/4324 与用例硬编码 4313/4314 不匹配，未触达服务，不计 pass/repeat）。T30：2 条用默认端口独立新库复核 2/2 pass（3.6s、18.0s）；3 条重复失败各自用独立新库、只跑一条 3/3 pass（outbound-bucket-ui 40.2s、p24-stock-search 7.0s、p5-0-ledger-ui 7.1s；原 R2 分别 104.3s/9.7s/120.6s 失败）。合并口径：**11 条均在某些有效隔离条件下通过过；有效固定重复 0；仍不可归因 0**；并非同一轮 11/11 全部通过；3 条对混合顺序/共享库状态或资源竞争敏感，具体单一机制未拆；不关闭任何 FL、不改写 R2 未通过。
- **L3 R3（第三次完整 L3，预算例外，候选仍 `69eec3dd`）未通过**：用户 2026-12-27 08:46 明确批准第三次完整 L3 预算例外并要求整轮严格独占环境。守卫在 unit/E2E 运行期间未暂停其他进程；运行前暂停 p13 integration 重负载单测；E2E 于 12:22:24 结束后、守卫 12:24:44 停止前误暂停 billing-r2-work 重试 4 次（记录 `.local/evidence/p25/l3-r3/guard.log`）。真实结果：`npm run test` exit0 5636.8s，**1354/1354 pass**；`npm run test:e2e` exit1 7101.4s，主案 **840 passed / 1 failed / 0 skipped / 0 flaky**、目录 **39/39 pass**；P25 spec **20/20**、`stock-three-pages` 36/36。唯一失败 `tests/e2e/b6i4-resize-performance.spec.ts:27`（B6i-4 outbound 连续十次拖拽/保存）断言 `:58` `longTask>50ms`：收到 `[{duration:104,startTime:8649.5}]`；同 spec inbound 通过，列宽与 10 次保存断言均通过。分类：既有 **FL-20**（OPEN）outbound 性能阈值抖动，非 P25 范围；FL-20 保持 OPEN、不关闭，未重试/未重跑同 SHA。
- **第三次预算已用尽**：本批不自动申请第四次；R3 原始未通过记录保留；不以 T25/T26/T29/T30 专项结果替代完整 L3。
- **最终用户决定（2026-12-27“按推荐”＝方案 A）**：用户批准仅以既有 **FL-20** 性能项对 P25 R3 作**一次性例外验收**，并允许最终 docs 记录；原始 R3 未通过、不写全绿、不关闭 FL-20，不延伸到其他 FL/其他批次/第四次 L3；合并/推送仍须另行明确批准。**最终验收状态：A01–A11 通过；A12 通过（用户 FL-20 一次性例外；R3 原始未全绿）。** 最终代码/测试 SHA 为 `69eec3dd`；本回填提交仅改 docs，未再跑 L3。2026-12-27 用户批准后已以 `--no-ff` 合并 master `e984e5d5` 并推送 origin/master（核对一致）；合并后仅做本次 docs 收尾，未改产品/测试、未重建常驻预览。