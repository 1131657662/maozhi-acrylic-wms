# P15 入出库 v4 · 验收记录

> **结论：实现、独立验证（L2 / 最终字节定向复验）与复审均已完成；组级 L3 R2 主套件 606/608（唯一失败为既有 FL-09 58/61 ms）→ L3 非全绿、不算通过；用户 2026-12-13 按既有 FL-09 环境/性能例外接受原始数字并批准合并/push，已合并 master `a6abaa89`。未做现场/设备/生产验收。本记录不构成「L3 全绿」或 FL 关闭。**
> 验收日期：2026-12-13 | 基线：`master a5b5cd78`（P14 已收口）→ 合并 `a6abaa89` | 分支：`codex/p15-inbound-outbound-v4`（收尾 `codex/p15-closeout`）| 迁移：**无**（最新 059，零 diff）| 客户必填：**不改**（P15-OPEN-1 待对齐）
> 依据：`.local/evidence/io-20261213/DEEP-REVIEW.md` + `REPORT.md`（2026-12-13 深度复查；该目录不进 Git）| 规格：[P15_SPEC.md](P15_SPEC.md) | 台账：[DECISION_LOG.md](DECISION_LOG.md) P15-1…P15-13 / P15-OPEN-1…3 | 计划：[IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) P15

---

## 1. 范围与交付

| # | 任务 | 页面 / 落点 | 状态 |
|---:|---|---|---|
| P15-A | 有效量同源 | 出库列表行/只读预览、清点工作台、本次作业清单、出库详情逐行、确认前复核 | 完成 |
| P15-B | 组件缺陷修复 | 单抽屉 step、批次入口/回显、件重 Enter、删除行确认、角色入口、下拉宽度、技术文案、原因中文映射、库存失败≠零 | 完成 |
| P15-C | 表单 B 信息顺序 | `/inbound/new`、`/outbound/new`、`/outbound/:id/edit` | 完成 |
| P15-D | 详情 B 信息顺序 | `/inbound/:id`、`/outbound/:id`（含入库六列改业务宽度自适应） | 完成 |
| — | 列表信息架构 | 维持入库 A / 出库 B，不重排（仅修文案/入口/有效量） | 未变 |

**明确不做（已核）**：客户必填规则（P15-OPEN-1）；迁移；新路由（含隐藏）/侧栏/权限点/角色；新 UI 库/字体/图表库；库存写链、确认口径、审计口径；PDA/小程序；合并/推送/预览重建。

## 2. 基线、工作区与范围不变量

- `HEAD a5b5cd78`，`origin/master` 同提交；本批全部为**工作区未提交改动**（队长统一提交，本任务未 `git add/commit/push`）。
- `git diff --stat origin/master`：**81 files changed, 2253 insertions(+), 609 deletions(-)**；另有 3 个新增未跟踪文件（`apps/web/src/features/document-lifecycle/reason-copy.ts`、`apps/web/src/features/master-data/product-step-forms.tsx`、`docs/P15_SPEC.md`）+ 本验收文档。

| 区域 | 文件数 | 说明 |
|---|---:|---|
| `apps/web/src` | 57 | 表单/详情/列表预览/清点工作台/作业清单/主数据抽屉/文案 |
| `tests/e2e` | 15 | 预期测试漂移同步（见 §2.2） |
| `apps/api/tests` | 2 | `outbound-list-quantities`、`shipment-effective`（断言补强，无产品 API 改动） |
| `docs` | 7 | 规格/台账/计划/产品导航/验收（本文件为第 8 份） |

### 2.1 保护路径与不变量（只读核对命令见 §4.3）

| 检查项 | 结果 |
|---|---|
| `apps/api/migrations/` | **零 diff**（迁移仍 059，无新增/修改） |
| `packages/contracts/` | **零 diff**（契约未改） |
| `apps/web/src/components/ui/` | **零 diff** |
| `apps/web/config/routes.ts`、侧栏菜单、`app.tsx` | **零 diff**（无新路由/侧栏/权限点） |
| `apps/api/src/` | **零 diff**（本批未改 API 源码；P15-OPEN-2 说明见 §10） |
| 新依赖 | 无（`package.json`/锁文件零 diff） |
| 零「供应商」 | `npm run check:copy` 禁用词命中 **0**（t17 最终字节） |
| 计数 | 保持 **40 path / 15 hideInMenu / 侧栏 23 / 报表分析 7** |

