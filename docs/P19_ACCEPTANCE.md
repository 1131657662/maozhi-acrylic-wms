# P19 库存组定稿还原与整改 · 验收记录

> **结论（2026-12-15 T9 收口；T38 合并态；T42 L3 R2 更新；T44 L3 R3 更新；T45 P18 收尾 docs 并入更新；T46 P19 已合并 master 更新）：实现、独立验证、独立评审、设计复原复评与增量评审已完成；P0/P1/P2 32/32 项关闭；22/22 组 HTML 对照覆盖；设计复原审计 11 页 9 aligned / 2 acceptable deviation（low）/ principle gap 0；T8 13 项与 T11 8 项 findings 全部关闭；T23/T35/T37 verdict=pass。P18 报表组已合并 master `2a73e1b2`（P18 L3b：单测 1101/1101、主 656/656、目录 22/22 通过）；P19 分支已合入 P18 master（merge `674f5d39`）。**P19 L3 R2（候选 `fe2fa290`，第 2 次）未通过**：完整单测 **1121/1121** exit 0；E2E 主 **686 tests：680 pass / 6 fail（4994.7s）**、目录 **22/22（381.7s）**；6 失败中 5 项测试侧（共享状态/时序/测试漂移）已由 T39 `b02b1639` / T40 `0412b6cb` / T41 `50d8de53` 修复，1 项为既有 FL-09（OPEN）；无新增产品缺陷被证明。**用户 2026-12-15 批准第 3 次完整 L3（预算例外，P19-22）并接受既有 FL-09 例外。第 3 次 L3（候选 `ae1f5e2b`，代码树 `50d8de53`）结果：完整单测 1121/1121 exit 0；E2E 主 686 tests 684 pass / 2 fail（仅既有 FL-09：list-ux-a-resize inbound 56ms、outbound 60ms；4899.6s，exit 1）、目录 22/22（403.3s，exit 0）；T39/T40/T41 修复在完整默认顺序生效；无新增产品/确定性/共享状态失败；FL-09 保持 OPEN、FL-20 本轮通过不关闭。按用户 P19-22 例外口径：不写全绿、候选可交付、不自动合并（合并需用户明确批准）。** **P19 已按用户批准（第 3 次 L3 + FL-09 例外）以 `--no-ff` 合并 master `dca16a9a`**（parents `efcfbf20`（P18 收尾）+ `94d89937`（P19 最终候选））；`origin/master` 已同步 `dca16a9a`；P18 合并 `2a73e1b2` 与收尾 `efcfbf20` 保留；P19 最终候选 `94d89937`（代码树 `50d8de53`）已入 master；合并后收口 docs 将在本次提交后 `--no-ff` 合入 master。**常驻预览待按最终 master 重建**（4311/5174；替换当前 P18/master 预览进程 PID 5332；重建结果待队长执行后登记）；本记录不写 L3 全绿、不构成 FL 关闭或生产验收；生产/设备/现场验收未做。**
>
> 批次：**P19** | 基线：**`master d0626ed2`**（P17 已合并；P18 经 `2a73e1b2` 合并，收尾 `efcfbf20`）| 分支：**`codex/p19-merge-closeout`**（合并后收口，基于 `dca16a9a`）| 代码树：**`50d8de53`**（含 T39/T40/T41 测试修复；P19 最终候选 `94d89937` 已入；合并 `f7e5a794`/`dca16a9a`；P19 代码 `6ca3ad7d`）| 迁移：**120 文件（60 up + 60 down）/ 最新 `060_display_scheme`** | 计数：**40 path / 15 hideInMenu / 23 侧栏（2/2/6/7/3/3）/ 7 报表** | **P19 已合并 master `dca16a9a` 并 push（`origin/master` 同步）；常驻预览待按最终 master 重建**（4311/5174，替换 P18/master 预览 PID 5332）
>
> 依据：施工合同 [P19_SPEC.md](P19_SPEC.md)、决策 [DECISION_LOG.md](DECISION_LOG.md) P19-1…P19-22、批次 [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) P19；证据 `.local/p19-test-ledger.md`（§9 L3 R2）、`.local/p19-visual-audit.md`、`.local/p19-design-audit.md`、`.local/review-t8/P19-T8-review.md`、`.local/review-t23/P19-T23-review.md`、`.local/review-t37/P19-T37-review.md`、`.local/evidence/p19/`、`.local/evidence/p19-design/`、`.local/evidence/p18-l3b/`、`.local/evidence/p19-l3/merged/`（均不进 Git）。
>
> **P24-20 注记（2026-12-18 用户澄清；不改写本记录历史结论）**：库存综合搜索新增固定字段键 `productCode`（商品编码，位于品名/型号之后、业务编码之前；固定可见可用、不因货主能力字段配置隐藏；只匹配非内部 UUID 的真实 `master_products.code` 如 003/011/014；不匹配内部 UUID/货主编码）；占位改为“货主/品名/型号/商品编码，如 003 或 货主 003”；`searchFieldLabel`/综合搜索 chip 显示“商品编码”；命中高亮（列表/客户图/分仓/截止/清单同一条件）；`keyword` 语义不变。旧“不匹配内部 code”表述/历史断言按 `P24-20` 更新为“不匹配内部 UUID/货主编码；非内部真实商品编码可搜”，**历史行保留**；本记录原 P1-01 结论仍为 P19 交付事实，新字段由 P24 补充验收（`P24_ACCEPTANCE` A34/G-24）追踪。

---

## 1. 结论摘要

| 面 | 结论 |
|---|---|
| 功能完成度 | 11/11 页；P0-01…P0-15、P1-01…P1-08、P2-01…P2-09 共 **32/32 项关闭**；T8 的 F-01…F-10/L-01…L-03（13 项）与 T11 的 F-DR-01…F-DR-08（8 项）全部关闭 |
| 设计还原 | 11 页 **9 aligned / 2 acceptable deviation（low：查询 1280 表体 18px 内滚 + 密度 8/5 样本；截止 1280 KPI 2×2）/ principle gap 0**；五类标记无 `部分实现`/`未实现` open 项；T11 复审 needs_revision → T24/T26/T28/T29/T32/T34/T36 修复 → T35/T37 复评 pass |
| 独立评审 | T8 needs_revision → T22/T24/T26/T28/T29/T31/T32/T33/T34/T36 修复 → T23 **pass**（残余 R-01 low）；T25 R2 设计复评 needs_revision（唯一 R2-01 low）→ T34 修复 → T35 **pass**；T37 增量评审 **pass**（无 findings） |
| 测试 | 子批/定向：T30 r2（`6350f7cf`）L0/build exit 0、API 42/42 + 23/23、060 up/down/再 up ok、零写入指纹不变；完整基线主 88/87（T31 修）、扩展 45/44（T31/T33 修）；定向 stocktake 7/7、cycle-count-detail 5/5、stock-three-pages 32/32、stock-aging 4/4；T33 组合 36/36；T34 2；T36 4+3；T35 build exit 0；T37 11 例 + preflight 0。P18 L3b 通过（1101/1101、主 656/656、目录 22/22）。**P19 L3 R2（`fe2fa290`）未通过：单测 1121/1121 exit 0；E2E 主 686 tests 680 pass/6 fail（4994.7s）、目录 22/22（381.7s）**；6 失败中 5 项测试侧已由 T39/T40/T41 修复（cycle counts 3/3、组合 22/22；web-lists+three-pages 41/41；stock-as-of 27/27、repeat5 5/5），1 项既有 FL-09（OPEN）；无新增产品缺陷被证明。**P19 L3 R3（`ae1f5e2b`，代码树 `50d8de53`，第 3 次）：完整单测 1121/1121 exit 0；E2E 主 686 tests 684 pass/2 fail（仅既有 FL-09：list-ux-a-resize inbound 56ms、outbound 60ms；4899.6s，exit 1）、目录 22/22（403.3s，exit 0）；T39/T40/T41 修复在完整默认顺序生效；无新增产品/确定性/共享状态失败；FL-09 保持 OPEN、FL-20 本轮通过不关闭；按用户 P19-22 例外：不写全绿、候选可交付、不自动合并** |
| 不变量 | 40/15/23/7；迁移 120/最新 060（059 后仅 060）；`routes.ts`/侧栏/权限点/写链/审计口径零 diff（新增 admin 配置审计 `stock.display_plan.save` 与 owner capability `display` 段除外）；无新依赖/UI 库/字体/服务端出图 |
| 合并/发布 | P18 已合并 master `2a73e1b2`，收尾 docs `efcfbf20` 保留；**P19 已按用户批准（第 3 次 L3 + FL-09 例外，P19-22）以 `--no-ff` 合并 master `dca16a9a`**（parents `efcfbf20` + `94d89937`（最终候选，代码树 `50d8de53`）），**`origin/master` 已同步 `dca16a9a`**；合并后收口 docs 将在本次提交后 `--no-ff` 合入 master；**常驻预览待按最终 master 重建**（4311/5174，替换 P18/master 预览进程 PID 5332；重建结果待队长执行后登记）；**不写全绿、FL-09 保持 OPEN、FL-20 通过不关闭**；生产/设备/现场验收未做 |

