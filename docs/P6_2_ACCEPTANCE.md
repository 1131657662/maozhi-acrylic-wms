# P6-2 验收：异常包台账重做

> 批次：P6-2（[P3_0E_SPEC.md](P3_0E_SPEC.md) §15；`DECISION_LOG` P62-1…14）；分支 `codex/p6-2-exception-ledger`（worktree `.local/p6-2-work`，起点 `master@f7838307`，P6-1 已合并）。
> 依据：T1 requirements（pass，`b31971b0` + `70eb0d67`）、T2 后端/契约/迁移 057（`923cf0b2`）、T3 Web 重做（`90cb3710`）、T4 独立验证（L2 pass）、T5 后端/契约/迁移评审（pass）、T6 Web/UX/IA 评审（pass，3 条 low 非阻断）、T7 集成收口（本文件）。
> 边界：区分**代码完成 / 构建通过 / L2 定向验证 / L3 硬门禁 / 预览库只读核对 / 生产与实体设备验收**。
> **当前状态：实现、L2 验证与评审完成；L3 @ `90cb3710` 一次常规运行通过（完整单测 1011/1011、E2E 主套件 474/474、目录套件 20/20，failed=0/flaky=0/exit 0）；057 未应用预览/样本库/生产；未合并、未 push。**

## 1. 交付事实

| 项 | 结果 |
|---|---|
| 分支 / worktree | `codex/p6-2-exception-ledger` / `.local/p6-2-work` |
| 起点 | `master@f7838307`（P6-1 已合并；055/056 已应用本地预览） |
| 最终稳定 SHA | **`90cb3710`**（T1 docs `b31971b0`/`70eb0d67` + T2 `923cf0b2` + T3 `90cb3710`）；L3 前工作区干净 |
| L3 SHA | **`90cb3710`**（一次常规 L3；`retries=0`、workers=1；同 SHA 未重跑） |
| 分支 HEAD | docs-only 收口提交（`git log -1`；仅本验收文件与台账/规格文件名同步，产品/测试/迁移字节仍 `90cb3710`） |
| 迁移 | **057 `product_model_snapshot`**（up 加列 + 按 `master_products.model` 回填、down 只删列；`migrate.ts` 注册；`p62Ready` 独立于 `p3_0eReady`）；**未应用到本地预览/样本库/生产** |
| 页面计数 | `routes.ts` **34 path / 12 hideInMenu / 20 侧栏 / 报表分析 5 项**（相对 master 无 diff；异常包仍为库存组第 6 项） |
| 合并 / 推送 | **未合并、未 push** |
| 预览 | 5174/4311 健康；预览仍 **P6-1 树 `c8c1a109`**（`X-Preview-Branch=codex/p6-1-stock-three-pages`，`X-Preview-Dirty=false`）；`/exceptions` **200**（P6-1 旧版页面）；预览库 `maozhi_preview_ee33f6c8441a55c0` schema **56 条、末条 `056_p53_catalog_owner_scope`**，**057 未应用** |

### 1.1 提交链（`f7838307..90cb3710`）

| 提交 | 内容 |
|---|---|
| `b31971b0` | T1 规格/设计/台账（仅 docs；P3_0E_SPEC §15、CYCLE_COUNT_EXCEPTION_REDESIGN §10、DECISION_LOG P62-1…14 等） |
| `70eb0d67` | T1 docs 收紧（验收证据/文件清单） |
| `923cf0b2` | T2 后端：057 + 快照字段/关键词转义/作废审计完整原行 + 契约/OpenAPI/审计注册 + 定向测试 |
| `90cb3710` | T3 Web：`/exceptions` 台账重做（tabs/筛选/chips/汇总/7 列/展开/作废抽屉/登记抽屉/空错加载）+ E2E 重命名 `exceptions-ledger.spec.ts` + impact-map |

### 1.2 交付内容

