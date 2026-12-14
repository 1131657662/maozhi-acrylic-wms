# P17 库存组全量改版 · 验收记录

> **结论（2026-12-14，L3 R2 后更新）：实现、独立验证、独立评审与受限第 4 轮复评完成（T38 verdict=pass）；24 项业务规则 24/24 pass；设计理念审计 11 页 aligned 8 / acceptable deviation 3 / principle gap 0。组级 L3 R1 未通过（单测 1091/1084/7、主 634/4、目录 22/0）；T39/T39b/T39c 修复后，**L3 R2 在代码候选 `90f51f7d` 上执行：单测 1091/1091 pass、E2E 主套件 635 pass/3 fail（共 638）、目录 22/22 → L3 非全绿、不算通过**。3 条失败均为既有 **FL-09**（`list-ux-a-resize` inbound/outbound）与 **FL-20**（`b6i4` outbound longtask 性能阈值）；上轮 7+4 失败全部关闭。**用户 2026-12-14 选择 A：接受既有 FL-09/FL-20 例外，FL 保持 OPEN，不删除断言/不改 50 ms 阈值；例外接受 ≠ L3 通过 ≠ 可合并，合并仍需用户另行明确批准。** 最终候选 = 本次 docs-only 提交（代码树与 `90f51f7d` 一致）。P17 未合并 master、未 push、未重建预览；生产/设备/现场验收未做。本记录不构成 L3 通过、合并授权或生产验收。**
>
> 基线：`master 88b75d9e`（P15 已合并）| 分支：`codex/p17-stock-redesign` | L3 R1 候选：`f7341140` | 修复后代码：`d81752b3` | L3 R2 代码候选：`90f51f7d` | 最终候选：本次 docs-only 提交（代码与 `90f51f7d` 一致）| 迁移：**118 文件 / 最新 059 / 060 未启用** | 计数：**40 path / 15 hideInMenu / 23 侧栏（2/2/6/7/3/3）/ 7 报表**
>
> 依据：施工合同 [STOCK_GROUP_V2_SPEC.md](STOCK_GROUP_V2_SPEC.md)、决策 [DECISION_LOG.md](DECISION_LOG.md) P17-1…P17-22、批次 [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) P17；证据 `.local/evidence/p17/`、`.local/p17-test-ledger.md`、`.local/p17-visual-audit.md`（均不进 Git）。截图/导出/样本只引用 `.local` 相对路径，不复制敏感数据。

---

## 1. 结论摘要

| 面 | 结论 |
|---|---|
| 功能完成度 | 11/11 页完成；24/24 业务规则通过（T9 台账逐条，T38 复评关闭 F-08R2/F-21） |
| 设计还原 | aligned 8 / acceptable deviation 3（均为 low：查询、截止、商品详情）/ principle gap **0** |
| 独立评审 | T11 首轮 needs_revision → T28 修复；T29 二轮 needs_revision → T30/T31/T32/T34/T35 修复；T33 三轮 needs_revision → T36/T37 修复；T38 受限第 4 轮 **pass**，无 blocker/high |
| 测试 | T38 定向：L0/build exit 0、API 42/42、E2E 46/46；**L3 R1：1091/1084/7、主 634/4、目录 22/0 → 未通过**；T39/T39b/T39c 修复回归 18/18、27/27、12/12；**L3 R2：单测 1091/1091、主 635/3（仅 FL-09/FL-20）、目录 22/22 → 非全绿、不算通过** |
| 不变量 | 40/15/23/7；迁移 118/059、无 060；`routes.ts`/侧栏/权限点/迁移零 diff；无新依赖/新 UI 库/字体；读接口零写入 |
| 合并/发布 | **未合并 master、未 push、预览未重建**；L3 R2 非全绿；用户接受既有 FL-09/FL-20 例外但 FL 保持 OPEN；合并仍需用户另行明确批准；生产/设备/现场验收未做 |

## 2. 范围与功能完成度

### 2.1 11 页完成度

