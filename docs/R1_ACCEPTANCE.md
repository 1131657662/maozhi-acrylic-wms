# R1 正确性与业务闭环验收记录（R1_ACCEPTANCE）

> 状态：**实现、定向验证、独立评审与最终独立验证完成；t25 收口（docs-only）后外部全栈复审 needs_revision（ER-01/ER-02 两个 P1）→ t41/t42/t47 修复 → t43 独立验证 PASS / t44/t45 评审 pass → R1-24 收口；外部复核新增 P1 R1-ER-03（已归行历史记录阻断结单）→ t48/t49/t54 修复（含 t51 评审发现 R51-M1 的 SQL 先过滤再 LIMIT 修复）→ t50/t56 独立验证 PASS / t52/t55 评审 pass → R1-27 收口（docs-only）**。t19 最终独立验证（绑定代码 `52a4daab`）结论 **PASS**：F01–F12、F16–F18、F25–F27、R01–R04、SR01/SR02 全部通过（含明确边界）；外部复审 ER-01/ER-02 已关闭；R1-ER-03 与 R51-M1 已关闭；无未关闭 P1/blocker/high/medium；全部评审 t20/t21/t22/t23/t33/t35/t40/t44/t45/t52/t55 pass。**未执行完整 L3、未合并、未推送、未重建预览、未迁移业务库、未发布；外部复审方复核待做。** 本记录不写“L3 通过/已合并/已发布”。
> 分支 `codex/review-rectification-r1`，基线 `master@35fb6f29`；**最新代码候选 SHA `b3a50fc6c3475ab95d0466224b77d29bb157aab8`（`b3a50fc6`，修复链 t48 6f722acc → t49 3e4b6fda → t54 b3a50fc6；t56 独立验证 PASS / t55 复评 pass 绑定）**；本 R1-27 收口文档提交为 docs-only（父 `b3a50fc6`，最终 HEAD 见 `.local/review-rectification/r1-final-delivery-report.md` 与队长报告）。范围/决策依据：`DECISION_LOG` R1-01…R1-27、`REQUEST_LIMITS_SPEC.md`、`.local/review-rectification/05`、`15`、`16`、`21`、`22`、`23`–`26`。

## 1. 范围与交付边界

- 纳入：全部 P0（F01/F02）、全部 P1（F03–F12、F16–F18、F25–F27）、R01–R04（先复现再判定）、同源 **SR01/SR02**（F02/F10 的报表/看板/打印/月单/计费/分析消费者）。
- 不做（留 R2）：F13–F15、F19–F24、F28–F30、R05、U-10 桌面布局（V01–V03、1920/2560/125% 系统缩放）与存量全站文案治理。R1 未新增路由/侧栏/权限点/角色/UI 库/字体，未造成既有页面布局/体验回退；R1 新增/修改文案按业务中文与 `UX_STANDARDS` R1 节执行。
- 不自动改历史数据：F01/F02/F05 存量只读差异清单；不挪账、不覆盖原始单据/流水、不推断生产损失。
- **本批未执行**：完整 `npm run test`、完整 `npm run test:e2e`（主/目录）、完整 L3、R1+P13-WX 合并后整体验证、merge/push、预览重建、业务库迁移、发布、真机/小程序/PDA 端侧验收、计费最终业务验收 U-09、R2 桌面视觉审计。

## 2. 最终候选与提交清单（相对 `master@35fb6f29` 331 文件 +23241/−2941）

