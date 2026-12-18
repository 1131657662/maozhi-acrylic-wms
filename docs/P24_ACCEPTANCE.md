# P24 多货主条码目录与全页管理（验收与追踪）

> **状态（2026-12-18 W0 requirements，T1，docs-only）**：本文件登记验收方案、A01–A33 追踪表框架与证据口径；**未实现、未验证、未 L3、未验收；不预写通过。** 所有“状态”列初始为“待实现/待验证”，由实现/验证/评审/收口按证据回填（append-only）。依据 `P24_SPEC.md`、`DECISION_LOG` P24-1…P24-19、`TEAM_TEST_GOVERNANCE` §30、`.local/requirements/p24-barcode-catalog.md`。
> 基线 `master`/HEAD `06d64be3`；分支 `codex/p24-barcode-catalog`；唯一迁移 062；计数保持 40/15/23/7；角色 admin/operator。
>
> **2026-12-19 收口状态（t10，docs-only；不改 L0–L3 定义）**：P24 实现、F-01…F-11 整改、独立复评（t32 **pass**，`.local/evidence/p24/review-r2.md`）、设计理念审计（t9 **pass**，principle gap 0，`.local/p24-visual-audit.md`）完成；t30 最终 L2 全通过（API 151/151、Web 45/45、迁移 5/5、impact 18/18、目录 38/38、主 17/18→p5-3 7/7、stock-as-of 1/1）；最终候选（含本收口 docs）与一次完整 **L3 待 t11**，**本文件不写 L3 通过/全绿/可合并**；实体设备/现场未验；未 merge/push/重建预览/应用迁移；不继承 P23 FL 例外。详见 §8.6。

---

## 1. 验收判定与证据边界

1. **三类结论分离**：① 代码/验证是否完成（实现/评审/L2）；② L3 是否通过、FL 是否可归因/关闭（`.local/p24-test-ledger.md` 与 `E2E_FLAKE_LEDGER`）；③ 是否可合并（用户明确批准 + 验收 + 证据）。三者不得互相替代。
2. **证据落点**：`.local/evidence/p24/**`、`.local/p24-test-ledger.md`、`.local/p24-visual-audit.md`、`.local/evidence/p24-visual/**`；仓库内只登记结论与指针；截图/量测/失败附件不进 Git。
3. **不继承 P23 FL 例外**；FL-09/FL-20 等保持 OPEN；若最终候选仅剩需豁免项须用户针对 P24 候选明确批准（原始数字、不写全绿、不关 FL）。
4. **真实样本只读**：中新 `sku.txt`/`sku.xlsx` 只读核验，不写样本/开发/预览/生产库；不宣称真实映射率（缺单位/A 含义/商品清单）。
5. **设备边界**：自动化/模拟器验证、实体设备验证、现场业务验收分别记录；实体设备未验证不得写现场通过。
6. **不预写**：实现者在实现说明中标注对应 A 编号；验证/评审以证据回填状态（通过/未通过/阻塞/残余），未运行不写通过。

---

## 2. A01–A35 追踪表（需求 → 规格 → 代码 → 测试 → 证据 → 状态；A34/A35 为 P24-20 商品编码补充）

> 状态取值：未开始 / 实现中 / 已实现待验证 / 验证通过 / 验证未通过 / 阻塞 / 残余（不阻断）/ 不适用（须理由）。**初始全部“未开始/待验证”，不预填通过。** 代码落点与测试名在实施/验证时填写（可多文件/多用例）。