## 2. 范围与功能完成度

### 2.1 11 页完成度

| # | 路由 | 页面 | 状态 | P19 交付要点 |
|---:|---|---|---|---|
| 1 | `/stock` | 库存概览 | 完成 | 双视角、4 KPI、缺口摘要与下钻、构成、上月末对账、最近变动；单货主留白优化（P2-07） |
| 2 | `/stock/query` | 库存查询 | 完成 | 综合搜索/精确/粘贴/清单、首屏多选商品、统一已选（跨搜索/跨页）、并排核对、客户图（范围/分行/字段/复制/390px 可读）、显示方案（通用+货主覆盖+操作员临时）、密度/1280 版式、表头完整换行 |
| 3 | `/stock/as-of` | 截止库存 | 完成 | 精确 `productCodes`/`ownerProducts`/`cells`、型号候选（货主+商品身份、可读弹层、1003 不误列）、草稿禁导出、令牌覆盖全明细、服务端全量预览、单家/D3 严格再确认、D1/D2、Excel 冻结/换行/加粗/静态值 |
| 4 | `/stocktakes` | 库存盘点列表 | 完成 | 进行中摘要、暂停/超时、层/模式、终态作废摘要；1280 无内滚、固定操作列不遮挡状态/摘要 |
| 5 | `/cycle-counts` | 循环盘点列表/日程 | 完成 | 日程三态、8 列、新建联动/范围核对/冲突；服务端 `filter=all|unrecorded|changed` 分页前过滤 |
| 6 | `/exceptions` | 异常包台账 | 完成 | 有效/作废独立、日期/原因/状态、展开、草稿/校验、登记前只读核对摘要、admin 作废/operator 无入口 |
| 7 | `/stock/warehouses/:code` | 仓库库存详情 | 完成 | 4 KPI、7 列、当前页合计、库龄含不可归龄、最近变动、返回/双击/计数失败降级 |
| 8 | `/stock/products/:code` | 商品库存详情 | 完成 | 4 KPI、仓库分布、实桶/待发 ≤200 截断明示、库龄分母、流水、返回/双击；KPI 主副单位统一（详情表包主吨副为遗留口径） |
| 9 | `/stocktakes/new` | 新建盘点 | 完成 | 仓库→层→模式→范围→复核；桶层强制明盘；冲突不建单；指定商品上限统一 200（前端/契约/后端/文案） |
| 10 | `/stocktakes/:id` | 盘点详情 | 完成 | 4 KPI、未盘/差异筛选、连续录入跨页（整单 nextUnrecorded）、零值核对、盲盘隔离、重量建议/手改/恢复/`weight_source`、回写/整单校验、终态只读 |
| 11 | `/cycle-counts/:id` | 循环盘点详情 | 完成 | 4 KPI、未盘/差异筛选、连续录入跨页、桶层只读折吨、恢复默认/来源持久化、货主列完整显示、回写/作废 |

### 2.2 P0/P1/P2 逐项关闭（32/32）

> 逐项证据为 T30 r2 定向/完整基线、T35 R3 复评、T37 增量评审与 T8/T23/T25/T35 报告；对应 API/单测/E2E 名称见 `P19_SPEC` §3 各行与 §6 验收矩阵（A1…A15）。**全部关闭，无未关闭 P0/P1/P2 项。**

| # | 项 | 关闭结论 | 关键证据 |
|---|---|---|---|
| P0-01 | 统一选择 | 关闭 | 表格勾选/全选/加入已选统一；跨搜索/分页保留；stock-selection / stock-three-pages；T8/T11 关闭 |
| P0-02 | 跨搜索保留全部有效已选、出图前重核 | 关闭 | 非当前页已选、失效剔除/提示、≤200 分批、筛选外提示；`cells` 重核（F-01/F-02 关闭） |
| P0-03 | 客户图范围与默认 | 关闭 | 默认已选/当前筛选、精确 cells 求交、单货主显式选择、全范围货主集合（F-02） |
| P0-04 | 客户图正确性与拦截 | 关闭 | 字段权限、歧义/缺口/无逐批依据/过长/多货主拦截、零库存出图、复制/保存；T30 直接补证 |
| P0-05 | 批号/等级筛选真正生效 | 关闭 | 条件透传/URL/列表/分行/导出/图片一致（E2E F-05/F-07）；T35 26A-101 复核 |
| P0-06 | 清单消歧与未解决阻断 | 关闭 | 复用 `GET /web/lists/stock` 全量分页，按货主+商品归并；未解决阻断、排除项提示（F-08/T22） |
| P0-07 | 统一生效条件 | 关闭 | 归一化/搜索/包特征/列表/图片/截止同规则（F-03/F-05、T22/T30） |
| P0-08 | 查询→截止与按已选查截止 | 关闭 | onlyCells 页头入口、`from` 来源、仅只读确认后导出；T36 关闭（筛选级批号来源） |
| P0-09 | 截止精确商品与范围文本 | 关闭 | `productCodes`/`ownerProducts` 成对（T26/T28）、003 vs 1003、跨货主不混合、业务化范围文本 |
| P0-10 | 截止草稿/加载/失效禁导出 | 关闭 | draft≠applied 禁用全部下载；加载/失败/失效/版本不一致禁下载；T30 失效禁导出 |
| P0-11 | 版本令牌覆盖全明细 | 关闭 | versionToken 全筛选/明细/配置（含 ownerProducts）；同合计换明细 409；`stock-as-of-p18` |
| P0-12 | 服务端预览与全量分组 | 关闭 | `export-preview` 服务端全量（含第 201 行）、单家范围、token；T30/T35 预览复核 |
| P0-13 | 单家入口与 D3 严格再确认 | 关闭 | 单家先过滤、关闭预览后主导出重新确认、文件不含其他货主；T7/T30 导出回读 |
| P0-14 | D1 按批转整款、D2 范围恢复 | 关闭 | 全部下载入口整款提示、URL 恢复不扩大、`from=batch/grade/bucket/layer`；T36/T35 关闭 |
| P0-15 | 零库存与状态区分 | 关闭 | 零库存可选/核对/出图显示 0；未找到/待选/计数失败/无余额/失效分开；T30 零库存 0 复核 |
| P1-01 | 综合搜索完整交互 | 关闭 | 多字段/精确/全半角/乱序/字段选择/粘贴清单/高亮/唯一 Enter；T22/T30；**P24-20 追加：固定字段键 `productCode`（商品编码）、占位/标签/chip/高亮；旧“不匹配内部 code”改为不匹配内部 UUID/货主编码、非内部真实商品编码可搜（新验收见 P24_ACCEPTANCE A34/G-24）** |
| P1-02 | 三款并排核对/内部对比 | 关闭 | 已选栏入口、逐仓移除、附加字段、切换客户图；3 款 4 行→3 款 3 行 76/22.9140 复验 |
| P1-03 | 按货主显示方案 | 关闭 | 060 通用/头表 + owner capability v2 覆盖/继承；实时预览；仓管员临时不落库；API 42/42 + E2E |
| P1-04 | 客户图完整能力 | 关闭 | 默认隐藏货主/仓库/待发、在库/可发、分行、字段、复制/保存、拦截、390px 有效字号 ≥10px；T24/T30/T35 |
| P1-05 | 分行取消单货主单商品限制 | 关闭 | 多货主/多商品 split 成功、底层去重、合计不变、聚合层未记录；API web-lists-p18 3/3 + E2E |
| P1-06 | 截止型号候选与多选入口 | 关闭 | 真实候选（货主+商品身份、编码/仓库数/包吨可读）、`ownerProducts` 应用、首屏多选进主查询；T24/T26/T28/T34/T35 |
| P1-07 | 截止导出/Excel 格式 | 关闭 | 三表/legacy/CSV、冻结/换行/加粗/醒目合计/静态无公式、编码文本/吨四位；LibreOffice + openpyxl/ExcelJS 回读（原生 Excel 未装） |
| P1-08 | 清单出图与「只含本清单」 | 关闭 | 清单出图不含既有已选、排除项提示、加入已选去重、未解决禁用；T30/T35 复核 |
| P2-01 | 查询首屏密度与可读性 | 关闭 | 门槛 1440≥7/1280≥5 达（T30 r2 实测 8/5、T24 9/6 样本）；表头完整换行、无重叠/遮挡、零横滚；优化目标 9/6 未达记 low |
| P2-02 | 循环盘点列表未盘/差异筛选 | 关闭 | `filter=all|unrecorded|changed` 服务端分页前过滤、整单统计不变、盲盘不泄露；E2E/API |
| P2-03 | 连续录入跨页 | 关闭 | 21 行全仓、21 桶、51 行循环整单 nextUnrecorded 跨页定位；T20 夹具修复后 E2E 通过 |
| P2-04 | 盘点重量建议、手工覆盖、恢复与来源持久化 | 关闭 | 建议公式 100 克舍入、手改不覆盖、恢复默认、`weight_source` 060、盲盘/零基数/桶层规则；API/ E2E |
| P2-05 | 新建盘点指定商品上限统一 200 | 关闭 | 前端/契约/后端/OpenAPI/文案统一 200；>200 拒绝；回归 |
| P2-06 | 异常包登记核对摘要 | 关闭 | 只读核对+确认、取消保留草稿、无假写入；`destroyOnHidden` 后 E2E 断言与实现一致；角色/权限/库存不变 |
| P2-07 | 概览留白与缺口下钻 | 关闭 | 单货主留白优化、双视角/缺口/构成/上月末保留；设计复评（最近变动 y=1071 为 low 观察） |
| P2-08 | 两详情双击、返回与 KPI 单位 | 关闭 | 双击互链/返回来源、KPI 主副单位统一、计数失败/截断；详情表包主吨副为遗留口径（不阻断） |
| P2-09 | 其余定稿页面保真回归 | 关闭 | 盘点/循环/异常包/两详情回归；P17 已交付结构、状态、桶层、回写/幂等、导出、权限保留；设计复评无 principle gap |