| 范围 | 提交 |
|---|---|
| W0 规格/决策/验收 | `2b4f8870`（W0）、`13a26e6d`（t26 F-W0-01…05 修订）、`d11cd4cc`（编辑残留） |
| W1 F01/F02 + 066 + 只读审计 | `ed70bd0b`（F01/066）、`e1189b4f`（F02） |
| W2 F03–F08/067/068、F09/SR01、F10/SR02 | `5d08f687`（F03–F08+067/068）、`e76ece2f`（F09/SR01）、`5272c322`（F10/SR02/计费日期/订单级日期） |
| W3 F11/F12、R01–R04、F16/F17、F18 | `417872e7`（F11/F12）、`5aa11bc6`（R01–R04）、`52eea023`+`5fb20019`（F16/F17 后端/契约+OpenAPI）、`684e5adf`（F18）、`7688bea2`（F16/F17 Web 预检/D3/10k 桶） |
| W4 F25/F26/F27 + Web 收尾 | `1ab366f5`（后端错误合同/导出范围+R02 行校验）、`4278896c`（Web 错误呈现/F10 UI/F05-06 提示）、`881c8ab1`（t29）、`5d2628ad`（t30）、`17987b14`（t31） |
| 评审整改闭环 | `233c2c36`（t32 10k E2E 显式等待）、`738dd495`（t36 性能根因）、`63e4d7d6`（t37 legacy 可更正）、`8af13089`（t34 F08 Web 只发变化行）、`52a4daab`（t39 legacy 包吨拒绝 bucketGroups，R38-M1） |
| t25 收口 docs | `90cf1a43`（父 `52a4daab`；仅 19 个 docs 文件 +143/−45，历史保留） |
| 外部复审 ER-01/ER-02 修复 | t41 `3fa6cf8a`（ER-01，父 `90cf1a43`）→ t42 `22ab12d1`（ER-02，父 `3fa6cf8a`）→ t47 `9609832a`（R43-F1，父 `22ab12d1`）；相对 90cf1a43 共 11 文件 +1550/−9（仅 API/tests/contracts request-limits，无迁移/Web/P13） |
| R1-24 收口 docs | `0311304f`（父 `9609832a`，9 docs +67/−33；历史保留） |
| 外部复核 ER-03/R51-M1 修复 | t48 `6f722acc`（ER-03 后端，父 `0311304f`）→ t49 `3e4b6fda`（ER-03 Web，父 `6f722acc`）→ t54 `b3a50fc6`（R51-M1 SQL 先过滤历史再 ORDER/LIMIT，父 `3e4b6fda`）；相对 0311304f 净 7 文件 +1209/−28（仅 settle-guard.ts、contracts/outbound-settle.ts、error-presentation.ts 与 API/Web 测试；无迁移/P13/小程序/确认规则改动） |
| **最新代码候选** | **`b3a50fc6c3475ab95d0466224b77d29bb157aab8`（`b3a50fc6`）** |
| R1-27 收口 docs | 本文件与 `DECISION_LOG` R1-25…R1-27、`P5_1_SPEC`/`P5_2_SPEC`/`P5_0_SPEC`/`P3_3B2C_SPEC`/`OUTBOUND_FACT_SPEC` R1/ER 节、`WEB_UX_SPEC` R1 ER-03、`IMPLEMENTATION_PLAN`/`PRODUCT_MASTER`/`AUDIT_FINDINGS` 等 docs-only 提交（父 `b3a50fc6`；不改产品/正式测试/迁移/OpenAPI）；最终 HEAD 见 `.local/review-rectification/r1-final-delivery-report.md` 与复核包 |

## 3. 验证结果汇总（均为定向验证，不是完整 L3）

| 验证 | 结果 | 证据 |
|---|---|---|
| W1 独立验证 t15（F01/F02/只读审计） | 108/108 pass；三场景只读/checksum 不变；差异清单 0 数据行 | `.local/review-rectification/w1-verify.md`、`.local/evidence/review-rectification/r1/w1-independent/`、`data-audit/` |
| W2 独立验证 t16（F03–F10/SR01/SR02） | 137/137 pass；净零撤销探针、旧库未 068 探针 | `w2-verify.md`、`w2-independent/` |
| W3 独立验证 t17（F11/F12/F16–F18/R01–R04） | 120/120 pass；D3 跨批/跨级、10k 确认 pass | `w3-verify.md`、`w3-independent/` |
| W4 独立验证 t18（F25–F27） | 62/62 pass；check-copy 0、token 新增 0 | `w4-verify.md`、`w4-independent/` |
| 最终独立验证 t19（代码 SHA `52a4daab`） | **PASS**：合同 verify 27/27；Web 8 文件 39/39；Web 文案扫描 933 文件禁用词 0；token 新增 0；E2E：owner-filter/errors/numbering 9/9、corrections+shipment-corrections 7/7、outbound-bucket-ui 8/8、10k 更正 `--repeat-each=3` 3/3（38.0/38.4/39.5s）、legacy F08 回归 5/5；`git diff --check 35fb6f29..HEAD` exit 0 | `final-verification.md` §0–§3、`.local/evidence/review-rectification/r1/t19/` |
| 评审 | t20/t21/t22/t23/t33/t35/t40 **pass**；t24/t38 首轮 needs_revision 经修复复评 pass；无未关闭 blocker/high/medium | `.local/review-rectification/review-*.md` |
| 外部全栈复审整改复验/复评（代码 SHA `9609832a`） | **t43 PASS**：最终 HEAD 47 个定向用例全过（合同 10/10 + ER-01 回归 24/24 + ER-02 回归 13/13）+2 个独立探针 exit 0；匿名完整 9MiB supertest+raw 均 401、无 ECONNRESET、gate parsed=0、RSS 不增长；授权真实单行 10k 桶 confirm 200；50×10k 代表性 45,953,900B 经解析/校验业务 409（非 413/429/401）；3×919KB 并发 `[409,409,429]`（peakActive=1/peakQueued=1/maxWait=635ms，RSSΔ≈56.4MB）；**t44/t45 独立评审 pass**，ER-01/ER-02 P1 与 R43-F1 关闭 | `.local/review-rectification/external-review-fixes-verify.md`、`review-er01.md`、`review-er02.md`、`.local/evidence/review-rectification/r1/t43/`、`r1-er01/`、`r1-er02/` |
| 外部复核整改复验/复评（代码 SHA `b3a50fc6`） | **t50 PASS（3e4b6fda）**：外部原版探针 assigned-trip 6/6 单 200/guards=[]、barcode 200/short_closed/无 webError；合同 verify 18/18（r1-er03-settle-states 4、r1-settle-guard 2、r1-confirmed-trip-work-items 3、p5-1-plan 5、Web guidance 4）；回归 12/12；ER-01 探针 exit0；Web 真实 API→parseResponse 探针 exit0。**t56 PASS（b3a50fc6，R51-M1 关闭）**：旧 `3e4b6fda` 独立复现 fail-open（61 合法历史+第2趟 cancelled 异常 → blockers=[] 不符预期）；新 `b3a50fc6` 同探针 exit0：A 61 合法历史对照 blockers=[]/short-close 200；B cancelled assigned、C pending 挂其他单/无法关联、D confirmed assigned 无实发依据均 total=1、`manual_review`、short-close/更正/complete 409 零写入、指纹不变；合同 verify 31/31 + 回归 + 外部 probe + 自建探针全过；**t52 Web pass、t55 后端复评 pass**（仅 R51-L1/R52-L1/R52-L2 low）；ER-03 与 R51-M1 关闭 | `.local/review-rectification/external-review-er03-verify.md`、`external-review-er03-reverify.md`、`review-er03-backend.md`（含 Round2）、`review-er03-web.md`、`.local/evidence/review-rectification/r1/t50/`、`t56/`、`r1-er03/`、`r1-er03/web/` |
| 静态/文案/迁移 | L0 preflight/build/定向测试证据见各交付与 t19；迁移链/066/067/068 up/down/守卫/再 up 定向通过；未跑完整 test/E2E/L3 | `.local/evidence/review-rectification/r1/` 各目录 |