| 编号 | 输入或操作 | 必须观察到的结果 | 规格锚点 | 实现落点 / 测试与证据 | 状态 |
|---|---|---|---|---|---|
| A01 | 中新样本只读解析 | 12,950 唯一码，136 组，来源原值可查（6 种来源品名；重量 60–324、5,187 带 .5）；可用纯解析入口 `apps/api/src/features/catalog/p24/parse.ts` 的 `parseP24CatalogFile`/`previewP24CatalogFile`（`weightUnit=null`；XLSX 4 列无表头或 `format='whitespace_txt_v1'` 整段描述+条码+重量）只读解析、不写库 | `P24_SPEC` §3/§4/§16.4 | `readonly/verify-samples.json`（12,950/136/6；60–324、5,187 带 .5；dbWrites=0/apiCalls=0/只读哈希不变）；review-r2 §5 | 验证通过 |
| A02 | 原始 TXT 完整描述分组 | 不因描述内空格拆错字段；整段描述保留为一个来源描述字段；`parseP24CatalogFile`/`previewP24CatalogFile`（`weightUnit=null`）只读验证 | §4.1/§6 | `p24/parse.ts` TXT/CSV 字段边界 + `readWhitespaceRows` 整段描述；样本 136 组对账（L2）；review.md A02 | 验证通过 |
| A03 | 同货主新码、旧组 | 复用已确认商品，无须逐条处理；新码整组继承商品并写入商品编码/外部编码/名称/规格快照（`product_code_snapshot`；P24-20） | §6/§3.3/§11 | `p24-upload.ts` 旧组复用/同组继承；`catalog-p24-flow.test.ts` 记忆复用 + E2E；review.md A03 | 验证通过 |
| A04 | 同码在两个货主 | 各自独立，A 的发布不影响 B | §1.2/§3.1/§6 | `p24-verify-gaps.test.ts` 跨货主同码独立；`web-lists-p18` S9002 011；owner 校验；review.md A04 | 验证通过 |
| A05 | 随机但稳定商品编码 | 可做已确认来源键，不解析编码含义；来源商品编码值可精确（区分大小写）匹配同货主启用商品的 `master_products.code`（非内部 UUID）或 `external_code`；内部 UUID/货主编码不匹配；不按条码前缀（P24-20） | §3.2/§6 | `p24-verify-gaps` 随机稳定码；`p24/products.ts` 非内部 code；F-01 后内部 UUID 不匹配；review.md A05 | 验证通过 |
| A06 | 同描述键实际指向两商品 | 标冲突，不能批量绑定或静默随机选；提示信息不足 | §3.3/§6/§17.2 | F-08 补测：`catalog-p24-review-fixes.test.ts` 歧义组 `status=ambiguous`/候选 2/映射 null；冲突组 `status=conflict`；L2 通过；review-r2 §2/§5 | 验证通过 |
| A07 | 首次唯一候选批量确认 | 展示每组完整目标及影响条码数（含系统商品编码 `master_products.code`、外部编码、完整品名、规格型号）；只写候选草稿；编码命中与名称/规格命中不同或任一不唯一→歧义不自动选（P24-20）；**F-02：Web 目标展示统一 `[系统商品编码, 外部编码, 完整品名, 规格型号]`（内部 UUID 显示 —/省略），覆盖候选组/批量确认/详情/模板错误冲突/差异/查码/轨迹/目录表** | §6/§7/§8.3/§15.2 | E2E `catalog-p24-flow.spec.ts` 唯一候选批量确认/影响条码；F-02 目标展示 003（E2E `P24 F-02/F-01`）；只写草稿；review-r2 §2 | 验证通过 |
| A08 | 目标空规格 | 仅匹配系统空规格商品，不能匹配任意规格；模板目标“系统商品编码/外部编码/完整品名+规格型号”任一/组合须唯一指向同一同货主启用商品，多法指向不同→`CATALOG_TEMPLATE_CONFLICT`（P24-20） | §7.1 | `resolveTemplateTarget` 空规格精确；`catalog-p24-product-code.test.ts` + E2E；review.md A08 | 验证通过 |
| A09 | 模板过期但条数相同 | 硬上下文（货主/合并后来源快照/来源键定义/模板版本/模板记录）不符 → 拒绝套用；仅候选修订变化（同快照同规则）不使模板失效，重新校验后应用；apply 的 `base_revision` ≠ 当前修订 → 409 要求重新预览 | §7.1/§7.2 | 硬上下文校验 + 仅修订变化重校验 + apply `base_revision` 409（`p24-templates.ts`；`catalog-p24-flow.test.ts`）；review.md A09 | 验证通过 |
| A10 | 模板同组两个不同目标 | 全部冲突行不应用，原映射保留 | §7.2 | `validateRows` 同组多目标全冲突、原映射不变；`parse-template.test.ts`；review.md A10 | 验证通过 |
| A11 | 模板完全相同重复行 | 合并一次，提示重复，不重复计条码 | §7.2 | 相同重复行去重；`parse-template.test.ts`；review.md A11 | 验证通过 |
| A12 | 有效项和错误项混合 | 预览前不写；确认后只应用有效项；错误补丁可下载、可再传；同一来源快照/键定义/模板版本下重新校验（取得新 `base_revision`）后可应用；应用只增修订不改快照 | §7.2/§8.2 | validate 不写 + apply 只写通过项 + 错误补丁/重新校验；`parse-template.test.ts`/`catalog-p24-flow`；review.md A12 | 验证通过 |
| A13 | 目标跨货主/停用/不唯一/两定位矛盾 | 分项拒绝，不回落到名称相似项 | §6/§7.2 | 目标跨货主/停用/不唯一/两定位矛盾分项拒绝（`p24/products.ts`；product-code/template 测试）；review.md A13 | 验证通过 |
| A14 | 单位未知 / 300.55 千克 / 零重量 / 负数 / 科学计数 | **单位未确认（`weightUnit=null`）可保留草稿**：仅校验原始重量语法（正十进制/非零/无负号/科学计数/千分位/≤64 字符），不换算、不判 100g 精度；`weight_grams`/`weight_tonnes`/`weight_unit` 为 NULL、raw 原值保留；**语法非法/零/负仍拒绝导入**；精度（100g）仅在单位确认（kg/g/t）后判定并在不合格时报错不舍入；单位未确认草稿可查询/映射草稿/模板生成/校验/应用，**参考与扫码可用发布均被 422 `CATALOG_WEIGHT_UNIT_UNKNOWN` 拒绝**（提示确认单位后重建候选）；补单位（新建等价规则版本+activate+rebuild/重传）后发布成功；已发布目录/查码/扫码/manifest 不受影响；分别显示语法/单位/精度状态 | §5/§10.1/§13.2 | `p24/weight.ts` 定点/100g；`p24-verify-weight.test.ts`（单位未确认 raw 草稿、300.55 精度、零重量拒、发布 422、补 kg 重建发布成功）；review.md A14 | 验证通过 |
| A15 | 全量遗漏旧码 | 显示删除数及样例，不改库存；发布按完整快照 | §9 | `p24-verify-gaps` 全量删除计数/样例/库存指纹；review.md A15 | 验证通过 |
| A16 | 增量不含旧码 | 旧码保留；完整性/扫码可用门禁按合并结果检查 | §9 | 增量合并（`p24-upload.ts`）；`parse-template.test.ts` 合并目录 scan_ready 阻断；E2E；review.md A16 | 验证通过 |
| A17 | 未映射参考条码扫码 | 可查资料，不能成为成功商品扫码项；只保留原码待核对（待核对 `catalog_entry_review_marks.reason_code=unmapped`） | §10.2/§12.1/§13.1 | `catalog-gate.ts`/`scan-workbench/catalog.ts`；旧断言显式改负向（`scan-workbench.test.ts` 422 CATALOG_SCAN_UNMAPPED/scan_facts=0、E2E）；review.md A17 | 验证通过 |
| A18 | 同内容商品关系不同 | 摘要不同（含 `product_code_snapshot`；旧版 `content_sha256` 不重算），差异出现归属变化（`oldProductCode`/`newProductCode` 等）；快照/查码/轨迹/差异保留当时 003 等商品编码；来源组与条码计数分列（P24-20） | §11 | `p24-verify-gaps` 商品关系入摘要/差异；`catalog-p24-product-code` 003 入 diff/快照；旧 content hash 不重算；F-01 内部 UUID 脱敏；review.md A18/review-r2 §2 | 验证通过 |
| A19 | 同候选两个操作者应用 | 后提交方看到修订冲突（409，当前修订≠校验 `base_revision`），不覆盖前者；保留输入与原值；可重新预览/校验后应用（同快照/键定义/模板版本不永久失效） | §8.1/§8.2 | 模板 apply `base_revision` 409 + 保留输入（`catalog-p24-flow.test.ts`）；`lockCandidate` FOR UPDATE + expectedRevision；F-08 映射 CAS 补测；review.md A19/review-r2 §2 | 验证通过 |
| A20 | 发布超时重复请求 | 查到一次发布结果，无重复版本（幂等键/原请求查询） | §8.2/§10.1 | `catalog-upload-errors.spec.ts` 发布丢响应查询原结果；`publish.ts` 幂等键重放；review.md A20 | 验证通过 |
| A21 | 管理员纠正已发布映射 | 新版本与原因可查，旧版/旧正文不变；影响预览；正常门禁 | §10.3 | `catalog-p24-flow.test.ts`/`p24-verify-gaps.test.ts` 新候选/原因/影响/旧版不变/门禁发布；review.md A21 | 验证通过 |
| A22 | 纠错后旧离线记录回传 | 原上下文保留，标待核对（`catalog_entry_review_marks.reason_code=directory_corrected`），无自动重解释；已确认实发不变；回传冲突证据 `scan_fact_conflicts.reason_code=context_mismatch` | §10.3/§12.3/§13.1 | `p24-scan-offline.test.ts` 纠错后未确认事实/作业项/待归行待核对、有效统计排除、确认趟不变；review.md A22 | 验证通过 |
| A23 | 在线订单由 003/002 改为 003/566 | 新扫码 002 被拒；566 必须落到当前 566 行，不自动换行 | §12.1 | `p24-scan-offline.test.ts` + E2E（错品/旧行/新行不继承/未改行保留）；review.md A23 | 验证通过 |
| A24 | 003 行未变 | 003 原有效结果保留，不因整单改版全部失效 | §12.1 | `p24-scan-offline.test.ts`（旧行未改事实保持有效）；review.md A24 | 验证通过 |
| A25 | 旧行删除又建同品新行 | 旧结果不自动关联新行；带上下文事实按 `line_missing`；**F-09：无上下文（legacy/无 lineId）旧事实在无法证明原行身份（同品软删旧行/候选行新增/另一同品行 line closure 等变更痕迹）时保守转待核对（`line_changed`，不写 `scan_fact_context`），不按“同品唯一行”自动绑定新行；严格交接/绑定抛 409 `FACT_CONTEXT_REQUIRED`** | §12.1/§10.3 | 带上下文旧事实 `line_cancelled`/新行不继承（`p24-scan-offline.test.ts`）；F-09 无上下文 `line_changed` 待核对（`p24-review-workflow.test.ts` P24_F09；L2 + 复评 13/13）；review-r2 §2 | 验证通过 |
| A26 | PDA 断网期间 Web 改单 | 本机只按旧缓存提示（同步时间/待联网核验），回网按当前单据保留冲突 | §12.3 | 服务端重验/冲突/待核对（`p24-scan-offline.test.ts` + E2E）；PDA JVM 52/52 + Room 2→3；模拟器/instrumented/实体/现场未验（device-report §4） | 残余（不阻断） |
| A27 | 明确通知后临时换规格 | 单列待对应正式行，回网关联留痕，不直接变有效发货 | §12.3 | API `p24-scan-offline.test.ts`（错品 422/replay 幂等/PDA 不能归行 403/Web 关联正式行/库存零变化）；PDA 真实端到端/实体未验 | 残余（不阻断） |
| A28 | 件重桶跨货主/仓库/商品/行 | 不可选或被服务端拒绝；设备提交选桶信息不一致即拒绝/待核对（`reason_code=device_mismatch`） | §12.2/§13.1 | `p24-scan-offline.test.ts` 桶候选一致/跨仓跨品过滤/错批 422/409 零库存；review.md A28 | 验证通过 |
| A29 | 桶库存被别人使用 | Web 确认检查余量，不能负库存 | §12.2 | `p24-scan-offline.test.ts` 首单扣桶后余 0、第二单 409 INSUFFICIENT_BUCKET_STOCK；review.md A29 | 验证通过 |
| A30 | 扫码/选桶/目录发布/纠错/回传 | 库存、库存流水零变化（Web 确认前） | §1.2/§12 | 多测试 + E2E 库存/流水/facts/纠错指纹前后一致；无目录/扫码/选桶写库存 SQL；review.md A30 | 验证通过 |
| A31 | UUID 重试与改正文 | 相同 UUID+正文只处理一次；同 UUID 不同正文拒绝并留证，不静默丢弃 | §12.3 | `p24-scan-offline.test.ts` 同 UUID 同正文幂等、不同正文 IDEMPOTENCY_CONFLICT + payload_mismatch 留证；原 UUID/正文不变；review.md A31 | 验证通过 |
| A32 | 30,000 行大文件 | 服务端聚合分页，操作按新组量，记录耗时与资源 | §4.2/§16.3 | L2 `l2-api-catalog-p24.log`/t30：`P24_BIG_FILE rows=30000 groups=1000 uploadMs=2951 pagesSearchMs=205 serverPaged=50/50 searchHit=1 stock_unchanged=true`；review.md A32 | 验证通过 |
| A33 | 1440/1280 与键盘 | 商品/状态列可见，选择无位移，错误和恢复入口可达 | §15/§16.5 | t9 设计审计 pass（principle gap 0；P-01/P-02/P-03 关闭；首屏密度关闭；R-01 low 残余）；E2E `catalog-p24-ui.spec.ts` 1440/1280/键盘/零位移；`.local/p24-visual-audit.md` | 验证通过 |
| A34 | 库存综合搜索“商品编码”（P24-20 补充） | 字段键 `productCode`（标签“商品编码”，位于品名/型号之后、业务编码之前）**固定出现在搜索项下拉且可用，不因货主能力字段配置隐藏；与 name/model/ownerName/warehouseName 同类固定字段，始终参与 `all` 且 `searchField=productCode` 始终允许，不受货主字段 visible/searchable 关闭影响**；只匹配非内部 UUID 的真实 `master_products.code`（如中新 003/011/014），**不匹配内部 UUID/货主编码**；占位“货主/品名/型号/商品编码，如 003 或 货主 003”；`searchFieldLabel`/综合搜索 chip 显示“商品编码”；命中高亮（库存查询/分桶/客户图/as-of/型号候选/清单同一生效条件）；**不要求先选货主：未指定货主时按行匹配所有货主真实商品编码（003/011/014 分属不同货主均可命中），指定货主仍按原货主过滤；不写库存**；`keyword` 语义不变；组合“货主 003”可查；旧“不匹配内部 code”断言按 P24-20 显式改写并登记；**F-06：as-of 待确认子列表（`pending.inbound`/`pending.outbound`）的 `searchField=productCode` 与 `all` 同样按非内部 UUID 真实商品编码匹配（排除内部 UUID，与主表/型号候选同口径）** | `P19_SPEC` §4.5/§5.2；`P24_SPEC` §14.2；`DECISION_LOG` P24-20 | F-06 as-of 待确认 productCode（复评独立复跑 1/1，`review-r2-f06.log`）；主表 E2E `p24-stock-search`/`web-lists-p18`/`stock-as-of-p18`；旧断言显式改写；review-r2 §2/§5 | 验证通过 |
| A35 | 目录映射“系统商品编码”与快照（P24-20 补充） | 候选自动匹配：来源编码字段命中同货主启用未删除商品的 `master_products.code`（非内部 UUID，如 003/011/014）或 `external_code` 且唯一 → `code_exact`；编码与名称/规格命中不同或任一不唯一 → 歧义不自动选；模板目标保留“系统商品编码”（`systemProductCode`）/“商品外部编码”/“商品完整品名”/“商品规格/型号”，任一/组合须唯一指向同一同货主启用商品，指向不同 → 冲突；空规格精确、跨货主/停用/不唯一/内部 UUID/不存在拒绝；`catalog_entries.product_code_snapshot` 入历史快照/摘要/差异（`oldProductCode`/`newProductCode`）/查询/模板/导出/down 守卫；不按条码前缀、不改同货主；**F-01：内部 UUID 商品编码不入 `product_code_snapshot`/API（entries/lookup/trace/diff/currentProductCode）与读取回退，写入 helper（内部 UUID → NULL）、读取脱敏输出 null/`—`，`product_id` 仍 UUID；F-02：目标展示含系统商品编码；F-03：`GET /catalog/export` 增 `商品编码` 列（快照，旧行回退当前 code，内部 UUID 输出 `—`，保持公式防护）** | `P24_SPEC` §6/§7/§11/§13.2；`DECISION_LOG` P24-20/P24-21 | F-01 内部 UUID 快照/API 脱敏（复现 + `catalog-p24-review-fixes.test.ts`）；F-02 目标展示；F-03 导出 productCode；003/011/014 与旧行 NULL 不回填；review-r2 §2 | 验证通过 |

---

## 3. 补充验收矩阵（V4/移交提示词第 8 节与队长补充）

