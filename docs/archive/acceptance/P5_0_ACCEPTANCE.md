# P5-0 验收：实账一致性（052 四态实发 / 归行 / 一致性）

> 批次：P5-0（[P5 交接登记](../../P5_HANDOVER_REGISTER.md) 顺序 3）；分支 `codex/p5-0-ledger-consistency`（起点 `master@23b9b61a`），最终代码 SHA **`8e5903c5`**；L3 在测试修复 SHA **`72dd0233`**（仅 `account-admin-guards` 并发断言，产品代码与 `8e5903c5` 相同）；**已按用户批准的 FL-13 例外合并 master `c76e15f0`**（parents `23b9b61a` + `5452f68b`），**052 已应用预览**（指纹 126/4637/1393.1562、legacy 1、journal 846、bucket 0）。
> 依据：[P5_0_SPEC.md](../../P5_0_SPEC.md)、[P5_0_DESIGN.md](../design/P5_0_DESIGN.md)、[OUTBOUND_FACT_SPEC.md](../../OUTBOUND_FACT_SPEC.md)、`DECISION_LOG` P50-1…10、[P5_HANDOVER_REGISTER.md](../../P5_HANDOVER_REGISTER.md) §3。
> 边界：本文件区分**代码完成 / 单测 L3 / E2E L3 / 预览应用 / 生产验收**；本批完成代码、单测 L3、E2E L3（FL-13 例外）与预览应用，**未做生产或实体设备验收**。合并按用户批准的 FL-13 例外执行，**FL-13 保持 OPEN（例外 ≠ 关闭）**。A5.5/A5.7 按 O1 归 P5-1；P5-0-D1 单列 OPEN；PDA/小程序冻结。

## 1. 交付事实

| 项 | 结果 |
|---|---|
| 分支/起点 | `codex/p5-0-ledger-consistency`，起点 `master@23b9b61a`；worktree `.local/p5-0-work` |
| 最终代码 SHA | `8e5903c5`（t7 Web R1/R2/R4；父 `5dac5bd2`） |
| L3 SHA | `72dd0233`（`8e5903c5` + 测试修复 `account-admin-guards` 并发 403/409 断言；无产品代码差异） |
| 合并 | **`c76e15f0`**（parents `23b9b61a` + `5452f68b`，`merge: P5-0 ledger consistency (FL-13 exception)`；已 push，origin/master 同步） |
| 052 迁移 | `apps/api/migrations/052_p50_ledger_disposition.{up,down}.sql`；`migrate.ts` 注册；`db/p50-migration.ts` preflight/down 守卫；`schema-support` 旧库回退 |
| 发货行四态 | `outbound_shipment_lines.line_disposition('shipped'\|'not_shipped')` + `not_shipped_reason` + 三条 CHECK；历史行默认 `shipped`；not_shipped 0/0+原因保留本趟记录；weight_pending/unrecorded 不落库 |
| 确认守卫 | 空白保持 null；单边空白 422 `ACTUAL_QUANTITY_INCOMPLETE`；待补/未录/缺行 422 `TRIP_NOT_READY`；非法 422 `ACTUAL_QUANTITY_INVALID`；未进计划 422 `LINE_NOT_IN_PLAN`；整车零写入；0 变化不写流水/零库存行 |
| 归行/错规格 | scan-records/batch 支持 `lineId`；错商品/错行 `LINE_PRODUCT_MISMATCH`、未进计划 `LINE_NOT_IN_PLAN`、跨货主 `OWNER_MISMATCH`、同包 `PACKAGE_ALREADY_COUNTED`；作业项 scanFact 补商品/货主校验 |
| 盘盈货主 | `stocktake_discovery_lines.owner_code`（商品货主回填、NOT NULL、FK、update 触发器不可改）；读模型/过账归实际货主，不回退默认货主 |
| 一致性 | 商品下拉按货主（服务端过滤 + Web 传 owner）；工作台 `quickStatus=pending`/`history=live`/`stale=true`，列表 total 与 `dashboardPending` 同口径；`/#workbench-todos` 合计入口 |
| 逐桶更正 | 行合计不变、仅逐桶分布变化不再 `CORRECTION_NO_CHANGE`；046 桶证据 + 读模型合成只读明细 |
| 预览/合并 | **052 已应用预览**：指纹 126/4637/1393.1562、legacy 1、journal 846、bucket 0；**已合并 master `c76e15f0` 并 push**；未写生产/样本库 |
| 未做 | A5.5/A5.7（006 待归行/计划加行/归行后确认）归 P5-1；PDA/小程序页面；P5-0-D1 小程序查车；P5-1/2/3 趟次、月单、独立目录；下一批 **P5-1** |

### 1.1 提交链