## 4. 逐项验收（F/R/SR）

| 项 | 最终结论 | 主要证据（详见 t19 报告 §4） | 边界/低残余 |
|---|---|---|---|
| F01 盘点货主归属/066 | 通过 | t15/t19：stocktake-owner-guard 4、owner-freeze 10、066 迁移；独立探针第二货主零库存盘盈归 S0002、Q1/Q2/Q3=0；只读差异清单 0 数据行 | 0 行仅因无真实存量可核对≠已清零；未实测旧库 <066 业务写链（O-W1-02/边界） |
| F02 趟级有效业务日 | 通过 | t15：inventory-booking-date、跨月/关账/幂等/历史整单兼容、crossmodule 27/27 | 旧断言 `[corrected,later]` 已纠错增强；旧库 ≤053 写路径仅代码核对（R21-L2） |
| F03 关账库存自动重算 | 通过 | t16 r1-stock-as-of-layer；预览/导出同源、无分层快照 | 页面专项 E2E 未独立重跑（实现方证据+代码核对） |
| F04 切换提升循环盘点守卫 | 通过 | t16 r1-bucket-switch-cycle-guard 2 例、回归 | — |
| F05 结束后更正/短关/067 | 通过（含 ER-03） | t16 r1-line-closure/r1-outbound-closure-migration；修订链/原值保留；ER-01 已确认趟旧项不再阻断（t43/t44）；ER-03 已归行且同趟确认实发依据历史不阻断短关/更正自动结单（t50/t56） | 原结束量/修订链仅 API 可查（R23-L2 low）；O-W2-02 旧库未067边界；已确认趟旧项/已归行历史保留 |
| F06 结单守卫 | 通过（含 ER-01/ER-03） | t16 5 类 blockers/409 回滚；t41 `3fa6cf8a` + t43 独立探针：确认 6/1.8t→更正 10/3t→完成/短关均成功；ER-03 t48 `6f722acc`+t54 `b3a50fc6`：待归行按趟状态+实际处理状态+同趟确认实发依据判定，已处理历史不阻断、其余仍 409 零写入；SQL 先过滤再 LIMIT，≥60 合法历史不吞真实 blocker；t50/t56 独立验证、t52/t55 评审 pass | R44-L1 pre-053 `trip_id IS NULL` 旧会话保守阻断；R51-M1 已修复关闭；异常结束趟 `manual_review` 无产品内解除入口（R51-L1/R52-L1 low，线下核对）；单类真阻断 >60 仍按 MAX_ROWS 截断但先滤历史（非 fail-open）；R20-L2/L3 边界保留 |
| F07 净零逐桶更正/068 | 通过 | t16 F07 用例+068 专项；独立探针净零撤销三桶归 0；旧库未068探针 409 零写入 | 旧库未067 legacy 仅代码核对+迁移守卫（O-W2-02） |
| F08 只发变化行/后端先校验 | 通过（t34 修复后） | 后端 t16；Web t34 `changed-lines.ts` 单测 7/7，t19 E2E corrections 7/7 + outbound-bucket-ui 8/8（含仅逐桶重分配）；t35 评审 pass | R35-L1 两处选择逻辑重复、R38-L1 混合 lineage 不在已验证范围 |
| F09 原版月单 v1 | 通过 | t16 p5-2-statements、print-b9 重印按 statementId+version | v1 缺失 fail closed 409 STATEMENT_ORIGINAL_MISSING |
| F10/SR02 日期/打印/重印 | 通过 | t16 r1-effective-date-read-models/r1-order-effective-date/r1-billing-effective-date/print-b9 | F10 页面日期无独立 E2E/截图走查（low）；R21-L1 更正摘要流水日与显示口径在历史错账数据上的差异；打印未新增原值字段（原值保留读模型/快照） |
| F11/F12 列表范围/选中隔离 | 通过 | t17 as-of-href/list-selection-scope 单测；t11 E2E 实现方证据+代码核对 | t17 未独立重跑 F11/F12 E2E（O-W3-03） |
| F16 请求上限/预检 | 通过（含 ER-02） | t17 bulk-request-limits/r1-f16-f17-contract；Web r1-request-precheck 6 例；plan-changes 8MiB、workList 1MiB、bucketCommand 192MiB；**ER-02 t42+t47 + t43/t45：bucketCommand 认证后解析 + LargeBodyGate（1活跃+1排队/10s/429 RATE_LIMITED）+早拒有界排空；匿名完整 9MiB 401、授权 10k 桶 200、50×10k 代表性 45,953,900B 409、并发 [409,409,429]** | 50×10k 完整真实成功/143.7MB 全发压测未做；R45-L1 闸门单进程/排队连接占用；R45-L2 仅 bucketCommand 认证后解析，plan/inbound 等仍既有位置/上限（不宣称全站先认证后解析） |
| F17 完整身份/D3/10k 桶 | 通过（含 ER-02 资源边界） | t17 契约/D3 纯函数/真实链路；t19 E2E 10k 确认、10k 更正 repeat3 3/3；t36 性能根因修复；ER-02 授权真实 10k 桶确认 200、50×10k 代表性 45,953,900B 进入解析/校验 | 真实仅等级计划行 065 合并后集成回归（O-W3-02）；50×10k 完整真实成功/压测、R22-L2 10k API 级正式回归缺；旧对象 200 仅兼容；192MiB 上限未变 |
| F18 await 异步状态检查 | 通过 | t17 p5-1-trips 7/7（终态/历史只读/并发结单拒绝、零写入） | — |
| F25/F26 错误反馈合同 | 通过 | t18 62/62；t19 Web 39/39 + E2E 9/9；文案扫描 0 | R22-L1 42 个存量码走安全兜底无专属动作；R23-L1 旧页 HTTP 403/404 专属分支；存量「口径」1 条归 R2 |
| F27 导出范围说明/XLSX 回读 | 通过 | t18 API/导出 17/17 + 表头回读；t22 评审 pass | — |
| R01 未决提交恢复 | 复现成立→整改→通过 | t12/5aa11bc6；t17 pending-submission 6 例；t19 27/27 | 仅入/出库新建两条流，跨标签极小竞态登记（R24-L1） |
| R02 草稿覆盖 | 复现成立→整改→通过 | t12 + t10 行校验；t17/t18 通过 | — |
| R03 行内资料草稿隔离 | 复现成立→整改→通过 | t12 form-draft-scope；t17 通过 | — |
| R04 换文件旧校验失效 | 复现成立→整改→通过 | t12 catalog-template-binding；t17 通过 | 客户端序号+File 引用+上下文绑定，无内容哈希/契约变更（R24-L2） |
| SR01 F02 同源消费者 | 通过 | t16 e76ece2f/5272c322：重述/看板/报表/分析/计费 load 同源 | 历史整单兼容/多趟改期为合成夹具非真实历史回放（R21-L3）；R21-L1 摘要差异 |
| SR02 F10 同源打印/订单级 | 通过 | t16 print-b9/订单级 helper/读模型 | 打印只输出有效日、原值保留读模型/快照；F10 页面走查边界同上 |