### 2.2 测试改动的性质（预期漂移，不是产品缺陷）

15 个 spec 的改动全部为 P15 版式/文案的**预期断言同步**，未删断言、未加 retries/sleep、未放宽阈值：

| 归属 | spec | 原因 |
|---|---|---|
| t12（P15-T3） | `inbound-form`、`inbound-template`、`inbound-vehicle`、`outbound-form`、`outbound-editor-c`、`outbound-detail-c`、`boundary`、`document-extra-fields`、`custom-field-values`、`web-ux-b-submit`、`web-ux-b-drafts`（11 个） | 表单 B 顺序（补充信息折叠后字段不再常显） |
| t9 | `outbound-detail` | 详情「本次动作 → 明细」顺序（`stacked`→`actionFirst`、`mainToCard`→`cardBeforeMain`） |
| t11 | `document-lifecycle`、`inbound-bucket-lifecycle-ui` | 阻断原因改为中文映射（旧断言绑定服务端含内部标识的 message） |
| t16 | `outbound-editor-consistency` | 首屏「柜号」折叠态：先展开补充信息再断言（+17 行，业务断言不变） |

## 3. 四项实现摘要

- **P15-A 有效量同源**：根因在详情装配（`rows.ts:55` 原始量 + `assemble.ts:45` 合计，`repository.ts:82-86` 只把 `corrections.effective` 用于 `remaining*`），按裁决不改 API（P15-OPEN-2）。前端统一到 `GET /outbound/:id/shipments` 按 `lineId` 对齐：`use-shipments.ts` 新增 `shipmentLines()/shipmentTotals()`（未知返回 `undefined` 防画成 0）；预览/清点工作台/作业清单/详情/复核全部改读；`outbound/keys.ts` 修 `detail/shipments/bucketOptions` 三键同名导致的缓存串读（改为 `[id,'detail'] / [id,'shipments'] / [id,'bucket-options']`）；失败给「暂不可核验」+ 重试，真实 0 才显示 0。
- **P15-B 组件修复**：商品抽屉内分类/单位改同一抽屉 step（DOM 同时 1 个抽屉）；批次空态只留 1 个「新建批次」；新建批次回显品名/型号（`valueField="id"`），读不到给错误+重试并禁用保存；件重 `onPressEnter`=添加且阻止外层提交；删除行确认含行号+商品+数量；`useIsAdmin()` 控制「数量更正」（operator 不渲染）；变更方式/待归行下拉加宽（`P51_UI` 常量）；导出/批次/待归行文案去内部说明与编号；阻断与撤销原因共用 `reason-copy.ts` 中文映射（`blockerSummary`）；库存失败与真实零分叉文案。
- **P15-C 表单 B 顺序**：① 往来方与运输 → ② 商品/计划明细 → ③ 补充信息（默认折叠，有值/草稿/报错自动展开，有错不收起）。技术边界见 §5.1。
- **P15-D 详情 B 顺序**：摘要（含有效量）→ 本次动作/明细 → 折叠元信息/记录/审计 → 唯一吸底主操作；入库摘要六项等宽、货主与仓库同时完整显示；出库「整单完成时间」与发货记录「本趟发货时间」分列；`shipment-entry` 复核条层叠修复（`z-index: 3`，主操作可点）。

## 4. 验证数字（最终字节 + 过程记录）

### 4.1 最终字节（t17，绑定交付）

| 命令 | exit | 用时 | 结果 |
|---|---:|---:|---|
| `npm run check:preflight` | 0 | 32.3s | typecheck + 文案（禁用词 0）+ 设计 token（新增 0）+ 裸 DOM title 0 |
| `npm run build` | 0 | 58.1s | 严格类型 + Web 构建通过 |
| 定向 E2E（16 spec，`--workers=1 --retries=0`） | 0 | 552.5s（9.2m） | **72 passed / 0 failed / 0 skipped** |

