# P5-3 验收：货主能力档案与独立条码目录

> 批次：P5-3（[P5 交接登记](P5_HANDOVER_REGISTER.md) §2 顺序 6）；分支 `codex/p5-3-owner-capability-catalog`（起点 `master@1f81cd9d`），worktree `.local/p5-3-work`。
> 依据：[P5_3_SPEC.md](P5_3_SPEC.md)、[P5_3_DESIGN.md](P5_3_DESIGN.md)、`DECISION_LOG` P53-1…19、[P5_2_ACCEPTANCE.md](P5_2_ACCEPTANCE.md)（模板）、T4 独立验证（L2）、T5/T6 评审与 T13/T15/T17 复审、T14/T16/T19 修复、T18 文档登记、T20 复审、T7 L3 R1/R2。
> 边界：区分**代码完成 / 构建通过 / L3 单测 / L3 E2E / 预览库只读核对 / 生产与实体设备验收**。
> **当前状态：实现与评审完成；L3 R2（`b86d65c7`）完整单测通过（1004/1004），但完整 E2E 主套件未通过（463 项中 46 failed、flaky=0），目录套件运行至 9/20 被会话额度中断、未完成 → 本批 L3 未通过、不可合并。失败已缩小复现并归类为“共享状态（测试隔离）”：`owner-filter` spec 永久改写共享货主计量偏好，P5-3 起该偏好成为新单默认，导致后续 spec 级联失败；P5-3 spec 的 3 条失败为发布门禁被前序旧协议请求占用（独立运行 7/7 通过）。055/056 未应用预览；生产/实体设备未验收；未合并/未 push。**

## 1. 交付事实

| 项 | 结果 |
|---|---|
| 分支 / worktree | `codex/p5-3-owner-capability-catalog` / `.local/p5-3-work` |
| 起点 | `master@1f81cd9d`（P5-2 已合并、054 已应用预览） |
| 产品/测试 SHA | **`b86d65c7`**（T19 仅测试修复：16 个 `apps/api/tests/` 路径含新增 `p53-fixture.ts`；产品/迁移/契约/Web 字节仍为 `55474a6a`） |
| L3 SHA | **R1 `55474a6a`（未通过：单测 978/1004，26 failed）；R2 `b86d65c7`（未通过：单测 1004/1004，但主套件 417/463 中 46 failed；目录未完成）** |
| 收口 docs | `0368ffd8`（R1 失败记录）+ 本次 T7 R2 收口 docs（仅 docs；不改变产品/测试字节） |
| 迁移 | **055** `owner_capability_versions`/`owner_capability_heads` + 入库/出库 `capability_version_id`；**056** 目录 owner 化（owner 列/版本号/heads/条目商品映射/旧 `catalog_head`→只读 `catalog_legacy_head`）；不改库存键/桶键/`stock_journal`/报表默认口径 |
| 预览 055/056 | **未应用**：`maozhi_preview_ee33f6c8441a55c0` 54 条迁移（末条 `054_p52_owner_statements`）；无 `catalog_owner_heads`/`catalog_legacy_head`/`owner_capability_*`；服务仍 P5-2 树（`X-Preview-Head=94815dcc`）；指纹 126 行/4637 包/1393.1562 吨、journal 846、bucket 0 未变 |
| 合并 / 推送 | **未合并、未 push**（origin/master 仍 `1f81cd9d`；分支领先 15 个提交，含 R2 收口 docs） |
| 页面计数 | `routes.ts` **32 path / 12 hideInMenu / 18 侧栏 / 5 报表**；未改 `routes.ts` |

### 1.1 提交链（`1f81cd9d..HEAD`）