| # | 路由 | 页面 | 状态 | 交付要点 |
|---:|---|---|---|---|
| 1 | `/stock` | 库存概览 | 完成 | 货主/仓库双视角、4 KPI、缺口摘要、商品构成 Top 5、上月末对账、最近 6 变动；停用但有库存货主/仓库计入合计并提示 |
| 2 | `/stock/query` | 库存查询 | 完成 | 片段/精确/多选/清单搜索、高级筛选、视图切换（明细/按商品/按仓库）、批次等级实桶分行、跨搜索已选、跨仓缺口、客户图、字段配置、旧视图/列/导出保留 |
| 3 | `/stock/as-of` | 截止库存 | 完成 | 组合筛选、汇总视角、`basis=auto/recalc/close`、关账快照版本、三工作表 + legacy 8 列 + CSV、导出预览/版本令牌、URL 恢复/失效禁导出 |
| 4 | `/stocktakes` | 库存盘点列表 | 完成 | 进行中摘要（筛选外、逐仓）、超时提示、层/模式、终态只读与作废摘要 |
| 5 | `/cycle-counts` | 循环盘点列表/日程 | 完成 | 日程三态、8 列、高级日期/单号、层联动、冲突仓库名、新建抽屉与范围核对 |
| 6 | `/exceptions` | 异常包台账 | 完成 | 有效包数/作废条数独立、独立日期范围、重置保留页签、行展开、草稿/校验、admin 作废/operator 无入口 |
| 7 | `/stock/warehouses/:code` | 仓库库存详情 | 完成 | 4 KPI（全仓汇总）、7 列、当前页合计、库龄五档 + 不可归龄、最近 6 变动、当前页 CSV、计数失败降级 |
| 8 | `/stock/products/:code` | 商品库存详情 | 完成 | 4 KPI、仓库分布、实桶/待发 ≤200 + 截断、库龄分母含不可归龄、分仓缺口、最近 6 流水、计数失败降级 |
| 9 | `/stocktakes/new` | 新建盘点 | 完成 | 仓库 → 库存层 → 模式 → 范围 → 二次核对；1440 两列/1280 单列；桶层强制明盘；冲突不建单 |
| 10 | `/stocktakes/:id` | 盘点详情 | 完成 | 4 KPI/整单统计、全部/未盘/差异筛选、连续录入、零值核对、盲盘隔离、回写预览/整单校验、终态只读 |
| 11 | `/cycle-counts/:id` | 循环盘点详情 | 完成 | 4 KPI、锁定格/桶分开、全部/未盘/差异筛选、连续录入、桶层只读折吨、唯一主操作 + 作废进更多 |

### 2.2 明确未做/未验收

- 未合并 master、未 push、未删除分支、未重建预览、未改 master。
- **L3 R1 已执行并失败**（见 §5.4）；**L3 R2 已在代码候选 `90f51f7d` 上执行，单测 1091/1091、目录 22/22 通过，主套件 635/3 仅剩既有 FL-09/FL-20 → 非全绿、不算通过**（见 §5.6）。§5.1 的 API/E2E 为 T38 定向集，不替代组级 L3。
- 未做生产数据、真实权限并发、实体设备、打印/剪贴板、读屏、现场验收；所有“完成”仅指代码、构建与本地浏览器验证。
- 未新增路由（含隐藏）、侧栏、权限点、角色；未新增迁移（无 060）；未引入新 UI 库/字体/图表库/服务端出图依赖。

## 3. 逐页设计还原结论（1440/1280）

> 审计依据 `.local/p17-visual-audit.md`（T37 更新至 `6fbc2574`）；参考图只作设计意图，非像素标准。实现截图路径均为 `.local/evidence/p17/` 下相对路径。**T39/T39b/T39c 只改 API/测试，无 UI 变化，审计与截图沿用。**

| # | 页面 | 1440/1280 实现图 | 判定 | 说明 |
|---:|---|---|---|---|
| 1 | 库存概览 | `t35-overview-inactive-1440.png` / `t35-overview-inactive-1280.png` | **aligned** | 双视角、4 KPI、缺口/停用提示、构成、上月末对账、最近变动齐全；页面零横滚 |
| 2 | 库存查询 | `t24-query-1440.png` / `t24-query-1280.png` | **acceptable deviation（low）** | 筛选两行、首条数据进入首屏、默认列合理；残余 L-01 表头省略、L-02 1280 表内横滚 160px（§4.2 允许、页面零横滚） |
| 3 | 截止库存 | `as-of-1440.png` / `as-of-1280.png`（整页） | **acceptable deviation（low）** | 两行筛选、输入宽度、来源说明、KPI/汇总/页签/明细齐全；残余 L-03 1280 KPI 2×2 + 汇总在前，明细需滚动 |
| 4 | 库存盘点 | `visual-r2/04-stocktakes-1440.png` / `-1280.png` | **aligned** | 摘要、7 列、终态只读、作废摘要；零横滚 |
| 5 | 循环盘点 | `visual-r2/05-cycle-counts-1440.png` / `-1280.png` | **aligned** | 日程三态 + 8 列 + 差异包/吨；零横滚 |
| 6 | 异常包台账 | `visual-r2/06-exceptions-1440.png` / `-1280.png` | **aligned** | 有效/作废独立、页签、7 列、行展开；零横滚 |
| 7 | 仓库库存详情 | `visual-r2/07-warehouse-detail-1440.png` / `-1280.png` | **aligned** | 4 KPI、7 列、当前页合计、库龄、最近变动；零横滚 |
| 8 | 商品库存详情 | `visual-r2/08-product-detail-1440.png` / `-1280.png` | **acceptable deviation（low）** | KPI/分布/实桶/待发/库龄齐全；残余 L-04 可发 KPI 单位、库龄全不可归龄时文字代替比例条 |
| 9 | 新建盘点 | `visual-r2/09-stocktake-new-1440.png` / `-1280.png` | **aligned** | 1440 两列（表单 + 右侧影响/核对）、1280 单列；二次核对抽屉；零横滚 |
| 10 | 库存盘点详情 | `visual-r2/10-stocktake-detail-1440.png` / `-1280.png` | **aligned** | 4 KPI、层说明、筛选、明细、终态只读；零横滚 |
| 11 | 循环盘点详情 | `visual-r2/11-cycle-count-detail-1440.png` / `-1280.png` | **aligned** | 4 KPI、只锁本层、筛选、9 列、进行中底部条；零横滚 |