| 编号 | 场景 | 期望（可执行断言） | 规格锚点 | 测试/证据 | 状态 |
|---|---|---|---|---|---|
| G-01 | 跨货主同码独立 | 同完整码在 A/B 两货主各自目录/映射/查码/扫码互不影响 | §3/§6 | 见 §8.6；review-r2 §5（L2 151/45/5/18/38 + 复评重跑） | 验证通过 |
| G-02 | 旧组复用日常上传 | 已确认来源组自动复用，只列新组/异常；新码继承组目标；**单位未确认时日常上传可保留草稿并复用旧组映射（不换算、不猜单位），发布需补单位后重建/重传** | §5/§6 | 见 §8.6；review-r2 §5（L2 151/45/5/18/38 + 复评重跑） | 验证通过 |
| G-03 | 描述键冲突 | 同组映射两商品 → 冲突不可批量绑定；需补字段或修来源 | §3.3/§6 | F-08 补测关闭：`catalog-p24-review-fixes.test.ts` 歧义/冲突；review-r2 §2 | 验证通过 |
| G-04 | 模板上下文绑定 | 硬绑定货主+合并后完整来源快照+来源键定义+模板版本（+模板记录）；模板生成时记录候选修订仅作上下文信息；来源替换/规则键变更/模板版本不符/货主变更 → 拒绝；仅候选修订变化不使模板失效（重新校验后应用） | §7.1 | 见 §8.6；review-r2 §5（L2 151/45/5/18/38 + 复评重跑） | 验证通过 |
| G-05 | 模板错误补丁再应用 | 同一来源快照/键定义/模板版本下应用只增修订不改快照；错误补丁可再次校验并应用；apply 要求当前修订 == 该次校验 `base_revision`，否则 409 重新预览；模板生成 `selection_json`（scope=pending/selected/all、keys=来源组 sha256）用于下载/补丁复现同一批来源组，不参与硬校验、不暴露内部键到前端；**单位未确认草稿下模板生成/校验/应用仍可用（只写映射草稿），发布仍被 `CATALOG_WEIGHT_UNIT_UNKNOWN` 阻断** | §7.1/§7.2/§13.1 | 见 §8.6；review-r2 §5（L2 151/45/5/18/38 + 复评重跑） | 验证通过 |
| G-06 | 空目标与清空 | 空目标不清空原映射；清空映射独立操作（admin）展示影响 | §6/§7.2/§8.3 | 见 §8.6；review-r2 §5（L2 151/45/5/18/38 + 复评重跑） | 验证通过 |
| G-07 | 规则等价与键变化 | 仅列位置/表头变化需管理员确认等价（保留映射）；分组字段/含义/规范化变化：`GET /catalog/import-rules/{ruleId}/key-impact?ownerCode=` 只读预演 splits（1 旧→多新）/merges（多旧→1 新）/safe/conflict/unmapped/unmappable（按条码数；无 `source_fields_json` 整组不可计算不猜；conflicts≤200；无已发布 head 计数 0；不写映射/不改目录）；冲突原因 `product_conflict`/`mixed_mapping`/`invalid_target`/`existing_memory_conflict`；`activate` 的 `confirmKeyMigration`（默认 false）未确认不迁移（旧键保留、skipped=safe），确认时同事务仅写安全新组映射（`mapping_source='key_migration'`、`confirmed_version_id`=当前已发布 head、`confirmed_by`=管理员、upsert）；冲突/无映射/不可计算不写、不删旧键、不自动套用；`mappingImpact.staleCandidates`/`keyMigration` 返回；`catalog.rule.activate` 审计含 keyMigration；幂等（confirmKeyMigration=true 纳入输入）；测试 `catalog-p24-key-migration.test.ts` 3/3 | §3.2/§6；§14.1/§14.2/§14.3 | F-05 关闭：key-impact 预览 + confirmKeyMigration 安全迁移；`catalog-p24-key-migration.test.ts` 3/3；review-r2 §2 | 验证通过 |
| G-08 | 旧 `whitespace_txt_v1` 兼容路径 | 未建新规则时旧上传/候选/发布不回归；建规则后新上传走规则；旧候选不重解析 | §13.3 | 见 §8.6；review-r2 §5（L2 151/45/5/18/38 + 复评重跑） | 验证通过 |
| G-09 | 双发布态 | 参考发布明示未映射不可扫码；扫码可用发布要求全目录对应完整；两种发布态查码/扫码均按条码有效性校验 | §10.1/§10.2 | 见 §8.6；review-r2 §5（L2 151/45/5/18/38 + 复评重跑） | 验证通过 |
| G-10 | 未映射扫码（旧断言改写） | 未映射/未找到/歧义不成功；不人工挂当前行；旧断言显式改为负向测试并登记 | §10.2/§16.1 | 见 §8.6；review-r2 §5（L2 151/45/5/18/38 + 复评重跑） | 验证通过 |
| G-11 | 已发布纠错待核对 | 受影响且未撤回且未进入已确认趟/已确认实发的事实标待核对（`reason_code=directory_corrected`，或按 062 8 值 CHECK：`directory_corrected`/`line_changed`/`product_changed`/`line_cancelled`/`unmapped`/`line_missing`/`device_mismatch`/`plan_changed`）；从有效装车明细/扫码统计排除；已确认实发不变；旧版/正文保留 | §10.3/§13.1 | 见 §8.6；review-r2 §5（L2 151/45/5/18/38 + 复评重跑） | 验证通过 |
| G-12 | 同品多行/缺 lineId | 保留所选原行与行限制；同品多行缺 `lineId` 拒绝；不自动任选/分摊 | §12.1 | 见 §8.6；review-r2 §5（L2 151/45/5/18/38 + 复评重跑） | 验证通过 |
| G-13 | 件重桶一致性 | 桶必须来自当前仓库/货主/商品/实际批号/等级/件重库存；条码重量不证明库存桶；换品/取消行后旧桶选择转待核对不搬新行（桶/行不一致用 `reason_code=device_mismatch`；计划变更用 `plan_changed`/`line_changed`/`line_cancelled`） | §12.2/§13.1 | 见 §8.6；review-r2 §5（L2 151/45/5/18/38 + 复评重跑） | 验证通过 |
| G-14 | 设备 manifest | 返回货主当前发布目录；legacy 只读入口保留；旧全局不用于新作业 | §12.3/§13.3 | 见 §8.6；review-r2 §5（L2 151/45/5/18/38 + 复评重跑） | 验证通过 |
| G-15 | 离线同步时间与回网冲突 | 显示同步时间与“本机已记，待联网核验”；回网按当前单据/目录重验；冲突保留不重解释；回传冲突证据用 `scan_fact_conflicts.reason_code=context_mismatch`，同 UUID 改正文用 `payload_mismatch` | §12.3/§13.1 | 见 §8.6；review-r2 §5（L2 151/45/5/18/38 + 复评重跑） | 验证通过 |
| G-16 | 上传/解析/发布恢复 | 上传中断查原任务、幂等重试；解析失败定位行/列且任务持久化（`failed`/`error_json`）；**单位未确认不拒绝导入（保留草稿，仅语法非法/零/负拒绝）**；发布超时查原结果；重复上传提示继续；不重复版本 | §8.2/§13.1 | 见 §8.6；review-r2 §5（L2 151/45/5/18/38 + 复评重跑） | 验证通过 |
| G-17 | 重复/无变化上传 | 同文件同范围重复上传提示已有任务/候选；不生成无变化版本 | §8.2/§9 | 见 §8.6；review-r2 §5（L2 151/45/5/18/38 + 复评重跑） | 验证通过 |
| G-18 | 数据安全 | 公式不执行、条码文本、宏/不支持格式拒绝、大小/行数/解压/时间限额中文错误、CSV 引号/换行/重复表头/空文件、导出公式注入处理且来源身份不变 | §4.2 | 见 §8.6；review-r2 §5（L2 151/45/5/18/38 + 复评重跑） | 验证通过 |
| G-19 | 大文件服务端聚合 | 30,000 行服务端分组/校验/差异/分页，避免每条查库/一次渲染；耗时资源记录 | §4.2/§16.3 | 见 §8.6；review-r2 §5（L2 151/45/5/18/38 + 复评重跑） | 验证通过 |
| G-20 | 双货主合成接入 | 至少两家（无编码、稳定随机编码、不同字段/名称规格、缺批号）经配置/API 建立；不写死中新 | §16.4 | 见 §8.6；review-r2 §5（L2 151/45/5/18/38 + 复评重跑） | 验证通过 |
| G-21 | 上传任务持久化 | 上传接收即落 `catalog_import_tasks`（`idempotency_key` 唯一、`file_sha256`、`status`、`error_json`、`version_id`）；解析失败/中断任务持久化并可按同一 `Idempotency-Key` 查询原结果；`GET /catalog/uploads/:id` 成功/失败均返回（原文件/行号/列/原因）；旧成功幂等结果兼容；不另建重复任务；`GET /catalog/uploads` 按货主/状态/limit 列出任务 | §8.2/§13.1/§14.1 | 见 §8.6；review-r2 §5（L2 151/45/5/18/38 + 复评重跑） | 验证通过 |
| G-22 | 模板选择上下文 | 生成模板 `scope=pending/selected/all` + `keys` 写入 `selection_json`；`scope=selected` 必填 `sourceKeySha256`；下载/校验/错误补丁复现同一批来源组；不参与硬校验；前端界面/业务列不展示 sha/内部 ID；错误补丁与同一快照可重新校验后应用 | §7.1/§13.1/§14.1 | 见 §8.6；review-r2 §5（L2 151/45/5/18/38 + 复评重跑） | 验证通过 |
| G-23 | 单位未确认草稿与补单位重建 | `rule.weightUnit=null` 上传成功为草稿（不拒导入）；仅语法非法/零/负拒绝，不换算/不判 100g；`weight_grams`/`weight_tonnes`/`weight_unit` NULL、raw 原文保留，来源字段/来源组正常；候选详情/来源组/映射草稿/模板生成/校验/应用可用；reference 与 scan_ready 发布均 422 `CATALOG_WEIGHT_UNIT_UNKNOWN`（候选 readiness 同 blocker）；admin 新建同来源键规则版本设单位→activate（`confirmEquivalent` 等价确认）→ `POST /catalog/versions/:id/rebuild`（或重传）→ 重新核对/映射 → 发布成功；旧草稿/旧版本保留不改写（旧规则失效 `CATALOG_RULE_INACTIVE`）；已发布目录/查码/扫码/设备 manifest 不受影响；trace `weightGrams` 可空、`catalogP24Copy.weightUnitUnknown/weightUnitConfirmHint` 文案体现 | §5/§8.1/§8.2/§10.1/§13.2/§14.2 | 见 §8.6；review-r2 §5（L2 151/45/5/18/38 + 复评重跑） | 验证通过 |
| G-24 | 旧“不匹配内部 code”规则更新 | 旧 P18/P19 规则/断言中的“不匹配内部 code”按 P24-20 改为“不匹配内部 UUID/货主编码；非内部真实商品编码（`master_products.code` 如 003/011/014）可搜”，旧历史行保留并标注被 P24-20 取代；**原“searchText ACR-032 不匹配内部 code”断言失效，显式改写为真实业务商品编码可命中（1 行）+ 内部 UUID 负向断言（`productCode` 与 `all` 均不命中、按品名仍可命中）+ 货主编码不命中**；不静默删除 | `P24_SPEC` §14.2；`P19_SPEC` §4.5/§5.2；`DECISION_LOG` P24-20 | F-06 旧“不匹配内部 code”断言显式改写；review-r2 §2 | 验证通过 |

