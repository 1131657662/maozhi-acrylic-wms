# P5-3 验收：货主能力档案与独立条码目录

> 批次：P5-3（[P5 交接登记](P5_HANDOVER_REGISTER.md) §2 顺序 6）；分支 `codex/p5-3-owner-capability-catalog`（起点 `master@1f81cd9d`），worktree `.local/p5-3-work`。
> 依据：[P5_3_SPEC.md](P5_3_SPEC.md)、[P5_3_DESIGN.md](P5_3_DESIGN.md)、`DECISION_LOG` P53-1…19、[P5_2_ACCEPTANCE.md](P5_2_ACCEPTANCE.md)（模板）、T4 独立验证（L2）、T5/T6 评审与 T13/T15/T17 复审、T14/T16/T19 修复、T18 文档登记、T20 复审、T21 E2E 隔离修复与 T22 复审、T7 L3 R1/R2/R3。
> 边界：区分**代码完成 / 构建通过 / L3 单测 / L3 E2E / 预览库只读核对 / 生产与实体设备验收**。
> **当前状态：实现与评审完成；L3 R3（`d6a8ee57`）完整单测通过（1004/1004），完整 E2E 目录套件 20/20 通过，完整 E2E 主套件 461/463（2 failed，均为既有 FL-09 拖拽长任务 51/55 ms 超 50 ms 阈值，flaky=0）→ 按 L3 硬门禁**未通过**、不可合并。R2 的共享状态/测试隔离失败已由 T21 `d6a8ee57` 修复、T22 复审 pass，并在 R3 全量顺序中未复现（`p5-1-trips-plan`、`p5-3` spec 均通过，无 `BUCKET_REQUIRED`/`CATALOG_PUBLISH_BLOCKED`）；FL-09 为既有 OPEN 环境项（用户 2026-11-30 已接受 L-6 例外，但例外≠关闭，也不等于本批自动可合并），隔离 `--repeat-each=5` 10/10 通过、未复现。055/056 未应用预览；生产/实体设备未验收；未合并/未 push。**

## 1. 交付事实

| 项 | 结果 |
|---|---|
| 分支 / worktree | `codex/p5-3-owner-capability-catalog` / `.local/p5-3-work` |
| 起点 | `master@1f81cd9d`（P5-2 已合并、054 已应用预览） |
| 产品/测试 SHA | 产品/迁移/契约/Web **`55474a6a`**（T16）；测试 **`d6a8ee57`**（T19 `b86d65c7` 旧迁移链/旧库测试修复 + T21 `d6a8ee57` E2E 共享状态/发布门禁隔离修复；T20/T22 复审 pass） |
| L3 SHA | **R1 `55474a6a`（未通过：单测 978/1004，26 failed）；R2 `b86d65c7`（未通过：单测 1004/1004，主套件 417/463 中 46 failed；目录 9/20 中断）；R3 `d6a8ee57`（未通过硬门禁：单测 1004/1004、主套件 461/463 中 2 failed 均为 FL-09、目录 20/20）** |
| 收口 docs | `0368ffd8`（R1）+ `3ff35c60`（R2）+ 本次 T7 R3 收口 docs（仅 docs；不改变产品/测试字节） |
| 迁移 | **055** `owner_capability_versions`/`owner_capability_heads` + 入库/出库 `capability_version_id`；**056** 目录 owner 化（owner 列/版本号/heads/条目商品映射/旧 `catalog_head`→只读 `catalog_legacy_head`）；不改库存键/桶键/`stock_journal`/报表默认口径 |
| 预览 055/056 | **未应用**：`maozhi_preview_ee33f6c8441a55c0` 54 条迁移（末条 `054_p52_owner_statements`）；无 `catalog_owner_heads`/`catalog_legacy_head`/`owner_capability_*`；服务仍 P5-2 树（`X-Preview-Head=94815dcc`）；指纹 126 行/4637 包/1393.1562 吨、journal 846、bucket 0 未变 |
| 合并 / 推送 | **未合并、未 push**（origin/master `92f2521`，分支基于 `1f81cd9d`；R3 收口 docs 前分支领先 16 个提交） |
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
| `3ff35c60` | T7 R2 收口 docs：L3 R2 单测通过、主套件 46 failed / 目录中断与共享状态根因（仅 docs） |
| `d6a8ee57` | T21 E2E 测试修复：`owner-filter` 恢复共享货主偏好、p5-3 发布前清理无交接引用的门禁活动；T22 pass（仅 2 个 `tests/e2e/` 路径） |

### 1.2 交付内容

