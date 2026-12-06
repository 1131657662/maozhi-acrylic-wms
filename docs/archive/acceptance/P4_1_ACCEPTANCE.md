# P4-1 Web 出库作业清单 + 三端共用 API — 验收记录

> 批次：P4-1（042 后首个 Web 功能批；三端共用 API 在此批定义，PDA/小程序接入属 P4-2）。迁移 **043**。分支 `codex/p4-1-work-list`（起点 `master@c08029a`）。
> 状态：**已按用户批准以 `--no-ff` 合并 master：merge `ee6480f`（parents `c08029a` + `d8336b1`）；代码 HEAD `d8336b1`；origin/master 同步 `ee6480f`；合并后收尾 `codex/p4-1-closeout`（仅 docs/.dsh）**。代码提交 `63dc7ad`（t1 043/契约/API）→ `9d414db`（impact-map）→ `21207d8`（docs）→ `28e925c`（t2 Web）→ `a5fa76f`（t4 修 t3 F1–F3）→ `1074092`（L3 首轮失败修复：迁移回退链随 043 补一次 down）；t3 独立验证与评审 **verdict=pass**（HEAD `28e925c`）；L3 在 `274a460` 执行一次，最终代码 HEAD `d8336b1`（L3 后仅 docs 回填）。L3 记录见 §5，合并与预览见 §7。
> 日期：2026-12-02。评审链：t1（模型/API）→ t2（Web 交互）→ t3（独立验证与评审 pass，F1–F4 low；F1–F3 由 t4 修复，F4 转 P4-2 待定）→ t4（收口：F1–F3、验收/台账/.dsh/L3）→ 用户批准合并 `ee6480f` → t5（合并后收尾：状态/预览/FL-09，仅 docs/.dsh）。
> 关联：规格 [WEB_UX_SPEC.md](../../WEB_UX_SPEC.md) §7.1「首版 P4-1 作业清单」、[DEVICE_ENDPOINT_SPEC.md](../../DEVICE_ENDPOINT_SPEC.md) §5.1；决策 `DECISION_LOG`「P4-1 出库作业清单 043 与三端共用 API」P4A-1…10；批次表 `IMPLEMENTATION_PLAN` 首版出库作业批次；`.dsh/features/work-list.md`。

## 1. 交付范围

| 项 | 内容 | 归属 |
|---|---|---|
| **043 迁移** | `outbound_work_sessions`（`order_id`+`attempt_no` 唯一、`version`、open/closed）、`outbound_work_items`（会话/单据/行/行号快照、货主/商品/型号/批次/等级快照、条码原文或具体单件净重+件数、来源端/录入方式/同步状态、active/revoked/replaced、替换关系、幂等键、原始扫码 UUID、撤回人/时间）、`outbound_work_events`（变更历史）；9 条库层 CHECK、索引、FK（单据/行/货主/会话）；down 有数据拒绝、可再 up | t1/t4 |
| **契约** | `packages/contracts/src/work-list.ts`：作业清单/清单项/事件/写入结果、加项/撤回/换包/整单保存输入、来源/录入方式/件重来源/业务状态/同步状态枚举与中文标签、错误与文案常量、上限常量；审计动作 `work-list.create/add/remove/replace/save` | t1/t4 |
| **共用 API** | `GET /outbound/{id}/work-list`（可 `?sessionId=`）、`GET /outbound/{id}/work-sessions/{sessionId}`、`POST /outbound/{id}/work-sessions`（默认复用当前 open 作业次，`newAttempt=true` 开下一作业次）、`POST .../items`、`DELETE .../items/{itemId}`、`POST .../items/{itemId}/replace`、`POST .../save`；web/pda/miniapp 同路径，Web 同源写、PDA/小程序 Bearer，写请求 `Idempotency-Key` 必填 | t1 |
| **Web** | 出库详情新增「本次作业清单」区块（不新增路由/侧栏）：按商品行加入、手输条码从已发布目录核对这一包、无条码按行型号/批次/等级填具体件重+件数；新增/撤回/换包暂存后整单保存（带版本）；409 保留暂存并刷新核对；「重开核对」读服务端清单；「变更痕迹」显示操作人/时间/替换关系；提示未确认发货前不扣库存；发货后只读 | t2 |
| **测试/证据** | 043 迁移测试 1 例、作业清单 API 测试 3 例（含 A/C→B、重传不复活、件重换包、失败回滚、并发 409、审计字段）；Web E2E `outbound-work-list` 5 例（1440/1280 截图、零横向溢出）；impact-map 登记；库存/流水/发货记录指纹零变化 | t1/t2/t4 |
| **收口** | t3 发现 F1–F3 修复（审计 productName/reason、文案集中 copy.ts、删死代码）；F4 转 P4-2 待定；验收/台账/.dsh；L3 | t4 |