| 提交 | 内容 |
|---|---|
| `905273e1` `6fe38532` `c62f067d` | t1 规格/设计/requirements 门禁 + T8/T9 MU-13 上传权限文档（仅 docs） |
| `ca8e55fb` `41bcc127` `e4e36801` `d2f47f1f` | T2 055/056 + 后端/契约/OpenAPI；T10 E2E owner 目录种子；T11 dashboard legacy head 修复 |
| `0ee46b9b` `0e47fcff` | T3 Web（作业设置/分货主目录/按货主选品）+ T12 Web 修复（已建计划行不被改写、现场默认入口、权限/文案） |
| `77dc2ad5` | T14 后端修复 T5 findings F1–F10 |
| `55474a6a` | T16 Web 修复（未列出自定义字段 draft 默认 true） |
| `79140999` | T18 docs：通知目录新鲜度口径（P53-19） |
| `0368ffd8` | T7 R1 收口 docs：L3 R1 单测失败记录（仅 docs） |
| `b86d65c7` | T19 测试修复：21 个旧迁移/旧库测试适配 055/056（`rewindP53Migrations`/`clearP53OwnerData`/fixture 表存在判断/旧库上传断言 409），T20 pass |

### 1.2 交付内容

- **能力档案（055）**：每货主连续版本 + head/revision，保存即生效、旧版本不可变、无回滚、`CAPABILITY_UNCHANGED`/`CAPABILITY_BASE_CHANGED`/`CAPABILITY_CONFIG_INVALID`、幂等键、`owner.capability.save` 审计；新单绑定建单版本，旧单不回改；商品字段可见/必填/可搜索/导出（只收紧）、搜索展示、计量默认+允许+商品覆盖、现场默认、目录列映射/单位/解析；商品建/改/导入必填、结构化筛选 422、商品 CSV 导出。
- **独立条码目录（056）**：owner-scoped overview/search/lookup/trace/spec-summary/export/history/upload/publish/source；同货主完整码唯一、不同货主同码并存；完整码精确（`001A`/`001a`/`001` 区分）；他货主码 422 `BARCODE_OTHER_OWNER`；列映射 + kg/g/t + 商品编码列；跨货主整版 422；未映射行允许；发布只切 owner head、不动 legacy；旧全局目录只读回放 + 显式复制。
- **双计量**：新行 default/allowed/商品覆盖（旧单不回溯）；包吨→聚合层、件重→桶层不互折；`/web/lists/stock` 支持 `layer=all|aggregate|bucket` 与合计。
- **权限（MU-13/P53-18）**：operator 上传候选 200；发布/复制/放弃/重建/能力保存 403 零写入；读取登录态；小程序渠道 403。
- **Web**：不新增侧栏/路由；货主页“作业设置”抽屉、`/catalog` 页内货主选择器与历史全局目录面板、入/出库按货主选品与计量能力、出库两层可用量、详情作业设置提示；operator 能力只读。

## 2. 验收结果（P53-A1…A11 + B1…B7 + M1/M2）

> 细项证据来源：**T4 L2 独立验证 @ `0ee46b9b`**（`.local/p5-3-test-ledger.md` §3–§5：独立脚本 PASS 7+8+5+2、定向 API 4/4、回归 32/32、显式 E2E）；T14/T16/T19 修复面经 T15/T13/T17/T20 评审 pass；**最终 SHA `b86d65c7` 的 P5-3 功能测试在 L3 R2 完整单测中全部通过**（p5-3-capability / catalog-owner / dual-measure / edit-measure / audit-registry / 056 通知扫描 / 目录 OpenAPI / 055-056 迁移）。