- **页面**：tabs 全部/已登记/已作废写 URL（不做计数）；默认本月日期范围 + 仓库/原因快捷 + 高级（货主/商品关键词 AutoComplete）+ 生效 chips/清空；有效包数汇总（只含未作废）；7 列 + 次行（仓库/货主/批次/等级）+ 单行展开；admin「更多→作废」抽屉（摘要/危险色/「库存不变」）；operator 无入口；登记抽屉 720px 两列、原因不预选、`other` 备注必填、日期禁未来、包数 >0；空/错/加载/筛选空/已作废空分离。
- **快照**：`productNameSnapshot` + 057 `product_model_snapshot`；列表不再 JOIN `master_products` 取名称/规格，改名/改规格后历史行不跟变；`productKeyword` 只匹配快照名/编码/规格快照，`\`/`%`/`_` 转义并显式 `ESCAPE '\\'`。
- **审计**：`exception_package.void` before = 完整原行 14 字段（含名称/规格快照、状态、登记人时间），after = 原行 + 原因/人/时间；`exception_package.create` after 补规格快照/备注；审计字段中文投影可见；**无新审计动作**（动作键相对 master 不变，113/113）。
- **不变量**：不写库存/流水、不拦出库、不扫码/绑包、无详情/导出/编辑/附件/批量、无新权限点；`routes.ts`/侧栏/`app.ts` 相对 master 无 diff；读/写台账前后 `stock_aggregate`/`stock_journal`/`stock_buckets`/`inventory_operations` 指纹不变。

## 2. 验收结果（P62-A1…A14）

> 证据来源：T4 L2 独立验证（定向 API 4/4、定向 E2E 3/3、补充探针、独立审计/指纹脚本、preflight/build 0）、T5 后端评审、T6 Web 评审；T7 复核截图/静态计数/057 只读核对。均为 **L2 范围**，L3 见 §3。

| # | 验收点 | 结果 | 证据摘要 |
|---|---|---|---|
| A1 | `/exceptions` 可达；34/12/20/5；无新路由/侧栏/隐藏路由 | **通过** | E2E 路由计数用例 `P61 路由计数：34 path / 12 hideInMenu / 20 侧栏 / 报表 5 项`；`git diff master...HEAD -- apps/web/config/routes.ts apps/web/src/components/sidebar-menu apps/api/src/app.ts` 为空 |
| A2 | tabs 写 URL、刷新/分享保持、全部无 `status` | **通过** | E2E 断言 `status=active`/`status=voided`/全部无 `status=`；`readLedger` 由 URL 驱动 |
| A3 | 三快捷 + 高级 + chips + 清空恢复本月；筛选态无「新增基础资料」 | **通过** | E2E 默认本月/日期 chip/原因 chip 单删；探针仓库/货主 chip 单删；高级抽屉商品关键词；清空恢复本月；筛选态下拉无「新增基础资料」 |
| A4 | 7 列完整；1440/1280 无页面横滚；次行仓库/货主/批号/等级 | **通过** | E2E 7 列表头 + `scrollWidth <= innerWidth`；T7 复核 `.local/evidence/p6-2-exceptions-{1440,1280}.png`：7 列、包数/原因/状态首屏、次行「合成仓库 · 合成货主」、无横向滚动 |
| A5 | 行展开备注/登记人时间/作废信息；一次只展开一行 | **通过** | E2E 展开含备注/登记人/时间，作废后含作废人/时间；探针可见展开区恒为 1（antd 保留隐藏 DOM 见 §5 O2） |
| A6 | 改名/改规格后历史行用快照不跟变；057 回填为迁移时值且界面不宣称登记时值 | **通过** | E2E PATCH 商品名/规格后旧行仍显示登记时值、新名关键词不命中；API/迁移测试断言 `NULLIF` 回填；界面无「登记时规格」宣称 |
| A7 | `productKeyword` 命中快照名/编码/规格；`%`/`_`/`\` 字面；不命中新名 | **通过** | API 测试逐项命中；E2E `字面_` 不命中、字面命中；改名后新名 0 行；T5 复跑确认 |
| A8 | 作废审计 before 完整原行、after 含原因/人/时间；审计字段可见；列表无 UUID | **通过** | T4 独立脚本 before 14 键、after `voided`+原因/人/时间；API 测试中文投影（已登记→已作废）；探针列表无 UUID；T5 独立探针全 true |
| A9 | 登记抽屉原因不预选、`other` 备注必填、日期禁未来、包数 >0；成功刷新 | **通过** | E2E：原因初始空、明日禁用、包数 0 被拦、other 缺备注报错、成功后可按关键词查到新行；T7 复核 720px 两列截图 |
| A10 | 作废仅 admin；operator 无入口且 403；480–520 抽屉；重复作废 409 中文 | **通过** | E2E：admin 更多→危险色菜单→500px 抽屉（摘要/「库存不变」）→成功；operator 无「更多」且 API 403；重复作废 409 含「已作废」；T7 复核作废抽屉截图 |
| A11 | 有效包数只含未作废；已作废 tab 为 0；`total` 与可见行一致 | **通过** | E2E：登记后「有效包数 3 包 · 共 1 条」，作废后「0 包 · 共 1 条」；API 断言 summary 仅 `packages` 且只计未作废（tabs 无计数） |
| A12 | 空/错/加载三态；默认月空/筛选空/已作废空分离；错误重试保留条件与页码 | **通过** | E2E 第二用例：500+重试、默认月空、筛选空+清空、全部时间 chips、已作废空、慢响应骨架；错误态 URL 保持 |
| A13 | 登记/作废前后四表指纹不变；不拦出库、不写库存/流水 | **通过** | T4 独立脚本 deepEqual；API 测试同断言；T5 复核服务无 stock/journal/buckets/inventory_operations/outbound 写入 |
| A14 | 057 up/down/再 up；旧库（056）异常包接口 409 不 500；E2E/API/构建证据 L2 收口 | **通过** | `p6-2-migration.test.ts`：up 加列+回填、down 只删列不删行、再 up 回填、旧库三接口 409、指纹不变；`migration-chain.test.ts` 含 057 down；preflight/build 0 |

## 3. L3 证据（合并硬门禁）

> 纪律：同一 SHA、同一条件（`retries=0`、workers=1、同临时库口径）只跑一次常规 L3；主/目录分别执行、分别记录、分别判定；任一套件失败即 L3 未通过。

### 3.1 L3 R36 @ `90cb3710`（通过）

| 项 | 结果 |
|---|---|
| 完整单测 `npm run test` | **通过：tests 1011 / pass 1011 / fail 0 / skipped 0，exit 0**（duration 3,500,363.49 ms ≈ 58.3 分钟） |
| 完整 E2E 主套件（4313/5176，`retries=0`，workers=1） | **474 passed / 474，failed 0，skipped 0，flaky 0，exit 0**（duration 3,576,666 ms ≈ 59.6 分钟） |
| 完整 E2E 目录套件（4312/5175，`retries=0`，workers=1） | **20 passed / 20，failed 0，skipped 0，flaky 0，exit 0**（duration 375,268 ms ≈ 6.2 分钟） |
| 套件汇总 | `summary.json`：`ok=true`、`exitCode=0`（2/2 套件 exit=0） |
| 失败 / flaky | **无**（未启用 retries；无 flaky 重试通过项；未新增 FL） |
| 纪律 | 同 SHA 不重跑、未使用 retries；L3 前工作区干净、运行期间只写 `.local/` 证据 |
| 环境 | 主套件独立临时库 `maozhi_test_3d5ca03d8513bca5350f0c8c` 运行后自动删除；目录套件独立临时库；未复用预览服务/库/会话 |
| 证据 | `.local/evidence/p6-2-t7/l3/{unit-test.log,main.log,catalog.log,catalog.json,summary.json,main-report.json,e2e-api.log}`；完整 `.local/evidence/p6-2-t7/{test-full.log,e2e-full.log}`；台账 `.local/p6-2-test-ledger.md` §7 |

### 3.2 L0 / 构建

| 项 | 结果 |
|---|---|
| `npm run check:preflight` | T4 exit 0（typecheck + 文案 0 命中 + token 新增 0 + 裸 DOM title 0）；T7 docs-only 提交后复跑见 §3.3 |
| `npm run build` | T4 exit 0（Webpack compiled successfully）；T7 docs-only 未改产品代码 |
| `npm run openapi` | T5 由当前 contracts 重新生成与 `docs/api/openapi.json` 完全一致（OPENAPI_DRIFT=true） |

### 3.3 L3 后 docs-only 收口

- L3 通过后仅新增本验收文件与台账/文档同步（`docs/`、`.local/`），**未改产品/测试/迁移字节**；按 L3 纪律「L3 后只允许 docs 变化」，无需且未重跑 L3。
- L0 复跑：`npm run check:preflight` exit 0、`npm run build` exit 0（见 `.local/evidence/p6-2-t7/{preflight.log,build.log}`）。

## 4. 预览核对（只读，2026-12-08 T7）

- `GET http://127.0.0.1:4311/api/v1/health` → **200**（mode=local-development，database=mysql8）；`GET http://127.0.0.1:5174/exceptions` → **200**。
- 预览服务头：`X-Preview-Branch=codex/p6-1-stock-three-pages`、`X-Preview-Head=c8c1a109`、`X-Preview-Dirty=false` —— **预览仍为 P6-1 树，未重建 P6-2 Web/API**；P6-2 页面（tabs/新列/抽屉）**未在预览验收**，其证据来自 T4/T6 的 E2E 与截图（SHA `90cb3710`）。
- 预览库 `maozhi_preview_ee33f6c8441a55c0`：`schema_migrations` **56 条**，末条 **`056_p53_catalog_owner_scope`**；`exception_packages.product_model_snapshot` **不存在**、`exception_packages` **0 行** → **057 未应用**。
- 库存指纹（只读）：`stock_aggregate` **126 行 / 4637 包 / 1393.1562 吨**，`stock_journal` **846**，`stock_buckets` **0**，`inventory_operations` **16**（与 P6-1/基线一致，T7 未写库）。
- 结论：**P6-2 有迁移 057，但未应用预览/样本库/生产**；**预览应用 057 需用户单独批准**（本任务不擅自应用）；本次只读，未建表/未迁移/未写样本库。

