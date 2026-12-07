# P5-3 验收：货主能力档案与独立条码目录

> 批次：P5-3（[P5 交接登记](P5_HANDOVER_REGISTER.md) §2 顺序 6）；分支 `codex/p5-3-owner-capability-catalog`（起点 `master@1f81cd9d`），worktree `.local/p5-3-work`。
> 依据：[P5_3_SPEC.md](P5_3_SPEC.md)、[P5_3_DESIGN.md](P5_3_DESIGN.md)、`DECISION_LOG` P53-1…19、[P5_2_ACCEPTANCE.md](P5_2_ACCEPTANCE.md)（模板）、T4 独立验证（L2）、T5/T6 评审与 T13/T15/T17 复审、T14/T16 修复、T18 文档登记、T7 收口。
> 边界：区分**代码完成 / 构建通过 / L3 单测 / L3 E2E / 预览库只读核对 / 生产与实体设备验收**。
> **当前状态：实现与评审完成；L3 R1（`55474a6a`）完整单测未通过（26/1004，全部为旧迁移测试未同步 055/056 的测试维护缺口），本批 L3 未通过、不可合并；055/056 未应用预览；生产/实体设备未验收；未合并/未 push。**

## 1. 交付事实

| 项 | 结果 |
|---|---|
| 分支 / worktree | `codex/p5-3-owner-capability-catalog` / `.local/p5-3-work`（主工作区 `.local/p5-3-work` 之外未切换；主工作区停在它批） |
| 起点 | `master@1f81cd9d`（P5-2 已合并、054 已应用预览） |
| 产品/测试 SHA | **`55474a6a`**（T16 Web 修复；父 `77dc2ad5`）＋ 运行期他人 docs-only `79140999`（父 `55474a6a`，仅 DECISION_LOG/P5_3_SPEC/P5_3_DESIGN +10 行） |
| 收口 docs SHA | 本次 T7 收口提交（仅 docs；不改变产品/测试字节） |
| 迁移 | **055**（`owner_capability_versions`/`owner_capability_heads` + 入库/出库 `capability_version_id`）与 **056**（`catalog_versions.owner_code/owner_version_no/is_legacy/capability_version_id`、`catalog_owner_heads`、`catalog_entries.product_id/source_product_code`、旧 `catalog_head` 冻结为只读 `catalog_legacy_head`）；不改库存键/桶键/`stock_journal`/报表默认口径/`StockBalance` |
| 预览 055/056 | **未应用**：预览库 `maozhi_preview_ee33f6c8441a55c0` `schema_migrations` **54 条**（最后 `054_p52_owner_statements`），无 055/056；`catalog_head` 仍在、无 `catalog_owner_heads`/`catalog_legacy_head`/能力表；服务仍为 P5-2 树（`X-Preview-Head=94815dcc`，`dirty=false`）；库存指纹 `stock_aggregate` 126 行/4637 包/1393.1562 吨、`stock_journal` 846、`stock_buckets` 0 未变 |
| 合并 / 推送 | **未合并、未 push**（origin/master 仍 `1f81cd9d`；分支领先 12 个提交） |
| 页面计数 | `routes.ts` **32 path / 12 hideInMenu / 18 侧栏 / 5 报表**；未改 `routes.ts` |

### 1.1 提交链（`1f81cd9d..HEAD`）

| 提交 | 内容 |
|---|---|
| `905273e1` `6fe38532` `c62f067d` | t1 规格/设计/requirements 门禁 + T8/T9 MU-13 上传权限文档对齐（仅 docs） |
| `ca8e55fb` / `41bcc127` | T2 055 能力档案 + 056 目录 owner 化：迁移/API/契约/审计/OpenAPI；`layer=all|aggregate|bucket` 库存层查询 |
| `e4e36801` / `d2f47f1f` | T10 E2E owner 目录种子；T11 工作台 dashboard 读 legacy head 修复 |
| `0ee46b9b` | T3 Web：货主作业设置抽屉、`/catalog` 分货主、按货主选品、两层可用量 |
| `0e47fcff` | T12 Web 修复 T6 findings（已建计划行不被当前能力改写、现场默认入口、权限/文案） |
| `77dc2ad5` | T14 后端修复 T5 findings F1–F10（通知扫描、旧库 409、审计登记、rebuild 硬门禁、effective 默认、配置 422、计划行计量校验、lookup/trace、OpenAPI） |
| `55474a6a` | T16 Web 修复：未列出自定义字段 draft 默认 true（与后端 effective 对齐） |
| `79140999` | T18 文档：通知目录新鲜度口径（P53-19；DESIGN §5.9） |