### 2.3 22 组 HTML 对照结果（22/22 覆盖）

> 组名与 P19 整改编号见 `P19_SPEC` §3.4；结果由 T30 r2 同样本/关键流、T35 R3 最终 HTML 重开操作与 11 页复拍确认，无未覆盖组。

| 组 | 结果 | 复验要点 |
|---:|---|---|
| 1 | 通过 | 三款并排 3 款 4 行 89/26.8540；移除茂智A 003 → 3 款 3 行 76/22.9140；逐仓移除 |
| 2 | 通过 | 勾选/全选/加入已选统一；首次勾选/清空 0px 位移（T32/T35） |
| 3 | 通过 | 默认已选、精确 cells；单仓 1 包 0.2509 吨不带另一仓 3 包 1.0632 吨 |
| 4 | 通过 | 默认隐藏货主/仓库/待发，在库/可发、复制/保存、字段/分行 |
| 5 | 通过 | 通用方案→继承→货主覆盖→操作员临时→3 行预览；v1 兼容 |
| 6 | 通过 | 26A-101 批号+等级 2 行 21 包/6.9604 吨、1 款；分仓/逐桶 |
| 7 | 通过 | 首屏多选商品点选/换词/键盘→URL productCodes 3 项/3 款；与高级筛选并存 |
| 8 | 通过 | 按已选查截止 cells（4 组合 89 包→确认→导 3 款 4 行）；不新增导出已选 |
| 9 | 通过 | 真实候选（货主+商品）、编码/仓库数/包吨可读、1003 不误列已选、ownerProducts 精确 |
| 10 | 通过 | 三表/legacy/CSV、服务端预览、单家隔离、冻结/换行/加粗/静态无公式；T7/T30 回读 |
| 11 | 通过 | 查询 8/5 行（门槛 7/5 达）、完整型号/业务编码、表头完整换行、可发无遮挡、零横滚 |
| 12 | 通过 | 概览双视角/缺口/构成/上月末/最近变动；单货主留白优化 |
| 13 | 通过 | 仓库详情筛选/分页/库龄/当前页导出/双击返回/互链 |
| 14 | 通过 | 商品详情分仓/待发/库龄/可发 KPI 单位；截断明示 |
| 15 | 通过 | 进行中盘点摘要/暂停/超时/作废摘要（1280 无遮挡）；连续录入 |
| 16 | 通过 | 新建盘点仓库/层/模式/范围/桶层强制明盘/200 上限/冲突 |
| 17 | 通过 | 盘点详情连续录入跨页、明盘重量建议/恢复、盲盘隔离、零值核对、来源 |
| 18 | 通过 | 循环列表日程三态/新建/冲突；未盘/差异筛选 |
| 19 | 通过 | 循环详情筛选、桶层只读折吨、恢复默认/来源、51 行跨页、货主完整 |
| 20 | 通过 | 异常包日期/状态/原因/展开/核对摘要/作废权限；真实角色不复制 |
| 21 | 通过 | 清单 4 项分隔符→未解决阻断→排除→4 行 89/26.8540；零库存单列 |
| 22 | 通过 | 按批转整款：来源/提示/from=batch/整款导出不含批次明细；T36/T35 关闭 |

## 3. 24 项旧规则与 P19 新增验收数字

### 3.1 P17 24 项业务规则（保留，未回退）

> P17 原验收记录 [P17_ACCEPTANCE.md](P17_ACCEPTANCE.md) §4 为 24/24 pass；P19 不修改其口径。P19 回归依据：T30 r2 完整基线（主/扩展）、T35 R3 关键流与 11 页复拍、T37 回归 11 例；未发现旧规则回退。逐条编号与 P17 一致，摘要如下：

| # | 结果 | P19 回归/未回退证据 |
|---:|---|---|
| 01 | 保留 | 跨货主同码不合并、停用货主历史可查；导出/客户图无货主编码/UUID（`stock-as-of`/`stock-three-pages`） |
| 02 | 保留 | 查询双零行、截止剔除双零保留负值（`stock-p6-1`/`stock-as-of`/T30 基线） |
| 03 | 保留 | 上海业务日/关账快照/重算标注、待确认不计（`stock-as-of`、T30 基线） |
| 04 | 保留 | 聚合+实桶、影子桶不计、1 件=1 包；四表指纹一致（`stock-layers`/`stock-buckets`、零写入探针） |
| 05 | 保留 | 有效字段配置/name/model 固定/业务编码前导零/客户图 externalCode（T30 r2、T35） |
| 06 | 保留 | 精确/片段/清单/分组/分行/去重、跨搜索已选、客户图单货主（P19 A1/A3/清单 E2E） |
| 07 | 保留 | 按批/整款范围提示、单家先过滤（T36/T35、`stock-as-of` batch-warning） |
| 08 | 保留 | 稳定身份、停用/改名、历史来源说明、`basis=recalc` 不称关账原件（`stock-as-of`） |
| 09 | 保留 | 缺口按格统计、汇总不抵销（T30/T35 概览/查询/详情复拍） |
| 10 | 保留 | 截止 URL 恢复、失效禁导出（`stock-as-of`、T30/T35） |
| 11 | 保留 | 页头全筛选、单家先过滤再生成、单家文件隔离（T7/T30 导出回读、T35） |
| 12 | 保留 | versionToken 贯穿预览/下载；伪造/换明细 409（`stock-as-of-p18`、T30） |
| 13 | 保留 | 三表回读/编码文本/包整数/吨四位；CSV 8 列；legacy 8 列（T7/T30；LibreOffice+openpyxl/ExcelJS） |
| 14 | 保留 | 文件名含款/行/毫秒、同天可区分、`*?~`/前导零、每仓/全局去重（T30/T35） |
| 15 | 保留 | 导出上限、>5 货主/仓库提示、分页无关、旧视图/列/Peek/键盘/调整保留（回归） |
| 16 | 保留 | 进行中摘要筛选外持续、多仓逐仓、>24h、恢复定位未盘（`stocktake` 7/7、T30 基线） |
| 17 | 保留 | 新建层/桶层/冲突/二次核对；一单一层仍暂停整仓（`stocktake`/`buckets`） |
| 18 | 保留 | 盲盘不泄露、零值核对、覆盖吨数、发现行、桶层无发现桶（API + E2E） |
| 19 | 保留 | 未录阻止、ACK、过期预览、漂移 409、整单统计（API `stocktake-post`/`integrity` + E2E） |
| 20 | 保留 | 日程三态/在办并存、层切换（`cycle-counts-schedule` 回归） |
| 21 | 保留 | 未盘/差异筛选与整单统计、桶层 0.9870 规则（`cycle-count` 5/5、T30 基线） |
| 22 | 保留 | 有效包数=未作废之和、作废页签 0 包、重置保留页签、展开（`exceptions-ledger`） |
| 23 | 保留 | 切货主清空、其他原因必填、operator 403、admin 原因+确认、重复 409、库存不变（API + E2E） |
| 24 | 保留 | 计数失败 `total=null`+retryable、桶/待发截断明示（`stock-details`、T30 基线） |

### 3.2 P19 新增验收（A1…A15）