- 16 spec 逐项：`inbound-form` 9、`inbound-vehicle` 6、`outbound-form` 5、`document-extra-fields` 2、`inbound-template` 6、`boundary` 2、`web-ux-b-submit` 5、`web-ux-b-drafts` 2、`outbound-editor-c` 6、`outbound-detail-c` 4、`custom-field-values` 3、`outbound-editor-consistency` 1、`outbound-detail` 3、`outbound-work-list` 5、`document-lifecycle` 6、`outbound-detail-states` 7。
- 11 个产品文件 sha256 / `git hash-object` 复验前后一致（`HASHES_STABLE`）。

### 4.2 过程记录（不替代最终字节）

| 记录 | 数字 |
|---|---|
| 定向 API 单测（5 文件） | **23 passed / 0 failed**，123.1s，exit 0 |
| t6 合并定向 L1（43 spec） | **166 passed / 1 failed / 167**，19.7m；唯一失败为 P15-C 预期漂移（`outbound-editor-consistency` 首屏柜号折叠态），t16 同步后单 spec **1/1** → 有效覆盖 167/167 |
| t14 复核条修复 | `outbound-detail-c` **4/4**、`outbound-detail` **3/3**，均 exit 0 |
| t18 修复后定向 | **14 passed**（`outbound-detail` 3、`outbound-work-list` 5、`document-lifecycle` 6），1.6m，exit 0 |
| t19 复审 | **verdict=pass**；最终字节 `check:preflight` / `build` exit 0、定向 8 例通过 |
| L0/build 复跑（t6 最终代码） | preflight 31.7s、build 57.4s，均 exit 0 |

### 4.3 范围核对命令

```
git diff --name-only master -- apps/api/migrations packages/contracts apps/web/src/components/ui apps/web/config apps/web/src/components/sidebar-menu apps/api/src   # 均无输出
git diff --stat master                                        # 81 files changed, 2253 insertions(+), 609 deletions(-)
git status --porcelain                                        # 81 M + 3 ??（另加本验收文档）
npm run check:copy                                            # 禁用词命中 0
```

## 5. 视觉与几何证据（1440×960 + 1280×800，真实构建后采集）

证据目录：`.local/evidence/p15/`（不进 Git）；几何：`t6-geometry.json`、`p15c-geometry.json`。

| 页面 | 1280×800 | 1440×960 |
|---|---|---|
| 入库登记 | `t6-inbound-new-1280.png` | `t6-inbound-new-1440.png` |
| 出库新建 | `t6-outbound-new-1280.png` | `t6-outbound-new-1440.png` |
| 出库编辑（部分发货） | `t6-outbound-edit-1280.png` | `t6-outbound-edit-1440.png` |
| 入库详情 | `t6-inbound-detail-1280.png` | `t6-inbound-detail-1440.png` |
| 出库详情 | `t6-outbound-detail-1280.png` | `t6-outbound-detail-1440.png` |
| 只读预览（样本） | — | `t6-preview-drawer-1440.png` |
| 清点工作台（样本） | — | `t6-workbench-1440.png` |
| 有效量失败态 | — | `t6-effective-failure-detail-1440.png` |
| 单抽屉（重跑 DOM） | — | `single-drawer-1440.png` / `single-drawer.json` |

### 5.1 表单几何（A2）

| 页面 | 宽度 | 首行商品 Select top | bottom | 吸底栏 top/height | 页面横溢 | 明细表内横滚 |
|---|---|---:|---:|---:|---:|---:|
| 入库登记 | 1280×800 | 357 | 389 | 736 / 64 | 0 | 0 |
| 入库登记 | 1440×960 | 491 | 523 | 896 / 64 | 0 | 0 |
| 出库新建 | 1280×800 | 353 | 385 | 736 / 64 | 0 | 0 |
| 出库新建 | 1440×960 | 487 | 519 | 896 / 64 | 0 | 0 |
| 出库编辑（部分发货） | 1280×800 | 426–456（计划锁定） | — | 736 / 64 | 0 | 0 |
| 出库编辑（部分发货） | 1440×960 | 512–542 | — | 896 / 64 | 0 | 0 |

判定：1280 top ≤ 520、bottom ≤ 700、内容可用高度 ≥ 720、零页面横滚、明细表内横滚 0 —— **全部满足**；1440 三列 / 1280 两列；分区顺序 `往来方与运输 → 商品明细 → 补充信息（默认折叠）`。

### 5.2 详情几何（A3/A4）