---

| G-25 | 候选重建不自匹配 duplicate（P24-22/t31） | `POST /catalog/versions/{id}/rebuild` 始终基于当前 head 生成新候选；重建路径 duplicate 查询排除被重建版本自身，**不因内容与自身/其他历史版本一致返回 duplicate**（目标 stale/已发布同样）；非重建上传同内容其他版本重复仍 `duplicate=true, version=null, matchedVersionId`；重建候选 `base_version_id/base_revision`=当前 head、`workflow_stage` 按解析/映射（非 stale）、旧候选保留；重建已发布版本只生成新候选、不移动 head；重建 stale 候选可继续映射并发布恢复；审计 `catalog.upload` after 含 `rebuildOfVersionId`（普通 null）；幂等同 key 标记不一致 → 409 `IDEMPOTENCY_CONFLICT`，失败任务仍按原失败重放；无 HTTP 契约/迁移变更；t31 用例在 `catalog-p24-review-fixes.test.ts` | §8.1/§8.2/§14.1；`DECISION_LOG` P24-22 | t31 重建不自匹配 duplicate；`catalog-p24-review-fixes.test.ts` + 复评；review-r2 §2 | 验证通过 |

## 4. 权限与状态机验收

| 编号 | 检查 | 期望 | 状态 |
|---|---|---|---|
| P-01 | 仓管员上传/准备候选 | 可创建候选、保存候选内映射草稿、模板下载/校验/应用通过项到候选、提交；当前目录不变、全局映射记忆不变 | 验证通过 |
| P-02 | 仓管员禁止项 | 规则确认/清空映射/参考或扫码可用发布/纠错/放弃/重建/复制旧全局 → 403 且零写入；**F-08：`account-role-matrix.test.ts` 补 P24 admin 路由（`POST /catalog/import-rules`、`/activate`、`clear-mapping`、`corrections` 等）operator 403 提交测试** | 验证通过 |
| P-03 | 管理员自己上传 | 可直接继续处理并发布，无“提交给自己”/无新增审批节点 | 验证通过 |
| P-04 | 管理员发布确认 | 发布时确认候选映射与记忆关系并随发布一致写入；记忆仅发布写入 | 验证通过 |
| P-05 | 角色/权限不变 | 仅 admin/operator；无新权限点/角色；读取/导出不收紧；既有交接权限/动作不变 | 验证通过 |
| P-06 | 候选修订 CAS | 两操作者/并发写入后提交者 409 并保留输入；不覆盖前者；**F-08：映射保存/清空 `expectedRevision` 409 提交测试** | 验证通过 |
| P-07 | 候选状态机 | 上传/解析由 `catalog_import_tasks`（`received`/`parsed`/`failed`/`candidate_created`）表达；候选阶段 `awaiting_mapping`→`awaiting_review`/`submitted`；**F-04：基准 head 变化、规则变化/失效/取代或基准校验失败时系统持久写 `workflow_stage='stale'`，写路径 409 `CATALOG_CANDIDATE_STALE` 保留输入；`parsing`/`parse_failed` 不再写 `workflow_stage`；stale 后可重建**；发布/放弃/纠错复制/重建符合 §8.1 | 验证通过 |
| P-08 | 实际 API/权限/渠道与 §14 一致 | 管理端点均为 Web 渠道 + 登录；规则写/清空映射/发布/放弃/重建/纠错写 admin；上传（含重建仅 admin）/候选/映射草稿/模板/提交 operator+admin；`GET /catalog/uploads` 任务列表与 `GET /catalog/uploads/{id}`（任务 id 或幂等键）存在；模板生成/下载/校验(raw+fileName)/应用(`runId`+`expectedBaseRevision`)/错误清单（json/xlsx/csv）实际路径/参数一致；纠错参数（`source_group`/`partial_barcodes` 条件校验）一致；`GET /outbound/{id}/bucket-options` 对 web/pda/miniapp 在线渠道开放（channel any）；`GET /scan/catalog/manifest` 为 web-pda（miniapp 403）；与 `docs/api/openapi.json`/`ENDPOINTS.md` 一致（规格 §14） | 验证通过 |

---

## 5. 迁移 062 验收

| 编号 | 检查 | 期望 | 状态 |
|---|---|---|---|
| M-01 | up/down/再 up（隔离测试库） | 062 up 后 10 表（`catalog_import_rules`/`catalog_import_rule_heads`/`catalog_import_tasks`/`catalog_group_mappings`/`catalog_candidate_group_mappings`/`catalog_templates`（含 `selection_json JSON NULL`）/`catalog_template_apply_runs`/`catalog_corrections`/`catalog_entry_review_marks`/`scan_fact_conflicts`）+ 扩展列/索引存在（含 `catalog_entries.product_code_snapshot VARCHAR(80) NULL`）；**`catalog_entries.weight_tonnes` 为 NULL 可空且旧非空数据保留、`catalog_entry_weight_tonnes_chk CHECK(weight_tonnes IS NULL OR weight_tonnes>0)` 存在、原 `catalog_entries_chk_1` 已 DROP**；空库 down 成功、再 up 成功；与 `062_p24_barcode_catalog.up.sql` 一致 | 验证通过 |
| M-02 | 旧数据不变 | 旧目录版本/条目/原文件 `source_sha256`/`content_sha256`、`catalog_owner_heads`/`catalog_legacy_head`、旧 `scan_facts`/`scan_fact_context` 行、库存/流水指纹不变 | 验证通过 |
| M-03 | 新列默认/旧行 | 旧行 P24 新列为 NULL/0（或安全默认）；不影响旧接口/查码/发布 | 验证通过 |
| M-04 | down 守卫 | 存在任一 P24 数据时 down 显式拒绝、不删业务数据/不删列（守卫 `apps/api/src/db/p24-migration.ts` 先于 DDL）：①10 张 P24 表任一行；②`catalog_versions` `candidate_revision<>0` 或任一 P24 非空字段；③`catalog_entries` 任一 P24 非空字段（含 `product_code_snapshot`）**或 `weight_tonnes IS NULL`（单位未确认草稿；错误「拒绝回退：catalog_entries 含有重量未确认（weight_tonnes 为 NULL）的条目，禁止删除」，先于 DDL）**；④`scan_fact_context` 任一 P24 快照列非空（`catalog_publish_kind`/`catalog_product_id`/`catalog_product_name_snapshot`/`catalog_product_model_snapshot`/`catalog_source_group_key`）；down SQL 恢复 `weight_tonnes DECIMAL(12,4) NOT NULL` 并加回 `catalog_entries_chk_1 CHECK(weight_tonnes>0)`；保留 scan_fact_context 5 列守卫 | 验证通过 |
| M-05 | 约束/外键/owner | 外键（规则/合并基准/纠错来源/提交人 + 各新表 FK）、唯一键（含 `catalog_import_tasks.idempotency_key`、`(owner_code,rule_version)`、`catalog_corrections.correction_version_id`）、CHECK（含 `catalog_entry_weight_tonnes_chk`；原 `catalog_entries_chk_1` 已 DROP；`weight_grams`/`weight_unit` CHECK 保持）、owner 空值检查通过；`catalog_entries.product_code_snapshot` 列存在且 down 删除；down 恢复 `weight_tonnes NOT NULL` 与原 CHECK；旧库 409 `SCHEMA_NOT_MIGRATED` | 验证通过 |
| M-06 | 兼容路径 | 旧 `owner_capability.catalog` 在无新规则时旧上传可用；规则存在后新上传走规则；旧候选/版本不重解析 | 验证通过 |
| M-07 | 应用边界 | 未应用任何常驻/预览/样本/生产库；不删历史；应用迁移需用户另行批准 | 验证通过 |
| M-08 | P24 原因码 CHECK 与索引 | `catalog_entry_review_marks.reason_code` CHECK 仅接受 8 值：`directory_corrected`/`line_changed`/`product_changed`/`line_cancelled`/`unmapped`/`line_missing`/`device_mismatch`/`plan_changed`；`scan_fact_conflicts.reason_code` CHECK 仅接受 2 值：`payload_mismatch`/`context_mismatch`；非法值写入被 DB 拒绝；索引 `catalog_review_mark_owner_status(owner_code,status)` 存在（另有 `KEY(status)`、`KEY(catalog_version_id)`） | 验证通过 |
| M-09 | P24 数值/枚举 CHECK 与 FK | `catalog_entries.weight_grams` CHECK `NULL OR (>0 AND MOD(...,100)=0)`（正整数、100g 整数倍）；`catalog_entries.weight_unit` CHECK `NULL OR IN ('kg','g','t')`；`catalog_versions.workflow_stage` CHECK 6 值（`parsing`/`parse_failed`/`awaiting_mapping`/`awaiting_review`/`submitted`/`stale`）、`import_scope`（`full`/`incremental`）、`publish_kind`（`reference`/`scan_ready`）、`source_snapshot_sha256` 长 64；`scan_fact_context.catalog_publish_kind`（`reference`/`scan_ready`）、`catalog_source_group_key` 长 64；`catalog_versions` 新 FK（rule/merged_base/correction_of/submitted_by）存在 | 验证通过 |
| M-10 | 模板选择上下文 `selection_json` | `catalog_templates.selection_json JSON NULL` 存在；生成模板写 `{scope: pending\|selected\|all, keys: [来源组 sha256...]}`；模板下载/校验/错误补丁按同一批来源组复现；不参与硬校验（硬校验=货主+合并快照+来源键定义+模板版本+模板记录）；内部 sha/ID 不暴露到前端界面/业务列；`scope=selected` 缺 `sourceKeySha256` 被拒（422/校验错误） | 验证通过 |