| # | 场景 | 结果 | 数字/证据 |
|---:|---|---|---|
| A1 | 同样本选择/出图/对比/截止 | 通过 | 3 款 4 行 89 包/26.8540 吨 → 移除后 3 款 3 行 76 包/22.9140 吨；按已选 3 cells、KPI 22.9140、导 3 行仅龙山库；客户图 2x/单货主/默认隐藏/390px 有效字号 ≥10px（T30/T35） |
| A2 | 003 vs 1003 与货主+商品身份 | 通过 | 候选 003 仅 003；`ownerProducts` [[S0001,003],[S0001,002]]/3 行/58 包/17.5440；同款跨货主不折叠；token/范围/预览/导出纳入（T26/T28/T30/T35） |
| A3 | 批号/等级筛选、分行与导出/图片一致 | 通过 | LOT-901/AA、聚合层 422、26A-101 21 包/6.9604 吨、`169 3.3 re`、全半角/乱序一致（E2E/API） |
| A4 | 清单多候选/缺项/零库存/201 行 | 通过 | 4 项分隔符→阻断→排除→4 行 89/26.8540；50000 行上限显式截断告警；零库存单列；201 行预览/导出（T30/T35） |
| A5 | 同合计换明细 409 | 通过 | 旧 token/明细变化 409 `STOCK_AS_OF_STALE`；重新预览成功；legacy 兼容（`stock-as-of-p18`） |
| A6 | 21/51 跨页未盘 | 通过 | 21 行全仓/21 桶/51 行循环；保存后定位下一页/下一条，全部录完提示；空值不保存（E2E） |
| A7 | 重量建议/手改/恢复 | 通过 | 100 克舍入；手改不覆盖；恢复默认；`weight_source` 保存/刷新；盲盘/零基数/桶层规则（API/E2E） |
| A8 | 多货主继承/操作员临时/第三家动态属性 | 通过 | 通用→继承→覆盖→第三家动态属性；operator 临时不影响他人、刷新恢复；v1 兼容；审计/409/422/403；客户图 390px 可读（T30/T35） |
| A9 | 零库存完整流程 | 通过 | 可选/并排/出图显示 0；未找到/待选阻断；计数失败不冒充 0；无余额/失效分开（T30/T35） |
| A10 | 长型号/全半角/乱序/特殊字符 | 通过 | 003/1003/`169 3.3 re`/`*?~`/前导零不串款；文件名可区分；长名换行（T30/T35） |
| A11 | 大数据量/跨页/201 行/上限 | 通过 | 0/1/50/51/200/201；已选 >200 分批；清单 >200 拒绝；新建盘点 200/201；分页不影响合计（T30） |
| A12 | 条件失效/异常恢复 | 通过 | 截止失效禁导出不回全量；草稿未提交禁下载；网络失败保留输入；409 保留草稿；403 不外泄（E2E） |
| A13 | 导出文件实际打开视觉 | 通过 | 三表冻结/换行/加粗/静态无公式/编码文本/吨四位；CSV 8 列+合计；legacy；PNG 实际打开；LibreOffice 渲染 + openpyxl/ExcelJS 回读（原生 Excel 未安装） |
| A14 | 页面/密度/其他入口回归 | 通过 | 查询门槛 1440 8 行/1280 5 行（≥7/≥5）；零重叠/横滚/遮挡；概览/详情/异常包/循环/盘点回归；11 页设计复评（T30/T35） |
| A15 | 客户图微信可读性（390px） | 通过 | 逻辑宽 480/2x 960、最小正文 16 → 13.0px@390；弹窗实显 310 → 10.33px；PNG 3 行 960×1040、26A 960×1024；保留单货主/默认隐藏/分行/字段/拦截（T24/T30/T35） |

## 4. 11 页设计还原结论（T35 R3，绑定 `6ca3ad7d`）

> 审计由非实现者执行：T35 R3 绑定 `6ca3ad7d`（独立 `npm run build` exit 0），重开最终 HTML 与正式实现并操作关键流；11 页 × 1440/1280 重拍，页面横向溢出全 0。五类标记与 T30 r2 一致：**9 aligned / 2 acceptable deviation（low）/ 0 principle gap**；无 `部分实现`/`未实现` open 项；`与业务规则冲突` 项按正式规则处置（内部编码、演示角色/数据、本地方案、三表公式不复制）。

| # | 页面 | 五类标记/审计结论 | 残余（low/观察） |
|---:|---|---|---|
| 1 | `/stock` 概览 | 完整还原（主路径）+ 合理优化（首屏取舍） | 最近变动 y=1071 观察 |
| 2 | `/stock/query` 查询 | 完整还原（表头/首屏多选/首勾 0 位移/清单/密度门槛达标） | 密度 8/5 低于优化 9/6（门槛 7/5 达）；1280 表体 18px 内滚；字段长标签 CSS 省略（完整文本在 tag/候选/chips） |
| 3 | `/stock/as-of` 截止 | 完整还原（候选 R2-01 关闭、ownerProducts、整款来源、提示、导出） | 1280 KPI 2×2、明细下滚 |
| 4 | `/stocktakes` 盘点列表 | 完整还原 | — |
| 5 | `/cycle-counts` 循环列表/日程 | 完整还原 | — |
| 6 | `/exceptions` 异常包 | 完整还原（空态） | 有数据态未在本审独立复现 |
| 7 | `/stock/warehouses/:code` 仓库详情 | 完整还原 | — |
| 8 | `/stock/products/:code` 商品详情 | 完整还原 | 详情表包主吨副为 P2-08 外遗留口径 |
| 9 | `/stocktakes/new` 新建盘点 | 完整还原 | — |
| 10 | `/stocktakes/:id` 盘点详情 | 完整还原（已完成态；写入态由 T7/T30） | 写入态本审未独立复现 |
| 11 | `/cycle-counts/:id` 循环详情 | 完整还原 | 重量来源/恢复/51 行跨页依 T7/T30 E2E |

**T11 findings 关闭**：F-DR-01/02/08（T24/T32）、F-DR-03/04（T26/T28/T34）、F-DR-05/07（T29/T31）、F-DR-06（T24 390px 版式，T30/T35 复验）全部关闭；F-DR-06 以「390px 有效字号 ≥10px」可执行验收替代原「点开放大」争议，撤回 T7「微信聊天窗口缩放后仍易读」无证据结论。

## 5. 测试与验证数字

### 5.1 最终代码 SHA `6ca3ad7d` 与 T30 r2（`6350f7cf`）

| 命令/范围 | exit | 结果 | 证据 |
|---|---:|---|---|
| `npm run check:preflight`（`6350f7cf`） | 0 | 32.2s；文案禁用词 0、token 新增 0、裸 DOM title 0 | `.local/evidence/p19/r2/`；`.local/p19-test-ledger.md` §8 |
| `npm run build`（`6350f7cf` / 最终 `6ca3ad7d`） | 0 | 58.0s（T35 在 `6ca3ad7d` 独立 build exit 0） | `r2/`、`.local/evidence/p19-design/r3/build.log` |
| API 合同 5 文件 | 0 | **42/42**（stock-as-of、stock-as-of-p18、stock-p17、web-lists、web-lists-p18；含 ownerProducts/exact/packagingTrait） | `.local/p19-test-ledger.md` §8 |
| API 其余 6 文件 | 0 | **23/23**（web-exports、p18-display-scheme、p5-3-capability、migration-chain、stocktake-p18、cycle-count-p18） | 同上 |
| 迁移 060 | 0 | up/down/再 up=ok；down guard=blocked；旧库默认继承=ok；migration-chain 2/2；**120 文件/最新 060** | 同上 |
| E2E 完整基线主套件（`d372e827`，T31/T32 前） | 1 | 88 tests / 87 passed / 1 failed（T29 新测试自测 `.ant-table-body`，T31 修）；`workers=1`、`retries=0`、独立临时库 | `r2/e2e-main/` |
| E2E 完整基线扩展 15 spec（`d372e827`） | 1 | 45 tests / 44 passed / 1 failed（T29 新测试自测 sticky 测量，T31 修） | `r2/e2e-extra/` |
| 最终定向（`6350f7cf`） | 0 | stocktake **7/7**、cycle-count-detail **5/5**、stock-three-pages **32/32**、stock-aging **4/4**；组合 48 例 47/48（唯一密度失败为 test-order/shared-state，单独 32/32；T30-F6 记录） | `r2/e2e-final-targeted*` |
| T33 组合复跑 | 0 | **36/36**（stock-three-pages + stock-aging 组合，偏好恢复后） | `.local/t33-e2e-combo.log` |
| T34 定向 | 0 | **2 passed**（型号候选弹层/标签 + ownerProducts 精确应用） | `.local/t34-e2e-both.log` |
| T36 定向 | 0 | 首次 1 failed（新用例夹具/期望自测）→ 修复后 **4 passed + 3 passed**（stock-three-pages T36/T32 + stock-as-of T28/已选 3 例） | `.local/t36-e2e-reg.log`、`t36-e2e-reg2.log` |
| T35 设计复评 | 0 | verdict **pass**，无新增 open finding；R2-01/T36 关闭；11 页 9 aligned/2 low/0 gap | `.local/p19-design-audit.md` §R3、`.local/evidence/p19-design/r3/` |
| T37 增量评审 | 0 | verdict **pass**，无 findings；独立 11 个 E2E 用例 + preflight exit 0 | `.local/review-t37/P19-T37-review.md` |
| 零写入指纹 | 0 | 13 个读端点前后 `stock_aggregate`(124)/`stock_buckets`(3)/`stock_journal`(764)/`operation_log`(583) 不变（changed=[]） | `r2/zero-side-effect.json` |
| 同样本行动 | 0 | 89/26.8540→76/22.9140；26A 21 包/6.9604 吨/1 款；3 行 PNG 960×1040、26A 960×1024；零库存 0；显示方案/盘点/异常包回归 | `.local/p19-test-ledger.md` §8.2、`r2/actions/` |