**汇总**：aligned **8**；acceptable deviation **3**（查询/截止/商品详情，均 low）；**principle gap 0**。11 页 1440/1280 页面横滚均为 0。

### 3.1 low 残余（不阻断组级 L3）

- **L-01**：查询 1440 两列表头省略号，无完整标题 Tooltip；数值/列序/无障碍名称不受影响。
- **L-02**：查询 1280 表内横滚 160px，可发列右缘被固定操作列部分遮挡；页面零横滚，§4.2 允许。
- **L-03**：截止 1280 KPI 2×2 + 汇总在前，明细需滚动；信息完整，§4.3 允许。
- **L-04**：商品详情可发 KPI 主值用“包”、其余用“吨”；库龄全不可归龄时以文字代替比例条。
- **L-05**：盘点列表作废摘要长文本换行 4 行，扫读略拥挤（T23 观察，未变化）。

## 4. 24 项业务规则验收结果

> 结果来自 `.local/p17-test-ledger.md` §7 逐条记录；T38 复评关闭 F-08R2/F-21 并回归已闭项。样表数字与产品样本数字分开记录，样表数字不作为生产常量。

| # | 结果 | 关键证据 |
|---:|---|---|
| 01 | **pass** | 跨货主同码不合并、停用货主历史可查；三份导出/客户图无货主编码/UUID；API + E2E stock-as-of/details/three-pages |
| 02 | **pass** | 查询保留双零行、截止剔除双零保留负值、停用货主历史可查；`stock-p6-1`/`stock-as-of` + stock-layers |
| 03 | **pass** | 上海业务日/已入账/关账快照/重算标注、待确认不计；产品导出首 7 行标“按流水重算（重算结果，非关账原件）”；E2E basis/待确认页签 |
| 04 | **pass** | 聚合+实桶、影子桶不计、1 件=1 包；四表指纹前后一致；E2E stock-layers/stock-buckets |
| 05 | **pass** | 有效字段配置沿用，name/model 固定；外部码前导零、文件名区分；客户图 externalCode 缺失显示“未记录” |
| 06 | **pass** | 精确/片段/清单/分组/分行/去重；跨搜索已选；客户图单货主 PNG（1120×5582，仅默认货主） |
| 07 | **pass** | 按批/整款范围提示、单家先过滤；E2E batch-warning/batch-export（45 包 14.8724 吨 vs 批 26A-101） |
| 08 | **pass** | 稳定身份、停用/改名、历史来源说明；上月末 `basis=recalc` 不称关账原件 |
| 09 | **pass** | 缺口按格统计、汇总不抵销；产品 gapSummary：净可发为正仍报 1 仓缺口 0.0491 吨；E2E 查询/详情 |
| 10 | **pass** | 截止 URL 恢复、失效禁导出；E2E restored/invalid |
| 11 | **pass** | 页头全筛选、单家先过滤再生成；单家文件仅 1 货主、无隐藏行；E2E owner-export/again |
| 12 | **pass** | versionToken 贯穿预览/下载；伪造 token → 409 STOCK_AS_OF_STALE；E2E |
| 13 | **pass** | 三表回读：对账汇总/商品汇总/分仓明细，每表 7 行含截止日/范围/口径/合计/生成时刻；编码文本、包整数、吨四位；CSV 79 行、legacy 8 列 |
| 14 | **pass** | 文件名含款/行/毫秒；0006/0012 同天可区分；`*?~`/前导零不串款；每仓/全局去重 |
| 15 | **pass** | 导出上限、>5 货主/仓库提示、分页无关；旧视图/列/Peek/键盘/调整二次确认/侧栏计数保留 |
| 16 | **pass** | 进行中摘要筛选外持续、多仓逐仓、>24h、恢复定位未盘；E2E stocktake/context |
| 17 | **pass** | 新建层/桶层/冲突/二次核对；一单一层仍暂停整仓；E2E stocktake/buckets/context |
| 18 | **pass** | 盲盘不泄露、零值核对、覆盖吨数、发现行、桶层无发现桶；API blind/discovery + E2E |
| 19 | **pass** | 未录阻止、ACK、过期预览、漂移 409、整单统计；API stocktake-post/integrity + E2E |
| 20 | **pass** | 日程三态/在办并存、层切换；E2E schedule/cycle-count |
| 21 | **pass** | 8 行/已录 4/差异 2 → 未盘筛 4、差异筛 2；统计与回写恒为整单；桶层 329.0kg×3=0.9870 规则由夹具断言 |
| 22 | **pass** | 有效包数=未作废之和；作废页签 0 包；重置保留页签；展开登记/作废信息 |
| 23 | **pass** | 切货主清空、其他原因必填、operator 403、admin 原因+确认、重复 409、库存不变 |
| 24 | **pass** | 仓库 `counts.total=null`+retryable、商品桶/待发计数失败降级、≤200 截断明示；E2E 计数失败/截断 |