---

## 6. Web/视觉/设计审计验收（1440×960 与 1280×800）

| 编号 | 页面/状态 | 期望 | 证据 | 状态 |
|---|---|---|---|---|
| W-01 | 管理目录全页（替代抽屉） | `/catalog?manage=1` 主内容区全页；不新增路由/侧栏；章节导航可用；返回查码保留货主/搜索；后退恢复章节 | t30/t34 L2 + t9 审计（§8.6） | 验证通过 |
| W-02 | 导入与文件规则 | 货主/范围/规则/字段/单位/来源分组预览/解析错误原行可定位；兼容路径可见；不显示内部 ID/UUID/货主编码；**F-02：候选组/目标展示含系统商品编码（内部 UUID 省略/—）；F-05：规则启用前 key-impact 预演（splits/merges/conflicts/safe/unmapped/unmappable）与 confirmKeyMigration 入口（t29）** | t30/t34 L2 + t9 审计（§8.6） | 验证通过 |
| W-03 | 来源商品对应 | 全宽、服务端分页/筛选/搜索；显示组数/影响条码；完整目标商品可读；长规格不截；1280 筛选置顶；隐藏已选可见/可清空；勾选/批量无表格位移 | t30/t34 L2 + t9 审计（§8.6） | 验证通过 |
| W-04 | 模板预览与错误 | 先校验预览不写；通过/冲突/错误与影响；应用通过项唯一主动作/无通过项禁用；错误清单下载；上下文变化提示 | t30/t34 L2 + t9 审计（§8.6） | 验证通过 |
| W-05 | 差异与发布 | 基准/范围/删增改/删除样例/未映射/来源组计数；双发布态说明；发布确认/取消；放弃/重建二次确认+原因；超时查结果；**F-04：stale 提示/禁用/重建入口；F-02：差异显示 old/newProductCode（内部 UUID 省略/—）；F-10：发布成功后清理/同步导入章节上传结果标签（不再显示过期“待发布”；重复上传提示保留至重建/切换候选）** | t30/t34 L2 + t9 审计（§8.6） | 验证通过 |
| W-06 | 纠错全页 | 旧/新目标、范围、受影响条码/作业项/旧目录使用（未知显示未知）、原因必填、影响确认、新版本可查 | t30/t34 L2 + t9 审计（§8.6） | 验证通过 |
| W-07 | 空/错/加载/禁用/过期/冲突/权限 | 状态互斥不闪假 0；重试；无权限入口按角色隐藏且 API 403 权威；键盘/焦点可见、关闭回触发点 | t30/t34 L2 + t9 审计（§8.6） | 验证通过 |
| W-08 | 双宽/长内容/200% 缩放 | 页面零横滚、表内横滚；不缩字号/不隐藏字段换密度；200% 文本缩放不破版（按适用口径） | t30/t34 L2 + t9 审计（§8.6） | 验证通过 |
| W-09 | 设计理念审计 | 非实现者执行；1440/1280 截图与量测落 `.local/evidence/p24-visual/`；`principle gap` 必须修复；`acceptable deviation` 记录理由与影响；报告 `.local/p24-visual-audit.md` | t9 设计审计 pass（principle gap 0；R-01 low 残余；AD-03/04/05）；`.local/p24-visual-audit.md` | 验证通过 |
| W-10 | 既有页面不回归 | 查码 B/搜索/规格分组/轨迹/历史/交接/旧全局/权限/门禁/A-01 等 P23 已交付行为保持（或按 P24 明确更新规格后验证）；**F-02：查码/轨迹/目录搜索表的目标展示含系统商品编码（内部 UUID 省略/—）** | t30/t34 L2 + t9 审计（§8.6） | 验证通过 |
| W-11 | 待核对处理 UI（F-07，t28） | 出库确认/扫码工作台提供 `ReviewMarksEntry`（`review-marks-entry` / `review-marks-entry-workbench`）入口与抽屉：按状态筛选、显示 subjectKind/reasonText/status/subjectActive/note；可对 `canClose` 的 pending 标记执行 resolved/dismissed 并填 note；active 时禁用并提示先撤回/替换/归行；403/失败中文提示；不新增路由/侧栏；调用 `GET /outbound/{id}/review-marks`、`POST .../{markId}/close` | t28 UI（`review-marks.tsx`）+ t30/t32 复评；F-07 关闭；review-r2 §2 | 验证通过 |

---

## 7. 设备与离线验收

| 编号 | 检查 | 期望 | 证据/边界 | 状态 |
|---|---|---|---|---|
| D-01 | 设备 manifest | 货主当前目录（含发布态/版本/映射）可供同步；legacy 只读入口可用；旧全局不用于新作业 | 自动化/JVM（§8.6；review-r2 §4；device-report §4） | 验证通过 |
| D-02 | 离线校验与展示 | 显示同步时间；“本机已记，待联网核验”；只按本机缓存校验；不显示为服务器已确认 | 仅自动化/JVM；模拟器/instrumented/实体/现场未验 | 残余（不阻断） |
| D-03 | 回网冲突 | 按当前单据/目录重验；保留原 UUID/正文/目录版本/原单原行；冲突待核对不丢弃不重解释；同 UUID 改正文拒绝留证 | 仅自动化/JVM；实体/现场未验 | 残余（不阻断） |
| D-04 | 临时换规格 | 待对应计划行单列；回网 Web 关联正式行留痕；不直接成为有效发货 | 仅自动化/JVM；实体/现场未验 | 残余（不阻断） |
| D-05 | 件重桶一致性 | 设备提交选桶/件重信息与当前订单行/仓库/货主/商品/批号/等级一致才有效；换品/取消行旧桶选择待核对 | 自动化/JVM（§8.6；review-r2 §4；device-report §4） | 验证通过 |
| D-06 | 不做与残余 | 不新增小程序扫码/选桶页；不新增 PDA 离线选桶页面（残余登记）；实体设备/现场验收未做 | PDA 离线选桶页不做；实体/现场未验（残余登记） | 残余（不阻断） |
| D-07 | 闭环 | 端侧/目录/选桶动作库存零变化；Web 确认前后库存只按既有确认事务变化 | 自动化/JVM（§8.6；review-r2 §4；device-report §4） | 验证通过 |
| D-08 | 桶候选在线渠道 | `GET /outbound/{id}/bucket-options` 对 web/pda/miniapp 在线渠道开放（`x-client-channel: any`、登录态）；只读实桶候选（当前仓库/货主/商品/行批号等级、`is_shadow=0`、`pieces>0`）；不写表/不锁库存/不新增离线选桶；与 `OUTBOUND_FACT_SPEC` §14/`DEVICE_ENDPOINT_SPEC` §11 一致 | 自动化/JVM（§8.6；review-r2 §4；device-report §4） | 验证通过 |

---

## 8. 测试治理、命令与 L0–L3 边界（`TEAM_TEST_GOVERNANCE` §30）

### 8.1 子批（L0/L1/L2）

- **L0**：`npm run check:preflight`（typecheck + 文案扫描 + token + 题头/hover tooltip）；定向 API/契约/Web 单测：`npx test` 对应文件（API/契约）、`npx tsx --test apps/web/tests/<file>.test.ts`（Web）。
- **L1**：`npm run test:e2e:impact -- --base=<ref>`；`tests/e2e/impact-map.json` 先行由指定 owner 维护，无映射 fail closed；`packages/contracts`/`apps/web/src/pages`/`components` 映射 `all` 时按合同列出的定向 spec 集并记录清单；`catalog-*` 目录套件归属按现有映射约定维护。
- **L2**：`npm run build` + 定向 API/单测 + 受影响 E2E（按合同）；T2 类运行 `npm run openapi` 并核对生成物；迁移相关加隔离库 up/down/再 up 与指针/指纹核对；`apps/web/tests` 按合同补充并记录。
- **禁止**：子批跑完整 `npm run test` 或完整 `npm run test:e2e`；把子批 L2 当组级 L3；同时间多构建/E2E 运行者。

### 8.2 最终候选 L3（一次）

- 在**包含 P24 累计代码/测试 + 全部 P24 closeout docs** 的最终候选 SHA 上执行一次：完整 `npm run test`；完整 `npm run test:e2e`（主套件/目录套件**分别执行、分别记录、分别判定**；`retries=0`、`workers=1`、独立临时库；先清 4313/5176/4312/5175 与 `maozhi_test_*`）。
- 失败：立即冻结 trace/error-context/截图/JSON 报告/API 日志到 `.local/evidence/p24/l3/<轮次>/`；分类产品/测试/环境/共享状态并写理由；缩小到单 spec→单用例→`--repeat-each=5` 记通过数；repeat5 不覆盖首败；产品/测试/环境修复落新 SHA 后完整重做；同 SHA 同条件只允许一次常规 L3；默认每批最多 2 次、第 3 次须队长/用户批准并登记原因；不自动第 3 次；禁止同 SHA 反复全量碰绿。
- L3 后不追加提交（含 docs）；确需 docs-only 回写须事先批准并登记，不改代码/测试/迁移。
- **FL 例外**：不继承 P23 FL 例外；FL-09/FL-20 保持 OPEN；如仅剩豁免项须用户针对 P24 候选明确批准；按原始数字、不写全绿、不关 FL；关闭按 `E2E_FLAKE_LEDGER` 五列/重复复现标准。
- 三个结论分离（见 §1.1）；L3 结果数字/证据只落 `.local/p24-test-ledger.md` 与 `.local/evidence/p24/**` 及用户报告。

### 8.3 测试改动与旧断言

- 测试改动先证明旧写法稳定失败或规格变更；禁止删断言、加固定 sleep、retries、fixme、放宽阈值来掩盖；测试改动与产品改动同等评审/登记。
- **旧断言失效**：现行测试中“未映射条目可人工归行/仅预填即可成功”等断言按 `P24-10/P24-11` 规格**失效**；须显式改写为负向断言（未映射/未找到/歧义不得成功、可保留原码待核对、不写库存），并在本文件 §3 G-10 与验证报告中登记“旧断言→新断言/原因”；**不得静默删除或仅跳过**。现有 E2E/API 测试（如 `p5-3-owner-capability-catalog.spec.ts`、`catalog-upload-errors`、`catalog-abandon`、`catalog-query` 等）按影响面同步。
- 测试数据隔离：共享库不永久改货主/能力/目录基线；发布门禁/交接/临时库等隔离清理；`impact-map` 无映射 fail closed。