### 5.2 组级 L3（L3 R2 未通过；L3 R3 仅剩既有 FL-09，按用户例外候选可交付、不写全绿）

- **P18 已合并 master `2a73e1b2`**：P18 L3b 通过——单测 **1101/1101**、主套件 **656/656**、目录套件 **22/22**；证据 `.local/evidence/p18-l3b/`（P18 验收见其原始记录，本记录不覆盖 P18 段落）。
- **L3 R2（合并候选 `fe2fa290`，本批第 2 次 L3，2026-12-15；未通过）**：
  - 完整 `npm run test`：**1121 tests / 1121 pass / 0 fail / exit 0**（约 63.1 分钟）。
  - 完整 `npm run test:e2e`：主套件 **686 tests：680 passed / 6 failed（4994.7s，约 1.4h）**；目录套件 **22 tests：22 passed / 0 failed（381.7s）**；主/目录分别执行、分别判定；总 exit 1 → **L3 未通过**（原始数字非全绿；本 SHA 未重跑完整套件）。
  - 6 失败分类（隔离同 SHA、`workers=1`、`retries=0`、独立临时库；仅缩小复现，非 L3 重跑）：① `cycle-counts-schedule.spec.ts:102`（等待新仓选项超时）与 ② `cycle-counts-schedule.spec.ts:360`（层回显为件重桶层）→ **共享状态/时序**；整 spec 单跑 **3/3 passed**。③ `list-ux-a-resize.spec.ts:50` → **既有 FL-09**（长任务 52ms；**保持 OPEN**，不宣称关闭）。④ `stock-as-of.spec.ts:1403`（P19 T28，`layout.popup=null`）→ **测试/时序（全量负载）**；单用例 **1/1 passed**、`--repeat-each=5` **5/5 passed**。⑤ `stock-three-pages.spec.ts:1320`（P19 F-08/F-09/F-06/A8，等待货主选项超时）→ **共享状态/测试顺序**；整 spec 单跑 **33/33 passed**。⑥ `web-lists.spec.ts:40`（B1b1 旧 `stock-list` 内 `role=status` 文案）→ **测试漂移**（P19 T32 已把选择状态移至 `stock-selection-bar`，产品可访问状态仍在）；孤立确定 **1/1 failed**。**无新增产品缺陷被本轮证据证明**；失败冻结 `.local/evidence/p19-l3/merged/`；隔离日志 `.local/evidence/p19-l3/merged/isolation/`；分类 `failure-classification.md`。
  - 旧候选 `da0f5ccb` 单测 1111/1111 仅历史，不作为本候选结果；`fe2fa290` 的完整 test/E2E 各只跑一次。
- **测试侧修复（T39/T40/T41；仅 `tests/e2e/`，无产品改动）**：
  - **T39 `b02b1639`**（`cycle-counts-schedule.spec.ts`）：稳定循环日程选择器与主数据检索；验证 cycle counts **3/3**、组合 **22/22**。
  - **T40 `0412b6cb`**（`web-lists.spec.ts`、`stock-three-pages.spec.ts`）：选择栏断言同步与主数据隔离；验证 web-lists + three-pages **41/41**。
  - **T41 `50d8de53`**（`stock-as-of.spec.ts`）：等待型号候选布局弹层稳定；验证 stock-as-of **27/27**、单用例 `--repeat-each=5` **5/5**。
  - 修复均为测试侧（无产品/迁移改动）；旧断言未被删除/放宽，未加 sleep/retries/fixme；T39/T40/T41 后 preflight/build 通过（实现方记录）。
- **用户决定（2026-12-15，P19-22）**：批准**第 3 次完整 L3（预算例外）**；若仅剩既有 **FL-09**，按既有例外记录原始数字、**不写全绿**、FL 保持 OPEN、候选可交付；若出现新产品/确定性缺陷则停下报告。**例外接受 ≠ L3 通过 ≠ FL 关闭 ≠ 可合并。**
- **L3 R3（第 3 次完整 L3，候选 `ae1f5e2b`，代码树 `50d8de53`，合并态；2026-12-15）**：
  - 完整 `npm run test`：**1121 tests / 1121 pass / 0 fail / exit 0**（约 66.9 分钟）。
  - 完整 `npm run test:e2e`：主套件 **686 tests：684 passed / 2 failed / 0 skipped / 0 flaky（4899.6s，exit 1）**；目录套件 **22 tests：22 passed / 0 failed（403.3s，exit 0）**；主/目录分别执行、分别判定；合计 706/708 passed、2 failed，**`npm run test:e2e` 退出码为 1 — 原始数字非全绿，不宣称全绿/「L3 通过」**。
  - 仅有的 2 项失败均为**既有 FL-09**：`list-ux-a-resize.spec.ts:50` inbound 长任务 **56ms**、outbound 长任务 **60ms**（期望空数组）；**FL-09 保持 OPEN、不关闭**；**FL-20 本轮通过（不关闭）**；**无新增产品/确定性/共享状态失败**。
  - T39/T40/T41 修复在完整默认顺序生效：`cycle-counts-schedule.spec.ts` 80/81/82（T39；通过 28.0s/15.7s/24.1s）、`web-lists.spec.ts:40` 四个 kind（T40；615–618 通过）、`stock-three-pages.spec.ts:1320`（T40；通过 21.1s）、`stock-as-of.spec.ts:1403`（T41；通过 12.9s）；R2 的 `reports-ledger.spec.ts:124` 人工顺序失败未在完整默认顺序出现。
  - 本候选完整 test/E2E 各执行一次；未同 SHA 重跑、未自动第 4 次；证据 `.local/evidence/p19-l3-r3/`（`test.log`、`test.exit`、`test-summary.txt`、`e2e.log`、`e2e.exit`、`e2e-summary.json`、`failure-classification.md`、`e2e-artifacts/`），台账 `.local/p19-test-ledger.md` §10。
  - **按用户 P19-22 例外口径**：仅剩既有 FL-09 时，**不写全绿**（`test:e2e` exit 1）、**候选可交付**、**不自动合并**（合并需用户另行明确批准）；未写 L3 全绿/合并授权。`ae1f5e2b` 为 L3 R3 候选（含 T42 docs）；最终候选见下方 T45 更新（`P19_FINAL_CANDIDATE_SHA` = 本次 T45 docs 提交后；**代码树与 `50d8de53` 一致，代码未变**）。
  - **T45 更新**：master 在 P18 merge 后新增 P18 收尾 docs `efcfbf20`（docs-only）；已合入 P19 分支为 merge `f7e5a794`（仅 `IMPLEMENTATION_PLAN`/`PAGE_INVENTORY` 两处文档冲突保留 P18+P19 两段）；**代码树仍 `50d8de53` 未变，L3 R3 结果仍绑定该代码树**（1121/1121；E2E 主 684/686 仅 FL-09；目录 22/22；不写全绿；FL-09 OPEN）；最终候选 = 本次 T45 docs 提交后。
- **L3 通过后不得追加任何提交（含 docs）**；若必须改产品/测试/迁移，须新 SHA 重做完整 L3，不得只跑受影响 E2E 替代。当前不得写「L3 通过/全绿」。
- **FL 例外**：P17 的 FL-09/FL-20 等既有例外保持 OPEN，**不构成 P19 合并授权**；P19 L3 若出现失败，按 `TEAM_TEST_GOVERNANCE` §24 冻结/分类/隔离/新 SHA 重做。

### 5.3 测试环境备注

- tsx 缓存：子成员会话中直接运行合同字面 `npx tsx --test ...` 偶发 exit 1 无输出（"Windows Job runner exited ... managed range empty"；standalone 亦复现），加 `--no-cache` 后同测试集稳定通过；T30 r2 的 API 42/42+23/23 以 `npx tsx --no-cache --test` 记录，另以原生 TS 运行交叉验证。**L3 前建议队长/verifier 在稳定 shell 用字面命令复跑留档。**
- 组合命令共享状态：`stock-aging-summary` 保存 stock 列偏好未恢复曾致后续 density 失败（T30-F6）；T33 已加恢复/清理，组合 36/36。主/扩展分套件执行不受影响。
- 一次性克隆夹具：T35 按 T36 E2E 同口径在一次性 clone 补 3 条 S9002 桶 journal 行以核 21 包口径；`seed-sample.cjs` 对 S9002 只写 `stock_buckets` 未写 `stock_journal`，属夹具缺口，非 as-of 层/关账缺陷。
- T20：21 桶跨页用例原 off-by-one 夹具（前置保存前 20 桶）已修；`cleanup` 的 `try/catch+warn` 为可评审点（不吞主断言）。
- 原生 Excel 未安装：使用 LibreOffice 兼容渲染 + openpyxl/ExcelJS 回读，不等同原生 Excel 视觉验收。
- 端口/库：T30 r2 结束后 4313/4314/5176 已释放；T35 自建 4320/5181 与一次性库；当前主预览进程已退出（4311/5174 无监听），预览未重建；L3 前按门禁清残留进程与 `maozhi_test_*`。
- 合并后 `.umi` 陈旧：合入 P18 master 后 `.umi` 生成物与合并后代码不一致（构建/预检异常），经 `npm run setup -w @wms/web` 重新生成 `.umi` 后 `check:preflight`/`build` 通过；后续 L3 前若切换分支/合并须重跑 setup，不以旧 `.umi` 判定失败。