## 5. 迁移 066/067/068 与 P13-WX 065 只读兼容

- R1 相对 master 仅新增 6 个 SQL 文件：`066_stocktake_owner.{up,down}.sql`、`067_outbound_line_closure_revisions.{up,down}.sql`、`068_correction_net_zero.{up,down}.sql`；**无 065、未修改 P13-WX 分支/工作区/迁移**。R1 注册顺序 `…062→063→064→066→067→068`（065 预留缺口）；P13-WX 后续整合最终顺序 `…064→065→066→067→068`。
- 066：`stocktake_snapshots.owner_code` 可空+索引+FK；旧行不回填；down 有非空 owner 证据拒绝。067：放宽 `p51_closure_qty_chk` + 追加式 `outbound_line_closure_revisions`（seq=1 原值回填）；down 有修订证据或 0/0 关闭行拒绝。068：放宽 `document_correction_lines.correction_line_nonzero`；down 存在零差额行拒绝。
- 只读核对 P13-WX：065 只 `DROP CHECK outbound_line_grade_batch_chk`（仅 `outbound_lines`），up 要求 042 出入库 CHECK 存在、down 仅等级行存在时拒绝；R1 066–068 与其无表/列重叠、互不依赖；真实“仅指定等级”计划行 API/E2E 留 065 合并后必过集成回归（R1 纯函数/注入元数据单测已覆盖）。
- 迁移定向证据：t15/t16 迁移回归链、t19 最终合同/legacy 回归；052/W1 只读审计脚本仅在隔离/只读克隆运行。**未在业务库应用任何迁移。**

## 6. 只读差异清单与存量

- `.local/evidence/review-rectification/r1/data-audit/README.md`、`difference-list.csv`（仅表头 0 数据行）、`synthetic-fixture-detections.csv`（合成夹具非真实存量）；三场景 `readonly_transaction=true`、`checksum_unchanged_by_audit_run=true`；审计脚本只读 SELECT/WITH/READ ONLY/ROLLBACK。**0 行差异≠历史无错账/已清零**（本机无真实生产存量/经授权只读克隆）；未自动挪账/改历史流水/回填；计费最终验收前置已修复并回归，但 U-09 最终业务验收未关闭。