- **能力档案（055）**：每货主连续版本 + head/revision，保存即生效、旧版本不可变、无回滚、`CAPABILITY_UNCHANGED`/`CAPABILITY_BASE_CHANGED`/`CAPABILITY_CONFIG_INVALID`、幂等键、`owner.capability.save` 审计；新单绑定建单版本，旧单不回改；商品字段可见/必填/可搜索/导出（只收紧）、搜索展示、计量默认+允许+商品覆盖、现场默认、目录列映射/单位/解析；商品建/改/导入必填、结构化筛选 422、商品 CSV 导出。
- **独立条码目录（056）**：owner-scoped overview/search/lookup/trace/spec-summary/export/history/upload/publish/source；同货主完整码唯一、不同货主同码并存；完整码精确（`001A`/`001a`/`001` 区分）；他货主码 422 `BARCODE_OTHER_OWNER`；列映射 + kg/g/t + 商品编码列；跨货主整版 422；未映射行允许；发布只切 owner head、不动 legacy；旧全局目录只读回放 + 显式复制。
- **双计量**：新行 default/allowed/商品覆盖（旧单不回溯）；包吨→聚合层、件重→桶层不互折；`/web/lists/stock` 支持 `layer=all|aggregate|bucket` 与合计。
- **权限（MU-13/P53-18）**：operator 上传候选 200；发布/复制/放弃/重建/能力保存 403 零写入；读取登录态；小程序渠道 403。
- **Web**：不新增侧栏/路由；货主页“作业设置”抽屉、`/catalog` 页内货主选择器与历史全局目录面板、入/出库按货主选品与计量能力、出库两层可用量、详情作业设置提示；operator 能力只读。

## 2. 验收结果（P53-A1…A11 + B1…B7 + M1/M2）

> 细项证据来源：**T4 L2 独立验证 @ `0ee46b9b`**（`.local/p5-3-test-ledger.md` §3–§5：独立脚本 PASS 7+8+5+2、定向 API 4/4、回归 32/32、显式 E2E）；T14/T16/T19/T21 修复面经 T15/T13/T17/T20/T22 评审 pass；**最终 SHA `d6a8ee57` 的 P5-3 功能测试在 L3 R3 完整单测中全部通过**（p5-3-capability / catalog-owner / dual-measure / edit-measure / audit-registry / 056 通知扫描 / 目录 OpenAPI / 055-056 迁移），`p5-3-owner-capability-catalog` E2E 在 R3 全量主套件顺序中通过（无 `CATALOG_PUBLISH_BLOCKED`）。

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

**执行结果（T21 `d6a8ee57`，T22 pass，R3 验证）**：T21 仅改 2 个 `tests/e2e/` 路径——`owner-filter.spec.ts` 在 `beforeAll` 读取并保存 `default_customer_code/preferred_measure_mode/preferred_pick_mode` 原值（含 NULL），`afterAll` 在 `finally` 恢复；`p5-3-owner-capability-catalog.spec.ts` 发布前删除无 `pda_handoff_clients` 引用的 `catalog_client_activity` 残留（不放宽 `CATALOG_PUBLISH_BLOCKED`、不触碰扫描事实/交接记录）。T22 复审 pass（+60/-0，无产品/API/契约/迁移/Web 改动）。R3 全量顺序中 `p5-1-trips-plan`、`p5-3` spec 均通过，无 `BUCKET_REQUIRED`/`CATALOG_PUBLISH_BLOCKED` 失败——R2 的 46 条级联未复现。

### 3.3 L3 R3 @ `d6a8ee57`（第 3 次常规 L3，未通过硬门禁）

| 项 | 结果 |
|---|---|
| 完整单测 `npm run test` | **通过：tests 1004 / pass 1004 / fail 0 / skipped 0，duration 3,377,829.65 ms（约 56.3 分钟），exit 0** |
| 完整 E2E 主套件（4313/5176，`retries=0`，workers=1） | **461 passed + 2 failed / 463，flaky 0，skipped 0，duration 3,438,282 ms（约 57.3 分钟），exit 1** |
| 完整 E2E 目录套件（4312/5175，`retries=0`，workers=1） | **20/20 passed，flaky 0，skipped 0，duration 357,978 ms（约 6.0 分钟），exit 0** |
| 套件汇总 | `summary.json`：`ok=false`、`exitCode=1`（主套件 2 failed；目录通过） |
| 失败项 | `list-ux-a-resize.spec.ts:50` inbound 长任务 **51 ms**、outbound **55 ms**，均超过 `>50ms` 断言——既有 **FL-09**（环境/性能阈值；本批未改该 spec 与拖拽路径） |
| 隔离复现 | `list-ux-a-resize.spec.ts --repeat-each=5 --retries=0`：**10/10 passed（2.2 分钟，exit 0）**；本轮未复现，FL-09 保持 OPEN |
| 纪律 | 同一 SHA、同一命令与参数只跑一次；未使用 retries 刷绿、未同 SHA 重跑；主/目录分别记录、分别判定 |
| 证据 | `.local/evidence/p5-3-t7-l3-r3/`：`unit-test.log`；`e2e/{report.json,main.log,catalog.log,catalog.json,summary.json,e2e-api.log,artifacts-main/}`（2 条失败 trace/截图，隔离前已冻结）；`e2e-console.log`；`fl-09-isolate-repeat5.log`；台账 §14（`E2E_FLAKE_LEDGER` R32） |