## 6. 遗留问题与残余风险

| # | 类别 | 说明 | 处置 |
|---:|---|---|---|
| R-01 | low（测试覆盖） | T23 R-01：A1 完整同样本流、真多货主 split、客户图复制降级/可发拦截分支无提交测试（T30 r2 sample-actions 与组件级 E2E/API 已验证行为） | 记录；后续补提交测试，不阻断 |
| R-02 | low（数量样本） | 密度实测 8/5 低于优化目标 9/6（硬门槛 7/5 达）；T24/T11 的 9/6 样本/行高与 clone 不一致 | 已登记 low 可接受偏差；不再宣称 9/6 |
| R-03 | low（版式） | 1280 查询表体 18px 内滚；截止 1280 KPI 2×2、明细下滚；概览最近变动 y=1071；详情表包主吨副遗留 | 已登记 acceptable deviation/观察；后续 UI 清理 |
| R-04 | low（观察） | 型号候选字段内长标签 CSS 省略（完整文本在 tag DOM/候选/chips） | 观察，不阻断 |
| R-05 | 证据边界 | 真实微信客户端未验（仅 390 等比模拟 + 实际 PNG 回读）；长图安全高度（当前筛选 103 行 960×17116）未单独边界验证 | 不得写微信实测通过；后续现场补验 |
| R-06 | 证据边界 | 未独立复现：写入态盘点/循环、异常包有数据态、显示方案服务端保存（T7/T30 E2E/API 覆盖）、原生 Excel 视觉 | 列明边界，不夸大为全量现场验收 |
| R-07 | 评审点 | T20 `cleanup` `try/catch+warn`；T37 观察共享 clone seed 缺 S9002 journal（夹具缺口，非产品） | 后续评审/夹具修正 |
| R-08 | 流程 | L3 R2 未通过；**第 3 次 L3（R3，`ae1f5e2b`）仅剩既有 FL-09（inbound 56ms、outbound 60ms；`test:e2e` exit 1）**，按用户 P19-22 例外**不写全绿、候选可交付、不自动合并**；FL-09 保持 OPEN；P17 FL-09/FL-20 例外不构成 P19 合并授权；未合并/未 push/预览未重建 | 用户批准第 3 次 L3（P19-22）与 FL-09 例外；待用户明确批准合并/推送/预览 |

**无 blocker/high 未关闭。** P0/P1/P2 32/32 关闭；T8 13 项与 T11 8 项 findings 全部关闭；T11/T25/T35/T37 无未关闭 finding（R2-01 已关闭）。**P19 L3 R2 未通过；第 3 次 L3（R3）仅剩既有 FL-09（2 项，56/60ms），按用户 P19-22 例外候选可交付、不写全绿；FL-09 保持 OPEN；合并/推送需用户另行明确批准。**

## 7. 不变量与合规核对

| 检查项 | 结果 |
|---|---|
| 路由/侧栏/权限点 | `apps/web/config/routes.ts` 40 path / 15 hideInMenu；侧栏 23（2/2/6/7/3/3）；报表 7；`routes.ts`/侧栏/权限点相对 `d0626ed2` **零 diff**（T23/T30/T35/T37 复核） |
| 迁移 | **120 文件（60 up + 60 down）**，最新 `060_display_scheme`；059 后仅 060；除 060 外迁移零 diff；060 up/down/再 up 通过 |
| 新依赖/UI 库/字体 | `package.json`/锁文件零 diff；无新 UI 库/字体/图表库/服务端出图依赖 |
| 读写链 | 未新增路由/侧栏/权限点/角色；库存写链/确认口径/事务/幂等/审计口径未改；仅新增 admin 配置审计 `stock.display_plan.save` 与 owner capability `display` 段；读接口零写入（13 端点指纹不变） |
| 文案/内部标识 | 零「供应商」；界面/导出无货主编码/UUID/内部 ID；业务编码用 `externalCode`，缺失「未记录」；**P24-20 注记：非内部 UUID 的真实商品编码（`master_products.code`，如 003/011/014）作为“商品编码”可展示/可搜索（列表列默认隐藏、内部 UUID 显示 `—`），内部 UUID/货主编码仍不展示、不匹配；历史结论保留** |
| 范围 | P19 相对 `d0626ed2` 的提交 29 笔（`0bea5164`…`6ca3ad7d`）+ T9 closeout docs `da0f5ccb`；**P19 分支已合入 P18 master（merge `674f5d39`）**，代码树含 P18 报表组改动；两批合计仍 **40/15/23/7**、迁移 **120/060**；P19 无迁移外/路由/侧栏/权限改动 |
| 行为兼容 | P17 旧能力与 24 项规则保留；`kind=stock` 保存视图/列 key/旧 URL/legacy 8 列/旧断言不删；v1 owner capability 兼容；读接口零写入 |

## 8. 候选与组级 L3 流程

- **批次**：P19（库存组定稿还原与整改）；基线 `master d0626ed2`；分支 `codex/p19-stock-remediation`。
- **实现/产品代码 SHA**：P19 代码 `6ca3ad7d`（工作区干净；T34 `6cd462d3` + T36 `6ca3ad7d`；T35/T37 绑定）；**合并后代码树 `674f5d39`**（`Merge branch 'master' into codex/p19-stock-remediation`，parents `da0f5ccb` + `2a73e1b2`）。
- **P18 合并状态**：P18 报表组已以 `--no-ff` 合并为 **`master 2a73e1b2`**（parents `d0626ed2` + `03f910fe`；P18 L3b：单测 1101/1101、主 656/656、目录 22/22 通过；证据 `.local/evidence/p18-l3b/`）；P18 原段落保留，本记录不覆盖。
- **P19 合入 P18 master**：`codex/p19-stock-remediation` 已合并 `master 2a73e1b2` 为 **merge `674f5d39`**；冲突仅 3 处文档——`docs/IMPLEMENTATION_PLAN.md`、`docs/PAGE_INVENTORY.md`（保留 P18 + P19 两段）与 `docs/api/openapi.json`（合并后重新生成）；合并后 `.umi` 陈旧经 `npm run setup -w @wms/web` 重新生成，preflight/build 通过。
- **提交链（`d0626ed2..6ca3ad7d`，29 笔）**：
  `0bea5164` docs 合同 → `23302fdb`/`83fa3578` API → `7cc9b58a`/`aff918bb`/`4fec31ac` Web → `0f93eb77` docs 校正 → `58ee7150` API → `9a703d48`/`04c28ddf`/`4d506e79`/`cfa23fb0`/`e4de38d3`/`796d0d40` 修复/测试 → `a25fc0d9`/`f77467b3` 测试 → `2abacab0` docs → `a4b9b1b3` Web → `8cd540a9`/`f3d42801`/`87f62220`/`d372e827`/`3be544c9`/`6350f7cf`/`93ae86fe` T22/T26/T24/T28/T31/T32/T33 → `6cd462d3`/`6ca3ad7d` T34/T36 → `da0f5ccb` T9 docs → `674f5d39` merge P18 master → `fe2fa290` T38 docs → `b02b1639` T39 → `0412b6cb` T40 → `50d8de53` T41。