明确不做：PDA/小程序页面与离线队列（P4-2）；件重桶库存/按桶扣减（P3-3b）；出库确认扣减口径（P4-4，本批未改）；拣货任务/纸单编号；历史单据迁移；合并 master。

## 2. 提交链（分支 `codex/p4-1-work-list`，起点 `master@c08029a`）

| 提交 | 内容 |
|---|---|
| `63dc7ad` | t1：043 迁移/契约/API/审计动作 + 测试（A/C→B、重传不复活、件重换包、失败回滚、并发 409、库存/流水指纹零变化）+ OpenAPI/ENDPOINTS + `DECISION_LOG` P4A-1…7、`WEB_UX_SPEC` §7.1 实现口径 |
| `9d414db` | t1：impact-map 登记 `apps/api/src/features/work-list/`（避免 L1 fail closed） |
| `21207d8` | t1：条码唯一范围校正为「同一出库单（含分次作业）」 |
| `28e925c` | t2：Web 作业清单区块与暂存/保存/重开/痕迹；行号改 `line_position`（1 起，历史 0 归 1）；E2E 5 例；impact-map 增补 `apps/web/src/features/work-list/`；`DECISION_LOG` P4A-8 |
| `a5fa76f` | t4：F1 审计补 `productName`、replace 补 `reason` 并入 audit-registry；F2 items/lines/history/件重弹窗中文改走 copy.ts；F3 删 `itemStatusText` 死代码；单测补审计断言 |
| `1074092` | t4：L3 首轮失败修复——042/039/038/037/036 五组迁移回退链先回退 043 空表再回退原目标（`migrateDown` 每次只回退一个迁移）；定向 20/20，未改产品代码、未放宽断言 |
| `0cd9964`、`274a460`、`d8336b1` | t4 收口 docs：验收/L3 回填、`IMPLEMENTATION_PLAN` P4-1 与 P2-6→044、`PRODUCT_MASTER`、`DECISION_LOG` P4A-9、`AUDIT_FINDINGS` AF-P4-1、`E2E_FLAKE_LEDGER` R15、`.dsh`（docs-only） |
| **merge `ee6480f`** | **用户批准后 `--no-ff` 合并 master**（parents `c08029a` + `d8336b1`）；origin/master 同步 `ee6480f`；合并后收尾 `codex/p4-1-closeout`（仅 docs/.dsh） |
| 本记录提交（t5） | 合并后收尾 docs：写入 merge `ee6480f`/代码 `d8336b1`/L3 `274a460`、预览 043 已应用与库存指纹、FL-09 保持 OPEN、P4-2→P3-3b 与 P2-6 044；不改代码、不再合并 |

### 2.1 t3 评审结论与本批处理

| 项 | 结论 | 处理 |
|---|---|---|
| t3 独立验证与评审 | **verdict=pass**（HEAD `28e925c`；自写迁移探针、10 组 API 场景、Web E2E 5/5、回归 6/6、L0/build/openapi 零 diff） | — |
| F1 审计字段 | 低：add/replace 未传 `productName`，replace 未传 `reason` | **t4 `a5fa76f` 已修**：add/remove/replace 审计带 `productName`，replace 带 `reason` 并在 registry 声明；单测断言操作日志 after_json |
| F2 内联中文 | 低：items/lines/history 与件重弹窗有中文字面量绕过 copy.ts | **t4 `a5fa76f` 已修**：型号/未批/待保存/保存后显示/占位横线/计划包吨/千克单位全部走 `copy.ts` |
| F3 死代码 | 低：`format.ts itemStatusText` 未使用 | **t4 `a5fa76f` 已删** |
| F4 历史作业次 | P4-2 口径：Web 只用 `newAttempt=false`；PDA/小程序开下一作业次后，上一作业次有效项在 Web 无入口，且跨作业次条码唯一不能重加 | **不在 P4-1 扩**；写入 `DECISION_LOG` P4A-9 与 `.dsh`，P4-2 需定义「历史作业次查看/汇总 + 跨次唯一」 |

## 3. 功能验收清单