| # | 验收点 | 结果 | 证据摘要 |
|---|---|---|---|
| A1 | 同货主同商品包吨来货 | **通过** | 20 包/6.1000t → 聚合 20/6.1000，桶 0，聚合流水 +20/+6.1000 |
| A2 | 同货主同商品件重来货 | **通过** | 305.5×2 + 306.0×1 → 桶 2 行（305500×2、306000×1），聚合不变，桶流水 +3/+0.9170 |
| A3 | 两层合计与分层 | **通过** | `layer=all` 23 包/7.0170t；`aggregate` 20 包；`bucket` 3 件（聚合 0） |
| A4 / B4 | 默认包吨 + 允许件重 | **通过** | 显式件重 200 并按件重落层；默认切件重省略模式→件重；覆盖仅件重时显式包吨 422 `MEASURE_MODE_NOT_ALLOWED` |
| A5 | 出库件重只扣桶 | **通过** | bucket-options 返回 305500×2/306000×1；发 2 件 0.6110t 仅扣桶，流水 bucket -2/-0.611 |
| A6 | 更正包吨行 | **通过** | 20→18 包、6.1→5.49t 只写聚合层与聚合流水；桶 3 件不变 |
| A7 | 更正件重行 | **通过** | 3→2 件只写桶层与桶流水（-1/-0.306）；聚合保持；两层不互折 |
| A8 | 第三家合成货主仅配置接入 | **通过** | API 建 `S0002` + 能力 v1 + 商品 + 目录上传/发布 + 入库/出库确认全走通；DEMO-SUPPLIER 规则不受影响 |
| A9 | 两家货主同码并存 | **通过** | 同码 `SHARED-001` 各自独立 head；B 发布 v2 后 A 的 head/条目/查码不变；14 张表指纹零变化 |
| A10 | 同前三位不截码 | **通过** | `001A`/`001B` 不同商品；`001`/`001a`/`01A`/`7` 不命中；`0007` 命中（前导零保留） |
| A11 | 旧版回放与复制 | **通过** | 旧全局目录 overview/entries/source 只读回放、字节哈希一致；复制候选条目相同、原版本不变；发布后旧扫描事实 UUID/正文/版本/重量不变 |
| B1 | 版本化与绑定 | **通过** | v1→入库单绑定 v1；v2→新单 v2、旧单仍 v1；v3→新出库计划 v3；相同配置 422 `CAPABILITY_UNCHANGED`、过期 baseRevision 409、幂等重放同版本 |
| B2 | 字段强制 | **通过** | 外部编码缺值 422 `OWNER_FIELD_REQUIRED`、补齐 200；隐藏可选字段生效；停用自定义字段 422；隐藏/取消必填 `name/model` 422 `CAPABILITY_CONFIG_INVALID` |
| B3 | 搜索/导出 | **通过** | `search.resultFields` 顺序生效；CSV 仅可见+可导出字段、排序正确、公式注入防护；关闭可搜索字段筛选 422 |
| B4 | 计量策略 | **通过** | 默认包吨允许两项时件重可入；商品覆盖生效；允许仅包吨时显式件重 422；默认不阻断显式行 |
| B5 | 现场默认 | **通过** | `siteWork.defaultPickMode` scan/manual 生效、可切换、无服务端阻断、库存零变化 |
| B6 | 目录配置 | **通过** | `t`/`g` 换算精确 100g；商品编码列映射；未映射行允许；跨货主商品整版 422；关闭目录后上传/发布 422；`prefix3` 配置 422；`full_exact` 精确 |
| B7 | 权限/审计/幂等/旧库 | **通过** | operator 读 200、候选上传 200 且 head 不变；发布/复制/放弃/重建/能力保存 403 零写入；admin 发布成功；幂等重放同结果；审计中文可筛选、含 owner/版本字段；054 旧库 409 `SCHEMA_NOT_MIGRATED`；小程序渠道 403 |
| M1 | 055 up/down/再 up | **通过** | 历史单 `capability_version_id` 全 NULL、14 表指纹不变；有版本 down 拒绝、清理后成功、再 up 指纹不变 |
| M2 | 056 up/down/再 up | **通过** | 旧版本全部 legacy/owner NULL、只读触发器；条目/哈希/原文件/扫描事实逐行不变；复制候选等同哈希；down 守卫逐项拒绝、清理后恢复后再 up |

## 3. L3 证据（合并硬门禁）