- **最终候选与合并（T45/T46）**：P19 最终候选 `94d89937`（代码树 `50d8de53`）已入 master；**P19 已按用户批准（第 3 次 L3 + FL-09 例外）以 `--no-ff` 合并 master `dca16a9a`**（parents `efcfbf20`（P18 收尾）+ `94d89937`），`origin/master` 已同步 `dca16a9a`；分支 `codex/p19-merge-closeout` 基于 `dca16a9a`。**合并后收口 docs 将在本次提交后 `--no-ff` 合入 master。** L3 R3 候选 `ae1f5e2b`（T42 docs）结果仍绑定代码树 `50d8de53`，仅 docs 追加，不改代码/测试/迁移。
- **L3 R3 结果（候选 `ae1f5e2b`，第 3 次）**：完整单测 **1121/1121 exit 0**；E2E 主 **686 tests 684 pass / 2 fail（仅既有 FL-09：`list-ux-a-resize` inbound 56ms、outbound 60ms；4899.6s，exit 1）**、目录 **22/22（403.3s，exit 0）**；T39/T40/T41 修复在完整默认顺序生效；无新增产品/确定性/共享状态失败；FL-09 保持 OPEN、FL-20 本轮通过不关闭。**按用户 P19-22 例外：不写全绿、候选可交付、不自动合并；合并/推送需用户明确批准。**
- **旧候选与历史 L3 结果**：`da0f5ccb`（T9 docs，代码树 `6ca3ad7d`）单测 1111/1111 仅历史；`fe2fa290`（T38 docs，代码树 `674f5d39`）为 L3 R2 候选——完整单测 1121/1121、E2E 主 680/686（6 failed）、目录 22/22，**L3 未通过**；5 项测试侧失败由 T39/T40/T41 修复，1 项既有 FL-09；**均不作最终结果**。
- **L3 纪律**：T10 在候选 SHA 上执行一次完整 test + 完整 E2E（主/目录分别、`retries=0`、`workers=1`、独立临时库）；失败冻结/分类/隔离，修复落新 SHA 后重做完整 L3；L3 通过后不追加任何提交（含 docs）。**第 3 次 L3 已完成（预算例外，P19-22）；不自动第 4 次；本记录不写 L3 全绿/L3 通过。**
- **合并/推送/预览**：P19 **已合并 master `dca16a9a` 并 push**（`origin/master` 同步 `dca16a9a`；P18 合并 `2a73e1b2` 与收尾 `efcfbf20` 保留）；合并依据为用户批准第 3 次 L3 与 FL-09 例外（P19-22），**不写 L3 全绿、FL-09 保持 OPEN**；**常驻预览待按最终 master 重建**（4311/5174；替换当前 P18/master 预览进程 PID 5332；重建结果待队长执行后登记）；生产/设备/现场验收未做。
- **与 P18 报表组协调（编号裁决与合并顺序）**：2026-12-14 用户选择 A——报表分析组保留 **P18**（`.local/p18-work`，`codex/p18-reports`，`DECISION_LOG` P18-1…P18-15，不建 060）；库存组整改使用 **P19**（本记录/`P19_SPEC`/`P19_ACCEPTANCE`）；两批不再同名。**协调状态（T42 更新）：P18 已合并 master `2a73e1b2`；P19 已把 P18 master 合入本分支（merge `674f5d39`）；L3 R2 在 `fe2fa290` 未通过（5 项测试侧 + 既有 FL-09）；T39/T40/T41 已修测试侧；用户批准第 3 次 L3（FL-09 既有例外）；P19 合并 master 仍需用户明确批准，不自动合并/推送。** 迁移 060 仅本批使用；P18 不建 060。
- **工作区验证**：当前分支 `codex/p19-merge-closeout` @ `dca16a9a`（P19 合并提交；代码树 `50d8de53` 未变；工作区干净）；本次只改 docs（合并后收口）；常驻预览待按最终 master 重建（当前 4311/5174 仍为 P18/master 预览进程 PID 5332，head=`efcfbf20`，**非 P19**，不作为 P19 验收证据）；L3 结束后端口 4312/4313/4314/5175/5176 空闲、`maozhi_test_*` 无残留。

## 9. 证据索引（只引用 `.local` 相对路径，不进 Git）

| 证据 | 路径 |
|---|---|
| 独立验证台账（T7/T30 r2、同样本、零写入、残余） | `.local/p19-test-ledger.md` |
| 设计复原审计（T7/T30 r2；T35 R3 置顶） | `.local/p19-design-audit.md` |
| T35 R3 证据（11 页复拍、关键流、build、观察） | `.local/evidence/p19-design/r3/`（`build.log`、`pages.json`、`flows*.log`、`impl/`、`flows/`、`ref/`） |
| T8 评审 / T23 二轮复评 / T37 增量评审 | `.local/review-t8/P19-T8-review.md`、`.local/review-t23/P19-T23-review.md`、`.local/review-t37/P19-T37-review.md` |
| T30 r2 证据（E2E 基线/定向、探针、截图、导出、390px 模拟、零写入） | `.local/evidence/p19/r2/`（`e2e-main/`、`e2e-extra/`、`e2e-final-targeted*`、`probes/`、`actions/`、`wechat-390/`、`visual/`、`zero-side-effect.json`） |
| T24/T29/T31/T33/T34/T36 定向日志 | `.local/t29-e2e.log`、`.local/t31-e2e.log`、`.local/t33-e2e-combo.log`、`.local/t34-e2e-both.log`、`.local/t36-e2e-reg*.log`、`.local/evidence/p19/` |
| 客户图 390px 模拟/T24 截图 | `.local/evidence/p19/t24-image-390.png`；`.local/evidence/p19/r2/wechat-390/` |
| Excel 视觉/回读 | `.local/evidence/p19/excel-visual.md`、`exports/render-*-final.png`、`exports/`（LibreOffice/openpyxl/ExcelJS） |
| 样本/导出/PNG | `.local/evidence/p19/r2/actions/`（3 行/26A PNG、xlsx）、`.local/evidence/p19/` |
| L3 R2（候选 `fe2fa290`）完整 test/E2E、失败附件、隔离、分类 | `.local/evidence/p19-l3/merged/`（`test.log`、`e2e.log`、`e2e-artifacts/`、`isolation/`、`failure-classification.md`、`ledger-t10-section.md`）；`.local/p19-test-ledger.md` §9 |
| T39/T40/T41 修复与验证 | `b02b1639`、`0412b6cb`、`50d8de53`（仅 `tests/e2e/`）；`.local/t40-preflight.log`、`.local/t40-build.log`、`.local/tmp-t41-full.log`、`.local/tmp-t41-repeat5.log`、`.local/tmp-t41-combo.log`；计数见 §5.2 |
| L3 R3（候选 `ae1f5e2b`，代码树 `50d8de53`）完整 test/E2E、2 个 FL-09 失败附件、分类 | `.local/evidence/p19-l3-r3/`（`test.log`、`test.exit`、`test-summary.txt`、`e2e.log`、`e2e.exit`、`e2e-summary.json`、`failure-classification.md`、`e2e-artifacts/`）；`.local/p19-test-ledger.md` §10 |
| 合并后环境（`.umi`/tsx/组合状态） | `.local/evidence/p19-l3/merged/sha-check.txt`、`failure-classification.md`；`.local/evidence/p18-l3b/` |
| P18 收尾 docs 与合并 | master `efcfbf20`（`P18_ACCEPTANCE`/`P18_SPEC`/`E2E_FLAKE_LEDGER`/`DECISION_LOG`/`IMPLEMENTATION_PLAN`/`PAGE_INVENTORY`/`PRODUCT_MASTER`，docs-only）；P19 分支 merge `f7e5a794`（parents `7f4681cd` + `efcfbf20`；代码树 `50d8de53` 未变） |

## 10. 状态分层

| 层级 | 状态 |
|---|---|
| 代码完成 | 完成（P19 `6ca3ad7d`/代码树 `50d8de53`；T34/T36/T39/T40/T41 已入；最终候选 `94d89937` 已入；P19 已以 `--no-ff` 合并 master `dca16a9a` 并 push；合并后收口 docs 本次提交后 `--no-ff` 合入 master） |
| 构建通过 | T30 r2 `6350f7cf` build exit 0；T35 在 `6ca3ad7d` 独立 build exit 0；合并 `674f5d39` 后 `npm run setup -w @wms/web` 重新生成 `.umi`，preflight/build 通过 |
| 浏览器/设计验证 | 完成（T30 r2 11 页 1440/1280 + 关键流 + 390px 模拟；T35 R3 重开最终 HTML + 11 页复拍；T37 回归 11 例） |
| 独立评审 | T8 needs_revision → T23 pass；T25 needs_revision（R2-01 low）→ T35 pass；T37 pass；T11 findings 全部关闭；R-01 low 残余 |
| 组级 L3 | L3 R1/R2 等历史结果见 §5.2；**第 3 次 L3（R3，候选 `ae1f5e2b`，代码树 `50d8de53`）：单测 1121/1121 exit 0；E2E 主 684/686（仅既有 FL-09：inbound 56ms、outbound 60ms；4899.6s，exit 1）、目录 22/22（403.3s，exit 0）**；按用户 P19-22 例外：**不写全绿、候选可交付、不自动合并**；FL-09 保持 OPEN、FL-20 本轮通过不关闭；未写 L3 全绿/L3 通过 |
| 合并/预览 | **P19 已按用户批准以 `--no-ff` 合并 master `dca16a9a`（parents `efcfbf20` + `94d89937`）并 push，`origin/master` 同步**；P18 合并 `2a73e1b2` 与收尾 `efcfbf20` 保留；合并后收口 docs 将在本次提交后 `--no-ff` 合入 master；**常驻预览待按最终 master 重建**（4311/5174，替换 P18/master 预览进程 PID 5332；重建结果待队长执行后登记）；生产/设备/现场验收未做 |
| 生产/设备/现场验收 | **未做**（真实微信/原生 Excel/长图边界/写入态异常包等未独立验证，见 §6） |

## 11. 变更记录