**结论：24/24 pass。** 其中 13/21/22 的样表数字（86 款/92 行/5015 包/1508.0169 吨；329.0kg×3；6 条/18 包）与产品夹具数字分别记录，未强灌原型常量。

## 5. 测试与验证数字

### 5.1 T38 定向数字（绑定 HEAD `6fbc2574`）

| 命令/范围 | exit | 结果 | 证据 |
|---|---:|---|---|
| `npm run check:preflight` | 0 | 31–33s；禁用词 0、token 新增 0、裸 DOM title 0 | `.local/evidence/p17/l0-preflight.log`、`t37-preflight.log` |
| `npm run build` | 0 | 57s；严格类型 + Web 构建通过 | `.local/evidence/p17/l2-build.log`、`r2-build.log` |
| API 定向 4 文件（T38） | 0 | **42/42** | `.local/p17-test-ledger.md` §7/§17.1；T38 记录 |
| E2E 定向 3 spec（T38） | 0 | **46/46**（stock-as-of 18、stock-three-pages 23、web-exports 5），5.2m | `.local/p17-test-ledger.md` §17.1；T38 记录 |
| API 合同（T9） | 0 | 32/32，158s | `.local/evidence/p17/api-contract-tests.log` |
| API 补充（T9） | 0 | 54/54，232s | `.local/evidence/p17/api-extended-tests.log` |
| E2E T23 整集 | 1 | 90 tests / 89 passed / 1 failed（测试前置 `planGap` 未清） | `.local/evidence/p17/r2-e2e-main.log`、`r2-e2e-report.json` |
| E2E T27 r3 单 spec | 0 | **17/17**，132s，关闭最后 1 条 | `.local/evidence/p17/r3-stock-three-pages.log` |

### 5.2 过程记录（不替代最终定向数字）

- T9 首轮 E2E：88 tests / 80 passed / 8 failed；8 条均为测试侧或共享种子数据（断言未限定夹具、清理 FK 顺序、`seedAsOf` 返回值误用、未处理未保存确认、抽屉 DOM 节点断言），无新产品业务缺陷；失败附件冻结 `.local/evidence/p17/e2e-failures/`。修复后 T23 89/90，T27 r3 17/17 关闭。
- **03:48 E2E 互撞为协调/环境事故**（两个成员同时占 4313/5176），已按单跑者纪律串行；**不计 flaky、不登记 FL**。
- 只读指纹：16 个读端点（含 3 种导出、2 详情）前后 `equal=true`；`stock_aggregate` 126 行/CRC 252623873582、`stock_buckets` 0/0、`stock_journal` 846/1848131615409、`operation_log` 509/1092063655296（`.local/evidence/p17/readonly-fingerprint.json`）。
- 客户图 PNG：1120×5582，仅默认货主；文件 `.local/evidence/p17/visual/p17-customer-image.png`，弹窗截图 `12-customer-image-dialog-1440.png`。
- 导出回读：`.local/evidence/p17/export-readback.json`、`sample-readback.json`；样例文件 `.local/evidence/p17/exports/P17_reconciliation.xlsx`、`P17_legacy.xlsx`、`P17_asof.csv`；三表 10×6 / 83×8 / 86×8，legacy 79×8，CSV 79 行。

### 5.3 评审与修复轮次