- 入库 1280：摘要 6 项等宽一行（每项 152px），货主「宁波中新腈纶有限公司」与仓库「编号迁移014冒烟仓库」**同时完整显示**（换行不省略）；页面横溢 0。1440：每项 179px、单行 22px。
- 出库 1280/1440：摘要 → **本次发货 228–416 → 商品明细 top 432**（动作先于明细）；唯一吸底 `.object-confirm` 数量 1；「整单完成时间」在摘要、「本趟发货时间」为发货记录时间列。
- **栅格边界（如实记录）**：**1440 与 1280 的主列（摘要/明细/吸底）均为单栏**；仅 ③ 折叠区在 ≥1360px 为双栏（自定义字段｜操作记录），1280 单栏。P15_SPEC §3.1 只要求 1280 单栏，既有 E2E 以全宽堆叠断言，本批未加右栏、未改测试。

### 5.3 有效量同源（A5，样本 `CK-20261112-005`）

| 位置 | 读数 |
|---|---|
| 列表行 | 100 包 / 30.0000 吨；80 包 / 24.0000 吨；20 包 / 6.0000 吨 |
| 只读预览 | 「计划/有效已发/待发：100 / 80 / 20 包」，逐行同 |
| 出库详情摘要 | 「计划合计 100 / 已发合计 80 / 待发合计 20」 |
| 本次作业清单 | 行「待发 20 包 / 6.0000 吨」 |
| 清点工作台 | 目标行「待发 20 包 / 6.0000 吨」 |
| 确认前复核 | 本次实发/差异按有效待发计算 |

- 失败态（`GET /outbound/:id/shipments` 浏览器内只读中止）：详情摘要三项「暂不可核验」、作业清单「有效数量暂不可核验，行待发暂不显示。请重试后再加入作业。」+ 重试、行「待发暂不可核验」，**未回退 0**（`t6-effective-failure-detail-1440.png`）。
- **短关 `100/80/0` 未验证**：预览库无短关样本且未造数（见 §7）。

## 6. 验收判据结论（对应 P15_SPEC §8.2）

| # | 判据 | 结论 | 依据 |
|---|---|---|---|
| A1 | 表单 B 顺序 + 折叠规则 | **通过**（折叠不丢值有实测；草稿恢复/校验错误自动展开为 partial，见 §7） | 截图、`t6-interactions.json`、E2E 11 spec |
| A2 | 表单几何 | **通过** | §5.1 |
| A3 | 详情 B 顺序 | **通过**（「完整往来方」以折叠区可完整读为等价，见 P15_SPEC §3.1 口径） | §5.2、`outbound-detail` 3/3、`outbound-detail-c` 4/4 |
| A4 | 详情宽度 / 1280 单栏 | **通过**（货主+仓库同时完整；主列两档单栏） | §5.2 |
| A5 | 有效量同源 | **通过（正向 + 失败态）**；短关与真实 0 区分未验证 | §5.3 |
| A6 | 组件十项 | **通过**（①–⑨ 代码/DOM/E2E；⑩ 文案分叉与失败态），逐条边界见 §7 | `single-drawer.json`、t3/t4/t18 记录 |
| A7 | 边界不变量 | **通过** | §2.1 |
| A8 | 客户必填未改 + P15-OPEN-1 双登记 | **通过** | DECISION_LOG、P15_SPEC §7.1 |

## 7. 残余、折衷与 low residual（不阻断本批）

| # | 项 | 定性 | 说明 |
|---:|---|---|---|
| R-1 | 入库详情「送货人」仍在折叠「单据信息」内 | 已接受口径 | 摘要六项=货主/仓库/车号/包吨/日期/状态等；往来方以折叠区可完整读为等价（P15_SPEC §3.1） |
| R-2 | >40 字长值仍 `OverflowText` 省略 + tooltip | 可接受折衷 | 保留 `inbound-reading-order` 长仓名断言；≤40 字换行完整 |
| R-3 | 作业清单部分行缺失无行内重试（整表「待发暂不可核验」+ 整表重试，5s 轮询） | **low residual** | 真实 0 / 加载中 / 失败三态已分开 |
| R-4 | `actual-lines.tsx` 差异列 1100 固定宽在 1280 约 60px 表内横滚 | **low residual** | 页面级零横滚；表内横滚符合「明细表内横滚」口径，待评估 |
| R-5 | 件重 Enter / 批次入口计数 / operator 列表 / 下拉像素宽度 | 已接受 residual（RV-05） | 无稳定无头浏览器证据（antd 6.7 MasterSelect 点击不可达、无 operator 凭据）；以代码路径 + t3 DOM 证据 + t16/t17 E2E 为准 |
| R-6 | 短关 `100/80/0`、草稿恢复/校验错误自动展开 | 未验证 | 预览库无短关样本且未造数；草稿弹窗竞态未取到稳定证据 |