## 7. 文案与布局不回退

- t19 最终 `check-copy`：Web 933 文件禁用词命中 0、业务豁免 25/存量豁免 10/待清理 1（`analysis/dashboard-copy.ts [口径]` 存量归 R2）；`check-design-tokens` 新增 0/待清理 0；R1 新增/修改文案无新增 allowlist 豁免；413 新文案“本次提交内容过大，未提交；已填写的内容仍在，请适当精简后重试。”统一。R1 不改 U-10 桌面布局/V01–V03；无新增路由/侧栏/权限/UI 库；F10 页面日期仅有代码/单测/实现方证据，未做 1440/1280 截图走查（R2 主验收；低残余）。

## 7A. 外部全栈复审整改（ER-01/ER-02，R1-22/R1-23/R1-24）

- **外部复审**：`.local/evidence/review-rectification/r1/external-review/review.md`（2026-12-21）结论 needs_revision，仅 R1-ER-01（已确认趟旧 active 作业项永久阻断结单，P1）与 R1-ER-02（192MiB bucketCommand 认证前读取/解析，P1）两个独立 P1；其余 F/R/SR 未见新增偏差。
- **ER-01（R1-22，t41 `3fa6cf8a`）**：`settle-guard.ts` 仅对 `p51Ready` 的 work_item/open_session 查询追加活动趟范围（活动趟 loading/weight_pending 或 `trip_id IS NULL` 未绑定旧会话）；已确认/已取消趟旧 active 作业项与残留 open 会话不阻断更正自动结单/完成/短关；真正未处理 5 类 blockers 仍 409 `OUTBOUND_SETTLE_BLOCKED` 整笔回滚；不写/不改/不删历史作业项，不转库存/流水/实发/审计来源；无迁移/契约/UI/文案变化。t43 独立自建探针两分支 exit 0（确认 6/1.8t→更正 10/3t→完成；确认→短关；旧项删除仍 409 `PLAN_CLOSED`、无 `item.revoked`；库存/流水/审计仅按 Web 确认/更正）；t43 合同/回归 10/10 +24/24；t44 pass、R20-L1 关闭。边界：R44-L1 pre-053 `trip_id IS NULL` 旧会话仍保守阻断；旧库 `p51=false` 原行为不变；已确认趟旧项按历史保留（非缺陷）。
- **ER-02（R1-23，t42 `22ab12d1` + t47 `9609832a`）**：仅 4 条 bucketCommand 路由跳过全局 JSON 解析，先 `requireAuth`（匿名/无效 401 `UNAUTHORIZED`，不读/不解析大 body）→解析前校验 Web 渠道 403 `CLIENT_NOT_ALLOWED`/同源无 Authorization 403 `ORIGIN_NOT_ALLOWED`/更正管理员 403 `ROLE_NOT_ALLOWED`→每 app 实例 `LargeBodyGate`（声明 >64KiB 或 chunked/未知长度进入；`maxConcurrentLarge=1`、`maxQueuedLarge=1`、`queueTimeoutMs=10000`；满/超时 429 `RATE_LIMITED` + `Retry-After: 2` + `LARGE_BODY_BUSY_MESSAGE`，明确未执行；槽位持有到响应 finish/close）→192MiB `express.json`。R43-F1：t47 对解析前拒绝的未读完 body 有界流式丢弃（`rejectionBodyIdleMs=250`、`rejectionBodyMaxDrainMs=5000`，不缓冲/不解析），使匿名完整 9MiB supertest/raw 均稳定 401、无 ECONNRESET、gate 解析计数 0、RSS 不增长。t43 独立实测：匿名声明 150MiB 前缀 401（268–274ms，parsed=0，RSSΔ≈240KB）；授权真实单行 10,000 实际桶 confirm 109,231B HTTP 200（9,661ms，10,000 桶流水/清零）；授权 50行×10,000桶代表性 45,953,900B 经闸门+192MiB解析+完整校验后因缺桶业务 409 `BUCKET_ROW_MISSING`（约 2.30s，峰值 RSS≈777MiB/heap≈590MiB）；3×919KB 并发 `[409,409,429]`（429 为 `RATE_LIMITED`+Retry-After 2，约 102ms；`peakActive=1/peakQueued=1/parsedLarge=2/rejectedBusy=1/maxWait=635ms`，RSSΔ≈56.4MB）；normal/plan/inbound/workList/bulk 等上限/认证语义回归无回退；t43 合同/回归 10/10+13/13；t45 pass。**未改 192MiB 上限/50行/单行10,000桶能力，无迁移/新依赖/Web/P13 改动。** 边界：R45-L1 闸门单进程内存级（每实例独立，排队占连接至多 10s，慢速排空 5s 上限，多实例需部署层评估限流）；R45-L2 仅 bucketCommand 延迟解析，其他较大上限路由仍按既有位置在认证前解析；完整 143.7MB 契约保守上界全发/50×10k 完整真实成功压测未做（R22-L2 类边界）。
- **复核结论**：t43 **PASS**（代码候选 `9609832a`；47 个定向用例 +2 探针全过；ER-01/ER-02 与 R43-F1 关闭，无未关闭 P1/blocker/high/medium）；t44/t45 **pass**。外部复审复核待做；未执行完整 L3/merge/push/预览/业务库迁移。