### 1.2 交付内容

- **能力档案（055）**：每货主连续版本 + head/revision，保存即生效、旧版本不可变、无回滚、`CAPABILITY_UNCHANGED`/`CAPABILITY_BASE_CHANGED`/`CAPABILITY_CONFIG_INVALID`、幂等键、`owner.capability.save` 审计；新单绑定建单版本，旧单不回改；商品字段可见/必填/可搜索/导出（只收紧）、搜索展示顺序、计量默认+允许+商品覆盖、现场默认、目录列映射/单位/解析；商品建/改/导入必填、结构化筛选 422、商品 CSV 导出。
- **独立条码目录（056）**：owner-scoped overview/search/lookup/trace/spec-summary/export/history/upload/publish/source；同货主完整码唯一、不同货主同码并存；完整码精确（`001A`/`001a`/`001` 区分）；他货主码 422 `BARCODE_OTHER_OWNER`；列映射 + kg/g/t + 商品编码列；跨货主整版 422；未映射行允许；发布只切 owner head、不动 legacy；旧全局目录只读回放 + 显式复制（不重解析、等哈希）。
- **双计量**：新行 default/allowed/商品覆盖（旧单不回溯）；包吨→聚合层、件重→桶层不互折；`/web/lists/stock` 支持 `layer=all|aggregate|bucket` 与合计。
- **权限（MU-13/P53-18）**：operator 可上传目录候选 200；发布/复制/放弃/重建/能力保存 403 零写入；读取登录态；小程序渠道 403。
- **Web**：不新增侧栏/路由；货主页“作业设置”抽屉、`/catalog` 页内货主选择器与历史全局目录面板、入/出库按货主选品与计量能力、出库两层可用量、详情作业设置提示；operator 能力只读。

## 2. 验收结果（P53-A1…A11 + B1…B7 + M1/M2）

> 细项独立证据来源：**T4 L2 独立验证 @ `0ee46b9b`**（`.local/p5-3-test-ledger.md` §3–§5，独立脚本 PASS 7+8+5+2 + 定向 API 4/4、回归 32/32、显式 E2E）；T14/T16 修复面经 T15/T13/T17 评审 pass；**最终 SHA `55474a6a` 的 P5-3 套件在 T7 L3 R1 完整单测中全部通过**（p5-3-capability / catalog-owner / dual-measure / edit-measure / audit-registry / 056 通知扫描 / 目录 OpenAPI / 055-056 迁移）。T7 未重跑 T4 独立脚本（合同 Out of scope：全量之外的额外重负载）。

### 2.1 A 组（业务）