> 纪律：同一 SHA、同一条件（`retries=0`、同 worker 与临时库口径）只跑一次；主套件与目录套件分别执行、分别记录、分别判定；**任一套件失败即 L3 未通过**。

### 3.1 L3 R1 @ `55474a6a`（历史，未通过）

| 项 | 结果 |
|---|---|
| 完整单测 `npm run test` | **未通过：tests 1004 / pass 978 / fail 26 / skipped 0，duration 3,509,137.67 ms（约 58.5 分钟），exit 1** |
| 失败分布 | 26 条全部为旧迁移链/旧库契约测试（`apps/api/tests` 21 个文件）；P5-3 功能套件全部通过 |
| 根因 | 测试维护缺口：旧测试按条数硬编码 `migrateDown`（055/056 入链后错位 2 步）、`fixture()` 默认种 owner 目录使 `rewindTo()` 被 056 down 守卫拒绝、旧库上传断言未同步 409 |
| 完整 E2E | 未运行（单测门禁确定性失败，不在同 SHA 追加/重跑） |
| 处置 | T19 `b86d65c7` 测试修复（T20 pass）→ 新 SHA 做 L3 R2 |
| 证据 | `.local/evidence/p5-3-t7-l3-r1/`（`unit-test.log`、`unit-failures.tsv`、`unit-test-summary.txt`）；`E2E_FLAKE_LEDGER` R30 |

### 3.2 L3 R2 @ `b86d65c7`（未通过）

| 项 | 结果 |
|---|---|
| 完整单测 `npm run test` | **通过：tests 1004 / pass 1004 / fail 0 / skipped 0，duration 3,526,379.83 ms（约 58.8 分钟），exit 0** |
| 完整 E2E 主套件（4313/5176，`retries=0`，workers=1） | **未通过：463 项中 417 passed + 46 failed，flaky 0，skipped 0，duration 4,161,860.26 ms（约 69.4 分钟），exit 1** |
| 完整 E2E 目录套件（4312/5175） | **未完成**：运行至第 9/20 个用例（`catalog-ui-states.spec.ts`）时会话额度中断（16:49:56），无 `summary.json`/`catalog.json`；按纪律不判定通过 |
| 失败时序 | 前 77 个 spec（至 `p5-0-ledger-ui`）全部通过；**首个失败为 `p5-1-trips-plan.spec.ts`（第 78 个，6/7 失败）**，此后 `p5-2`(3/6)、`p5-3`(3/7)、`period-close`、`product-code-hidden`、`reports-interactions-acceptance`、`scan-workbench`、`shipment-corrections/layout/retry/ui`、`stock-as-of`、`stock-layers`、`stocktake(-integrity)`、`web-ux-b-drafts/errors/submit`、`inventory-outbound/posting`、`outbound(-manual)`、`retry-numbering` 级联失败 |
| 失败类型 | 18 timeout（30–120 s，集中在出库/发货/作业界面）、3 `BUCKET_REQUIRED` 422、2 UI 值断言、3 `CATALOG_PUBLISH_BLOCKED` 409、其余 200→422/可见性断言 |

**根因（已缩小复现，归类：共享状态 / 测试隔离）**

1. `tests/e2e/owner-filter.spec.ts:34-39` 在共享 E2E 库把 DEMO-SUPPLIER 的 `preferred_measure_mode` 永久改为 `piece_weight`（原注释“P1-3 owner tab: preferences are display-only columns”，P1-3 时该列确实只是展示列、无副作用）。
2. P5-3（P53-4）起，无能力版本时**旧 `preferred_measure_mode` 成为新单默认**（规格明确保留的回退）。于是从该 spec 之后，所有未显式指定计量的新出库/入库行默认按件重 → 确认时要求选桶（422 `BUCKET_REQUIRED`）、出库/发货界面出现桶选择 → 后续 spec 断言 200/可见性/值失败或超时。
3. `p5-3-owner-capability-catalog.spec.ts` 的 3 条失败为 `CATALOG_PUBLISH_BLOCKED`（“发现 1 个未交接旧协议客户端”）：发布门禁被前序 spec 的旧协议请求占用；该 spec 独立运行 **7/7 通过**（T16/T13 记录，`p5-3` 独立 E2E 1.6 m）。