## 7B. 外部复核新增 ER-03 与 R51-M1 整改（R1-25/R1-26/R1-27）

- **外部复核（对象 `0311304f`）**：`.local/evidence/review-rectification/r1/external-review/recheck-0311304f/review.md` 结论 needs_revision，新增 P1 **R1-ER-03**（已归入正式计划并随趟确认的货物仍被判为待归行、永久阻断结单）；同时确认 ER-01 原作业项复现链通过、ER-02/R43-F1 在约定四接口和单实例内通过。正常业务复现：032 计划 10 包+临时追加 006 1 包→待归行→正式加行并归入（assigned）→Web 确认第 1 趟（032 6包/1.8t、006 1包/0.3t，趟 confirmed、归行历史保留）→短关 032 余量、更正 032 至 10 包、已发足后调用完成发货均 409 `OUTBOUND_SETTLE_BLOCKED`；提示“请先归行或撤回”但撤回 409 `TRIP_NOT_OPEN`，无可行自助路径。手录 300kg 与合成条码均复现（3 张有归行记录单失败 vs 3 张对照单成功；未发现二次扣减）。
- **ER-03 后端（R1-25，t48 `6f722acc`）**：`settle-guard.ts` 的 `pending_item` 查询改为按**趟状态 + 实际处理状态 + 同趟确认实发依据**判定：`pending` 始终阻断；`assigned` 仅当同时满足①有效正式行（`outbound_lines.id=assigned_line_id`、同订单、`source_del_flag=0`、同货主、同商品）；②所属趟属于本单且 `outbound_trips.status='confirmed'`；③存在同趟确认实发依据（`outbound_shipments` 同 `trip_id/order_id` → `outbound_shipment_lines.order_line_id=assigned_line_id`、`line_disposition='shipped'` 且 `packages>0 OR weight_grams>0`）时，才视为已处理历史并排除（不再阻断短关/更正自动结单/完成；历史保留原状态/关联/操作人/时间/审计只读）。其余 `pending`、活动趟 `assigned`、confirmed 无有效依据（未装/0实发/无 shipment/错行/删行/软删/非本趟）、cancelled 残留、无有效趟/错单异常继续保守阻断；**不无条件排除所有 assigned 或所有结束趟异常数据**；不写/不删历史、不强制撤回、不重开 confirmed 趟、不把待归行/作业项转实发/库存/审计来源；实发/确认/写链不变；无迁移。
- **blocker 字段与可执行路径**：`pending_item` 不新增 kind，新增可选 `pendingState`（pending|assigned）、`tripStatus?`（loading|weight_pending|confirmed|cancelled）、`actionRequired`（`assign_or_revoke` 活动趟待归行→改计划归行或撤回；`confirm_or_revoke` 活动趟已归行未确认实发→确认本趟或撤回；`manual_review` confirmed 无有效依据/错行/删行、cancelled 残留、无有效趟/状态不明→联系管理员核对处理）。API 文案按此区分；Web 按结构化字段呈现（R1-26）。
- **R51-M1（t51 后端评审 medium 阻断 → t54 `b3a50fc6` 修复 → t56 PASS / t55 复评 pass）**：t51 发现 `pendingItems` 先 `ORDER/LIMIT MAX_ROWS=60` 再在 JS 过滤已处理历史，某单较早 confirmed 趟已有 ≥60 条合法 `confirmedEvidence=1` 历史时会挤掉排序在后的真实异常/未处理 `pending_item`，`blockers=[]` 使守卫 fail-open。t54 在 SQL 层先过滤再排序/限制：派生表计算 `confirmedEvidence`，外层 `WHERE q.confirmedEvidence=0` 后再 `ORDER BY COALESCE(q.tripNo,999999),q.createdAt,q.id LIMIT 60`；JS 后置过滤移除，`MAX_ROWS=60` 保留。t56 在旧 `3e4b6fda` 上独立复现 fail-open（61 条合法历史+第 2 趟 cancelled 1 条无依据 assigned → `blockers=[]` 不符预期），在 `b3a50fc6` 同一探针 exit0：①A 仅 61 条合法历史对照 `blockers=[]`、short-close 200→short_closed、不重复扣库存、61 条历史保留；②B 61 合法历史+cancelled 趟 assigned 异常 `total=1`、`pending_item tripNo=2 tripStatus=cancelled pendingState=assigned actionRequired=manual_review`，short-close/更正/完成均 409 `OUTBOUND_SETTLE_BLOCKED`、文案“第 2 趟已取消…联系管理员核对处理”无不可执行归行/撤回、全指纹（订单/62 条 pending 行/库存/流水/更正/审计/关闭行）不变；③C 61 合法历史+pending 挂另一单的趟（排序最后）`total=1`、无 tripNo/tripStatus、`pendingState=pending actionRequired=manual_review`，short-close 409、提示“无法关联有效趟次，请联系管理员核对处理”，指纹不变；④D 61 合法历史+confirmed 趟 assigned 无同趟确认实发依据 `total=1`、`tripStatus=confirmed actionRequired=manual_review`，short-close 409、提示“第 2 趟已确认但仍有…联系管理员核对处理”，指纹不变。**边界**：单类真阻断 >60 仍按既有 `MAX_ROWS` 截断，但先过滤历史，仍阻断非 fail-open；不要求移除上限。
- **ER-03 Web（R1-26，t49 `3e4b6fda`；t52 评审 pass）**：仅改 `error-presentation.ts` 与 Web 测试；`OUTBOUND_SETTLE_BLOCKED` 按结构化 `blockers` 与 `actionRequired` 生成提示：`assign_or_revoke`→“请先改计划归行或撤回”；`confirm_or_revoke`→“已归行但尚未确认实发，请先确认本趟或撤回”；`manual_review` 按 confirmed/cancelled/无趟号/状态不明分别显示已确认无法匹配本趟确认实发/已取消未清理/无法关联有效趟次/无法确认处理状态（停止自助操作并联系管理员核对处理），**不出现已不可执行的“归行/撤回/确认本趟/取消该趟”，不编造/不隐藏**。缺 `actionRequired` 的旧后端/旧报文仅在明确 `loading/weight_pending` 时按 `pendingState` 推导，其余保守人工核对（R52-L2：安全降级，发布需前后端同版本）。扫描全部 blockers（不仅前 4 条）含任一 manual → 结尾“本次操作未执行，请联系管理员核对处理后再结单。”否则“…请先处理后再结单。”；截断“另有 X 条未处理记录未列出（共 Y 条）。”；其它 kind/错误三态/稳定码/通知同源保持。真实错误信封+`parseResponse` 单测覆盖已归行历史成功、活动趟可执行、结束趟 manual 四态、旧报文兼容、其它 kind/混合/截断。
- **独立验证结论**：t50 **PASS**（代码候选 `3e4b6fda`）：外部原版探针 `assigned-trip.mjs` 原样复跑 6/6 单 HTTP 200、guards=[]（有归行/无归行对照结果一致；032 更正仅预期扣减 4包/1.2t、006 余额不动；已发足 complete 幂等零重复）；`barcode-and-web.mjs` 合成条码归行→确认→短关 200→short_closed、blocked=[]、无 webError；合同 verify 18/18（r1-er03-settle-states 4、r1-settle-guard 2、r1-confirmed-trip-work-items 3、p5-1-plan 5、Web guidance 4）；回归 12/12；ER-01 独立探针两分支 exit0；自建真实 API→Web `parseResponse` 探针 exit0。t56 **PASS**（代码候选 `b3a50fc6`，R51-M1 关闭）：合同 verify 31/31、回归、外部 probe、自建 A/B/C/D 探针全过；旧 `3e4b6fda` fail-open 复现日志保留对照。t52 Web pass（仅 R52-L1/R52-L2 low）；t55 后端复评 pass（R51-M1 关闭、R51-L1 low）；无未关闭 blocker/high/medium。报告：`.local/review-rectification/external-review-er03-verify.md`、`external-review-er03-reverify.md`、`review-er03-backend.md`（含 Round2）、`review-er03-web.md`；证据 `.local/evidence/review-rectification/r1/t50/`、`t56/`、`.local/review-rectification/r1-er03/`、`r1-er03/web/`。
- **保留边界**：R51-L1/R52-L1 异常结束趟/无有效趟 `manual_review` 记录仍真实阻断且产品内暂无管理员复核/解除入口（正常流程不产生：确认前 `assertTripPendingResolved`、取消前 `assertTripEmpty` 前置拦截；线下管理员核对，不自动放行/不改历史；如需要另立项设计带操作人/审计的复核解除入口）；R52-L2 旧后端/缺字段混合版本活动趟保守人工核对（安全降级，发布需前后端同版本）；单类真阻断 >60 仍按 MAX_ROWS 截断（先过滤历史、仍阻断非 fail-open）；`trip_id IS NULL` 旧会话/旧库 `p51=false` 保持保守原行为（R44-L1）；R45-L1/L2 保持；完整 E2E/浏览器截图未跑（t49 仅呈现层文案，单测/探针覆盖；既有 Web-only E2E 未重跑）；未执行完整 L3/merge/push/预览/业务库迁移；外部复审方复核待做。