| 轮次 | 结论 | 主要发现/修复 |
|---|---|---|
| T11 首轮 | needs_revision | F-01/F-02 high（高级筛选商品码未进 schema、as-of summary 按名称/rowKey）；F-03…F-13 medium；F-14…F-20 low。T28/T28b/T28c 修复 |
| T29 二轮 | needs_revision | F-04R/F-09R high（截止筛选 3 行/输入过窄、stock 导出列元数据）；F-03R/F-07R/F-08R medium；low 延续。T30/T31/T32/T34/T35 修复 |
| T33 三轮 | needs_revision | F-08R2 medium（visible/exportable 未拆）、F-21 low（审计矩阵陈旧）；low 延续。T36/T37 修复 |
| T38 受限第 4 轮 | **pass** | F-08R2/F-21 closed；API 42/42、E2E 46/46；已闭 F-01/F-02/F-04R/F-09R/F-11/F-12/F-13/F-19 无回归；无 blocker/high |

测试改动口径：13 个 E2E spec、14 个 API 测试均为“旧断言按新 UI/契约改写 + 新增断言”，用例数只增不减；无新增 `retries`/`waitForTimeout`/`skip`/`fixme`/`only`；T36 以更强四组合矩阵替换旧 F-08 用例；L3 R1 修复 T39/T39b/T39c 同样未删断言、未放宽阈值、未加 sleep/retries（T39b 仅把固定 620px 阈值改为视口相对测量，覆盖不降）。

### 5.4 L3 R1（候选 `f7341140`，2026-12-14）原始数字与失败分类

> L3 R1 候选 `f7341140`（`docs(p17): acceptance record, plan and ledger closeout`，父 `6fbc2574`）已含 `docs/P17_ACCEPTANCE.md`；工作区干净；迁移 118/059；参数为唯一一次常规 L3：完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别执行、失败不短路、`retries=0`、`workers=1`、独立临时库）。证据 `.local/evidence/p17-l3/`（不进 Git）。

| 套件 | 原始数字 | 结果 |
|---|---|---|
| 完整 `npm run test` | **1091 tests / 1084 pass / 7 fail**，59.7 min，exit 1 | 未通过 |
| 完整 `npm run test:e2e` 主套件 | **634 passed / 4 failed / 0 skipped / 0 flaky**（共 638），72.6 min，exit 1 | 未通过 |
| 完整 `npm run test:e2e` 目录套件 | **22 passed / 0 failed / 0 skipped / 0 flaky**，6.5 min，exit 0 | 通过 |

**7 条单测失败（6 条测试陈旧 + 1 条产品/契约行为）**

| # | 用例 | 现象 | 分类与处置 |
|---:|---|---|---|
| U1 | `export-keyset-safety.test.ts:32` | 期望导出单元格 `WL-P001199`（内部 code），实际「未记录」 | **测试陈旧**（P17 C2/F-09 已改 externalCode）→ T39 同步旧断言 |
| U2–U4 | `stock-pending-export.test.ts:8` 的 all/page/selected | 表头第 2 列期望「商品编码」，实际「业务编码」 | **测试陈旧**（T35 导出元数据切 `stockExportFields`）→ T39 同步 3 scope 表头 |
| U5 | `stock-pending-read.test.ts:10` | `reads.length` 期望 13，实际 14 | **测试陈旧**（P17 字段权限新增 1 条只读能力查询，仍与页大小无关）→ T39 同步常数并注明原因 |
| U6 | `web-export-failures.test.ts:10` | 期望 `WL-P001199`，实际「未记录」 | **测试陈旧**（同 U1）→ T39 同步 |
| U7 | `web-export-integrity.test.ts:51` | 重复列 `['warehouseName','warehouseName']` 期望 **422**，实际 **202** | **产品/契约行为回归**：`normalizeStockExportColumns` 用 `Set` 静默去重 → T39 **恢复 fail-closed 422**（仅保留 productCode→externalCode 单列映射，重复交 `requestedFields` 拒绝），并补 productCode+externalCode 同键重复断言 |

**4 条主套件 E2E 失败**