**隔离证据（保留上下文缩小复现）**

| 复现 | 结果 |
|---|---|
| `p5-1-trips-plan.spec.ts` 单独运行（全新临时库） | **7 passed（1.4 m）** → 产品路径在干净库可用 |
| `owner-filter.spec.ts` → `p5-1-trips-plan.spec.ts` 顺序运行（全新临时库） | **5 failed / 18，13 passed（4.1 m）**，失败含 `BUCKET_REQUIRED`、200→422、4 个 timeout → 确定性复现共享状态污染 |
| 全量主套件（R2） | 46 failed，失败起点与上述污染顺序一致 |

**修复要求（`tests/` 属测试面，T7 Out of scope，未改）**

1. `owner-filter.spec.ts` 不再永久改写共享货主的 `preferred_measure_mode/preferred_pick_mode`：改为专用货主探针，或在 `finally/afterAll` 恢复原值（并保留 P1-3 的“仅展示”断言改为只读校验）。
2. `p5-3-owner-capability-catalog.spec.ts` 发布前清理/确认旧协议待补传门禁（或在 spec 内显式处理 handoff），保证在完整套件顺序下也能发布；不得删断言或放宽门禁。
3. 修复落**新提交（新 SHA）**，再做本批**第 3 次常规 L3**（需用户批准）：完整 test + 完整 E2E 主/目录分别、`retries=0`；禁止同 SHA 重跑。

### 3.3 L0 / 构建（非 T7 重跑，沿用成员记录）

| 项 | 结果 |
|---|---|
| `npm run check:preflight` | T14/T16/T19 分别记录 exit 0（T7 未重跑） |
| `npm run build` | T14/T16/T19 分别记录 exit 0（typecheck + Web 构建；T7 未重跑） |
| `npm run openapi` | T14 已重生成；T15 用生成器逐字节比对一致 |

### 3.4 预览核对（只读，2026-12-07 T7）

- 5174 Web / 4311 API 仍为 **P5-2 树**（`X-Preview-Head=94815dcc`、`X-Preview-Branch=codex/p5-2-owner-statements`、`X-Preview-Dirty=false`），`/api/v1/health` 200、`/inbound` 200。
- 预览库 `maozhi_preview_ee33f6c8441a55c0`：`schema_migrations` **54 条**（05x 为 050–054，末条 `054_p52_owner_statements`）；表集合仅 `catalog_head`。
- 库存指纹 126 行/4637 包/1393.1562 吨、`stock_journal` 846、`stock_buckets` 0（未写业务数据）。
- 结论：**055/056 未应用预览**（需用户批准）；本次只读，未建表/未迁移/未写样本库。

## 4. 已知差异与低风险残留（不阻断行为，但需后续收口）