## 8. Findings 关闭与遗留风险/未实测边界

- **已关闭**：外部复核 R1-ER-03（t48 `6f722acc` + t49 `3e4b6fda` + t54 `b3a50fc6`；t50/t56 PASS、t52/t55 pass）、R51-M1（t54 `b3a50fc6` 修复、t56 独立复现旧 fail-open 并复验新候选、t55 复评 pass）；外部全栈复审 R1-ER-01（t41 `3fa6cf8a`，t43 PASS/t44 pass）、R1-ER-02（t42 `22ab12d1` + t47 `9609832a`，t43 PASS/t45 pass）、R43-F1（匿名完整大 body 稳定 401/403，t47 修复、t43/t45 关闭）；R24-M1（t32/t33/t36，t19 repeat3 3/3）；R38-M1（t37/t39/t40，t19 legacy 5/5）；t19 发现 F08 Web 缺口（t34/t35）；F-W0-01…05（t26/t27）；R20-L1（t41 新测试直接断言 5 类 blockers 后关闭）。
- **低残余（不阻断，保留待后续）**：**R51-L1 / R52-L1** 异常结束趟/无有效趟 `manual_review` 仍真实阻断、无产品内管理员复核/解除入口（正常流程不产生；线下管理员核对；如需要另立项）；**R52-L2** 旧后端/缺字段混合版本下活动趟未处理保守显示人工核对（安全降级，发布需前后端同版本）；**ER-03 边界** 单类真阻断 >60 仍按既有 MAX_ROWS 截断（先过滤历史、仍阻断非 fail-open）；**R44-L1** pre-053 `trip_id IS NULL` 旧开放会话/活动作业项仍按原逻辑保守阻断（不猜归属趟）；**R45-L1** 大请求闸门单 Node 进程内存级、多实例各自限制/需部署层评估限流、排队/排空占用连接（排空上限 5s）；**R45-L2** 仅 bucketCommand 延迟到认证后解析，plan/inboundCreate/exports/workList 等仍按既有位置在认证前解析（不宣称全站先认证后解析）；R22-L1 42/549 稳定码未登记专属映射走安全兜底；R22-L2 10k 桶缺 API 级正式回归、50×10k 完整真实成功/143.7MB 全发压测未做；R23-L1 旧页 HTTP 403/404 专属分支；R23-L2 F05 原结束量/修订链仅 API 可查、Web 未展示；R23-L3/F10 UI 页面日期未独立截图走查；R24-L1 R01 仅入/出库两新建流；R24-L2 R04 无内容哈希；R35-L1 changed-lines/fields 两处选择逻辑重复；R38-L1 混合 legacy+modern lineage 的 legacy-only 行更正不在本批已验证范围；O-W1-02 旧库依赖说明；O-W2-02 旧库未 067 业务操作仅代码核对+迁移守卫（O-W2-01 已关闭）；O-W4-03 存量「口径」1 条归 R2；R20-L2/L3、R21-L1/L2/L3 测试/兼容边界。
- **未实测边界**：真实仅等级计划行 API/E2E（065 合并后集成回归）；50 行×10,000 桶完整真实成功入账/143.7MB 契约上界全发压测（ER-02 已测 45,953,900B 代表性形状至业务校验与并发，192MiB 上限未变；若压低须用户批准分段/暂存且不降能力）；旧库 <066 聚合盘点写链、未067业务操作；真实存量只读差异（无真实库）；计费最终业务验收 U-09；真机/小程序/PDA 端侧（R1 未改端侧）；1440/1280 逐页截图/设计审计（R2）；R1+P13-WX 合并后的整体验证与完整 L3。**外部复核 ER-03/R51-M1 整改已完成并经组内独立验证/评审关闭；外部复审方对 `b3a50fc6` 与本 R1-27 收口候选的复核仍待做；本记录不替代外部复审。**