| # | 用例 | 现象 | 分类与处置 |
|---:|---|---|---|
| E1 | `document-lifecycle.spec.ts:211` P3-0c | 选新业务日期后输入仍为默认值（期望 12-12，实际 12-11） | **共享状态/交互时序**：隔离 1/1 通过、repeat5 5/5；全量前序数据/日期弹层时序导致。T39c 改“键入日期 + Enter”并加状态等待，去掉坐标依赖 |
| E2 | `shell-p12.spec.ts:69` 折叠 64 焦点 | 菜单组标题 `toBeFocused` 失败（actual inactive） | **测试断言（确定性）**：隔离 1/1 失败、repeat5 0/5；rc-menu 实际焦点目标是 `menuitem` 内部元素，非组标题。T39c 按真实焦点路径改断言，保留 3 个键盘焦点断言 + Space 可达 |
| E3 | `stock-three-pages.spec.ts:653` 查询首屏密度 | 首行 top **647 > 620** | **共享数据/阈值**：全量库累积 32 仓 379 行，「统计方式」换行第二行 +36px；隔离 1/1 通过、repeat5 5/5。T39b 删除固定 620px 阈值，改为“数据行在 1440/1280 视口内完整可见”的相对测量 |
| E4 | `web-list-states.spec.ts:23` stock 空态 | 期望「没有符合条件的库存」，实际「数据异常，已记录」 | **测试契约陈旧（mock）**：空响应缺 P17 `view/split/externalCode/hasGap/summary` 字段，页面按严格 schema 判为异常；隔离 1/1 失败、repeat5 0/5。T39b 补齐 mock 字段并保留空态断言 |

> 另：4-spec 隔离时 `stock-three-pages.spec.ts:383` 曾失败 1 次，但 repeat5 **5/5**、全量通过 → 顺序/数据抖动，非确定性。**除 U7 重复导出列 fail-closed 回归外，无新增 P17 产品业务缺陷证据**；U7 已在 T39 修复。**既有 FL-09/FL-20 本轮未涉及、不得宣称关闭；新增失败不登记为 FL，按确定性失败处理。**

### 5.5 修复卡与回归数字（L3 R2 前）

| 卡 | 提交 | 修复内容 | 回归证据 |
|---|---|---|---|
| T39 | `e16fc47d` | 恢复重复导出列 422 fail-closed；同步 5 个旧断言文件（externalCode/「业务编码」表头/常数 SQL 13→14）；未删覆盖、未放宽 | 5 文件 **18/18**（修复前同命令 7 失败，先隔离复现）；`npm run typecheck` 0；未改 Web/E2E/迁移 |
| T39b | `d81752b3` | `web-list-states` stock 空态 mock 补 P17 字段；`stock-three-pages` 密度改视口相对测量 | 2 spec **27/27**（3.7m）；失败用例 repeat5 各 **5/5**；`check:preflight` exit 0；无 sleep/retries |
| T39c | `b94777aa` | `shell-p12` 按 rc-menu 实际焦点路径改断言；`document-lifecycle` 日期键入+Enter、去浮层坐标依赖 | 2 spec **12/12**（1.7m）；失败用例 repeat5 各 **5/5**；`check:preflight` exit 0 |

**修复后 HEAD `d81752b3`，工作区干净。** 上述为定向回归，不替代 L3 R2。

### 5.6 L3 R2（代码候选 `90f51f7d`，2026-12-14）原始数字、FL 例外与用户决定

> L3 R2 代码候选 `90f51f7d`（`docs(p17): L3 R1 results and R2 candidate closeout`，父 `d81752b3`；已含 T39/T39c/T39b 修复与 closeout docs；工作区干净；迁移 118/059；routes/侧栏/权限零 diff）。执行一次完整 `npm run test` + 一次完整 `npm run test:e2e`（主/目录分别、失败不短路、`retries=0`、`workers=1`、独立临时库、先清端口与 `maozhi_test_*`）；证据 `.local/evidence/p17-l3-r2/`（不进 Git）。

| 套件 | 原始数字 | 结果 |
|---|---|---|
| 完整 `npm run test` | **1091 tests / 1091 pass / 0 fail**，3687s≈61.5 min，exit 0 | 通过 |
| 完整 `npm run test:e2e` 主套件 | **635 passed / 3 failed / 0 skipped / 0 flaky**（共 638），4544.3s≈75.7 min，exit 1 | 非全绿 |
| 完整 `npm run test:e2e` 目录套件 | **22 passed / 0 failed / 0 skipped / 0 flaky**，396.7s，exit 0 | 通过 |

**3 条主套件失败（全部为既有 FL，非 P17 新增）**

| # | 用例 | 失败 | 归类/隔离 |
|---:|---|---|---|
| 1–2 | `list-ux-a-resize.spec.ts` inbound / outbound | 既有 **FL-09** 环境/性能阈值（50 ms longtask） | 隔离 `list-ux-a-resize` **1/2 pass**（负载相关）；保持 OPEN |
| 3 | `b6i4-resize-lifecycle.spec.ts` outbound | 既有 **FL-20** 环境/性能阈值（longtask >50 ms） | 隔离 b6i4 **2/2 pass**（负载相关）；保持 OPEN |