| # | 验收项 | 结果 | 证据 |
|---|---|---|---|
| 1 | 043 up/down/再 up：三表按依赖顺序建删、`(order_id,attempt_no)` 唯一、9 条 CHECK（100g 件重、条码⇒件数=1、status/sync/source/entry/weight_source 枚举、grade⇒batch、scan_fact⇒barcode）、有数据拒绝回退 | 通过 | `work-list-migration.test.ts` 1/1；t3 自写迁移探针（有数据 `migrateDown` 拒绝且表与 043 applied 保留、清空后 events→items→sessions 逆序删除、二次往返无错） |
| 2 | 创建/读取清单：同一出库单默认复用当前作业次；`newAttempt=true` 结束当前次并开下一作业次，旧清单可读；`?sessionId` 读取指定作业次；无会话返回 `session=null` 且不泄露跨单数据 | 通过 | `work-list.test.ts`「撤回复用…新作业次保留旧清单」；t3 跨单 sessionId 探针 |
| 3 | 加项：有包装条码件数=1、重量取目录或既有扫码事实；无条码必须具体单件净重（100g 整数倍）+件数；批次/等级取行快照（无批号=无等级）；未知条码 422、跨单行 422 `LINE_NOT_IN_ORDER`、跨单事实 422 `FACT_ORDER_MISMATCH` | 通过 | `work-list.test.ts` 三例；t3 独立探针 |
| 4 | 撤回/换包：任意项可撤（非仅最后一条）；撤回保留原项/操作人/时间/原因；换包同事务原项 `replaced`+新项 `active` 互记关系；305.5→306.0 件重换包；同条码/同扫码事实换包 422 `WORK_ITEM_UNCHANGED` | 通过 | `work-list.test.ts`「305.5→306.0」；E2E 第 3 例；t3 探针 |
| 5 | 重传不复活：同扫码 UUID 或同 `client_key` 重传返回 `active=duplicate`、已撤回/替换=`not_active`，不新增行；链接 `scan_facts` 时撤回写 `revoked_at/revoked_by`（`COALESCE` 保留首次撤回人）；同一出库单同条码仅一条有效项 | 通过 | `work-list.test.ts`（`P4_1_LIST retry_A=not_active items=3`、`P4_1_REVOKE fact_revoked_by=owner`）；E2E 第 2 例（PDA A/C→Web 换 A 为 B→重开 B/C、A 晚到不复活） |
| 6 | 整单保存/冲突：带 `session.version`，不符 409 `WORK_LIST_CONFLICT`（中文提示、`data.version`）且零写入；多个操作中任一失败整次回滚（版本/项数/事件不变）；同键幂等重放返回同一结果 | 通过 | `work-list.test.ts` 并发 200+409、失败替换版本不变；t3 多 op 回滚探针；E2E 第 4 例（409 保留暂存） |
| 7 | 三端来源：`source` 由会话渠道落库（web/pda/miniapp）；PDA Bearer 可写且 `source=pda`；Web 写需同源、PDA/小程序用 Bearer；无 `Idempotency-Key` 422、无 Origin 403、坏 Bearer 401 且零写入 | 通过 | `work-list.test.ts` PDA 登记 A/C；t3 独立探针 |
| 8 | 库存/流水零变化：清单全程改 `stock`/`stock_journal`/`outbound_shipments` 为 0、`outbound_orders.revision` 不变；只有 Web 人工确认发货才扣库存；发货后清单只读 409 `PLAN_CLOSED` | 通过 | `work-list.test.ts` 库存/流水指纹 `deepEqual`；E2E 第 1/2/5 例；t3 全程指纹探针 |
| 9 | Web 交互：区块位置（单据操作之后）、按行加入、目录核对条码、无条码件重、暂存/保存/重开、409 保留暂存、痕迹列、未确认提示、发货后只读；不新增路由/侧栏 | 通过 | E2E `outbound-work-list` 5/5；`outbound-object` 几何回归（首屏阅读顺序不变）；截图 1440/1280 零横向溢出 |
| 10 | 行号口径：`line_no = outbound_lines.line_position`（1 起，历史 0 归 1），界面两位显示；作业项跟随 | 通过 | `store.ts` `lineNoOf`；`work-list.test.ts`、E2E 断言 01/02 |
| 11 | 审计：`work-list.create/add/remove/replace/save` 落库；add/replace 含 productName，replace/remove 含 reason（F1 修复） | 通过 | `work-list.test.ts` 审计 after_json 断言；t3 探针 |
| 12 | 文案/静态：新组件中文集中在 `apps/web/src/features/work-list/copy.ts`（F2）；无死代码（F3）；`check:copy` 0 命中、新增 token 违规 0、裸 DOM title 0 | 通过 | `npm run check:preflight` exit 0 |
| 13 | 影响映射：`apps/api/src/features/work-list/` 与 `apps/web/src/features/work-list/`、新 E2E 均已登记；`test:e2e:impact --base=origin/master --dry-run` 可解析全部路径 | 通过 | `tests/e2e/impact-map.json`；impact 单测 18/18 |
| 14 | L3 合并门禁：完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别） | 见 §5（单测 842/842；主套件 406/407，唯一失败 FL-09 已接受环境例外；目录 20/20） | — |