## 8. 评审闭环

复审 **verdict=pass**（round 2，对象=当前工作区字节）。findings 修复与复验方式（**本任务不 commit，故无修复 SHA**；文件内容 hash 见 `.local/evidence/p15/t17/`）：

| Finding | 修复文件 | 复验方式 |
|---|---|---|
| RV-01 出库详情摘要缺收货人等六项 | `outbound/shipment-metrics.tsx`、`outbound/object-copy.ts` | 1440×900 / 1280×800 geometry（`aligned/width/actionFirst/overflow=0/bar=1`）+ `outbound-detail` 3/3、`outbound-detail-c` 4/4 |
| RV-02 `blocker.message` 直连暴露内部标识 | `BusinessList/batch-actions.tsx`、`document-lifecycle/reason-copy.ts` | `blocker.message` grep 0；批量预览 1/1；`document-lifecycle` 6/6 |
| RV-03 作业清单部分行缺失静默省略 | `work-list/lines-table.tsx`、`work-list/panel.tsx` | 「待发暂不可核验」显式提示；`outbound-work-list` 5/5 |
| RV-04 P15-OPEN-2 未落文档 | `docs/DECISION_LOG.md:21`、`docs/P15_SPEC.md` §7.2 | `git grep --untracked "P15-OPEN-2" -- docs` = 4 处 |
| RV-05（队长裁决） | 未改 tests | 按已接受 residual 记入 §7 R-5 |

## 9. 未验证 / 未覆盖（如实列出）

1. 短关样本 `100/80/0`（预览库无样本，未造数）。
2. 草稿恢复后折叠区自动展开、校验错误自动展开（浏览器竞态，未取得稳定证据）。
3. 库存读取失败态、批次单一入口、件重 Enter 的浏览器实测（antd 6.7 `MasterSelect` 无头点击不可达；以代码与 t3/t4 记录为准）。
4. operator 列表无「数量更正」（无 operator 凭据，未真实登录；代码 + 后端权限未改）。
5. 变更方式/待归行下拉的实际像素宽度（按组件常量设定，未逐像素量测）。
6. L3 已跑 R1/R2（见 §12）；目录套件 7 个 catalog spec 由 L3 目录套件覆盖（22/22），未单独跑；未做现场/设备/生产验收。
7. 现场/设备/生产验收；打印与积木报表（本批不涉及）。

## 10. 待对齐（不阻塞 P15）

- **P15-OPEN-1 客户必填规则**：现行代码/契约（`packages/contracts/src/outbound-plan.ts:29`）/DB 均必填，与 `MULTI_OWNER_SPEC` §2.6 目标（提示后可保存 + 「未填写客户」）不一致；**本批未改**，另批须先核对接口/DB/默认客户/编辑锁定/导出与报表/E2E 基线（`DECISION_LOG` P15-OPEN-1）。
- **P15-OPEN-2 详情 API 原始 `actualPackages`**：`GET /outbound/:id` 仍返回原始 `actualPackages=100`（`rows.ts:55` + `assemble.ts:45`），与 `corrections.effective=80` 并存；`repository.ts:82-86` 只把 effective 用于 `remaining*`。**本批 web 视图已全部改读 `GET /outbound/:id/shipments`，不再读该字段**；未修 API 以免动 audit before/after、`document-lifecycle`、`trips` 读取者（`DECISION_LOG` P15-OPEN-2、P15_SPEC §7.2）。
- **P15-OPEN-3 删除行延迟聚焦**：删除行后约 600 ms 延迟聚焦商品字段，若用户已开始在别处输入可能抢焦点并清空搜索文本（**无数据丢失**，与 t15 同族，**low**）；本批不改，另批小修（`DECISION_LOG` P15-OPEN-3、`P15_SPEC` §7.3、详见 §13）。