- **上轮 7+4 失败全部关闭**：7 条单测全部通过（B6i-1、库存 all/page/selected 导出、50 行常数 SQL、B1b2 snapshot/whitelist）；4 条 E2E 全部通过（`document-lifecycle:211` 10.2s、`shell-p12:69` 6.2s、`stock-three-pages:653` 6.4s、`web-list-states:23` 12.1s）。
- **L3 结论：非全绿、不算通过**——不得写成“L3 通过/全绿”；只能表述为“上轮 7+4 已全部关闭，仅剩既有 FL-09/FL-20”。
- **用户 2026-12-14 决定（A）**：接受既有 **FL-09/FL-20** 环境/性能阈值例外；**FL 保持 OPEN**，不删除断言、不改 50 ms 阈值、不登记为已关闭；例外接受 **≠** L3 通过，**≠** 可合并。
- **合并**：仍需用户另行明确批准；不自动 merge/push/重建预览。

## 6. 遗留问题与残余风险

| # | 类别 | 说明 | 处置 |
|---:|---|---|---|
| R-01 | accepted residual | F-03R：CSV/legacy 单表无“名称/型号按当前档案显示”的来源说明；三表与预览已有 | 用户可见风险低；保留并登记 |
| R-02 | low | F-10：真实分行导出文件的断言缺（split 导出文件未逐格回读） | 后续补导出回读；API 已有“未按批分配”断言 |
| R-03 | low | F-14：清单多选缺“排除”显式选项 | 后续 UI 增强 |
| R-04 | low | F-15：跨搜索已选失效自动剔除/提示不完整；客户图 selected >200 默认截断 | 后续统一失效提示与上限提示 |
| R-05 | low | F-16：`stock-filters.ts` 仍有未使用/re-export 符号 | 后续清理 |
| R-06 | low | F-17：盘点指定商品 UI maxCount 100 vs 合同 200；as-of `closeVersion` 文案/回读、layout/recomputeAvailable 未全用 | 后续对齐 |
| R-07 | low | F-18：impact-map API 前缀未覆盖 stock E2E | 后续补映射 |
| R-08 | low | F-20：部分文件 UTF-8 BOM | 后续去 BOM |

**无 blocker/high 未关闭；L3 R1 的 7+4 失败已按 §5.4 分类并由 T39/T39b/T39c 修复，L3 R2 已全部关闭。L3 R2 仅剩既有 FL-09/FL-20（环境/性能阈值），用户选择 A 接受例外但 FL 保持 OPEN；L3 仍非全绿、不算通过。** 若后续要追求全绿，按 `TEAM_TEST_GOVERNANCE` §23 冻结/分类/隔离后**新 SHA 重做完整 L3**；不得只跑受影响 E2E 替代，不得同 SHA 反复全量碰绿。

## 7. 不变量与合规核对

| 检查项 | 结果 |
|---|---|
| 路由/侧栏/权限点 | `apps/web/config/routes.ts` 40 path / 15 hideInMenu；侧栏 23（2/2/6/7/3/3）；报表 7；`apps/web/config/routes.ts`、`apps/api/src/routes.ts`、侧栏、权限点相对 `88b75d9e` **零 diff** |
| 迁移 | **118 文件（59 up + 59 down）**，最新 `059_account_wechat_binding`；**无 060**；迁移目录零 diff |
| 新依赖/UI 库/字体 | `package.json`/锁文件零 diff；无新 UI 库/字体/图表库/服务端出图依赖 |
| 读写链 | 未新增路由/侧栏/权限点/角色；写链事务/锁/幂等/审计未改；读接口零写入（指纹一致） |
| 文案/内部标识 | 零「供应商」；界面/导出无货主编码/UUID/内部 ID；业务编码用 `externalCode`，缺失“未记录” |
| 范围 | 相对 `88b75d9e`（修复后 HEAD `d81752b3`）170 文件、+20237/−2825；均在库存读模型/页面/契约/测试/docs；无迁移/路由/侧栏/权限改动 |

## 8. 候选与组级 L3 流程

- **T38 实现 HEAD**：`codex/p17-stock-redesign` @ `6fbc2574`（27 笔）。
- **L3 R1 候选**：`f7341140`（父 `6fbc2574`，已含 closeout docs）→ 原始数字见 §5.4，**未通过**。
- **修复后代码**：`d81752b3`（T39 `e16fc47d` + T39c `b94777aa` + T39b `d81752b3`），定向回归见 §5.5。
- **L3 R2 代码候选**：`90f51f7d`（`docs(p17): L3 R1 results and R2 candidate closeout`，父 `d81752b3`；含修复提交与 closeout docs；工作区干净）。L3 R2 原始数字见 §5.6：单测 1091/1091、主 635/638、目录 22/22；**仅 3 条既有 FL-09/FL-20，L3 非全绿、不算通过**。
- **最终候选**：本次 T45 **docs-only 提交**形成最终候选 SHA（`P17_FINAL_CANDIDATE_SHA`，待队长提交后回填）；**代码树与 `90f51f7d` 完全一致**，本次 docs 只记录 L3 R2 结果与用户决定，不改代码/测试。**提交后不再追加任何提交（含 docs）；若必须改产品/测试/迁移，须新 SHA 重做完整 L3，不得只跑受影响 E2E。**
- **合并**：用户在 2026-12-14 选择 A 接受既有 FL-09/FL-20 例外，但**例外接受 ≠ L3 通过 ≠ 可合并**；合并仍需用户另行明确批准，不自动 merge/push/重建预览。

