# P3-0c 撤销/更正业务日期实现验收记录（P3_0C_ACCEPTANCE）

> 状态：**已按用户授权以 `--no-ff` 合并 master：merge `b1e95db`（代码 HEAD `3b657db`，origin/master 同步）；合并后收尾在 `codex/p3-0c-closeout`（仅 docs/.dsh）**。原分支 `codex/inventory-corrections`（起点 `master@359519a`），提交 `c0cf5f0`（t5 文档治理）→ `04052c3`（t6 主/目录套件独立执行）→ `1f1f738`（t1 撤销/更正业务日期 API）→ `a5c152c`（t2 Web 日期选择 + as-of 刷新）→ `a7f08ff`（t4 前置：A/B/C 修复）→ `3b657db`（t4 收口文档）；t3 独立验证与评审 **verdict=pass**；t4 收口（本记录/台账/`.dsh`/L3）。
> 规格：实现口径登记在 [DECISION_LOG.md](../../DECISION_LOG.md)「P3-0c 撤销/更正业务日期」；`REPORT_SPEC` §11.4、`DOMAIN_RULES` §2.2/§2.3/§5.1；验收口径本记录优先于页面示例。
> 口径优先级：`AGENTS.md` → `DOMAIN_RULES.md` → `REPORT_SPEC` → 本记录。

## 1. 本批理解（开工前结论）

- **只做「撤销/更正记到哪天」**：撤销（单笔/批量）与数量更正请求增加**可选** `effectiveBusinessDate`；缺省=原单据/原流水业务日（该单全部库存流水的最晚日，绝不用今天），允许用户改选合法非未来日期；只改本次反向/差额流水的 `stock_journal.effective_date`，不改库存数量、单据头与原始流水；审计记 before/after 日期与来源；截止库存/as-of 随新日期重算。
- **必须守住**：库存数量只按撤销/更正本身增减；原始流水逐字段不变、库存行数不变；单据头/发货记录不改；未来与非法日历日 422 且零写入；同键同正文幂等、同键改日期 409；权限仍为登录 + Web 同源（不新增 RBAC）；F1 与 039 回填口径一致（039 不改）；无 schema 变更、无新迁移；不写样本库；不合并 master。
- **明确不做**：P3-0d 月度关账/快照/重述；多用户/角色权限；P2-6 导入；B9 打印；默认报表归期不变。

## 2. 交付清单

| # | 内容 | 主要文件 |
| ---: | --- | --- |
| 1 | **契约**：`lifecycleCommandSchema`、`batchReverseCommandSchema`、`correctionInputSchema` 增可选 `effectiveBusinessDate`（`z.iso.date`，非法日历日 422）；只读预览/摘要增 `effectiveBusinessDate`、`effectiveBusinessDateBasis`、`originalEffectiveDates`（更正摘要另有 `documentEffectiveBusinessDate` 与逐行/逐批次日期） | `packages/contracts/src/{document-lifecycle,corrections}.ts`、`apps/api/src/features/{document-lifecycle,corrections}/*` |
| 2 | **归属日解析**：撤销缺省=该单全部库存流水（确认 + 数量更正）最晚 `effective_date`，回退单据有效业务日、再回退操作日；更正缺省=被更正原行确认流水归属日（多行取最晚、只算差额≠0 行）；显式日期校验合法日历日且不晚于上海今天；未改日期时审计 before 用默认口径（`defaultDate`），避免 before≠after 误读 | `apps/api/src/features/inventory/effective-date.ts` |
| 3 | **写入**：`StockChange.effective` + `postInboundLines/postPreparedInventory/postInventory` 的 `effective` 覆盖；只给本次反向/差额流水写归属日；不增删原始流水、不改数量 | `apps/api/src/features/inventory/posting.ts`、`document-lifecycle/execute.ts`、`corrections/create.ts` |
| 4 | **审计与幂等**：撤销/更正审计 before/after 记 `effectiveBusinessDate`、`effectiveBusinessDateBasis`（`original_journal`/`document_business_date`/`user`/`operation`）、`effectiveBusinessDateSource`、`originalEffectiveDates`；payload 含新字段，同键同正文重放、同键改日期 409 | `execute.ts`、`corrections/create.ts`、`shared/idempotency.ts` 调用点 |
| 5 | **批量撤销**：接受统一可选日期，留空逐单回退 | `apps/api/src/features/document-lifecycle/batch-reverse.ts` |
| 6 | **F1/日期更正统一**：`outbound.confirm` 归属日=最新日期更正 > 发货批次 `business_date` > 单据日期（`inbound.confirm`=最新更正 > 单据日期），与 039 回填一致；日期更正同步移动该单 confirm 与**数量更正**流水（只改归属日） | `effective-date.ts`、`date-corrections/create.ts` |
| 7 | **Web**：撤销/更正/批量撤销抽屉显示原业务日并可改选（禁未来），未改选不显式传参；更正抽屉缺省按「差额≠0 行」计算（与服务端同口径）；提交后失效 `asOf` 查询键刷新截止库存 | `apps/web/src/features/{document-lifecycle,corrections,business-date}/*` |
| 8 | **测试与生成物**：API 新增 `inventory-booking-date.test.ts`（9 例）；更新 P3-0a/P3-0b 旧断言；E2E 新增撤销/更正各 1 例（1440/1280 截图）；`npm run openapi` 重生成 `docs/api`；`.dsh` 同步 | `apps/api/tests/*`、`tests/e2e/{document-lifecycle,corrections}.spec.ts`、`docs/api/*`、`.dsh/*` |