- 2026-12-15 T9：新建本验收记录，记录 P0/P1/P2 32/32 关闭、22 组对照、11 页设计复原（9 aligned/2 low/0 gap + 五类标记）、P17 24 项保留、P19 A1…A15 数字、T30 r2/T33/T34/T36/T35/T37 测试与评审数字、T8/T11 findings 全部关闭与残余/证据边界、迁移 120/060、计数 40/15/23/7、候选 `P19_FINAL_CANDIDATE_SHA`（代码树同 `6ca3ad7d`）、未合并/未 push/预览未重建、L3 待 T10、P18/P19 编号裁决与协调状态；同步 `IMPLEMENTATION_PLAN` P19、`PRODUCT_MASTER`、`AUDIT_FINDINGS` P19、`DECISION_LOG` P19-20、`PAGE_INVENTORY`、`TEAM_TEST_GOVERNANCE` §24、`P19_SPEC` 状态。**只改 docs，未写产品/测试/迁移，未 commit/push；不写 L3 通过/合并授权。**
- 2026-12-15 T38：合并态更新——P18 已合并 master `2a73e1b2`（L3b：单测 1101/1101、主 656/656、目录 22/22；证据 `.local/evidence/p18-l3b/`）；P19 分支已合入 P18 master（merge `674f5d39`；3 处文档冲突已解、openapi 重生成、`.umi` 经 `npm run setup -w @wms/web` 重新生成、preflight/build 通过）；T10 旧候选 `da0f5ccb` 单测 1111/1111 不作最终、L3 待新候选重跑；更新候选为 `P19_FINAL_CANDIDATE_SHA`（代码树 `674f5d39`）、未合并/未 push/预览未重建（主预览进程已退出，4311/5174 无监听）；记录 P18 段落保留；同步 `IMPLEMENTATION_PLAN` P19、`PRODUCT_MASTER`、`AUDIT_FINDINGS` P19、`DECISION_LOG` P19-21、`PAGE_INVENTORY`、`TEAM_TEST_GOVERNANCE` §24.5、`P19_SPEC` 状态。**只改 docs，未写产品/测试/迁移，未 commit/push；不写 L3 通过/合并授权。**
- 2026-12-15 T42：L3 R2 结果与修复更新——合并候选 `fe2fa290` 完整单测 1121/1121 exit 0；E2E 主 686 tests 680 pass/6 fail（4994.7s）、目录 22/22（381.7s）→ **L3 未通过**；6 失败分类与隔离（cycle-counts-schedule:102/360 共享状态、list-ux-a-resize:50 既有 FL-09、stock-as-of:1403 时序、stock-three-pages:1320 共享状态、web-lists:40 测试漂移），无新增产品缺陷被证明；T39 `b02b1639`（cycle schedule 3/3、组合 22/22）、T40 `0412b6cb`（web-lists+three-pages 41/41）、T41 `50d8de53`（stock-as-of 27/27、repeat5 5/5）测试侧修复；用户 2026-12-15 批准第 3 次完整 L3（预算例外）并接受既有 FL-09 例外（P19-22）；候选 = 本次 docs 提交后的 `P19_FINAL_CANDIDATE_SHA`（代码树 `50d8de53`）、L3 R3 待 T10、未合并/未 push/预览未重建；同步 `IMPLEMENTATION_PLAN` P19、`PRODUCT_MASTER`、`AUDIT_FINDINGS` P19、`DECISION_LOG` P19-22、`PAGE_INVENTORY`、`TEAM_TEST_GOVERNANCE` §24.5、`P19_SPEC` 状态。**只改 docs，未写产品/测试/迁移，未 commit/push；不写 L3 通过/合并授权。**
- 2026-12-15 T44：第 3 次 L3（R3）结果与最终候选——候选 `ae1f5e2b`（代码树 `50d8de53`）：完整单测 **1121/1121 exit 0**；E2E 主 **686 tests：684 pass / 2 fail（仅既有 FL-09：`list-ux-a-resize` inbound 56ms、outbound 60ms；4899.6s，exit 1）**、目录 **22/22（403.3s，exit 0）**；T39/T40/T41 修复在完整默认顺序生效；无新增产品/确定性/共享状态失败；FL-09 保持 OPEN、FL-20 本轮通过不关闭；**按用户 P19-22 例外：不写全绿、候选可交付、不自动合并**。最终候选 `P19_FINAL_CANDIDATE_SHA` = 本次 docs 提交后（代码树 `50d8de53`，代码未变）；未合并/未 push/预览未重建（4311/5174 无监听）；L3 R3 证据 `.local/evidence/p19-l3-r3/`、台账 §10；同步 `IMPLEMENTATION_PLAN` P19、`PRODUCT_MASTER`、`AUDIT_FINDINGS` P19、`DECISION_LOG` P19-23、`PAGE_INVENTORY`、`TEAM_TEST_GOVERNANCE` §24.5、`P19_SPEC` 状态。**只改 docs，未写产品/测试/迁移，未 commit/push；不写 L3 全绿/合并授权。**
- 2026-12-15 T45：P18 收尾 docs 并入与最终候选——master 为 P18 收尾 docs `efcfbf20`（docs-only：`P18_ACCEPTANCE`/`P18_SPEC`/`E2E_FLAKE_LEDGER`/`DECISION_LOG`/`IMPLEMENTATION_PLAN`/`PAGE_INVENTORY`/`PRODUCT_MASTER`）；已合入 P19 分支为 merge `f7e5a794`（parents `7f4681cd` + `efcfbf20`；仅 2 处文档冲突保留 P18+P19 两段；**代码树仍 `50d8de53` 未变**）；L3 R3 结果仍绑定代码树 `50d8de53`（单测 1121/1121；E2E 主 684/686 仅 FL-09；目录 22/22；不写全绿；FL-09 OPEN）；最终候选 `P19_FINAL_CANDIDATE_SHA` = 本次 T45 docs 提交后；P19 未合并 master、未 push、预览未重建（当前 4311/5174 由 P18/master 预览进程 PID 5332 占用，branch=master、head=`efcfbf20`，非 P19；本批未重建）；迁移 120/060、40/15/23/7、P18 段落与 P18 收尾状态保留；同步 `IMPLEMENTATION_PLAN` P19、`PRODUCT_MASTER`、`DECISION_LOG` P19-24、`PAGE_INVENTORY`、`TEAM_TEST_GOVERNANCE` §24.5、`P19_SPEC` 状态。**只改 docs，未写产品/测试/迁移，未 commit/push；不写合并授权。**
- 2026-12-15 T46：合并后收口——**P19 已按用户批准（第 3 次 L3 + FL-09 例外）以 `--no-ff` 合并 master `dca16a9a`**（parents `efcfbf20`（P18 收尾）+ `94d89937`（P19 最终候选，代码树 `50d8de53`）），**`origin/master` 已同步 `dca16a9a`**；P18 合并 `2a73e1b2` 与收尾 `efcfbf20` 保留；P19 最终候选 `94d89937` 已入 master；合并后收口 docs（本次提交）将在提交后 `--no-ff` 合入 master；**常驻预览待按最终 master 重建**（4311/5174；替换当前 P18/master 预览进程 PID 5332；重建结果待队长执行后登记）；L3 R3 原始数字与 FL-09 例外不变（单测 1121/1121；E2E 主 684/686 仅既有 FL-09 56/60ms；目录 22/22；exit 1、不写全绿、FL-09 OPEN、FL-20 通过不关闭）；迁移 120/060、40/15/23/7、routes/侧栏/权限零 diff；无新依赖/新路由/新权限/写链变更；生产/设备/现场验收未做；残余/边界保留；同步 `IMPLEMENTATION_PLAN` P19、`AUDIT_FINDINGS` P19、`DECISION_LOG` P19-25、`PRODUCT_MASTER`、`PAGE_INVENTORY`、`TEAM_TEST_GOVERNANCE` §24.5。**只改 docs，未写产品/测试/迁移，未 commit/push；不写 L3 全绿。**

## P22 密度口径注记（2026-12-17；历史不改写）

- P22 仅对 `/stock/query` 做上下内边距 4px→24px + 既有 token 小幅间距补偿；原 P19 查询首屏门槛（1440×960 ≥7 行 / 1280×800 ≥5 行）与 P19 验收数字/结论保持。P22 后由 T7 在隔离正常长度样本重新量测（可见行数、首行 top y、行高、筛选行数、横向溢出、截图），记录在 `.local/evidence/p22-*` 与 `P22_ACCEPTANCE` STK-01…STK-05；**不改写 P19 历史验收**；不缩字号/不隐藏/不改阈值。

## P23 注记（2026-12-18，T1 最终收口；只增不改历史）

- P23 资料与配置组专项整改与视觉重构收口（18 项关闭、A-01/S1–S3、G-01–G-03、M-01；T7 L2 t38/t42 通过；T9 t43 PG=0；最终候选 `6514d95f`/`47835497` + closeout docs）；P22+P23 合并 L3 由 T7 在最终候选 SHA 上执行（主/目录分别、`retries=0`、`workers=1`、独立临时库），**L3 未执行、不写通过**；合并/推送/预览/迁移/用户验收需用户批准；本批历史结论不改。