## 5. 已知观察 / 残留（不阻断，需登记）

| ID | 内容 | 处理 |
|---|---|---|
| O1 | **docs-only 滞后已修**：`P3_0E_SPEC` §15.10、`DECISION_LOG` P62-14、`CYCLE_COUNT_EXCEPTION_REDESIGN` §10.3、`CYCLE_COUNT_EXCEPTION_TEAM_ALIGNMENT` §7 仍写旧 `tests/e2e/exception-packages.spec.ts`；实际为 `tests/e2e/exceptions-ledger.spec.ts` | T7 仅改 docs 同步（不改测试） |
| O2 | **antd 折叠动画保留隐藏 DOM**：切换展开行后 DOM 保留上一展开节点（`visible:false`），可见展开区始终 1 个 | T4/T6 已用 `:visible` 断言确认；非产品缺陷，登记不改 |
| O3 | **impact-map `packages/contracts/` → all**：形式上的 L1 会展开完整主套件，超出 L2；T4 用定向 spec + 路由计数代理 | L3 已跑完整主/目录套件，覆盖不受影响；测试治理观察，不在本批改 |
| O4 | **T6 low-1**：默认月日期 chip 关闭无可见效果（等于仍为本月）；**low-2**：筛选「重置」把已作废 tab 带回「全部」；**low-3** 即 O1 文档滞后 | 非阻断，已登记；本批不扩修（避免超出 T1 口径） |
| O5 | **057 空规格回填为 NULL** 仅代码核对（`NULLIF`），迁移测试只断言非空回填；T4/T5 已如实记录 | 不阻断；如需可后续补断言（非本批） |
| O6 | **057 未应用预览**，P6-2 页面/规格快照列未在预览库出现；如需预览验收须用户批准应用 057 + 重建预览 | 待用户决定 |
| O7 | **T4 归档脚本独立复跑限制**：`.local/evidence/p6-2-t4/p6-2-t4-audit-fingerprint.ts` 的相对导入按现路径不可直接复跑；日志有效，T5 已用等价独立探针复现 | 不阻断；证据以 T4 日志 + T5 探针为准 |