## 3. 本批定稿口径

- **缺省归属日**：撤销 = 该单全部库存流水（确认 + 数量更正）的**最晚** `effective_date`；无流水回退单据有效业务日（最新日期更正 > 头表 `business_date`），再回退操作日；**绝不用今天**。更正 = 被更正原行的确认流水归属日（多行/多批次取最晚，只对差额≠0 的行）。取最晚可保证「截止该日净额归零/已更正」；更早截止日保留当日历史事实。
- **显式改选**：合法日历日 + 不晚于上海今天，否则 422 且零写入；只作用于本次新增反向/差额流水。`effective_date_source` 仍写 `business_date`（039 CHECK 仅三值，不扩枚举），审计 `basis=user` 区分用户选择。
- **审计**：before/after 同时给日期、basis、source 与原日期列表；未改日期时 before=after（同口径同日），不会误读为改过日期。
- **F1 统一**：出库确认归属日改为「最新日期更正 > 发货批次日期 > 单据日期」，与 039 回填口径一致（039 未改）；日期更正同步移动该单数量更正流水，as-of 净额一致。
- **迁移与派生列边界**：无 schema 变更、无新迁移；039 的 down/up 重迁移对撤销/更正流水仍按 P3-0a「操作日」回填（派生列，不改数量/库存），与运行时默认不同（`AUDIT_FINDINGS` AF-P3-0C-2）。
- **隔离**：默认库存/报表口径、单据头、发货记录、原始流水与库存数量不变；`stock` 仅按撤销/更正的业务增量变化。

## 4. 验证证据

| 项目 | 命令 | 结果 |
| --- | --- | --- |
| 类型检查/构建（L2） | `npm run build` | **exit 0**（严格 typecheck + Web 构建；t4 在 `a7f08ff` 执行） |
| L0 静态预检 | `npm run check:preflight` | **exit 0**（文案 0 命中、设计 token 新增 0、裸 DOM title 0） |
| 新增 API 用例 | `npx tsx --test apps/api/tests/inventory-booking-date.test.ts` | **9/9 pass**：默认原日≠今天、显式今天/上月日、未来与非法日历日 422 零写入、原流水/库存条数不变、多批次 as-of、**确认+后记更正后撤销逐日非负**、F1、日期更正移动更正流水、同键幂等/409、批量日期 |
| 受影响 API 回归 | 定向批次（inventory-effective-date、stock-as-of、corrections、lifecycle、multi-shipment、shipment-correction、report/migration 等 30+ 文件） | **全部 pass**（t1/t2 复跑；t4 在 `a7f08ff` 复跑核心 8 文件与 P3-0a/P3-0b 断言） |
| 受影响 E2E（L2） | `npx playwright test` 8 个 spec（document-lifecycle、corrections、stock-as-of、business-date、date-corrections、b6b-step3、multiple-shipments、shipment-corrections） | **23 passed（2.6m），exit 0**；含 t2 新增撤销/更正 P3-0c 用例（1440/1280 截图 `.local/evidence/p3-0c-*`） |
| t3 独立验证 | 完整 `npm run test` + `check:preflight` + `build` + 受影响 E2E 9 spec | 2026-12-01 @ `a5c152c`：**799/799 pass（29m43s）**、preflight/build exit 0、**25/25 pass（2.8m）**；评审 **verdict=pass**（F-A/B/C 已在 `a7f08ff` 修复，F-D/E 由 t4 登记/补齐）；证据 `.local/evidence/p3-0c-review/`（不进 Git） |
| **完整 `npm run test`（L3，t4）** | `npm run test` | **800/800 pass，exit 0（29m34s，1774157 ms）**；含 API（含新增 `inventory-booking-date` 9 例与受影响 30+ 文件）+ 小程序 + design token/文案/impact-map 单测；日志 `.local/evidence/p3-0c-l3/api-test.log`（`a7f08ff`） |
| **完整 `npm run test:e2e`（L3，t4）** | `npm run test:e2e` | **主套件 393/393 passed（46.7m，2800.2s）+ 目录套件 20/20 passed（4.8m，288.0s），exit 0，无 retry、flaky=0**；`a7f08ff`；日志 `.local/evidence/p3-0c-l3/{e2e.log,e2e-main.log,e2e-catalog.log,e2e-summary.json}`，主套件 JSON 报告 `.local/evidence/p3-0c-l3/e2e-main-report.json`；FL-11 未复现（保持 OPEN） |