## 4. 定向验证证据

| 命令 | 结果 |
|---|---|
| `npx tsx --test apps/api/tests/work-list.test.ts` | **3/3 pass**（P4_1_LIST / P4_1_WEIGHT / P4_1_REVOKE；含审计 productName/reason） |
| `npx tsx --test apps/api/tests/work-list-migration.test.ts` | **1/1 pass**（up=3tables、down=0tables、reup=3tables） |
| `npx tsx --test apps/api/tests/scan-workbench.test.ts apps/api/tests/scan.test.ts apps/api/tests/plans.test.ts apps/api/tests/confirm.test.ts apps/api/tests/http.test.ts` | **18/18 pass**（清点/确认/建单/HTTP 边界无回归） |
| `npx playwright test tests/e2e/outbound-work-list.spec.ts` | **5/5 pass**（条码+件重加入/重开零库存；PDA A/C→Web B→重开 B/C 且 A 晚到不复活；305.5→306.0 换包与撤回痕迹；并发 409 保留暂存；发货后只读） |
| `npx tsc --noEmit -p apps/api`、`npm run typecheck` | exit 0 |
| `npm run build` | exit 0 |
| `npm run check:preflight` | exit 0（`check:copy` 0、tokens 新增 0、裸 title 0） |
| `npm run openapi` | 重新生成 `docs/api/openapi.json`/`ENDPOINTS.md`，含 7 条 work-list 接口 |
| `npx tsx --test scripts/e2e-impact/*.test.ts` | 18/18 pass |
| `npm run test:e2e:impact -- --base=origin/master --dry-run` | exit 0（全部路径可映射；因 contracts/migrations 映射 all，L1 选集=全部 spec） |

Web 截图（`.local/evidence/work-list/`，不进 Git）：`entry-1440/1280`、`replace-1440/1280`、`traces-1440/1280`、`conflict-1440/1280`、`conflict-cleared-1440/1280`、`dialog-barcode`、`traces-history`、`readonly`。

## 5. L3 验证（收口 docs 提交，一次）

**首轮尝试（`0cd9964`，不通过，已作废）**：完整 `npm run test` **835/842**，7 条失败全部是迁移测试把 042 当最新迁移、少调用一次 `migrateDown`（`migrateDown` 每次只回退一个迁移）：

| 失败用例 | 位置 |
|---|---|
| 042 空库 up/down/up；042 有批次/等级/件重时拒绝回退 | `line-batch-grade-migration.test.ts` 2 条 |
| 039 空库 up/down/再迁移；039 回填/回退 | `inventory-effective-date-migration.test.ts` 2 条 |
| 036 建 custom_field_defs、037 custom_fields、038 custom_field_index | `custom-fields.test.ts` / `custom-field-values.test.ts` / `custom-field-index.test.ts` 各 1 条 |

诊断：根因是**测试回退链计数**，非产品缺陷；七处均为「先回退 042」的链在 043 成为最新迁移后首步实际回退 043，后续断言错位。修复 `1074092`：链首补一次 `migrateDown`（043 空表），定向 20/20 通过；未删断言、未加 retry、未放宽阈值。L3 失败日志 `.local/p4-1-l3-test.log`；按纪律不在同一 SHA 重跑，修复后新 SHA 重做 L3。

> 以下为修复后最终 SHA `274a460` 的 L3（唯一一次常规 L3；同一命令/worker/库口径，`retries=0`；主/目录分别记录、分别判定；未重跑刷绿）。

| 项目 | 命令 | 结果 |
|---|---|---|
| 完整单测 | `npm run test` | **842/842 pass，exit 0**（33m22.8s / 2002798 ms；`.local/p4-1-l3-test-final3.log`） |
| 完整 E2E 主套件 | `npm run test:e2e`（主配置） | **406 passed + 1 failed（48.2m / 2892.0s），flaky=0**；唯一失败 FL-09 `list-ux-a-resize.spec.ts:50` outbound 拖拽长任务 52 ms（>50ms 阈值，既有环境 flaky，用户 2026-11-30 已按 `DECISION_LOG` L-6 接受为例外） |
| 完整 E2E 目录套件 | `npm run test:e2e`（目录配置） | **20/20 passed（4.8m / 287.0s），exit 0** |