## 11. 结论边界

- 本记录证明：最终字节上 **L0 exit 0、build exit 0、定向 16 spec 72 passed、范围不变量成立、复审 pass**。
- **组级 L3 非全绿**：R2 单测 1057/1057、目录 22/22、主套件 **606/608**，唯一失败为既有 **FL-09**（inbound 58 ms / outbound 61 ms，`longtask >50 ms`）；**不写「L3 通过/全绿」**。
- **已按用户批准的 FL-09 例外合并 master `a6abaa89` 并 push**（见 §12）；**例外接受 ≠ FL-09 关闭**（FL-09 保持 OPEN、不改 50 ms 阈值、不删断言）。
- 代码完成、构建通过、浏览器验证、现场/设备/生产验收分别判定，不互相替代。

## 12. 组级 L3（R1 / R2）与合并

| 轮次 | SHA | 单测 | E2E 主套件 | E2E 目录套件 | 结论 |
|---|---|---:|---|---|---|
| L3 R1 | `77c13383` | 1057/1057 | **601 passed / 7 failed / 0 flaky**（4453.6s） | 22/22 | 未通过：3 条 P15-C 折叠测试漂移 + 2 条既有 FL-09（52/53 ms）+ FL-24（4/5 复现）+ FL-25（0/5 未复现） |
| L3 R2 | `ce249fa8` | **1057/1057** | **606 passed / 2 failed / 0 flaky**（4443.0s） | **22/22** | **非全绿**：仅既有 FL-09（inbound **58 ms** / outbound **61 ms**）；t23/t24 修复的 5 条测试侧失败全部转绿 |

- 测试修复 `ce249fa8`（t23/t24，仅 `tests/e2e/`）：`business-date`、`document-draft-conflicts` ×2、`custom-field-search`（FL-25）、`retry-numbering`（FL-24）；未删断言、未放宽阈值、未加 retries。
- **FL-24 / FL-25**：repeat5 **5/5**、R2 未复现，按关闭标准记「**已关闭（测试侧）**」；证据 `.local/evidence/p15/t23/`、`t24/`。
- **FL-09**：R2 inbound 58 ms / outbound 61 ms 复现；**保持 OPEN**、不关闭、不改 50 ms 阈值、不删断言；用户 2026-12-13 按既有环境/性能例外接受原始数字。
- **合并**：用户批准以 FL-09 例外 `--no-ff` 合并 master **`a6abaa89`**（parents `a5b5cd78` + `ce249fa8`）并 push，origin/master 同步；例外 ≠ FL 关闭（`DECISION_LOG` P15-12）。
- **L3 证据**：`.local/evidence/p15/l3/`（R1）、`.local/evidence/p15/l3-r2/`（R2：`l3-record-r2.md`、`npm-test.log`、`npm-e2e.log`、`artifacts/`）；均不进 Git。
- **预览（合并后状态未在本批验证）**：P15 验证期间使用常驻预览 Web `http://127.0.0.1:5174`（`/inbound`、`/outbound`）、API `http://127.0.0.1:4311/api/v1/health`，库 **`maozhi_preview_ee33f6c8441a55c0`**（预览克隆库，克隆带入演示账号 owner；登录用 `.local/demo-access.txt`，不回显密码/哈希/会话）。**合并后预览是否已重建到 `a6abaa89` 未在本批验证**，如需对外预览须由队长/用户确认重建。

## 13. 合并后遗留与后续批

- **P15-OPEN-3（low，另批小修）**：删除行后约 600 ms 延迟聚焦在用户已开始别处输入时可能抢焦点并清空搜索文本；无数据丢失、与 t15 同族，本批未改（避免动已验收表单交互）。
- **P16「E2E 长任务归因/降噪」（未开工）**：用 longtask attribution/trace 定位拖拽路径长任务来源、控制新增长任务、降噪后复测；不改 50 ms 阈值（需数据 + 用户批准）；登记见 `DECISION_LOG` P15-13、`IMPLEMENTATION_PLAN` P16。
- **待对齐**：P15-OPEN-1（客户必填）、P15-OPEN-2（详情 API 原始 `actualPackages`）见 §10。