| 提交 | 内容 |
|---|---|
| `6aa9aedb` | t1：`P5_0_SPEC` 定稿补充 + `P5_0_DESIGN`（仅文档） |
| `611ec23e` | t2：052 + 四态确认/守卫/证据/单测（产品代码） |
| `960b20e0` | t3：归行/错规格/重复包、盘盈实际货主、工作台服务端口径（产品代码） |
| `23aa28d6` | t4：Web 四态/归行入口/下拉/工作台链接（Web） |
| `5dac5bd2` | t8：052 CHECK/A5.6 永久回归 + 计划台账（测试/文档） |
| `8e5903c5` | t7：Web R1/R2/R4 修复（Web/E2E） |
| `72dd0233` | t6：L3 并发管理员测试断言修复（仅测试；产品代码同 `8e5903c5`） |
| `c76e15f0` | 合并：P5-0（FL-13 例外） |
| closeout | `codex/p5-0-closeout`：合并后收尾，仅 docs/.dsh |

## 2. 验收范围与结果

| # | 验收项 | 结果 | 证据 |
|---|---|---|---|
| P50-A1 | 余额 1 包/301kg，只填 1 包、吨位留空 | **通过** | API 422 `ACTUAL_QUANTITY_INCOMPLETE` 零写入；Web 显示“数量待补/— 吨”，不出现 0.0000；E2E 只填包数/只填吨数两向 |
| P50-A2 | 只填吨位、包数留空 | **通过** | 同上反向；不按均重补包数 |
| P50-A3 | not_shipped 行 + shipped 行 | **通过** | 只扣 shipped 行；未装行 0/0+原因、零流水；循环盘点 cell 暂停不挡其他行（API 用例） |
| P50-A4 | 一行 weight_pending，其他行齐全 | **通过** | 确认 422 `ACTUAL_QUANTITY_INCOMPLETE`/`TRIP_NOT_READY`；Web 保留表单草稿；服务端不建跨会话趟次草稿（P5-1） |
| P50-A5.1 | scan-records productCode=006 绑定 003 行 | **通过** | 422 `LINE_PRODUCT_MISMATCH`、不写事实/作业项、库存零变化 |
| P50-A5.2 | 006 原始扫码记录挂到 003 行 | **通过** | 作业项 422 `LINE_PRODUCT_MISMATCH`，原记录/清单不变 |
| P50-A5.3 | 货主 A 完整码在货主 B 单据扫码 | **通过** | 422 `OWNER_MISMATCH`/`PRODUCT_MISMATCH`，不跨货主命中 |
| P50-A5.4 | 同单同品两行，条码先乙后甲 | **通过** | 422 `PACKAGE_ALREADY_COUNTED`，原行保留，甲乙小计不变 |
| P50-A5.5 | 006 未进计划“待对应计划行” | **不纳入 P5-0（P5-1）** | 按 O1 只做拒绝/零写入，不持久化待归行；不计入本批通过 |
| P50-A5.6 | 006 未进正式计划直接确认 | **通过** | 422 `LINE_NOT_IN_PLAN`；shipments/journals=0、库存不变；永久用例 `p5-0-actual-state` |
| P50-A5.7 | 正式计划已加 006 行后归行确认 | **不纳入 P5-0（P5-1）** | 计划加行/归行后确认归 P5-1；P5-0 用测试夹具验证错行拒绝 |
| P50-A5.8 | 同一包重试/离线补传两次 | **通过** | `clientKey`/`scanFactId` 幂等，有效数量一次，active 只 1 项 |
| P50-A6 | 299/300/301 各 1 包更正为 300×3 | **通过** | 不再 `CORRECTION_NO_CHANGE`；046 证据 3 行、桶流水 +1/−2/+1、净 0、聚合不变；读模型合成明细 |
| P50-A7 | 商品下拉只出现当前货主商品 | **通过** | Web 出库/入库按 owner 过滤并禁用未选货主；服务端 `LINE_PRODUCT_OWNER_MISMATCH` 兜底；E2E 覆盖 |
| P50-A8 | 非默认货主盘盈 | **通过** | 盘盈行 `owner_code`=商品货主；过账 `stock_aggregate.owner_code`=实际货主；读模型/导出显示货主 |
| P50-A9 | 工作台待确认/待继续发货计数与跳转 | **通过** | `dashboardPending` 与列表 total 同口径（pending=2/stale=1/inbound live=1 用例）；合计卡 `/#workbench-todos`；分项直链保留 |
| P50-A10 | 已发最后一包仍余重量 | **通过** | 保留实发/原账，状态 `partially_shipped`，尾差显示不自动抹平 |
| P5-0-D1 | 小程序查车旧响应覆盖 | **OPEN 延期** | 页面层缺陷，小程序冻结；本批只保证 API 查询条件明确，不计通过 |
| L0/构建 | `check:preflight`/`build` | **通过** | t9 于 `8e5903c5`：0/0；t6 在 L3 SHA 复核见 §3.3 |

## 3. L3 证据（`72dd0233`，一次常规运行）

### 3.1 完整单测

```
命令: npm run test
SHA: 72dd0233
结果: tests 950 / pass 950 / fail 0 / skipped 0；suites 1 pass；exit 0
用时: 2,739,259 ms（约 45.7 分钟）
日志: .local/evidence/p5-0-t6-l3-r2-npm-test.log
```