### 3.4 L0 / 构建（非 T7 重跑，沿用成员记录）

| 项 | 结果 |
|---|---|
| `npm run check:preflight` | T14/T16/T19 分别记录 exit 0（T7 未重跑） |
| `npm run build` | T14/T16/T19 分别记录 exit 0（typecheck + Web 构建；T7 未重跑） |
| `npm run openapi` | T14 已重生成；T15 用生成器逐字节比对一致 |

### 3.5 预览核对（只读，2026-12-07 T7 R3 复核）

- 5174 Web / 4311 API 仍为 **P5-2 树**（`X-Preview-Head=94815dcc`、`X-Preview-Branch=codex/p5-2-owner-statements`、`X-Preview-Dirty=false`），`/api/v1/health` 200、`/inbound` 200（2026-12-07 复核）。
- 预览库 `maozhi_preview_ee33f6c8441a55c0`：`schema_migrations` **54 条**（05x 为 050–054，末条 `054_p52_owner_statements`）；表集合仅 `catalog_head`，无 `catalog_owner_heads`/`catalog_legacy_head`/`owner_capability_*`；`catalog_versions` 1 行（legacy）。
- 库存指纹 126 行/4637 包/1393.1562 吨、`stock_journal` 846、`stock_buckets` 0（未写业务数据；与 R1/R2 一致）。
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
| R8 | E2E 共享库状态污染：`owner-filter` 永久改货主计量偏好（P1-3 遗留假设）× P5-3 起偏好成为新单默认 → 46 条级联失败；p5-3 spec 发布门禁受前序旧协议请求影响 | **已修复**：T21 `d6a8ee57` 恢复货主偏好、发布前清理无交接引用门禁活动；T22 pass；R3 全量顺序未复现（p5-1/p5-3 均通过） |
| R9 | FL-09：`list-ux-a-resize.spec.ts:50` 拖拽长任务 51/55 ms 超 50 ms 阈值 | 既有 OPEN 环境/性能项；本批未改该 spec/拖拽路径；隔离 repeat5 10/10 通过、未复现；不关闭 |
| FL | 本批 L3 R3 为**单测通过、目录 20/20 通过、主套件仅 FL-09 2 条失败（flaky=0）**；R2 共享状态失败已修复且未复现；未新增 E2E flaky；FL-09/11/13/14 保持 OPEN | 按 `E2E_FLAKE_LEDGER` R30/R31/R32 记录 |

## 5. 三个结论（分离）

1. **L3 是否通过**：**未通过（硬门禁）**。R1 `55474a6a`：单测 978/1004（26 failed）、E2E 未运行；R2 `b86d65c7`：单测 1004/1004 通过，但主套件 417/463（46 failed）、目录 9/20 中断；**R3 `d6a8ee57`（第 3 次常规 L3）：单测 1004/1004 通过、目录 20/20 通过、主套件 461/463（2 failed，均为既有 FL-09 长任务 51/55 ms，flaky=0，exit 1）**。主套件非全绿 → 未判定 L3 通过；同一 SHA 未重跑、未用 retries 刷绿。
2. **失败/flaky 是否可归因、是否关闭**：R2 的共享状态/测试隔离失败**已归因并已修复**（T21 `d6a8ee57`，T22 pass），R3 全量顺序未复现（`p5-1-trips-plan`、`p5-3` spec 均通过）。R3 唯一失败为**既有 FL-09**（环境/性能阈值），**未关闭**：隔离 `list-ux-a-resize.spec.ts --repeat-each=5` **10/10 通过、未复现**，但按关闭标准一次隔离通过不构成关闭；FL-09/11/13/14 均保持 OPEN，本轮 flaky=0、未新增 FL。
3. **是否可合并**：**当前不可合并**。前置：① 既有 FL-09 是否按用户例外处理（2026-11-30 的 L-6 例外针对当时加载态批，未自动延伸至本批，需用户明确认定）；② 如按例外继续，仍需用户明确批准 055/056 预览应用；③ 合并/push 需用户明确批准（`--no-ff`）。L3 未通过 ≠ FL-09 关闭 ≠ 可合并；本批未合并、未 push。