### 8.4 验证命令清单（按实施阶段执行并记录）

| 阶段 | 命令 | 记录 |
|---|---|---|
| L0 | `npm run check:preflight` | exit code、日志路径 |
| API/契约 | 定向 `node --test`/`npm test -- <file>`（按仓库脚本）；`npm run openapi` | 通过/失败数、生成物 diff |
| Web 单测 | `npx tsx --test apps/web/tests/<file>.test.ts` | 通过/失败数 |
| L1 | `npm run test:e2e:impact -- --base=HEAD`（或合同 ref） | spec 清单、结果 |
| L2 | `npm run build` + 定向/受影响 | exit code、dist 信息 |
| 迁移 | 隔离测试库 `migrate up → down → up`；旧库 409；指纹核对；覆盖 M-01…M-10（10 表、`catalog_templates.selection_json`、`catalog_entries.product_code_snapshot`、down 守卫含 `scan_fact_context` 快照列与 `weight_tonnes IS NULL`、原因码 CHECK 8/2 值与 `catalog_review_mark_owner_status` 索引、`weight_grams` 正整数/100g 与 `weight_unit` CHECK、`weight_tonnes` 可空/`catalog_entry_weight_tonnes_chk`/down 恢复 NOT NULL 与原 CHECK、`catalog_versions` workflow_stage/import_scope/publish_kind/source_snapshot_sha CHECK 与新 FK） | 日志/指纹前后；与 `062_p24_barcode_catalog.up.sql` 逐项核对 |
| L3 | 完整 `npm run test`；完整 `npm run test:e2e -- --retries=0 --workers=1`（主/目录分别） | SHA、原始数字、失败冻结、`p24-test-ledger` |

---

### 8.5 评审整改追踪（F-01…F-11；`DECISION_LOG` P24-21 / `.local/evidence/p24/review.md`）

> 评审报告：`.local/evidence/p24/review.md`（候选 `e8bd949f`，verdict=needs_revision；1 High + 6 Medium + 4 Low）。整改实现由 t23（F-01/F-03/F-04/F-08/F-11）、t24（F-05）、t25（F-06/F-07/F-09）、t26（F-02/F-04 UI/F-10）执行，t27 仅回写规格与验收；**t32 复评 pass：F-01…F-11 全部关闭**（`.local/evidence/p24/review-r2.md`，无新增 blocker/high/medium；复评独立复跑：新整改 API 13/13、F-06 1/1、Web 26/26、preflight 0）。L2 复跑与新增测试见 §8.6 与 `.local/evidence/p24/logs/`。

| F | 严重度 | 整改/规格口径（P24-21） | 实现/测试证据 | 状态 |
|---|---|---|---|---|
| F-01 | High | 内部 UUID 商品编码不入 `product_code_snapshot`/API/导出：写入 helper（内部 UUID→NULL；upload 继承/映射/模板/纠错），读取脱敏（entries/lookup/trace/diff/currentProductCode/export 输出 null/`—`）；`product_id` 仍 UUID；旧行 NULL 不回填；四路径 + API 回归测试 | 实现已见：`businessProductCode`、read/query/diff/export、候选摘要 `code` nullable；`catalog-p24-review-fixes.test.ts` 6/6（t23 报告，含 F-01 四路径脱敏/旧行 NULL/003 保留）；t32 复评关闭 | 已关闭（t32 复评 pass） |
| F-02 | Medium | Web 目标展示统一 `[系统商品编码（非内部 UUID）, 外部编码, 完整品名, 规格型号]`；内部 UUID 省略/`—`；覆盖候选组/唯一候选确认/详情/模板错误冲突/差异/查码/轨迹/目录表；E2E 断言 003 + externalCode NULL | `product-display.ts` 覆盖 lookup/trace/directory-search/groups/template/diff/correction（t26 完成）；E2E/单测报告t32 复评关闭 | 已关闭（t32 复评 pass） |
| F-03 | Medium | `GET /catalog/export` 增“商品编码”列（`product_code_snapshot`；旧行回退当前 code；内部 UUID `—`；保持公式注入防护/文本格式）；导出测试 | `export.ts` 列序 条码/规格/商品编码/重量（千克）/版本；`catalogExportCopy.productCode/noProductCode`；`catalog-p24-review-fixes.test.ts` 6/6、`catalog-exports.test.ts` 同步（t23 报告）；t32 复评关闭 | 已关闭（t32 复评 pass） |
| F-04 | Medium | 候选 stale 持久落地：head 变化（发布/纠错/复制等）、规则变化/失效/取代或基准校验失败 → 写 `workflow_stage='stale'`；写路径 409 `CATALOG_CANDIDATE_STALE` 保留输入；`parsing`/`parse_failed` 由 `catalog_import_tasks` 表达；UI stale 提示/重建入口；发布后旧候选 stale 测试 | `stale.ts`/p24-candidates/publish/rules/candidates/templates；Web groups-section/publish-section stale 提示/禁用（t26 完成）；`catalog-p24-review-fixes.test.ts` 6/6（head/规则变化 stale、写路径 409、重建恢复、不误伤，t23 报告）；**t31 追加重建不自匹配 duplicate 用例（同文件）**；t32 复评关闭 | 已关闭（t32 复评 pass） |
| F-05 | Medium | 规则来源键变化：`GET /catalog/import-rules/{ruleId}/key-impact?ownerCode=` 只读预演 splits/merges/safe/conflict/unmapped/unmappable（按条码数；无 source_fields 不可计算）；`activate` 扩 `confirmKeyMigration`（默认 false）：未确认不迁移（skipped=safe、旧键保留），确认时同事务仅写安全新组映射（`source_key_sha256`=新键、`source_key_json`=目标新键定义、`mapping_source='key_migration'`、`confirmed_version_id`=当前已发布 head、`confirmed_by`=管理员、`mapping_status='confirmed'`、upsert）；冲突/无映射/不可计算不写、不删旧键、不自动套用；`mappingImpact` 增 `staleCandidates`/`keyMigration{...}`；审计含 keyMigration；幂等；**Web F-05 UI（t29 进行中）** | 实现已见：`rules.ts` `ruleKeyImpact`/activate、`rule-key-migration.ts`、`p24-routes.ts`/`p24-openapi.ts`/contracts、`catalog-p24-key-migration.test.ts` 3/3（t24 报告）；UI 代码已在 `import-section.tsx` 见 key-impact/confirmKeyMigration，待 t29 收尾/复评 | 已关闭（t32 复评 pass） |
| F-06 | Medium | as-of 待确认入/出库子列表 `searchField=productCode` 与 `all` 按非内部 UUID 真实商品编码匹配（排除内部 UUID；NFKC/分组/精确一致）；补 `stock-as-of-p18` 用例 | `as-of.ts` `searchExists` productCode + SQL 内部 UUID 守卫（`LOWER(xp.code) NOT REGEXP` 排除内部 UUID；固定字段不受 externalCode 权限影响）；`stock-as-of-p18` F-06 1/1（t25 报告）；t32 复评关闭 | 已关闭（t32 复评 pass） |
| F-07 | Medium | 待核对处理闭环：`GET /outbound/{id}/review-marks`、`GET /catalog/review-marks`、`POST /outbound/{id}/review-marks/{markId}/close`（operator+admin，resolved/dismissed + note）；仅 subject 失效/已归行可关闭，active → 409 `CATALOG_REVIEW_SUBJECT_ACTIVE`；已关闭 409、不存在 404；`catalog.review` 审计同事务；撤回/替换/归行自动关闭；已关闭不重新纳入有效统计；不新增权限点 | `scan/review-actions.ts`（列表/关闭/自动关闭）、`scan-workbench` router/openapi、`contracts/scan-review.ts`；自动关闭调用点（`scan-workbench/revoke.ts`、`work-list/commands.ts`、`outbound/pending-items.ts`）；`p24-review-workflow.test.ts` 3/3（t25 报告）；t32 复评关闭 | 已关闭（t32 复评 pass） |
| F-08 | Low | 测试证据补口：admin 路由 operator 403（`account-role-matrix` 补 P24 路由）、映射保存/清空 `expectedRevision` 409、A06/G-03 组级歧义/冲突、内部 UUID 快照/导出、stale、key migration、review、as-of 待确认、A25 无上下文；随修复提交 | `catalog-p24-review-fixes.test.ts` 6/6（operator 403、expectedRevision 409、A06 歧义/冲突、内部 UUID、导出、F-04/F-11）；`catalog-exports.test.ts`；`p24-review-workflow.test.ts`、`stock-as-of-p18` F-06；operator 403 等由 `catalog-p24-review-fixes.test.ts` 覆盖；L2 API 151/151、Web 45/45、复评 13/13（t32 复评关闭；§8.6） | 已关闭（t32 复评 pass） |
| F-09 | Low | A25 无上下文边角：无显式上下文且无法证明行身份（旧行删除/替换/新增同品行等变更痕迹）→ 保守待核对，不按“同品唯一行”绑定新行；带上下文按 `line_missing`；补无上下文用例 | `scan/context.ts` `hasSameProductLineChangeTrace` + `line_changed` + 严格绑定 `FACT_CONTEXT_REQUIRED`；`p24-review-workflow.test.ts` P24_F09（t25 报告）；t32 复评关闭 | 已关闭（t32 复评 pass） |
| F-10 | Low | 发布成功后同步/清理导入章节上传结果标签，不显示过期“待发布”；补 UI 断言；若未完成登记残余 | `import-section.tsx` L516 `useEffect` 清理/同步上传结果（published/abandoned/当前版/切换候选/重复提示保留）；t26 完成；UI 断言报告t32 复评关闭 | 已关闭（t32 复评 pass） |
| F-11 | Low | `readiness.reference/scanReady` 的 `invalidBarcodes` 按 `invalidGroups` 影响条码数计算（不再固定 0），与组计数口径一致；契约/测试 | `p24-candidates.ts` invalidBarcodes 按 invalid 组条码数；`catalog-p24-review-fixes.test.ts` 6/6（invalidBarcodes=2，t23 报告）；t32 复评关闭 | 已关闭（t32 复评 pass） |