| ID | 内容 | 处理 |
|---|---|---|
| R1 | 读接口省略 `ownerCode` 时只读回退 legacy（兼容旧读/旧设备）；Web 与 E2E 全部显式带 | 兼容口径；写上传强制 ownerCode |
| R2 | 入库/出库详情/列表未返回 `capabilityVersionNo` 展示字段（绑定已落库、Web 已条件化） | 契约补字段留后续 |
| R3 | 目录 CSV 导出“版本”列用服务端全局 `version_id`，与界面“货主内 vN”可能不同号 | 文案一致性残差；不影响目录隔离 |
| R4 | 旧全局目录复制为货主候选不重映射商品（条目 `product_id/source_product_code` 为空） | 符合 SPEC §6.6；后续导入/映射补齐 |
| R5 | T11 后 dashboard 目录块只读 legacy 当前版，不展示 owner 目录 | 设计口径（T11 目标） |
| R6 | 审计新增 owner/版本/哈希字段在 `changes.ts` 无业务标签，结构化变更表不展示（原始数据可查） | 低风险；补标签时注意不显示货主编码 |
| R7 | T19 测试 helper `clearP53OwnerData` 注释称“不触碰 legacy 全局目录与扫描事实”，实现会把 owner 条目相关 `scan_facts/context` 改指 legacy 或删除（legacy 与业务数据不动） | **仅测试专用 helper**，T20 已登记为非阻断观察；不阻塞，不改产品/测试 |
| R8 | E2E 共享库状态污染：`owner-filter` 永久改货主计量偏好（P1-3 遗留假设）× P5-3 起偏好成为新单默认 → 46 条级联失败；p5-3 spec 发布门禁受前序旧协议请求影响 | 见 §3.2 修复要求（测试修复 + 新 SHA + 第 3 次 L3） |
| FL | 本批 L3 R2 为**单测通过、E2E 共享状态失败**；未新增 E2E flaky（flaky=0）；既有 FL-09/11/13/14 保持 OPEN | 按 `E2E_FLAKE_LEDGER` R30/R31 记录 |

## 5. 三个结论（分离）

1. **L3 是否通过**：**未通过**。R1 `55474a6a`：单测 978/1004（26 failed）、E2E 未运行；**R2 `b86d65c7`：单测 1004/1004 通过，但完整 E2E 主套件 417/463（46 failed，flaky=0，exit 1），目录套件运行至 9/20 被额度中断、未完成**。主/目录均未判定为通过；同 SHA 未重跑，未用 retries 刷绿。
2. **失败/flaky 是否可归因、是否关闭**：**已归因（共享状态 / 测试隔离）**，并已缩小复现：`p5-1` 单跑 7/7 通过、`owner-filter → p5-1` 顺序 5 failed（确定性），`p5-3` spec 独立 7/7 通过。**未关闭**：需测试修复（owner-filter 恢复货主偏好 + p5-3 发布门禁隔离）落新 SHA，再做第 3 次 L3；既有 FL 状态不变（flaky=0 无新增）。
3. **是否可合并**：**不可合并**。前置：测试修复 → 新 SHA → 第 3 次常规 L3（需用户批准）通过 → 用户明确批准 055/056 预览应用 → 用户明确批准合并（`--no-ff`）。L3 未通过 ≠ 可合并；本批未合并、未 push。

## 6. 边界与后续

- **明确不做**（本批）：多租户/组织权限/复杂 RBAC/审批、货主编码展示、通用截码/条码含义解析、通用拖拽表单生成器、PDA/小程序/B9、库存键/桶键/`stock_journal`/报表默认口径/`StockBalance` 改动、xlsx/csv 目录格式与自动建商品/批次、历史单据迁移、能力版本回滚。
- **生产/实体设备未验收**：本文件只覆盖本地合成库、L2 独立验证与 L3 自动化证据；不得写成已上线。
- **证据边界（如实记录）**：R2 主套件失败用例的 `trace.zip`/截图/`error-context` 目录在随后单 spec 隔离运行时被 Playwright `outputDir` 清理覆盖，E2E API 日志（`e2e-api.log`）亦在隔离运行启动时被截断未保留；已冻结 JSON 报告（`report.json`，含每条失败与错误消息）、`main.log`、runner `e2e.log`、`catalog.log`（中断片段）、`main-failures*.json` 与两份隔离运行日志，见 `.local/evidence/p5-3-t7-l3-r2/`。
- **下一步（按顺序）**：① T2/后端（测试面）按 §3.2 修复 `owner-filter` 与 p5-3 发布门禁隔离；② 新提交（新 SHA）；③ 经用户批准后做本批第 3 次常规 L3（完整 `npm run test` + 完整 `npm run test:e2e` 主/目录分别、`retries=0`）；④ L3 通过并经用户批准后应用 055/056 预览；⑤ 合并/push 需用户明确批准（`--no-ff`）。