## 9. 证据索引

- 最终独立验证报告：`.local/review-rectification/final-verification.md`；t19 证据 `.local/evidence/review-rectification/r1/t19/`。
- 外部复审整改复核：`.local/review-rectification/external-review-fixes-verify.md`（t43 PASS）、`review-er01.md`（t44 pass）、`review-er02.md`（t45 pass）、`.local/review-rectification/r1-final-delivery-report.md`、`r1-external-review-recheck-package.md`；证据 `.local/evidence/review-rectification/r1/t43/`、`r1-er01/`、`r1-er02/`、`.local/evidence/review-rectification/r1/external-review/`。
- 外部复核 ER-03/R51-M1 整改：`.local/review-rectification/external-review-er03-verify.md`（t50 PASS）、`external-review-er03-reverify.md`（t56 PASS）、`review-er03-backend.md`（t51 needs_revision R51-M1 → t55 Round2 pass）、`review-er03-web.md`（t52 pass）；证据 `.local/evidence/review-rectification/r1/t50/`、`t56/`、`.local/review-rectification/r1-er03/`、`r1-er03/web/`、`.local/evidence/review-rectification/r1/external-review/recheck-0311304f/`；复核包 `.local/review-rectification/r1-external-review-recheck-package.md`。
- 阶段报告：`w0-verify.md`、`w0-reverify.md`、`w1-verify.md`、`w2-verify.md`、`w3-verify.md`、`w4-verify.md`。
- 评审：`review-backend-a.md`、`review-backend-b.md`、`review-backend-c.md`、`review-web-a.md`、`review-web-b.md`、`review-web-b-round2.md`、`review-f08-web.md`、`review-legacy-f08.md`。
- 证据目录：`.local/evidence/review-rectification/r1/`（`w1-independent/`、`w2-independent/`、`w3-independent/`、`w4-independent/`、`t19/`、`data-audit/`、`f01/`、`t8/`、`t10/`、`w2/` 及各实现方日志）；实现方交付说明 `t6/t7/t9/t28/web-b-t12/web-b-t14/web-b-t34-delivery.md`。
- 交付与台账：`.local/review-rectification/r1-final-delivery-report.md`、`r1-evidence-index.md`、`r1-test-ledger.md`、W0 记录 `23`–`26`。