### 3.2 完整 E2E（主套件 + 目录套件分别执行、分别判定）

| 套件 | 结果 | 用时 | 日志 |
|---|---|---|---|
| 主套件（4313/5176） | **441 passed / 1 failed / 0 skipped / 0 flaky，exit 1** | 3,103.6s | `.local/evidence/p5-0-t6-l3-r2/e2e-main.log` |
| 目录套件（4312/5175） | **20 passed / 0 failed / 0 skipped / 0 flaky，exit 0** | 314.1s | `.local/evidence/p5-0-t6-l3-r2/e2e-catalog.log` |
| 汇总 | 主/目录分别执行、均未 short-circuit；总退出码 1（仅主套件 FL-13） | — | `.local/evidence/p5-0-t6-l3-r2/e2e-summary.json`、`npm-e2e.log` |

### 3.3 L0 与构建

| 项 | 结果 | 证据 |
|---|---|---|
| `npm run check:preflight` | exit 0（禁用词 0/token 新增 0/裸 title 0） | `.local/evidence/p5-0-t6-l3-r2/preflight.log` |
| `npm run build` | exit 0（typecheck + Umi build） | `.local/evidence/p5-0-t6-l3-r2/build.log` |

### 3.4 首轮失败与修复（L3 R1）

- R1 `72dd0233` 前一个 SHA `8e5903c5` 完整单测 **949/950**：唯一失败 `account-admin-guards.test.ts::041 两个管理员并发互相降级`，实际 `[200,403]`、断言期望 `[200,409]`。
- 根因分类：**测试/共享状态**（非 P5-0 产品）。第一个降级成功后调用者已变 operator，第二个请求的实时角色检查返回 403 `ROLE_NOT_ALLOWED`，同样满足“只成功一个且至少保留一个启用管理员”；测试把调度顺序写死为 409。
- 隔离：该用例单独 repeat 5/5 通过（`.local/evidence/p5-0-t6-l3-r1/isolate-account-r5.log`）；完整失败日志冻结在 `.local/evidence/p5-0-t6-l3-r1/npm-test-r1.log`。
- 修复 `72dd0233` 仅改测试：接受 403/409 任一拒绝码，仍断言一个 200、一个拒绝、一个启用管理员；未改产品代码/API/库存。修复后新 SHA 重做 L3 R2。

### 3.5 L3 R2 结论（不把 FL-13 复发写成全绿）

- 完整单测 **950/950 pass**，exit 0。
- 完整 E2E 主套件 **441 passed + 1 failed（FL-13 `corrections.spec.ts:192` 日期面板点击时序）**，目录套件 **20/20**；主/目录分别记录、分别判定，总退出码 1。
- FL-13 为**既有 OPEN**（见 `docs/E2E_FLAKE_LEDGER.md`），本批未改更正日期默认逻辑；隔离 `corrections.spec.ts:192 --repeat-each=5` **4/5**（复现 1 次），保持 OPEN，不新增 FL。
- 按 L3 纪律：**本轮未全绿，不重跑同 SHA 全量、不宣称 L3 通过、不把 FL-13 复发当成已修复**；用户已批准按 FL-13 例外合并 master `c76e15f0`（parents `23b9b61a` + `5452f68b`），**例外 ≠ FL-13 关闭**，FL-13 仍 OPEN。

## 4. 低风险残留（不阻塞）

| ID | 内容 | 处理 |
|---|---|---|
| P5-0 low-risk | 表头 `plan/shipped/pending` 列 100px 时 `scrollWidth=107`，最后“数”字裁约 7px 且无 tooltip；1440/1280 截图可见 | 记 P5-0 low-risk，转 **P8-1 列表施工卡**处理；不影响 R1–R5 与 A1–A10 |

## 5. 变更边界与后续

- **A5.5/A5.7 归 P5-1**：006 待归行持久化、正式计划加行、归行后确认不在 P5-0；本批只保证拒绝/`LINE_NOT_IN_PLAN`/零写入。
- **PDA/小程序冻结**：未改 `apps/pda`/`apps/miniapp` 页面、队列或协议；两端仍只提交作业结果，不确认/不扣库存。
- **P5-0-D1 OPEN**：小程序查车旧响应覆盖不在本批修复；验收不冒充已修。
- **不改底座**：库存键/桶键/`stock_journal`/报表与 `StockBalance` 口径未改。
- **分支 docs 归属**：`e86abb2d` P6、`8cdbaf48`/`c5bccd6e` P7/P8、`6eb13fc0`/`a18e1426` 库存组等 docs 是用户另行要求登记的其他批次材料，不是 P5-0 产品代码；合并/收口时单独确认。
- **已应用预览、已合并 master `c76e15f0` 并 push**；未写生产/样本库，未做实体设备/生产验收。**FL-13 保持 OPEN（例外 ≠ 关闭）**；下一批 **P5-1**。