- 证据：`.local/evidence/p3-0c-l3/`（L3 日志与套件汇总，不进 Git）、`.local/evidence/p3-0c-review/`（t3）、`.local/evidence/p3-0c-*`（E2E 截图）；`.local/e2e-artifacts/suites/` 为运行器产物。
- **未写开发样本库** `maozhi_dev_sample`；全部测试使用独立临时库（`maozhi_test_*`），正常结束回收。

## 5. 证据边界与已知边界

- **L3 SHA**：完整 test/E2E 在 `a7f08ff`（代码 SHA）执行；其后仅 docs/.dsh/OpenAPI 提交（收口 `3b657db`）与合并 `b1e95db`，无产品代码变化，按「L3 后代码有改则重跑受影响 E2E」不再重跑。
- **FL-11**：既有 `reports-charts` turnover 时序 flake 仍 **OPEN**（`E2E_FLAKE_LEDGER`）；本批 L3 若未复现只记录「未复现」，**L3 通过 ≠ FL-11 关闭**。
- **039 down/up 差异**：见 §3 与 AF-P3-0C-2；不声称 down/up 后仍保留 P3-0c 运行时归属日。
- **显式日期来源**：`effective_date_source` 不新增枚举，用户选择与单据业务日期同为 `business_date`，只能靠审计 basis 区分（AF-P3-0C-1）。
- **更正抽屉多行缺省**：已按差额≠0 行计算（`a7f08ff`），现有 E2E 为单行场景，多行出库缺省日无专门 E2E（AF-P3-0C-3）。
- 仅本地合成数据与 Chromium E2E；不代表实体设备或生产验收。

## 6. 未做与后续

- 不做 P3-0d 关账/快照/重述、多用户/RBAC、P2-6 导入、B9 打印；默认报表归期不变（仍按入账日）。
- 已按用户授权以 `--no-ff` 合并 master：merge `b1e95db`（parents `359519a` + `3b657db`），代码 HEAD `3b657db`，origin/master 同步；合并后收尾在 `codex/p3-0c-closeout`（仅 docs/.dsh）。不写样本库。
- 后续如需 down/up 与运行时口径完全一致，须单独迁移批改 039 回填条件并补「回填前后逐业务日 as-of 一致」用例。
- 预览库（`.local/mysql/fixed-preview.json`）迁移状态与本批无关，仍按 P3-0a 遗留处理。

## 7. t3 发现与处理（verdict=pass）

| # | 级别 | 观察 | 处理 |
| --- | --- | --- | --- |
| F-A | medium | 撤销缺省只取 confirm 流水；若已有记到更晚日期的数量更正，撤销记到更早确认日会使 as-of 在两者之间为负（实测确认 11-30 +1、更正 12-01 +1、撤销默认 → as-of 11-30 = −1 包） | **已修复（`a7f08ff`）**：撤销缺省改为该单全部流水（confirm + 数量更正）最晚日；新增「确认+后记更正撤销后 as-of 逐日非负」用例 |
| F-B | low | 未改日期撤销时审计 before 取最早日、after 取实际（默认最晚），before≠after 易误读为改过日期 | **已修复（`a7f08ff`）**：resolution 增 `defaultDate/defaultBasis/defaultSource`，before 用缺省口径；未改日期时 before=after |
| F-C | low | 更正抽屉缺省按全行计算，服务端按变动行；多行只改一行时界面默认与实际记账日可能不同 | **已修复（`a7f08ff`）**：抽屉按差额≠0 行计算缺省并回退全行；覆盖边界见 AF-P3-0C-3 |
| F-D | low | 显式用户日期复用 `source='business_date'`，靠审计 basis=user 区分 | **已登记**：`DECISION_LOG` P3C-2/规则③、`REPORT_SPEC` §11.4、AF-P3-0C-1 |
| F-E | low | DECISION_LOG/规格/验收/.dsh/OpenAPI 未更新 | **已补齐**：本记录、`DECISION_LOG`「P3-0c」、`REPORT_SPEC` §11.4、`DOMAIN_RULES`、`PRODUCT_MASTER`、`IMPLEMENTATION_PLAN`、`AUDIT_FINDINGS`、`.dsh`、`npm run openapi` |

## 8. 修订记录

- 2026-12-01：新建（t4 收口）。分支 `codex/inventory-corrections`（起点 `master@359519a`），提交 `c0cf5f0`→`04052c3`→`1f1f738`→`a5c152c`→`a7f08ff`→`3b657db`；t3 评审 pass；t4 前置 A/B/C 修复后 L2 build + 受影响 E2E 23 passed；L3 在 `a7f08ff`：完整 test **800/800**、完整 E2E **主 393 + 目录 20**（exit 0、无 retry、flaky=0）。**已按用户授权以 `--no-ff` 合并 master：merge `b1e95db`（代码 HEAD `3b657db`，origin/master 同步）**；合并后收尾在 `codex/p3-0c-closeout`（仅 docs/.dsh）。