## 6. 三个结论（分离）

1. **L3 是否通过**：**是**。`90cb3710` 一次常规 L3：完整单测 **1011/1011 pass（exit 0）**；完整 E2E **主套件 474/474 + 目录套件 20/20（failed 0、flaky 0、两套件 exit 0、总 exit 0）**。同 SHA 未重跑、未用 retries。
2. **失败/flaky 是否可归因、是否关闭**：**本轮无失败、无 flaky（0）**，无新增 FL、未关闭任何既有 FL；FL-05/FL-09/FL-11/FL-13/FL-14/FL-19 状态按台账保持（09/11/13/14/19 开放；05 开放）。**L3 绿 ≠ FL 已关闭**。
3. **是否可合并**：**L3 层面已具备合并条件，但本任务不合并/不 push**。合并与推送须用户明确批准；合并前须确认 057 预览应用策略（当前未应用）。

## 7. 下一步

1. 用户批准合并/push 后，由队长按 `--no-ff` 合并并同步 origin；合并后更新 `IMPLEMENTATION_PLAN`/`AUDIT_FINDINGS`。
2. 如需预览验收 P6-2：用户单独批准应用 **057** 到本地预览并重建 5174/4311；本任务未应用。
3. P6-2 不扩 P6-3/P6-4；循环盘点、详情路由、导出、编辑等仍不在本批。