## 9. 证据索引（只引用 `.local` 相对路径）

| 证据 | 路径 |
|---|---|
| 测试台账 / 24 项逐条 / 失败复现 / T37 记录 | `.local/p17-test-ledger.md` |
| 设计审计矩阵 / low 残余 / 截图 SHA | `.local/p17-visual-audit.md` |
| L0 / build / API / E2E 日志 | `.local/evidence/p17/{l0-preflight,l2-build,api-contract-tests,api-extended-tests,r2-e2e-main,r3-stock-three-pages}.log` |
| E2E 失败附件（首轮） | `.local/evidence/p17/e2e-failures/`、`r2-e2e-failures/` |
| 只读指纹 | `.local/evidence/p17/readonly-fingerprint.json` |
| API 样本 | `.local/evidence/p17/api-samples/` |
| 导出回读/样例 | `.local/evidence/p17/export-readback.json`、`sample-readback.json`、`exports/` |
| 11 页 1440/1280 截图 | `.local/evidence/p17/visual-r2/`；三页最新图 `t24-query-*.png`、`as-of-*.png`、`t35-overview-inactive-*.png` |
| 客户图 PNG/弹窗 | `.local/evidence/p17/visual/p17-customer-image.png`、`12-customer-image-dialog-1440.png` |

## 10. 状态分层

| 层级 | 状态 |
|---|---|
| 代码完成 | 完成（L3 R2 代码候选 `90f51f7d`，代码树同 `d81752b3`；未合并/未 push；最终候选为本次 docs-only 提交） |
| 构建通过 | T38 build exit 0；T39 后 `typecheck` 0、T39b/T39c `check:preflight` 0；L3 R2 前按门禁复跑 build |
| 浏览器验证 | 完成（11 页 1440/1280 + 客户图/导出回读；仅本地构建 + 一次性临时库） |
| 组级 L3 | **R1 未通过**（`f7341140`：单测 1084/1091、主 634/638、目录 22/22）；**R2 非全绿**（`90f51f7d`：单测 1091/1091、主 635/638、目录 22/22；3 条仅既有 FL-09/FL-20）；用户接受 FL 例外但 **L3 不算通过**，FL 保持 OPEN |
| 生产/设备/现场验收 | **未做** |

## 11. 变更记录

- 2026-12-14 T12：写入 11 页完成度与设计还原结论、24 项验收、T38 定向数字、评审轮次、残余问题、不变量核对、候选/L3 流程与证据索引；同步 `IMPLEMENTATION_PLAN` P17、`PRODUCT_MASTER`、`PAGE_INVENTORY`、`DECISION_LOG` P17-23、`TEAM_TEST_GOVERNANCE` §23.5、`STOCK_GROUP_V2_SPEC` 状态。
- 2026-12-14 T42（L3 R1 后）：补 L3 R1 原始数字（1091/1084/7、主 634/4、目录 22/0）、7+4 失败分类与 T39/T39b/T39c 修复卡、修复后回归（18/18、27/27、12/12）与 L3 R2 待执行；候选说明改为“修复后新 SHA，待 L3 R2”；保留 11 页/24 项/设计还原/残余；未合并/未 push/预览未重建、生产未验收；FL-09/FL-20 未关闭。**只改 docs 与 `.local` 台账，未写产品/测试/迁移，未 commit。**
- 2026-12-14 T45（L3 R2 后）：补 L3 R2 原始数字（单测 1091/1091、主 635/3 仅 FL-09/FL-20、目录 22/22），明确 **L3 非全绿、不算通过**；记录上轮 7+4 全部关闭；记录用户 A（接受既有 FL-09/FL-20 例外、FL 保持 OPEN、不删断言/不改阈值）与“合并仍需用户另行明确批准”；最终候选改为本次 docs-only 提交（代码与 `90f51f7d` 一致）；保留 11 页/24 项/设计还原/残余；未合并/未 push/预览未重建、生产未验收。**只改 docs，未写产品/测试/迁移，未 commit。**