**L2 复跑与新测试项**：评审已复跑 `web-lists-p18`/`stock-as-of-p18` 14/14（`rerun-stock-p18.log`，评审探针；非 requirements 执行）；整改后由 verifier 复跑 L2 并登记：新增/更新测试至少覆盖 F-01 四路径与 API 脱敏（内部 UUID 商品→快照 NULL；entries/lookup/trace/diff 不返回 UUID；真实 003/011/014 保留）、F-02 目标展示（003、externalCode NULL）、F-03 导出商品编码列（含内部 UUID `—`）、F-04 stale（发布 A 后旧候选 B stale、写路径 409、重建）、F-05 键预览/迁移（分裂/合并/冲突/安全组/跨货主/停用/无 source_fields）、F-06 as-of 待确认 productCode/all、F-07 关闭 active 拒绝/自动关闭/审计/有效统计、F-08 权限/CAS/组级冲突、F-09 A25 无上下文、F-10 标签、F-11 invalidBarcodes。**补充证据（实现报告，requirements 未执行）**：F-01/F-03/F-04/F-08/F-11 由 `catalog-p24-review-fixes.test.ts` 6/6（t23）；F-06/F-07/F-09 由 `p24-review-workflow.test.ts` 3/3 与 `stock-as-of-p18` F-06 1/1（t25）；F-05 由 `catalog-p24-key-migration.test.ts` 3/3（t24）；Web：t26（F-02/F-04 UI/F-10）完成、t28（F-07 UI）代码已见、t29（F-05 UI）进行中；均待独立复评/L2 回填。**requirements 未执行测试/构建；不写通过。**

### 8.6 收口状态、证据索引与最终候选/L3 准备（2026-12-19，t10）

- **收口时代码 SHA**：`edda4b6d`（`fix(p24): tighten 1280 catalog management first-screen density`；父 `1a5aed68`；含 `ca7e1823` 及之前 P24 累计代码/测试）。`ca7e1823` 为 t32 复评对象（相对 `c1da1322` 仅修改 `p5-3` 旧展示断言）；`1a5aed68`/`edda4b6d` 为 t9 审计缺口的 Web 修复（受限 L0/build/31 Web/16 E2E，auditor 复评通过）。**最终候选 SHA（含本收口 docs）尚未创建**；由队长提交 P24 hunk 后确定，t11 在该 SHA 上执行一次完整 L3；工作区中 B9 打印未提交 docs 为并发任务，**不属于 P24 候选**。
- **独立评审**：t32 复评 **pass**（`.local/evidence/p24/review-r2.md`；F-01 High 与 F-02…F-07 Medium 全部关闭，F-08…F-11 亦关闭，无新增 blocker/high/medium；复评日志 `.local/evidence/p24/review/review-r2-*.log`、`repro-snapshot-r2.log`）。
- **设计理念审计**：t9 复评 **pass**，principle gap=0（`.local/p24-visual-audit.md` §0A/§10；P-01/P-02/P-03 关闭；首屏密度关闭；R-01 low 残余：操作列 96px“查看来源组详情”按钮右缘裁切 17/14px，主操作完整、详情可点，本次不修；AD-03（Diff 归属列内滚）/AD-04（待核对抽屉内滚）/AD-05（P23 历史 SHA）为 acceptable deviation；截图 `.local/evidence/p24/visual/r2/`、量测 `harness/measurements-*-r2.jsonl`）。
- **t30 最终 L2 原始数字（候选 `c1da1322`，产品代码与 `ca7e1823` 相同）**：`npm run check:preflight` exit 0（`t30-final-preflight.log`）；`npm run build` exit 0（`t30-final-build.log`）；API batch1 **104/104**（32 文件，`t30-final-api-catalog-p24.log`）+ batch2 **47/47**（17 文件，`t30-final-api-scan-p53.log`）= **151/151**；Web **45/45**（7 文件，`t30-final-web-tests.log`）；迁移 062 **5/5**（`t30-final-migration.log`：up 10 表/旧数据零改动/down 守卫含 `scan_fact_context` 5 列/零 DDL-DML/旧库 409/再 up）；impact-map **18/18**（`t30-final-impact-map-tests.log`）；目录套件 **38/38**（`t30-final-e2e-catalog.log`，含 F-01/F-02/F-04/F-05/F-06/F-07/F-10 用例）；主套件定向 **17/18**（`t30-final-e2e-main.log`）——唯一失败 `p5-3-owner-capability-catalog.spec.ts:365` 为旧展示断言漂移，修复后 `ca7e1823` p5-3 **7/7**（`t30-final2-p53.log`）；`stock-as-of -g 待确认入库` **1/1**（`t30-final-e2e-asof.log`）。最终 SHA 独立复跑：新整改 API 3 文件 **13/13**（`review-r2-api-fixes.log`）、F-06 **1/1**（`review-r2-f06.log`）、整改 Web 4 文件 **26/26**（`review-r2-web.log`）、preflight exit 0（`review-r2-preflight.log`）。L2 首轮 `5f419b0f` 的 `catalog-export-limit` 旧列断言失败已判测试漂移并修复（新列序），首败证据保留。
- **真实样本**：只读核验 `readonly/verify-samples.json`（12,950 唯一码/136 组/6 种来源品名；重量 60–324、5,187 带 .5；`weightUnit=null` raw 保留；dbWrites=0/apiCalls=0；只读哈希不变）；未写样本/开发/预览/生产库；真实单位/A 列含义/136 组与真实商品清单对照/目录货主（S0001 vs SUPP000002）**待用户确认**，不宣称真实映射率。
- **设备边界**：PDA JVM 52/52 + 编译 + Room 2→3 迁移脚本；**模拟器/instrumented/实体 M71/断电/弱网/现场未验**；PDA 离线选桶页不做（残余）；小程序无页面改动（仅只读/兼容）；不写现场通过。证据/边界 `device-report §4`、`review-r2.md` §4。
- **残余 Low（不阻断）**：① R-01 操作列按钮裁切（t9，建议后续改名“查看详情”或列宽 96→116）；② AD-03/AD-04/AD-05；③ A26/A27 设备现场未验；④ F-09 无上下文事实在“候选行为规划新增行”时也转 `line_changed`（比 A25 字面更保守，安全取舍，已入 P24-21）；⑤ F-06 `stock-as-of-p18` F-06 未入 t30 正式 L2 清单，但复评独立复跑 1/1 通过，建议 L3 包含该文件；⑥ PDA 离线选桶页不做；⑦ 真实单位/A 列/136 组对照/目录货主待用户确认。
- **最终候选与 L3 准备清单（t11 执行；本文件不预写结果）**：
  1. 候选范围：`edda4b6d` 的 P24 累计代码/测试/契约/迁移 062 + 本批 closeout docs（`P24_SPEC`/`P24_ACCEPTANCE`/`DECISION_LOG` P24 段/`IMPLEMENTATION_PLAN` P24/`PRODUCT_MASTER` P24/`TEAM_TEST_GOVERNANCE` §30/P24 相关规格注记）；**排除**工作区 B9 打印未提交 docs 与 `.local` 证据/截图。
  2. 候选冻结前：确认工作区无 P24 未提交代码/测试/迁移；确认 `ca7e1823` 之后仅 Web 密度修复（审计复评通过）与 docs。
  3. L3 命令：完整 `npm run test`；完整 `npm run test:e2e`（主/目录**分别执行、分别记录、分别判定**；`retries=0`、`workers=1`、独立临时库；先清 4313/5176/4312/5175 与 `maozhi_test_*`）；含 `stock-as-of-p18` F-06 的定向补充。同一时间一个重负载运行者。
  4. 失败处理：立即冻结 `.local/evidence/p24/l3/<轮次>/`（trace/error-context/截图/JSON/API 日志）；分类产品/测试/环境/共享状态；缩小到单 spec→单用例→`--repeat-each=5`；repeat5 不覆盖首败；修复落新 SHA 后完整重做；默认最多 2 次、第 3 次须用户批准并登记；**不继承 P23 FL 例外**；FL-09/FL-20 保持 OPEN；不写全绿；不关 FL。
  5. 结果落点：`.local/p24-test-ledger.md`、`.local/evidence/p24/l3/**`、用户报告；**L3 后不追加提交（含 docs）**；合并/推送/预览重建/应用迁移需用户另行明确批准；L3 通过 ≠ FL 关闭 ≠ 可合并。
- **A01–A35 回填摘要**：A01–A25、A28–A35 **验证通过**；A26/A27 **残余（不阻断，设备现场未验）**；A33 由 t9 审计 pass（R-01 low 残余）。逐项实现/测试/证据见 §2 表；G 全部通过（含 G-07/F-05、G-25/t31）；P 全部通过；M 全部通过（062 演练 5/5）；W 全部通过（W-09=t9）；D-01/D-05/D-07/D-08 通过，D-02/D-03/D-04 残余（仅自动化/JVM，实体未验），D-06 残余登记不变。**F-01…F-11 已关闭（t32）**。

## 9. 残余、未决与不做

| 项 | 说明 | 处置 |
|---|---|---|
| 真实重量单位/A 含义/商品清单 | 未知，不猜 | 只影响真实规则确认/业务发布；由用户/有权限系统只读提供；记录并单列 |
| 真实映射率 | 无商品清单无法核验 | 不宣称；不展示假匹配率 |
| PDA/小程序离线选桶页面 | 本批不做 | 登记残余；如需要另批 |
| 实体设备/现场验收 | 未做 | 自动化/模拟器不等于现场；不写现场通过 |
| 信息不足无法区分商品 | 界面给信息不足与补字段/修来源入口 | 不用模糊匹配/临时选择掩盖 |
| G-01 同规格偏离 >10% 标黄、G-02 全局交接登记时间 | P23 已登记既有缺口 | 本批不自动纳入；如需先补决定/规格获批 |
| 真实数据/生产 | 不接生产、不写样本库、不删历史 | 仅隔离合成与只读样本 |
| 迁移应用/预览/合并/推送 | 需用户另行明确批准 | 本批不执行 |
| R-01 操作列按钮裁切（t9） | 操作列 96px 承载“查看来源组详情”114px 按钮，1440/1280 右缘裁 17/14px；主操作完整、详情可点 | low 残余，不阻断；建议后续改名“查看详情”或列宽 96→116；本次不修 |
| AD-03/AD-04/AD-05 | Diff 归属列内滚；待核对抽屉内滚；P23 历史 SHA 展示 | acceptable deviation（t9）；不阻断 |
| 最终 L3 / 合并 | 最终候选（含 closeout docs）与完整 L3 待 t11；合并/推送/预览重建/应用迁移需用户批准 | 不写 L3 通过/全绿/可合并；不继承 P23 FL 例外 |
| F-09 保守行为 | 无上下文旧事实在“候选行为规划新增行”时也转 `line_changed` 待核对（比 A25 字面更保守） | 安全取舍，已入 P24-21；如需放宽另定，不阻断 |
| 设备现场 | A26/A27、D-02/03/04 仅自动化/JVM；模拟器/instrumented/实体/现场未验；PDA 离线选桶页不做 | 残余，不阻断；不写现场通过 |