## 8. 证据清单

- L3：`.local/evidence/p6-2-t7/l3/{unit-test.log,main.log,catalog.log,catalog.json,summary.json,main-report.json,e2e-api.log}`；完整 `.local/evidence/p6-2-t7/{test-full.log,e2e-full.log}`；台账 `.local/p6-2-test-ledger.md` §7。
- L2：`.local/p6-2-t4-test-ledger.md`、`.local/evidence/p6-2-t4-{api,e2e,probe-e2e,audit-fingerprint,preflight,build}.log`；截图 `.local/evidence/p6-2-exceptions-{1440,1280}.png`。
- 评审：T5 `.local/evidence/p6-2-t5-{api-full,audit}.log`、`.local/p6-2-t5-audit.ts`；T6 `.local/evidence-review-t6-*`、`.local/evidence-review-t6-{create,void}-drawer*.png`。
- 预览：T7 只读核对记录（health 200、`/exceptions` 200、`X-Preview-Head=c8c1a109`、schema 56/末条 056、057 未应用、指纹 126/4637/1393.1562、journal 846、bucket 0、inventory_operations 16）。

## 6. 合并与 057 预览（2026-12-08）

- P6-2 已合并 master **`cbc52248`**（`--no-ff`，parents `f7838307` + `8678b275`）并 push；产品/测试/迁移字节 `90cb3710`，docs `8678b275`。
- L3 @`90cb3710`：单测 **1011/1011**；E2E 主 **474/474**；目录 **20/20**；failed=0/flaky=0，exit 0；未重跑。
- 057 已应用本地预览：`schema_migrations` **57 条**、末条 `057_p62_exception_model_snapshot`；`exception_packages.product_model_snapshot` `varchar(200) NULL`；`exception_packages` 0 行。
- 预览 `X-Preview-Head=8678b275`、branch `codex/p6-2-exception-ledger`、Dirty=false；`/exceptions` 200；登录后 `/api/v1/exception-packages` 200、items=[]、summary.packages=0。
- 库存指纹 **126/4637/1393.1562**、journal **846**、bucket **0**、inventory_operations 16 不变；057 只加列/回填，无业务数据。
- 例外/失败：本轮无失败/flaky，未新增/未关闭 FL（FL-05/09/11/13/14/19 OPEN）；T6 3 条 low 不阻断。
- 下一批 P6-3 循环盘点列表/日程；生产/实体设备未验收。