| # | 验收点 | 结果 | 证据摘要 |
|---|---|---|---|
| A1 | 同货主同商品包吨来货 | **通过** | 20 包/6.1000t → `stock_aggregate` 20/6.1000，`stock_buckets` 0，聚合流水 +20/+6.1000 |
| A2 | 同货主同商品件重来货 | **通过** | 305.5×2 + 306.0×1 → 桶 2 行（305500×2、306000×1），聚合仍 20/6.1000，桶流水 +3/+0.9170 |
| A3 | 两层合计与分层 | **通过** | `layer=all` 23 包/7.0170t；`aggregate` 仅 20 包；`bucket` 仅 3 件（聚合 0） |
| A4 / B4 | 默认包吨 + 允许件重 | **通过** | 显式件重 200 并按件重落层；默认切件重省略模式→件重；商品覆盖仅件重时显式包吨 422 `MEASURE_MODE_NOT_ALLOWED` |
| A5 | 出库件重只扣桶 | **通过** | bucket-options 返回 305500×2/306000×1；发 2 件 0.6110t 仅扣桶（聚合不变），出库流水 bucket -2/-0.611 |
| A6 | 更正包吨行 | **通过** | 20→18 包、6.1→5.49t 只写聚合层与聚合流水；桶 3 件不变 |
| A7 | 更正件重行 | **通过** | 3→2 件只写桶层与桶流水（-1/-0.306）；聚合保持；两层不互折 |
| A8 | 第三家合成货主仅配置接入 | **通过** | API 建 `S0002` + 能力 v1（必填外部编码、隐藏备注、默认件重、现场扫码、目录商品编码列）+ 商品 + 目录上传/发布 + 入库/出库确认全走通；DEMO-SUPPLIER 规则不受影响 |
| A9 | 两家货主同码并存 | **通过** | 同码 `SHARED-001` 各自独立 head；B 发布 v2 后 A 的 head/条目/查码不变；各自扫码命中本货主；14 张表指纹零变化 |
| A10 | 同前三位不截码 | **通过** | `001A`/`001B` 命中不同商品；`001`/`001a`/`01A`/`7` 不命中；`0007` 命中（前导零保留） |
| A11 | 旧版回放与复制 | **通过** | 旧全局目录 overview/entries/source 只读回放、字节哈希一致；复制为货主候选条目逐一相同、原版本不变；发布后旧扫描事实 UUID/正文/版本/重量不变 |

### 2.2 B 组（能力档案/目录配置/权限/审计/幂等）

| # | 验收点 | 结果 | 证据摘要 |
|---|---|---|---|
| B1 | 版本化与绑定 | **通过** | v1→入库单绑定 v1；v2→新单 v2、旧单仍 v1；v3→新出库计划 v3；相同配置 422 `CAPABILITY_UNCHANGED`、过期 baseRevision 409、幂等重放同版本 |
| B2 | 字段强制 | **通过** | 第三家外部编码缺值 422 `OWNER_FIELD_REQUIRED`、补齐 200；隐藏可选备注生效；停用自定义字段进配置 422；隐藏/取消必填 `name/model` 422 `CAPABILITY_CONFIG_INVALID`（T14 F6，T4-D1 已闭环） |
| B3 | 搜索/导出 | **通过** | `search.resultFields` 顺序生效；商品 CSV 仅可见+可导出字段、外部编码排序生效、隐藏备注不导出、公式注入防护；关闭可搜索字段后筛选 422 `OWNER_FIELD_NOT_SEARCHABLE` |
| B4 | 计量策略 | **通过** | 默认包吨允许两项时件重可入；商品覆盖生效；允许仅包吨时显式件重 422；默认不阻断显式行 |
| B5 | 现场默认 | **通过** | `siteWork.defaultPickMode` scan/manual 均生效、可切换、无服务端阻断、库存零变化（E2E 覆盖初始入口/焦点） |
| B6 | 目录配置 | **通过** | `t`/`g` 单位换算精确 100g；商品编码列映射；未映射行允许；跨货主商品整版 422 `CATALOG_OWNER_MISMATCH`；关闭目录后上传/发布 422 `OWNER_CATALOG_DISABLED`；`prefix3` 配置 422；`full_exact` 精确 |
| B7 | 权限/审计/幂等/旧库 | **通过** | operator 读 200、候选上传 200 且 head 不变；发布/复制/放弃/重建/能力保存 403 `ROLE_NOT_ALLOWED` 零写入；admin 发布成功；同幂等键重放同结果；审计 `owner.capability.save`/`catalog.upload`/`catalog.publish`/`catalog.copy_legacy` 中文可筛选、含 owner/版本字段、不落明文；054 旧库新接口 409 `SCHEMA_NOT_MIGRATED`；小程序渠道 403 |

### 2.3 M 组（迁移）