**L3 结论（三个结论分离）**：

1. **L3 是否通过**：**首跑非全绿**——完整单测通过；主套件 406/407（仅 FL-09），目录 20/20。按 `DECISION_LOG` L-6，FL-09 这一条性能阈值抖动是**已接受的环境例外**，不阻断合并；但本记录**不宣称 L3 全绿**，也未在同一 SHA 重跑全量碰绿。
2. **FL-09 是否关闭**：**否，保持 OPEN**。失败已冻结证据（trace/error-context/截图 + 主套件日志），按 §1.1 登记 `E2E_FLAKE_LEDGER` R15/FL-09；隔离 `npx playwright test tests/e2e/list-ux-a-resize.spec.ts --repeat-each=5` **10/10 通过**（未复现），但一次隔离未复现不构成关闭。
3. **是否可合并**：**已由用户批准合并（merge `ee6480f`）**；合并不改变 §5.1/§5.2 的事实——L3 主套件首跑仍为 406/407、FL-09 仍 OPEN，本记录不把合并写成「L3 全绿」。

> 环境说明：收口过程中本机会话中断导致 `.local` MySQL 3307 停机，曾有一次单测运行全部 `ECONNREFUSED`（环境失败，不计 L3）；重启本机实例后重跑得到上表结果。L3 首轮（`0cd9964`）的 7 条迁移测试失败属测试回退链计数，已由 `1074092` 修复，见本节上文。

## 6. 已知边界与后续

1. **P4-2 待定（F4）**：Web 只用 `newAttempt=false`；端侧一旦开下一作业次，上一作业次的**有效项**在 Web 没有入口，且因跨作业次条码唯一不能重加。P4-2 必须定义「历史作业次查看/汇总」与「跨作业次唯一/迁移」口径，不在 P4-1 扩。
2. **P3-3b 前置**：本批件重来自目录/扫码事实或现场登记，不校验库存桶余额；件重桶、按桶实发与扣减仍属 P3-3b/P4-3/P4-4。
3. **确认口径未改**：作业清单不参与库存；出库确认仍只认 Web 人工实发（P4-4），本批未改聚合/流水/确认链路。
4. **P2-6 顺延 044**：043 已被 P4-1 占用。
5. **已按用户批准合并 master**：`--no-ff` merge `ee6480f`（parents `c08029a` + `d8336b1`），代码 HEAD `d8336b1`，origin/master 同步 `ee6480f`；合并后收尾在 `codex/p4-1-closeout`（仅 docs/.dsh，不再合并）。
6. **未写开发样本库**：本批未写 `maozhi_dev_sample`；预览库 **043 已应用**、库存指纹未变（见 §7）。
7. **FL-13 保持 OPEN**：041 遗留 E2E flaky，与本批无修复关系；L3 结果不关闭它。**FL-09 同样保持 OPEN**（本批 L3 主套件唯一失败，已按 L-6 环境例外处理；隔离 repeat5 10/10 未复现，不等于关闭）。
8. 代码完成、构建通过、本机 L3 通过分别记录；不代表实体设备或生产验收。

## 7. 合并与预览记录（2026-12-02）

- **代码合并**：用户批准后按 `--no-ff` merge **`ee6480f`**（parents `c08029a` + `d8336b1`）；分支 `codex/p4-1-work-list` 收口；代码 HEAD `d8336b1`（L3 `274a460` + docs 回填）；**origin/master 同步 `ee6480f`**；合并后收尾 `codex/p4-1-closeout`（仅 docs/.dsh，不再合并）。
- **预览库（只读核对）**：`maozhi_preview_ee33f6c8441a55c0`（`.local/mysql/fixed-preview.json`，只读查询）——`schema_migrations` 中 **`043_outbound_work_list` 状态 `applied`**（2026-12-02），三张作业清单表存在；库存指纹不变：`stock` **127 行 / 4637 包 / 1393.1562 吨**、`stock_journal` **846 行**。占位变更未写 `maozhi_dev_sample`。
- **FL-09 保持 OPEN**：L3 主套件唯一失败（`list-ux-a-resize:50` 拖拽长任务 52ms，L-6 环境例外；隔离 repeat5 10/10 未复现）。合并不改变该结论；台账见 `E2E_FLAKE_LEDGER` R15/FL-09。
- **顺序与迁移号**：P4-1 → **P4-2 PDA/小程序接入** → **P3-3b 件重库存**；P2-6 顺延 **044**（043 已被 P4-1 占用）。