---

## 10. 当前状态与修订记录

- **当前（2026-12-19 t10 收口）**：P24 实现、F-01…F-11 整改（P24-21/P24-22）、t32 复评 **pass**、t9 设计理念审计 **pass**（principle gap 0；R-01 low 残余；AD-03/04/05）与 t30 最终 L2 全通过（API 151/151、Web 45/45、迁移 5/5、impact 18/18、目录 38/38、主 17/18→p5-3 7/7、stock-as-of 1/1）已登记；A01–A35/G/P/M/W/D 状态已按证据回填（A26/A27/D-02/03/04/D-06 残余不阻断）。**最终候选（含 closeout docs）尚未创建；完整 L3 待 t11；本文件不写 L3 通过/全绿/可合并**；未 merge/push/重建预览/应用迁移；不继承 P23 FL 例外。历史 W0 状态（未实现/未验证）已由本收口取代。
- 修订记录：
  - 2026-12-19（t10，P24 收口，docs-only）：按 t32 复评 pass、t9 设计审计 pass、t30 L2 与 t31/t34 结果回填 A01–A35 逐项证据/状态（A01–A25、A28–A35 验证通过；A26/A27 残余不阻断；A33 由 t9 pass、R-01 low 残余）、G/P/M/W/D 矩阵、F-01…F-11 关闭；新增 §8.6 收口状态/证据索引/最终候选与 L3 准备清单；§9 补 R-01/AD-03-05/设备/L3 残余；§10 当前状态更新。只写已证实数字；**不写 L3 通过/全绿/可合并**；最终候选与 L3 待 t11；未改产品/测试/迁移、未 commit/push；未触碰 B9 print 未提交内容。
  - 2026-12-18（T1，P24 W0）：新建本文件；建立 A01–A33 追踪框架（初始未开始）、G 矩阵、权限/迁移/Web/设备验收表、L0–L3 与旧断言改写说明；只改 docs 与 `.local`。
  - 2026-12-18（t31，requirements 候选重建口径同步，docs-only）：新增 G-25（`POST /catalog/versions/{id}/rebuild` 始终基于当前 head 生成新候选；duplicate 查询排除被重建版本自身、不因内容与自身/历史一致返回 duplicate；非重建上传同内容其他版本重复仍 `duplicate=true, version=null, matchedVersionId`；重建候选 workflow_stage 按解析/映射结果非 stale、旧候选保留、不移动 head；审计 `rebuildOfVersionId`；幂等标记区分；t31 用例在 `catalog-p24-review-fixes.test.ts`）；F-04 证据补重建场景；同步 `P24_SPEC` §8.1/§8.2 与 `DECISION_LOG` P24-22；只改 docs 与 `.local`，未改代码/测试、未跑测试/构建、未 commit/push。
  - 2026-12-18（t27，requirements 评审整改规格回写，docs-only）：按 `review.md` F-01…F-11 增 §8.5 评审整改追踪（F-01…F-11 整改口径/证据/状态，状态不预写通过）；A07/A25/A34/A35/P-02/P-06/P-07 补 F 整改要点；§8.4 关联 L2 复跑与新测试项（评审复跑 web-lists-p18/stock-as-of-p18 14/14，requirements 未执行）；后续按 t24（F-05 预演/`confirmKeyMigration`）、t25（F-06/F-07/F-09 自动关闭）、t26（F-02/F-04 UI/F-10）、t28（F-07 UI）实际代码补齐，并新增 G-07/W-11/W-02/W-05 验收要点；F 表证据/测试报告（`catalog-p24-review-fixes.test.ts` 6/6、`p24-review-workflow.test.ts` 3/3、`catalog-p24-key-migration.test.ts` 3/3、`stock-as-of-p18` F-06 1/1）已登记待复评；t29 F-05 UI 待收尾；只改 docs 与 `.local`，未改产品/测试/迁移、未跑测试/构建、未 commit/push。
  - 2026-12-18（t22，requirements 规格同步，docs-only）：按用户 2026-12-18 商品编码澄清与 t19/t20/t21 实现回写——新增 A34（库存综合搜索“商品编码”：字段键 `productCode` 固定可见可用、只匹配非内部 UUID 的 `master_products.code`、不匹配内部 UUID/货主编码、占位/标签/chip/高亮、`keyword` 不变）与 A35（目录映射“系统商品编码”与快照：候选 `code_exact`、模板 `systemProductCode`、唯一性/冲突/空规格/跨货主/停用/内部 UUID 拒绝、`product_code_snapshot` 入摘要/差异/查询/模板/导出/down 守卫）；A03/A05/A07/A08/A18 补商品编码/快照要点；新增 G-24（旧“不匹配内部 code”规则/断言显式改写并登记）；M-01/M-04/M-05 补 `product_code_snapshot` 列与 down 守卫；只改 docs 与 `.local`，未改产品/测试/迁移、未跑测试/构建、未 commit/push。
  - 2026-12-18（t18，requirements 规格同步，docs-only）：按 backend-core t17 实际实现回写——A01/A02 补纯解析入口 `parseP24CatalogFile`/`previewP24CatalogFile`（`weightUnit=null`、XLSX 4 列无表头或 `format='whitespace_txt_v1'`、只读不写库）；A14 扩为“单位未确认可保留草稿、不换算/不判 100g、语法非法/零/负仍拒、候选/映射/模板可用、reference/scan_ready 发布 422 `CATALOG_WEIGHT_UNIT_UNKNOWN`、补单位重建/发布成功”；G-02/G-05/G-16 补未知单位草稿行为；新增 G-23（未知单位草稿与补单位重建全流程）；M-01/M-04/M-05 补 `weight_tonnes` 可空/`catalog_entry_weight_tonnes_chk`/DROP `catalog_entries_chk_1`/down 守卫 `weight_tonnes IS NULL`/down 恢复 NOT NULL 与原 CHECK；§8.4 迁移命令行同步。只改 docs 与 `.local`，未改产品/测试/迁移、未跑测试/构建、未 commit/push。
  - 2026-12-18（t16，requirements 规格同步，docs-only）：按 `apps/api/src/features/catalog/p24-routes.ts`/`p24-openapi.ts`/`docs/api/openapi.json`/`ENDPOINTS.md` 与 062 实际实现核对——M-01 标 `catalog_templates.selection_json`、新增 M-10（selection_json 内容/复现/不参与硬校验）；新增 G-22（模板选择上下文）、P-08（实际 API/权限/渠道一致）、D-08（`GET /outbound/{id}/bucket-options` 对 web/pda/miniapp 在线渠道开放、只读不写库存/不新增离线选桶）；G-05/G-21 补选择上下文与任务列表；§8.4 迁移命令行列 M-01…M-10。只改 docs 与 `.local`，未改产品/测试/迁移、未跑测试/构建、未 commit/push。
  - 2026-12-18（t12，requirements 规格同步，docs-only）：按已落地 `apps/api/migrations/062_p24_barcode_catalog.up.sql` 与 `apps/api/src/db/p24-migration.ts` 同步——A17/A22/A28/G-11/G-13/G-15 加入 `catalog_entry_review_marks.reason_code` 8 值与 `scan_fact_conflicts.reason_code` 2 值；M-01 列 10 表；M-04 写全 down 守卫（含 `scan_fact_context` P24 快照列）；M-05 约束/外键；新增 M-08（原因码 CHECK/索引 `catalog_review_mark_owner_status`）、M-09（`weight_grams` 正整数/100g、`weight_unit`、`catalog_versions` 枚举/摘要 CHECK 与新 FK）；§8.4 迁移命令行同步 M-01…M-09。只改 docs 与 `.local`，未改产品/测试/迁移、未跑测试/构建、未 commit/push。

## 11. 合并、推送、预览与 L3 R2 原始结果（2026-12-19，用户指示）

- **用户指示**：在已报告 L3 R2 仅剩既有 FL-09 OPEN、L3 未判定通过后，用户明确要求“合并、推送、重建预览”。本批按该指示执行；FL-09 保持 OPEN，不关闭、不写全绿、例外仅本次且不自动延伸/不继承后续批次。
- **合并与推送**：候选 `695e7a04`（分支 `codex/p24-barcode-catalog`）以 `--no-ff` 合并 master **`02cf8092`**（父 `06d64be3` + `695e7a04`），本收口 docs 提交后 push master；不合并/推送其他分支。
- **L3 R1（`2a34b4f1`）未通过**：完整单测 **1202/1204**（2 条旧迁移回退测试夹具未清 P24 快照 = 测试侧；守卫符合 062 合同）；主 E2E **749 pass/1 fail**（`p24-stock-search` 共享库断言过窄 = 测试侧）；目录 **38/38**；证据冻结，未重跑同 SHA。
- **L3 R2（`695e7a04`，第 2 次/默认最后一次）未通过（仅 FL-09）**：完整 `npm run test` **1204/1204 pass**（74.1m）；完整 `npm run test:e2e` 主套件 **749 pass/1 fail**（`list-ux-a-resize.spec.ts:50` inbound longtask **53ms > 50ms**；FL-09 既有 OPEN；隔离 `--repeat-each=5` **1 passed/4 failed**），目录套件 **38/38**；无新增 FL；未关闭 FL；未改阈值/断言/retries/sleep/fixme；未重跑同 SHA、未跑第 3 次。
- **预览**：重建到 master 当前 HEAD（本收口 docs 提交）；实际库 `maozhi_preview_ee33f6c8441a55c0`；迁移 062 已应用；账号 `owner`（cloned-demo-account，凭据见 `.local/demo-access.txt`，不回显）。
- **三个结论**：① 代码/L2/复评/设计审计完成，**L3 未通过**（仅 FL-09）；② **FL-09 保持 OPEN**，无新增 FL；③ 用户已明确指示合并/推送/重建预览，**不合并后续批次**；本记录不把 L3 写成通过、不把 FL-09 写成关闭。
- **残余**：R-01 low（操作列按钮裁切 17/14px）、AD-03/04/05；A26/A27、D-02/03/04/D-06 设备现场未验；PDA 离线选桶页不做；真实单位/A 列/136 组商品对照/目录货主待确认；B9 打印继续独立任务。