| # | 验收点 | 结果 | 证据摘要 |
|---|---|---|---|
| M1 | 055 up/down/再 up | **通过** | 历史单 `capability_version_id` 全 NULL、14 表指纹逐字节不变；有版本后 down 拒绝、清理后 down 成功、再 up 指纹不变 |
| M2 | 056 up/down/再 up | **通过** | 旧版本全部 legacy/owner NULL、`catalog_head`→`catalog_legacy_head` 只读触发器；条目/哈希/原文件/扫描事实逐行不变；复制旧版为 owner 候选等同哈希；down 守卫（owner 版本/head/商品映射）逐项拒绝、清理后成功恢复后再 up |

## 3. L3 证据（合并硬门禁）

> 纪律：同一 SHA、同一条件（`retries=0`、默认 worker 与临时库口径）只跑一次；主套件与目录套件分别执行、分别记录、分别判定；**任一套件失败即 L3 未通过**。

### 3.1 L3 R1 @ `55474a6a`（产品/测试字节）

| 项 | 结果 |
|---|---|
| 完整单测 `npm run test` | **未通过：tests 1004 / pass 978 / fail 26 / skipped 0，duration 3,509,137.67 ms（约 58.5 分钟），exit 1** |
| 失败分布 | 26 条**全部为旧迁移链/旧库契约测试**（apps/api/tests 21 个文件）；P5-3 功能套件（p5-3-capability / catalog-owner / dual-measure / edit-measure / audit-registry / 056 通知扫描 / 目录 OpenAPI / 055-056 迁移）**本轮全部通过** |
| 根因（归类：**测试**） | ① 旧测试用连续 `migrateDown` 按条数倒退，055/056 加在链头后整体错位 2 步（`Missing expected rejection` / 表未删除）；② `fixture()` 默认 `seedOwnerCatalog`，`rewindTo()` 退 056 时被 down 守卫拒绝「已存在货主条码目录版本」；③ `catalog-abandon-migration` 在 pre-056 库仍按“旧库可上传”断言，T14 F2 后应为 409 `SCHEMA_NOT_MIGRATED` |
| 产品判定 | 非产品缺陷：056 down 守卫与旧库 409 均为 P53-13/§8 设计；本批 `p5-3-migration` 通过 |
| 完整 E2E | **未运行**（主套件、目录套件均未启动）：单测硬门禁确定性失败（测试维护缺口），按纪律不在同 SHA 追加/重跑全量；E2E 归修复后新 SHA 的 L3 R2 |
| 证据 | `.local/evidence/p5-3-t7-l3-r1/`（`unit-test.log` 完整 stdout、`unit-failures.tsv`、`unit-test-summary.txt`）；`docs/E2E_FLAKE_LEDGER.md` R30 行 |

**修复要求（交 T2/后端测试面；`tests/` 属 T7 Out of scope）**：① down 链按 055/056 补齐 2 步或改用 `rewindTo()`；② `rewindTo()` 前清理 owner 目录/能力绑定数据，或把 `fixture()` owner 目录种子改为显式 opt-in；③ `catalog-abandon-migration` 旧库上传断言改为 409 `SCHEMA_NOT_MIGRATED`。修复须落**新提交（新 SHA）**，再做本批第 2 次常规 L3（完整 test + 完整 E2E 主/目录分别、`retries=0`）。

### 3.2 L0 / 构建（非 T7 重跑，沿用各成员记录）

| 项 | 结果 |
|---|---|
| `npm run check:preflight` | T14/T16 分别记录 exit 0（文案/token/裸 DOM title 无新增；T7 未重跑） |
| `npm run build` | T14/T16 分别记录 exit 0（typecheck + Web 构建；T7 未重跑） |
| `npm run openapi` | T14 已重生成；T15 用生成器逐字节比对一致 |

### 3.3 预览核对（只读，2026-12-07 T7）