## 6. 边界与后续

- **明确不做**（本批）：多租户/组织权限/复杂 RBAC/审批、货主编码展示、通用截码/条码含义解析、通用拖拽表单生成器、PDA/小程序/B9、库存键/桶键/`stock_journal`/报表默认口径/`StockBalance` 改动、xlsx/csv 目录格式与自动建商品/批次、历史单据迁移、能力版本回滚。
- **生产/实体设备未验收**：本文件只覆盖本地合成库、L2 独立验证与 L3 自动化证据；不得写成已上线。
- **证据边界（如实记录）**：R2 主套件失败用例的 `trace.zip`/截图/`error-context` 目录在随后单 spec 隔离运行时被 Playwright `outputDir` 清理覆盖，E2E API 日志亦被截断；已冻结 JSON 报告、`main.log`、runner `e2e.log`、`catalog.log` 与隔离日志，见 `.local/evidence/p5-3-t7-l3-r2/`。**R3 已在隔离前先冻结** `report.json`、`main.log`、`catalog.log/json`、`summary.json`、`e2e-api.log` 与 `artifacts-main/`（2 条 FL-09 trace/error-context/截图），见 `.local/evidence/p5-3-t7-l3-r3/`。
- **下一步（按顺序）**：① 队长/用户决定既有 FL-09 是否按例外处理（如按例外，需明确记录“L3 主套件 461/463、仅 FL-09、不阻断本批”）；② 用户明确批准 055/056 预览应用（本批未应用）；③ 用户明确批准合并/push（`--no-ff`）；④ L3 未通过期间不得合并，FL-09 保持 OPEN。

## 7. FL-09 例外与合并收口（2026-12-07）

- L3 R3 @ `d6a8ee57`：完整单测 **1004/1004 pass**；E2E 主套件 **461/463**（仅既有 FL-09 `list-ux-a-resize.spec.ts:50` 两条长任务 51/55 ms，flaky=0），目录 **20/20**，汇总 exit 1；L3 仍按门禁判未通过。
- FL-09 为既有 OPEN 环境/性能阈值项，本批未改该 spec/拖拽路径；隔离 `--repeat-each=5` **10/10**，未复现，不关闭。
- 用户 2026-12-07 **明确批准 FL-09 例外并允许合并**；R2 共享状态失败已由 T21 `d6a8ee57` 修复、T22 pass。
- 已合并 master **`912ccc5d`**（`--no-ff`，parents `92f25212` + `dd1ad146`）并 push；**FL-09 保持 OPEN，例外 ≠ 关闭**。
- 055/056 **未应用预览**；生产/实体设备未验收；下一批 P6。
## 8. 用户验收容差：FL-09 计为通过（2026-12-07）

- 用户明确：FL-09 两条 `list-ux-a-resize.spec.ts:50` 的 51/55 ms 相对 50 ms 阈值仅超 **1–5 ms**，实际无影响，**P5-3 验收计为通过**。
- 原始 L3 记录保留：主套件 **461/463**；不改写为 463/463，不修改测试、不重跑全量。
- FL-09 作为通用性能观察项继续保留 **OPEN**（后续由用户决定是否关闭）；本容差只适用于 P5-3，不自动延伸到其他批次。
- P5-3 合并 `912ccc5d`、closeout `0eb9cae9` 不变；055/056 未应用预览。
## 9. 055/056 预览应用（2026-12-07）

- 用户确认“可以用用吧”；055/056 已应用到预览库 `maozhi_preview_ee33f6c8441a55c0`，`schema_migrations` **56 条**、末条 `056_p53_catalog_owner_scope`，5 张 P5-3 表存在（`owner_capability_heads/versions`、`catalog_owner_heads`、`catalog_legacy_head`）。
- 预览 5174/4311 以 P5-3 产品树 `dd1ad146` 重建：health 200、`/statements` 200、`/api/v1/statements` 200、dashboard 200；owner S0001/S0002 capability effective 200；`/catalog?ownerCode=S0002` 200；legacy overview 200。
- 预览库当前 owner capability 版本 0、owner catalog heads 0，页面显示默认/空，符合未配置状态；未写业务数据、未造配置。
- 库存指纹 **126 行/4637 包/1393.1562 吨、journal 846、bucket 0** 应用前后一致。
- 055/056 只应用本地预览；生产/实体设备未验收。