- 5174 Web / 4311 API 仍在 **P5-2 树**（`X-Preview-Head=94815dcc`、`X-Preview-Branch=codex/p5-2-owner-statements`、`X-Preview-Dirty=false`），`/api/v1/health` 200、`/inbound` 200。
- 预览库 `maozhi_preview_ee33f6c8441a55c0`：`schema_migrations` **54 条**，05x 为 050/051/052/053/054，末条 `054_p52_owner_statements`；表集合仅 `catalog_head`（无 `catalog_owner_heads`/`catalog_legacy_head`/`owner_capability_*`）。
- 库存指纹 126 行/4637 包/1393.1562 吨、`stock_journal` 846、`stock_buckets` 0（与 P5-2 应用后一致，未写业务数据）。
- 结论：**055/056 未应用预览**（需用户批准）；本次只读核对，未建表/未迁移/未写样本库。

## 4. 已知差异与低风险残留（不阻断本批行为，但需后续收口）

| ID | 内容 | 处理 |
|---|---|---|
| R1 | 读接口省略 `ownerCode` 时只读回退 legacy（兼容旧读/旧设备）；Web 与 E2E 全部显式带 | 兼容口径，已登记；写上传强制 ownerCode |
| R2 | 入库/出库详情/列表未返回 `capabilityVersionNo` 展示字段（绑定已落库、Web 已条件化） | 契约补字段留后续；T4 B1 已按库内绑定验收 |
| R3 | 目录 CSV 导出“版本”列用服务端全局 `version_id`，与界面“货主内 vN”可能不同号 | 文案一致性残差；不影响目录隔离 |
| R4 | 旧全局目录复制为货主候选不重映射商品（条目 `product_id/source_product_code` 为空） | 符合 SPEC §6.6“逐条复制、不重新解析”；后续导入/映射补齐 |
| R5 | T11 后 dashboard 目录块只读 legacy 当前版，不展示 owner 目录 | 设计口径（T11 修复目标） |
| R6 | 审计新增 owner/版本/哈希字段在 `changes.ts` 无业务标签，结构化变更表不展示（原始数据可查） | 低风险；如需展示须补标签且不显示货主编码 |
| FL | 本批 L3 R1 为**单测**失败（非 E2E flake），无新增 FL；既有 FL-09/11/13/14 保持 OPEN | 单测失败按测试修复处理（见 §3.1） |

## 5. 三个结论（分离）

1. **L3 是否通过**：**未通过（R1 @ `55474a6a`）**。完整单测 **978/1004，26 failed，exit 1**；完整 E2E **未运行**（单测门禁确定性失败，按纪律不在同 SHA 追加/重跑）；主/目录均未判定为通过。L3 尚未达成。
2. **失败/flaky 是否可归因、是否关闭**：**已归因（测试）**——旧迁移测试未同步 055/056 与 `fixture()` owner 目录种子；产品守卫与旧库 409 符合设计。**未关闭**：需测试修复落新 SHA，再做 L3 R2；本批无 E2E flake 新增，既有 FL 状态不变。
3. **是否可合并**：**不可合并**。前置：L3 R2 通过（完整 test + 完整 E2E 主/目录分别）、用户明确批准合并、055/056 预览应用另行批准。L3 未通过 ≠ 可合并；本批未合并、未 push。

## 6. 边界与后续

- **明确不做**（本批）：多租户/组织权限/复杂 RBAC/审批、货主编码展示、通用截码/条码含义解析、通用拖拽表单生成器、PDA/小程序/B9、库存键/桶键/`stock_journal`/报表默认口径/`StockBalance` 改动、xlsx/csv 目录格式与自动建商品/批次、历史单据迁移、能力版本回滚。
- **生产/实体设备未验收**：本文件只覆盖本地合成库、L2 独立验证与 L3 自动化证据；不得写成已上线。
- **下一步（按顺序）**：① T2/后端（测试面）按 §3.1 修复旧迁移测试并提交新 SHA；② 新 SHA 上做本批第 2 次常规 L3（完整 `npm run test` + 完整 `npm run test:e2e` 主/目录分别、`retries=0`）；③ L3 通过并获用户批准后 055/056 应用预览；④ 合并/push 需用户明确批准（`--no-ff`）。
