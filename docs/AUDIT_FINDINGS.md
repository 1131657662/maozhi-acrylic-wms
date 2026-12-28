# 验收问题台账（AUDIT_FINDINGS）

## R2 全站桌面布局/列表/恢复批量月单/业务文案台账（2026-12-22 W0；状态=规格生效/待实现验证，不关闭发现、不写已修复）

> 本节由 R2-W0 写入（docs-only）；历史 P 组/R1 记录保留不改。决定/规格见 `DECISION_LOG` R2-01…R2-13、`DESKTOP_LAYOUT_SPEC.md`、`R2_COPY_GOVERNANCE.md`、`R2_ACCEPTANCE.md` 与各规格 R2 生效补充。**W0 只做只读静态重核与台账建档，不关闭任何 R2 发现，不写实现/验证通过；运行复现与验收归 W1A/W1B/W2/W3 及 verifier。** 基线 `master 6c74d988`；预计 R2 新增迁移 0（最高 068、065 保留 P13、下一可用 069）。

| 发现/风险 | R2 规格/决定 | W0 状态（待后续证据回填） |
|---|---|---|
| V01/V02/V03、U-10 桌面布局（`BusinessList/table.tsx:321` 固定 480、高屏留白、小高度分页、少数据） | R2-02/R2-03；`DESKTOP_LAYOUT_SPEC` LAYOUT-01…07 | 规格生效；静态确认固定 480 仍在；整改前基线 `.local/evidence/desktop-heights-e0db23c2/`（只读）；W1A 实现+量测/设计审计。verifier 只读实测 Win11 Pro/Chrome 159.0.8154.108/1920×1080@59Hz/100%/内容区 1920×945/DPR1；**2560×1440 与真实 125% 未实测** |
| F13 待办来源条件追加搜索丢失 | R2-05；`WEB_UX_SPEC`/`LIST_DEFAULT_VIEW_SPEC` R2 | 静态确认 `document-toolbar.tsx:88-93` 重建筛选只回填 `quickStatus`；待 W1B 运行复现/整改/验收 |
| F14 默认视图保存后不能重新加载 | R2-05；`LIST_DEFAULT_VIEW_SPEC`/`WEB_UX_SPEC` R2 | 静态确认 `view-entry.ts:18-47` `KIND_KEYS` 缺键；待 W1B 10 页保存→默认→重进首请求验证 |
| F15 查看全部把 100 重置 50 | R2-05；`LIST_DEFAULT_VIEW_SPEC`/`WEB_UX_SPEC` R2 | 静态确认 `use-list-state.ts:113-116,129-130` `viewAll: reset` 不保留 `pageSize`；待 W1B |
| F19 操作记录首次勾选首行下移 72px | R2-04；`DESKTOP_LAYOUT_SPEC`、`WEB_UX_SPEC`/`VISUAL_SPEC` R2；旧 AF-P22-6 R-2 由 R2 取代 | 静态确认公共表格默认 `alwaysShowAlert`/选择提示条结构仍在；待 W1A/W1B 运行复现/0→1→0 量测；旧行保留并标取代 |
| F23 窄屏固定列遮挡关键数量/操作记录难扫读 | R2-04；`VISUAL_SPEC`/`WEB_UX_SPEC`/`DESKTOP_LAYOUT_SPEC` R2；旧 AF-P22-7 D-1/D-2 由 R2 取代 | 规格生效；待 W1A/W1B 在 1280/1440 与主场景复测/整改/设计审计 |
| F20 恢复逐格核验未分货主、未独列实桶 | R2-06；`WEB_UX_SPEC` R2；F20 基线契约 v3（纯 JSON、无 DB 迁移） | 静态确认 `baseline.ts:28-46` 未选 `owner_code`、`restore-inventory.ts:7-8,43-52` 键缺货主且未比较桶；W2 整改；不执行真实恢复；无 069 |
| F21 月单批量单家失败/跳过不显示原因 | R2-06；`WEB_UX_SPEC` R2 | 静态确认 `generate-modal.tsx:53,129` 单条结果按成功/仅 >1 显示；后端 `statements/generate.ts` 已逐户返回，无需扩接口；待 W2 |
| F22 批量撤销空白原因/明确拒绝后锁死 | R2-06；`WEB_UX_SPEC` R2；错误三分沿用 R1-18 | 静态确认 `batch-actions.tsx` 未前端 trim 拦截且 pending 锁定输入；后端 `trim().min(1)` 422 已具备；待 W2 |
| F24 系统维护说明含 tab/URL | R2-07；`R2_COPY_GOVERNANCE`、`UX_STANDARDS` R2 | 静态确认 `maintenance/copy.ts:5` 仍含“按 tab 保留 URL”；待 W3 |
| F28 内部计量/库存词全站可见 | R2-07/R2-08；`R2_COPY_GOVERNANCE` §3–§4；`UX_STANDARDS` R2；旧 §2.9/§3 显示层名条款被取代 | 静态确认 Web/契约/后端仍有大量候选（含注释/内部标识，非可见违规数）；377 台账已建待 W3 逐条分类/改写/全栈扫描 |
| F29 出库确认方向/扫码结束消息 | R2-07；`R2_COPY_GOVERNANCE` §3–§4、`UX_STANDARDS` R2 | 静态确认 `object-copy.ts:37`“确认本次实发后计入库存”、`message-copy.ts:28` 只写“填写人工实发”；待 W3 |
| F30 技术信息进入模板/报表/恢复/旧提示 | R2-09/R2-13（O-5/O-6/O-8/O-9）；`R2_COPY_GOVERNANCE` §5；`REPORTS_PAGE_SPEC` R2；旧 §2.8 恢复 DB 设置名例外被取代 | 静态确认 `template.ts:39/96`、`report-view-sheet.ts:7/13`、`maintenance/restore-copy.ts:23`、contracts `notMigrated` 迁移号等；B9/计费/配置页边界按 O-1/O-2；待 W3 |
| R05 取消商品筛选后“命中行”导出方式残留风险 | R2-05；`WEB_UX_SPEC` R2；先复现再判定 | 静态确认 `web-exports/panel.tsx:69-71,130-137` schema 初值仅看初始 `productCodes` 且未随后续变化复位；W0 未浏览器复现；待 W1B 先复现，不成立保留证据/风险说明，不直接关闭 |

**R2 取代/不改写声明**：`AF-P22-6`（首次勾选下移 72px 等）与 `AF-P22-7` 中涉及 F19/F23 的旧 accepted deviation（如 D-1 结果列遮挡/D-2 审计行首屏）自本节起由 R2-04/F19/F23 重新验收，旧“保留不写成已修复/交用户”的历史记录保留但不再作为 R2 豁免；其余与 F19/F23 无关的 R-3…R-6、D-3…D-7 继续按原记录。R2 不关闭 R1 的 FL-09/FL-20（保持 OPEN，R2 不继承其例外）。

## R1 正确性与业务闭环台账（2026-12-20 W0；状态=规格生效/待实现验证，不关闭发现、不写已修复）

> 本节只登记 R1 发现的处置映射与验收口径；历史 P 组记录保留不改。决定与验收细则见 `DECISION_LOG` R1-01…R1-20、[REQUEST_LIMITS_SPEC.md](REQUEST_LIMITS_SPEC.md)、[IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) R1 与 `.local/review-rectification/23`–`26`。**W0 不关闭任何 F/R/SR，不把静态核对写成运行复现或验收通过。**
>
> **收口更新（2026-12-21，t25）**：下表状态列已更新为最终实现/验证/评审结果（W0 当时“待实现/待验证”状态已由 R1 交付取代）；最终独立验证 t19 **PASS**（代码候选 `52a4daab`，全部 F/R/SR 通过、含边界；无未关闭 blocker/high/medium）；低残余/未实测边界见 `R1_ACCEPTANCE.md` §8 与 `.local/review-rectification/final-verification.md` §9。本台账不写成 L3 通过/已合并/已发布；计费最终验收 U-09 未关闭。

| 发现/风险 | R1 决定/规格 | 迁移/接口要点 | W0 状态（待后续证据关闭） |
|---|---|---|---|
| F01 零库存盘盈归错货主 | R1-04；`P5_0_SPEC` R1 | 066 `stocktake_snapshots.owner_code` 可空；新快照冻结商品货主、冲突/历史未知阻断；只读差异清单不改历史 | 已实现（ed70bd0b/066）；t15/t19 独立验证通过；t20 评审 pass |
| F02 首趟改期后续趟记入上月 | R1-05；`P5_1_SPEC`/`P5_2_SPEC` R1 | 无迁移；趟级有效日优先级含历史整单兼容；共享 helper；只读差异清单不改历史 | 已实现（e1189b4f）；t15/t19 独立验证通过；t21 评审 pass（旧断言已纠正） |
| F03 关账快照分层失真 | R1-07；`P3_3B_SPEC` R1 | 无迁移；全部层用快照，单层自动按流水重算并标注，单层显式关账 422+切换入口，不新增分层快照 | 已实现（5d08f687）；t16/t19 独立验证通过；t20 评审 pass |
| F04 切换提升改抽盘实桶 | R1-08；`P3_0E_SPEC` R1 | 无迁移；按每个目标完整桶键调用 `assertBucketCellsOpen`，409 零写入不改 run | 已实现（5d08f687）；t16/t19 独立验证通过；t20 评审 pass |
| F05 结束行更正后短关失败 | R1-09；`P5_1_SPEC`/`P5_2_SPEC` R1 | 067 `outbound_line_closure_revisions`；结束保持/有效结束量重算/追加修订/短关保持 | 已实现（5d08f687/067）；t16/t19 独立验证通过；t20 评审 pass；R23-L2/R20-L1/L2/L3 低残余保留 |
| F06 更正结单下一趟仍待补重量 | R1-09；`P5_1_SPEC`/`P5_2_SPEC` R1 | 无新增迁移；结单前检查活动趟/待补/待归/未处理装车，409 `OUTBOUND_SETTLE_BLOCKED` 完整回滚；ER-01 已确认/取消趟旧 active 作业项不阻断（R1-22）；ER-03 待归行/已归行按趟状态+实际处理状态+同趟确认实发依据判定（R1-25/R1-26） | 已实现（5d08f687）；t16/t19 独立验证通过；t20 评审 pass；**ER-01 t41 `3fa6cf8a` 经 t43 PASS/t44 pass 关闭（5 类 blockers 直接断言，O-W2-01 关闭；R44-L1 pre-053 `trip_id IS NULL` 旧会话保守阻断边界保留）；**ER-03 t48 `6f722acc`+t54 `b3a50fc6`/Web t49 `3e4b6fda` 经 t50/t56 PASS、t52/t55 pass 关闭（pending 始终阻断；assigned 仅有效正式行+confirmed 趟+同趟 shipped 正实发依据才视为已处理历史；SQL 先过滤再 LIMIT 60，≥60 合法历史不吞真实 blocker；异常 manual_review 无产品内解除入口 R51-L1/R52-L1 low、单类真阻断 >60 仍按 MAX_ROWS 截断非 fail-open、R52-L2 旧后端缺字段保守人工核对边界保留）** |
| F07 净零逐桶更正 500 | R1-10；`P3_3B2C_SPEC` R1 | 068 放宽 `correction_line_nonzero`；行级零差额汇总+桶证据+完整链/撤销/月单过滤 | 已实现（5d08f687/068）；t16/t19 独立验证通过；t20 评审 pass；R20-L2/O-W2-02 低残余保留 |
| F08 未发未变行挡住已发行更正 | R1-11；`P3_3B2C_SPEC` R1 | 无迁移；前端只发真实变化行；后端先完整校验再过滤零变化 | 已实现（后端 5d08f687 + 63e4d7d6/52a4daab；Web t34 8af13089）；t16/t19 独立验证通过（最终 E2E corrections 7/7、outbound-bucket-ui 8/8）；t20/t35/t40 评审 pass；R38-L1 混合 lineage 边界保留 |
| F09 再次请求原版打开最新版 | R1-12；`P5_2_SPEC` R1 | 无迁移；原版始终 v1，缺失 409 `STATEMENT_ORIGINAL_MISSING`；B9 重印按 statementId+version | 已实现（e76ece2f）；t16/t19 独立验证通过；t21 评审 pass |
| F10 更正后仍显示原业务日 | R1-06；`P5_2_SPEC`/`PRINT_SPEC`/`BILLING_SPEC`/`REPORTS_PAGE_SPEC` R1 | 无迁移；`businessDate`+`effectiveBusinessDate`，趟/发货/打印新内容取 F02 同源有效日；历史重印用原快照；计费最终验收前置 | 已实现（5272c322 + t13 4278896c）；t16/t18/t19 独立验证通过；t21/t23 评审 pass；F10 页面日期无独立截图走查（低残余） |
| F11 默认视图跳转丢失货主仓库 | R1-13；`P19_SPEC`/`LIST_DEFAULT_VIEW_SPEC`/`WEB_UX_SPEC` R1 | 无迁移；生效查询生成 as-of 链接，不能承接时提示 | 已实现（417872e7）；t17/t19 独立验证通过；t23 评审 pass；独立 E2E 未重跑（O-W3-03 边界） |
| F12 列表选中项跨业务串选 | R1-13；`WEB_UX_SPEC` R1 | 无迁移；按用户+列表+真实业务范围隔离，排序/分页/清空/导出一致 | 已实现（417872e7）；t17/t19 独立验证通过；t23 评审 pass；独立 E2E 未重跑（O-W3-03 边界） |
| F16 契约合法单据被 413 | R1-14；`REQUEST_LIMITS_SPEC` §2–§3/§5；ER-02 R1-23 | 无迁移；按端点上限（normal 10KiB、plan 8MiB **含 `POST /outbound/{id}/plan-changes`**、inboundCreate 8MiB、bucketCommand 192MiB、workList **1MiB 合并兼容预留**、bulk 256KiB、exports 6MiB、stockPeek 原值）、Web UTF-8 预检、customFields 64KiB/对象、新 413 文案；旧 256KiB/work-list 170,230B 构造废弃；**bucketCommand 认证后解析 + LargeBodyGate（1 活跃+1 排队/10s/429 `RATE_LIMITED` + Retry-After 2）+ 早拒有界排空（250ms/5000ms）** | 已实现（52eea023 + 5fb20019 + 7688bea2）；t17/t19 独立验证通过；t22/t23 评审 pass；**ER-02 t42 `22ab12d1`+t47 `9609832a` 经 t43 PASS/t45 pass 关闭（匿名完整 9MiB 401 无 ECONNRESET、parsed=0；授权 10k 桶 200；50×10k 代表性 45,953,900B 业务 409；并发 [409,409,429]）**；50×10k 完整真实成功/143.7MB 全发压测、R45-L1 单进程闸门/排队连接占用、R45-L2 仅 bucketCommand 延迟解析边界保留 |
| F17 201 种件重后续无法更正/10,000 桶 | R1-15；`REQUEST_LIMITS_SPEC` §4/§6/§7；`P3_3B2A_SPEC`/`P3_3B2C_SPEC` R1；ER-02 R1-23 | 无迁移；`bucketGroups` 完整实际库存身份（batchId+grade+件重+数量），确认/更正/撤销/查询全生命周期 10,000 桶/行；旧对象桶 200 仅兼容；D3 跨批号/等级；bucketCommand 192MiB 不降、认证后解析+并发闸门 | 已实现（52eea023/5fb20019/7688bea2 + t36 738dd495 性能修复）；t17/t19 独立验证通过（10k 确认、10k 更正 repeat3 3/3）；t22/t23/t33 评审 pass；**ER-02 后授权真实 10k 桶 confirm 200、50×10k 代表性 45,953,900B 进入解析/校验（缺桶 409）**；仅等级真实计划行 065 后集成回归、50×10k 完整真实成功/全量压测（R22-L2/O-W3-02）保留 |
| F18 开趟/存草稿/换车未 await 状态检查 | R1-16；`WEB_UX_SPEC`/`P5_1_SPEC` R1 | 无迁移；后续处理前 await，保留版本/趟检查 | 已实现（684e5adf）；t17/t19 独立验证通过；t22 评审 pass |
| F25 未收到结果却称未保存可重试 | R1-18；`UX_STANDARDS`/`WEB_UX_SPEC` R1 | 无迁移；三分结果，未知引导查看单据/发货/操作记录，禁止承诺未保存/不重复 | 已实现（1ab366f5 + 4278896c + 881c8ab1/5d2628ad/17987b14）；t18/t19 独立验证通过；t22/t23 评审 pass；R22-L1 42 码安全兜底/R23-L1 低残余保留 |
| F26 业务拒绝被误报单据被修改 | R1-18；`UX_STANDARDS`/`WEB_UX_SPEC` R1 | 无迁移；保留稳定 code→分类→映射，覆盖打印/计费/导入/导出与 R1 新码 | 已实现（1ab366f5 + 4278896c + 881c8ab1/5d2628ad/17987b14）；t18/t19 独立验证通过；t22/t23 评审 pass；R22-L1 42 码安全兜底/R23-L1 低残余保留 |
| F27 导出范围说明与筛选相反 | R1-19；`REPORTS_PAGE_SPEC`/`UX_STANDARDS` R1 | 无迁移；按 kind 解析 query 生成范围说明，去除内部水位/asOf、补 XLSX 回读 | 已实现（1ab366f5；Web 核对 t13）；t18/t19 独立验证通过；t22/t23 评审 pass |
| R01 未决提交刷新后重复建单 | R1-17；`WEB_UX_SPEC` R1 | 无迁移；原 key/正文持久化，恢复先核对，不换 key；先复现 | 复现成立→已整改（5aa11bc6）；t17/t19 独立验证通过；t24/t33 评审 pass；仅入/出库两新建流（R24-L1 边界） |
| R02 旧草稿覆盖他人新修改 | R1-17；`WEB_UX_SPEC` R1 | 无迁移；草稿绑定 revision/摘要/行身份并显式合并；先复现 | 复现成立→已整改（5aa11bc6 + 1ab366f5 行校验）；t17/t18/t19 独立验证通过；t22/t24/t33 评审 pass |
| R03 行内新建资料草稿串货主 | R1-17；`WEB_UX_SPEC` R1 | 无迁移；按货主/商品/场景隔离，恢复/提交双检 locked；先复现 | 复现成立→已整改（5aa11bc6）；t17/t19 独立验证通过；t24/t33 评审 pass |
| R04 换文件后旧校验结果可应用 | R1-17；`P24_SPEC`/`WEB_UX_SPEC` R1 | 无迁移；绑定当前文件身份+请求序号，换/删即失效，apply 前复检；先复现 | 复现成立→已整改（5aa11bc6）；t17/t19 独立验证通过；t24/t33 评审 pass；无内容哈希（R24-L2 边界） |
| SR01 F02 同源：重述/看板/报表仅看整单更正 | R1-05；`P5_2_SPEC`/`REPORTS_PAGE_SPEC`/`P3_0D_SPEC` 相关 R1 | 无迁移；报表/看板/重述/分析消费者统一趟级有效日并回归 | 纳入 R1-W2；已实现（e76ece2f + 5272c322）；t16/t19 独立验证通过；t21 评审 pass；R21-L1/L3 低残余保留 |
| SR02 F10 同源：打印等仍用原始日期/订单级 | R1-06；`PRINT_SPEC`/`P5_2_SPEC`/`BILLING_SPEC` R1 | 无迁移；打印新内容取有效日，历史重印用原版本快照，订单级口径见 R1-06 | 纳入 R1-W2；已实现（5272c322）；t16/t19 独立验证通过；t21 评审 pass；打印只输出有效日/原值保留读模型（边界） |

| ER-01（外部复审 P1）已确认/结束趟旧 active 作业项永久阻断结单 | R1-22；`P5_1_SPEC`/`P5_2_SPEC`/`OUTBOUND_FACT_SPEC` R1/ER 节 | 无迁移/契约/UI；`settle-guard.ts` 仅对 activity trip/未绑定旧会话（`ws.trip_id IS NULL OR 趟 status loading/weight_pending`）计入未处理；已确认/已取消趟旧 active 作业项/残留 open 会话不阻断更正自动结单/完成/短关；不转库存/实发/审计来源，不改写旧项 | **已关闭**：t41 `3fa6cf8a`；t43 独立验证 PASS（47 用例+2 探针，回归 24/24）；t44 评审 pass；R20-L1 关闭；R44-L1 pre-053 `trip_id IS NULL` 旧会话保守阻断边界保留 |
| ER-02（外部复审 P1）192MiB 件重请求认证前读取/解析 | R1-23；`REQUEST_LIMITS_SPEC` §1/§2/§5–§8 | 无迁移/新依赖；仅 4 条 bucketCommand 延迟到认证/Web 渠道/同源/更正管理员校验后解析；`LargeBodyGate`（>64KiB/chunked 进入；1 活跃+1 排队/10s；429 `RATE_LIMITED`+Retry-After 2；槽位持有至响应 finish/close）；t47 早拒有界排空（250ms/5000ms，不缓冲/不解析） | **已关闭**：t42 `22ab12d1` + t47 `9609832a`（R43-F1）；t43 PASS（匿名完整 9MiB 401 无 ECONNRESET、parsed=0；授权 10k 桶 200；50×10k 代表性 45,953,900B 业务 409；并发 [409,409,429]）；t45 pass；R45-L1 单进程闸门/排队连接、R45-L2 仅 bucketCommand 延迟解析、完整 50×10k/143.7MB 全发未实测边界保留 |

| ER-03（外部复核 P1）已归行且随趟确认的历史记录仍被判待归行阻断结单 | R1-25/R1-26；`P5_1_SPEC`/`P5_2_SPEC`/`P5_0_SPEC`/`P3_3B2C_SPEC`/`OUTBOUND_FACT_SPEC` R1/ER 节；`WEB_UX_SPEC` R1 ER-03 | 无迁移/确认规则改动；`settle-guard.ts` 的 `pending_item` 按趟状态+实际处理状态+同趟确认实发依据判定：pending 始终阻断；assigned 仅有效正式行（同单/同货主/同商品/未软删）+confirmed 趟+同趟 shipped 正实发依据才排除；异常/结束趟残留继续阻断；新增 `pendingState/tripStatus?/actionRequired`；Web 按 actionRequired 给出实际可执行提示或 `manual_review` 联系管理员；SQL 先过滤历史再 ORDER/LIMIT 60（R51-M1） | **已关闭**：t48 `6f722acc`（后端）+t49 `3e4b6fda`（Web）+t54 `b3a50fc6`（R51-M1）；t50 PASS（3e4b6fda：外部原版探针 6/6 单 200、条码短关 200、18/18 合同、12/12 回归、Web 探针）；t56 PASS（b3a50fc6：旧 3e4b6fda fail-open 独立复现；新候选 31/31 合同+回归+外部 probe+自建 A/B/C/D 探针：61 合法历史对照可结单、B/C/D 异常 manual_review 409 零写入指纹不变）；t52/t55 评审 pass；R51-L1/R52-L1/R52-L2 low 与单类真阻断 >60 仍按 MAX_ROWS 截断（先滤历史、非 fail-open）等边界保留 |

| L3-R2 第一次完整 L3 真实失败（U1–U10、共享 DB 慢读、E2E 共享数据污染、Web 域功能） | R1-28；`R1_ACCEPTANCE` §7C；`OUTBOUND_FACT_SPEC`/`P5_2_SPEC`/`P5_1_SPEC`/`WEB_UX_SPEC`/`REQUEST_LIMITS_SPEC`/`P3_3B2C_SPEC` L3-R2 注记 | 无迁移/contracts/P13；t58 `f1797b40` 读模型真实缺陷修复（`originalActualSql` 两段物化派生+既有 FK 索引 `journal_operation_fk`、`agingStock` cell+chain 预分组保序；语义等价；10k/50行/192MiB 不降）+ U1/U3 口径；t60 `477e1ba9` U2/U4–U10（安全文案/模板 CRLF 归一/盘点暂停单号 `{number,stocktakeId}`、UUID 仅在 data）；t59 `adf52625` R1-owned E2E 清理 helper（FK-safe 逆序 DELETE、不 TRUNCATE/不关 FK/不清共享；p24 pageSize 200）；t61 `4bc32b56` Web 功能（错误呈现中文引号/快照→当时记录/补稳定码、跨货主提示、批量撤销逐项 rejected/unknown、日期独立节点+Tooltip、P21 摘要 126→90；产品 5+测试 8） | **已由 t62 PASS/t63/t64 pass 关闭（功能/测试/清理）**：第一次 L3 原始未通过（单测 1295/1305、E2E 主 729/783、目录 39/39，原始证据保留）；t62 合同 25/25、Fix A 9/9+回归 22/22、10k 探针 9/134/21/375/245ms 无全表扫、清理 30323→284、Web 22/22、cleanup 7/7、p24 真实 worktree 1/1、bucket-ui 快照 8/8；t63 pass（R63-L1 优化器提示依赖既有索引名、R63-L2 U1 预热/钉 13、R63-L3 U6 成对 CRLF、R63-L4 U3 否定用例口径）；t64 pass（R64-L1 性能 3 项未关闭仅例外、R64-L2 摘要说明改 Tooltip 详情仍可见、R64-L3 快照 p24 环境归因+pageSize 200 低残余、R64-L4 batch-actions 无专门单测依赖 b6b-step3 E2E）；r1-l3-read-perf 合同 10000 journals/3316426 audit bytes/outboundActualsMs=45/overviewMs=832/planIndex=journal_operation_fk/onHandPackages=40006 |
| L3-R2 性能 3 项（FL-09/FL-20）与第二次完整 L3 用户例外 | R1-29；`R1_ACCEPTANCE` §7C/§8；`E2E_FLAKE_LEDGER` R1 收口段 | 无代码/阈值/重试改动（性能 spec/playwright 配置相对 2651336b 零 diff）；仅第二次完整 L3（t66）的 `b6i4-resize-performance:27` inbound/outbound、`list-ux-a-resize:50` inbound 三项既有 >50ms 性能长任务按用户 2026-12-21 22:29 批准记原始数字；不关闭 FL-09/FL-20、不放宽阈值/删断言/加 retry、不写全绿/通过、仅本次不自动扩展；其他任何失败仍停下；t61 任务保持 failed（功能修复 4bc32b56 已落盘） | **未关闭（保持 OPEN）**：t61 隔离 repeat-each=2 3 passed/5 failed（b6i4 in 0/2 53/55ms、out 1/2 57ms、list-ux-a in 0/2、out 2/2）；master 基线历史 3/10；JS 处理器 <7ms、超限在浏览器布局绘制/React 提交；R1 拖拽路径/inbound 列零 diff；第二次完整 L3（t66）待 verifier 在含 t65 收口 docs 的最终 HEAD 上执行，结果未预写；不授权 merge/push/预览/业务库迁移 |

| 第二次完整 L3 未通过（F66-1 list-column-fixing:56 非批准例外；F66-2 FL-09 55ms 第二次批准例外）；F66-1 测试竞态修复 | R1-31/R1-32/R1-33；`R1_ACCEPTANCE` §7D；`E2E_FLAKE_LEDGER` R1 第二/第三次段；`WEB_UX_SPEC` L3-R3 注记 | 第二次 L3（t66，785c745c/4bc32b56）：单测 1306/1306 pass；E2E 主 781 pass/2 fail（F66-1 list-column-fixing:56 30s timeout；F66-2 list-ux-a-resize:50 inbound 55ms）；目录 39/39 pass；整体未通过；原始证据 `.local/evidence/review-rectification/r1/l3-r2/` 保留。F66-1 根因=测试竞态/时序（非产品缺陷）：列设置 Popover `ant-zoom-big` 入场缩放位移→指针脱离行→hover-only 钉选图标隐藏→not stable→not visible 30s、弹层仍开；t67 `ff8ccee0`（父 785c745c；仅 2 测试文件 +20/−2）新增 `waitForColumnSettingsSettled`（可见→zoom class 移除→子树 Web Animations finished；无 sleep/retry/阈值/产品改动）用于 gear click 后/pin/reorder；原断言/13 字段 XLSX 一致性保留。t68 独立 repeat5 5/5+完整 spec 3/3 PASS、t69 评审 pass；R69-L1/L2/L3 边界保留；不新增/不关闭 FL。用户 2026-12-22 明确批准第三次完整 L3（预算例外），**FL-09/FL-20 例外不扩展到第三次**（仅剩它们失败仍按未通过停下、其他失败同样停下）；FL 保持 OPEN、不写全绿/通过；不授权 merge/push/预览/迁移/发布 | **第二次 L3 未通过（原始数字保留）；F66-1 测试竞态修复经 t68/t69 关闭根因（不新增 FL、不关闭既有 FL）；FL-09/FL-20 保持 OPEN；第三次完整 L3（t71）已获用户明确批准待 verifier 在含 t70 收口 docs 的最终 HEAD 执行，不预写结果** |
| F66-1 测试时序竞态（list-column-fixing:56）与 R69 lows | R1-32；`R1_ACCEPTANCE` §7D/§8；`WEB_UX_SPEC` L3-R3 注记 | 仅测试侧等待修复 `ff8ccee0`（不改产品/Playwright 配置/性能 spec/阈值/断言；无 sleep/retry/fixme/skip/force）；原始 L3 0/1、冻结单例 1/1、pre-fix 空闲 repeat5 5/5+完整 spec 3/3（未复现，R69-L3 证据边界）；post-fix 实现方 repeat5 5/5+完整 spec 3/3+reorder 1/1+preflight/build exit0；t68 独立 repeat5 5/5（1.4m）+完整 spec 3/3（1.2m，differences=0）；t69 pass | **已关闭根因（t68/t69）**：R69-L1 helper 依赖 antd `ant-zoom-big-appear` 类名+Web Animations（升级若同时变更需同步；无限动画理论可致等待超时，当前有限 zoom）；R69-L2 其它未用 helper 的 hover-only 入口（如 `inbound-fixed-columns.ts:59-64`、`list-row-number.spec.ts:88-94` 自带 toPass）理论仍有同类竞态，本批范围外、L3-R2 已通过、t71 若出现其他失败仍停下；R69-L3 pre-fix 空闲 repeat5 未复现；不把空闲隔离当产品逻辑证明、不新增/不关闭 FL |

**R1 文案/体验门禁（R1-20）**：R1 新增/修改用户可见文案现在就必须符合腈纶仓储业务中文、无新增开发/数据库/内部技术词（静态扫描命中 0，不得新增 allowlist 豁免）；错误/成功/明确未保存/未知结果映射一致；R1 不得回退既有布局与体验（U-10 属 R2）。R1 验证仅定向 L0/L1/L2；完整 L3/合并/推送/预览/业务库迁移待用户另行授权。

> **2026-12-17 合并与预览状态**：P20+P21 组合候选 `8a6fbf65` 经用户批准以 `--no-ff` 合并 master（merge **`1c05015c`**）并 push；组合 L3 R2 通过（完整 test 1149/1149、E2E 主 717/717 + 目录 22/22、exit 0、无重试/无 flaky；详见 `.local/p21-test-ledger.md`）；常驻预览已重建于 master `1c05015c`，预览库 `maozhi_preview_ee33f6c8441a55c0` 已应用迁移 061；FL-05 关闭、FL-09/FL-20 保持 OPEN（未使用例外、不关闭）；P20/P21 用户验收仍待定；资料与配置组/系统管理组未启动；合并后未改产品/测试/迁移。
>
### P23 资料与配置组专项整改与视觉重构（2026-12-18 收尾；18 项全部整改并关闭；T7 最终 L2 通过（t38/t42）；T9 审计 t43 pass/PG=0；**L3 R1（`d0b2622a`）未通过**（单测 1163/1163；主 743/4 failed [FL-09×2 + 新增 p5-3×2]；目录 31/31）；**L3 R2（`23e446b8`/`b09902b8`）未通过/不满足“仅 FL-09”交付口径**（单测 1163/1163；主 745/2 failed [FL-09 54ms 例外内 + FL-05 复发 Escape 焦点 5s]；目录 31/31；p5-3 7/7）；**L3 R3（`00806e2e`，docs-only）未通过/不满足“仅 FL-09 与/或 FL-05”交付口径**（单测 1163/1163；主 744/3 failed [FL-20 70ms + web-lists 30s×2]；目录 29/2 failed [catalog-upload-errors fixture 60s/login 5s]；p5-3 7/7；FL-09/FL-05 本轮未出现；R1/R2/R3 同产品代码失败集合不同、无产品确定性回归；第 3 次 L3）；**用户决定（2026-12-18）**：FL-20 保持 OPEN + P23 本次例外；4 条负载/超时按环境例外（不改测试超时/断言）；**批准第 4 次完整 L3**（默认上限已到，登记原因：R3 仅 FL-20 + 环境超时，无产品确定性缺陷）；判定口径：仅 FL-09/FL-20/FL-05/环境负载超时例外可为失败项 → 按原始数字交付候选，其他产品/新增/确定性/目录失败停下；不自动第 5 次；新候选 = `00806e2e` + 本次 docs（docs-only；产品/测试零改动）→ T7 第 4 次完整 L3；**L3 未通过、不写通过；用户验收未做**）；无未关闭 blocker/high/medium（Low/AD/用户项见下）。

P23 在分支 `codex/p23-master-config`（基线 `5ba47cda`）完成；用户 2026-12-17 委托。提交链：`d4efd733`…`95bd19b1`…`5fad7f31`…`1edf30a6`（Wave 0）→ `f1319a7a`/`54f3edaa`/`7c8703de`（Wave 1）→ `8ac8e395`/`da5f37db`/`04b66783`/`7279e03c`/`eaeda05e`/`8a21d449`（Wave 1–4 修复与实现）→ `cbe95baa`/`be3ecf9f`（L2 修复）→ `86dbb1bf`/`f9fc102e`（两 spec 修复）→ `6514d95f`/`47835497`（PG-1 修复与审计登记）。T7 最终 L2：t29 未通过 → t35 严格未通过（2 条旧 spec 漂移）→ T3 t36 修复 → t38 通过（等效主 136/136、目录 31/31）→ PG-1 修复 → t42 通过（主 6 spec/39 tests 39/39）；Web 148/148、API 45/45；dist 164/8,248,634；迁移 122/61/061；40/15/23/7；openapi 零 diff。T9 审计：t30 needs_revision（PG-1 业务字典 B 表格布局）→ T6R t40 修复 → T8 t41 pass → t43 复评 pass、principle gap=0（PG-1 closed；aligned 16、AD-1…AD-7、L-1 closed、L-2…L-8 残余；after 173 张）。**无未关闭 blocker/high/medium；Low 残余与用户项见下；不写 L3/验收/合并通过。**

| 编号 | 级别/状态 | 问题 | 处理/归属 |
|---|---|---|---|
| AF-P23-1 | 18 项（已关闭） | REPORT §4 01–18（MC-01…MC-18）：联系人投影/映射/查码/版本守卫/分类/批次/搜索/字典/缓存/遮挡/导出/冲突/管理目录/轨迹/导入/首屏/字段编号/空错权限 | 全部整改并由独立复核/测试/视觉关闭（`P23_ACCEPTANCE` §2/§2.12）；T8 t18/t22/t26/t28 pass |
| AF-P23-2 | A-01（已关闭） | 目录概览门禁 `gate.allowed` 在停用/关闭时未置 false | T2 Wave 1 后端 + T5 三入口守卫；T8 t26 pass；A-01 未放宽 |
| AF-P23-3 | S1/S2/S3（已关闭） | 联系人抽屉写入口角色/列表联系人投影/加载失败闪 0 | T3/T2/T6R/T5 实现；T8 t18/t22/t28 pass |
| AF-P23-4 | G-01（不纳入） | 同规格重量偏离 >10% 标黄（既有规格缺口） | 不纳入 P23；最终用户报告单列；不写已解决 |
| AF-P23-5 | G-02/G-03（注记） | 全局交接登记时间缺失/目录关闭查询 422 现状 | 不纳入/现状注记；不改语义 |
| AF-P23-6 | M-01（已关闭） | 多货主条码→商品映射口径 | 禁止按前缀/位置推断；按货主配置编码列→同货主 external_code；同码跨货主可映射不同；无编码列/未匹配=未映射仅参考重量；legacy 只读；T5 Wave 4；T8 t26 pass；映射机制不变；新映射/迁移/全量增量/Excel 未实现待用户/设计确认 |
| AF-P23-7 | F 项/评审（已关闭） | T8 各轮 F-01…F-06（t11/t20/t23/t26）、T3 t21/t36、T6R t27/t40、T5 t25/t32、T2 t17/t24、T7 t15/t16/t29/t35/t38/t42 | 全部修复/复核通过；F-06 证据已补齐；PG-1 closed；残余 Low 见下 |
| AF-P23-8 | Low 残余（不阻断） | `CustomFieldEditor` 内部 `useIsAdmin` 防御未加（唯一调用受门禁）；导出禁用 Tooltip 焦点；owner-capability 标题取 baseline；`refreshLatest` 极端竞态；批次抽屉无默认 X；Tooltip 仅 hover；轨迹时间折行；200% 页头竖排（基线既有）；字段数字小数位口径；长键省略；分类计数 | 记录；后续 UI/口径批；不阻断本次 L3 |
| AF-P23-9 | AD-1/AD-6/AD-7（acceptable deviation/残余，待用户知悉） | F-08 1280=7 行 vs 目标 9（硬门槛 ≥8/≥6 达标）；200% 字段/编号 1280 横滚 1088/404；dateKey 不一致 22px | 不阻断本次 L3；如用户坚持目标 9 行/200% 零横滚另议（不缩字号/隐藏列） |
| AF-P23-10 | 用户项 | 凭据事件；用户验收；合并/推送/预览/迁移；新映射/迁移/全量增量/Excel 方案 | 待用户/设计确认；未实现；不写批准 |

| AF-P23-11 | L3 R1（未通过；不新增 FL） | P22+P23 合并候选 `d0b2622a` L3 R1：完整单测 1163/1163；主 E2E 743/4 failed、目录 31/31；主未短路目录 | 4 失败：FL-09 既有 OPEN×2（list-ux-a-resize inbound/outbound 54/51ms>50ms；隔离 repeat5 5/10；P23 未改该 spec/路径/components）；新增 p5-3×2（ownerOption 下拉未找到刚建货主；隔离 repeat5 10/10 通过 → 共享状态/测试隔离，非产品缺陷、非确定性）；L3 未通过、不可验收/合并；第 1 次完整 L3（未自动第 2/3 次）；FL-09 保持 OPEN；p5-3 测试隔离修复已交（T3 t45；T8 t46 pass）；不登记新 FL |
| AF-P23-12 | 用户决定（2026-12-18） | ① 修 p5-3 测试隔离+第 2 次完整 L3；② 批准 P23 的 FL-09 既有 OPEN 例外（不关闭/不写全绿/不继承 P5-3 旧例外；仅剩 FL-09 按原始数字交付候选）；③ 接受 T9 AD-1/AD-6 为可接受偏差/残余 | T3 t45 已修（仅 `tests/e2e/p5-3-owner-capability-catalog.spec.ts` +8/-2：owner 下拉 click+`fill(name)` 服务端搜索再断言/选择、商品建档同；原断言保留；`--repeat-each=5` 35/35 exit 0；产品零改动；报告 `.local/evidence/p23/t3/l3-p5-3-isolation.md`；T8 t46 复核 pass，Low：`t45-web-tsc.log` 0B/`.exit=0`）；计划：T1 t47 → 新候选（`d0b2622a` + p5-3 测试修复 + T1 docs）→ T7 t48 第 2 次完整 L3；L3 后不追加提交（含 docs）；L3 结果只 `.local`/用户报告；用户验收/合并/推送/预览/迁移需用户批准 |
| AF-P23-13 | L3 R2（未通过；FL-05 重开） | P22+P23 合并候选 `23e446b8`/`b09902b8` 第 2 次完整 L3 R2：单测 1163/1163；主 745/2 failed [FL-09 inbound 54ms 例外内；FL-05 复发 inbound-list-toolbar:46 Escape 焦点未回「视图」Expected focused/Received inactive 5s]；目录 31/31；主未短路；p5-3 7/7（R1 :401/:459 消除）；R2 相对 R1 产品/API/契约/迁移零改动 | FL-05 已于 P21 关闭 → 复发；隔离 repeat5 inbound-list-toolbar 5/5 通过、list-ux inbound 1/5 通过；环境/测试时序（焦点恢复），非本次改动引入的确定性回归；需重开 FL-05；FL-09 保持 OPEN；不满足“仅 FL-09 为唯一失败项” → L3 未通过、不按例外交付、不可验收/合并；第 2 次完整 L3；未自动第 3 次；不新增 FL（FL-05 重开）；未用 retries |
| AF-P23-14 | 用户决定（2026-12-18） | 重开 FL-05 + P23 本次例外（不关闭/不写全绿/仅本次/不自动延伸；证据：R1 同产品通过、R2 相对 R1 产品零改动、隔离 5/5；环境/测试时序）；批准第 3 次完整 L3（默认上限已到；原因：仅剩 FL-09 例外内 + FL-05 复发环境/时序，无新增产品/确定性缺陷；p5-3 7/7）；判定口径：仅 FL-09 与/或 FL-05 例外可为失败项 → 按原始数字交付候选，其他失败停下；不自动第 4 次 | 新候选 = `23e446b8`/`b09902b8` + 本次 docs（docs-only；产品/测试零改动）→ T7 第 3 次完整 P22+P23 L3（主/目录分别、retries=0、workers=1、独立临时库）；L3 后不追加提交（含 docs）；L3 结果只 `.local`/用户报告；验收/合并/推送/预览/迁移待用户；FL-05 重开登记于 E2E_FLAKE_LEDGER；P21 关闭历史保留 |
| AF-P23-15 | L3 R3（未通过；FL-20 与环境超时） | P22+P23 合并候选 `00806e2e`（docs-only）第 3 次完整 L3 R3：单测 1163/1163；主 744/3 failed、目录 29/2 failed（目录未全过；主未短路）；5 失败：FL-20 `b6i4-resize-performance:27` inbound 70ms（隔离 repeat5 0/5）；`web-lists:40` stock/audit 30s 超时（隔离 10/10 通过；R1/R2 同产品通过）；`catalog-upload-errors:15` fixture 60s、`:30` login heading 5s（隔离 10/10 通过）；FL-09/FL-05 本轮未出现；p5-3 7/7 | FL-20 保持 OPEN；环境/性能阈值（同族 FL-09）；P23 未改该 spec/拖拽路径/`components/**`；R1/R2/R3 同产品代码失败集合不同、无产品确定性回归；未修产品测试/未加 retries/未重跑完整；不新增 FL；不满足“仅 FL-09 与/或 FL-05”口径 → L3 未通过、不可验收/合并；第 3 次 L3（用户批准、上限已到）；未自动第 4 次 |
| AF-P23-16 | 用户决定（2026-12-18） | ① FL-20 保持 OPEN + P23 本次例外（不关闭/不写全绿/仅本次/不自动延伸）；② 4 条负载/超时按环境例外（隔离 10/10、R1/R2 通过；不改测试超时/断言；仅本次、不自动延伸）；③ 批准第 4 次完整 L3（默认上限已到；原因：R3 仅 FL-20 + 4 条环境/负载超时，无产品确定性缺陷；FL-09/FL-05 本轮未出现；p5-3 7/7） | 判定口径：仅 FL-09/FL-20/FL-05/环境负载超时例外可为失败项 → 按原始数字交付候选；其他产品/新增/确定性/目录失败停下；不关闭 FL/不写全绿；不自动第 5 次；新候选 = `00806e2e` + 本次 docs（docs-only；产品/测试零改动）→ T7 第 4 次完整 L3；L3 后不追加提交（含 docs）；L3 结果只 `.local`/用户报告；验收/合并/推送/预览/迁移待用户 |
- 证据：`.local/p23-test-ledger.md`、`.local/evidence/p23/**`、`.local/p23-visual-audit.md`、`.local/evidence/p23/t9/audit.md`、`.local/evidence/p23/t1/final-closeout.md`；T7 `final-l2-r2.md`/`final-l2-r3.md`/`final-l2-r4.md`。P22 历史不改。


### P22 系统管理 B + 侧边导航 + 库存查询内边距（2026-12-17 实现/独立验证/评审/视觉完成（T2/T3/T6R/T7/T8/T9；候选 `92ef9132`）；T7 t14 L2 首轮未通过 → 修复 `78922e50` 后 t20 **134/134**；G-1 经 T3 t21 修复 `92ef9132`、T8 t22 pass、T7 t23 **20/20**、T9 t24 **G-1 closed / principle gap 0**；**无 open blocker/high/medium**；**P22 组级 L3 暂缓（用户 2026-12-17 17:35：与 P23「资料与配置组专项整改」合并候选一起执行；P22 单独 L3 未执行）、用户验收未做、未合并/未 push/未预览**）

P22（系统管理 B 六视图 + 侧边导航 + 库存查询内边距；三项同一发布单元）在分支 `codex/p22-system-nav-shell` 完成：起点 `master f3d41f3f`；`71fc6ca8`（T1 docs）→ `81a61011`（实现）→ `78922e50`（L2 修复）→ `92ef9132`（G-1 弹窗修复）；T10 closeout docs 为工作区改动（未提交）。相对基线 83 文件（+4049/−737）；计数 **40/15/23/7**、迁移 **122/61/最新 061**（无新迁移）、无新路由/菜单/权限/角色/依赖/写链。实现/验证/评审/视觉：T2 审计后端/契约/OpenAPI（140 动作→business 91/identity 15/configuration 34；列表/统计/时间线对象/导出同谓词）；T3 六视图；T6R 导航 23 项图标 + 真实滚动容器提示、库存查询 24px+16px 补偿（净 +4px）；T8 评审 t7/t8/t9/t10/t11 全 pass（t11 的 1 medium F-01 经 t12 修复、t13 复评 pass）、t18/t19/t22 pass；T7 t20 定向 134/134（22 spec、`retries=0`/`workers=1`、exit 0）、t23 G-1 定向 20/20 + build/preflight exit 0；T9 t15 审计 → G-1 修复 → t24 复评 closed。**无 open blocker/high/medium；P22 组级 L3 按用户 2026-12-17 17:35 新指示暂缓，与 P23「资料与配置组专项整改」一起在合并候选上执行；P22 单独 L3 未执行**；证据在 `.local/evidence/p22/`（不进 Git），汇总见 `P22_ACCEPTANCE` §5/§8/§11、`DECISION_LOG` P22-17…P22-22 与 `.local/p22-test-ledger.md`。不写 L3/验收/合并通过。

| 编号 | 级别 | 问题 | 处理 / 归属 |
|---|---|---|---|
| AF-P22-1 | medium（已关闭） | T8 t11 F-01：`Audit` 为把列表/时间线切换放进结果工具栏而复用 `BusinessList` 的 `tableLabels` 机制，`ListTable` 的 `resultBar` 使 ProTable 选择告警（`role=status`「已选择 N 条；变更筛选将清空选择」）与「清空选择」按钮不渲染，`web-lists` audit 分支断言失效 | T3 t12 修复（移除 `tableLabels`；切换行改由 `AuditLayout` `chart` 槽位放在结果区上方；保留 `AuditResultToolbar`）；T8 t13 **复评 pass**（F-01 关闭）；T7 t20 web-lists 8/8、B1B1_UI audit 通过；T9 审计确认选择告警+清空选择保留；**closed** |
| AF-P22-2 | high/blocker（已关闭） | **G-1（T9 t15 principle gap）**：2026-11 阻断「关账确认」弹窗 520px 内 `PendingDocuments` 5 表 min-content≈1050，约束只在 `.period-detail` 下 → `.ant-modal-wrap` 1440 横滚 94px / 1280 174px、内容高 1291、footer 初始在视口外（y≈1239..1271） | T3 t21 修复 `92ef9132`（`centered`、`className="period-modal"`、`width="min(920px, calc(100vw - 32px))"`；重开 520；`.period-modal .ant-modal-body { min-width:0; max-height:calc(100vh - 240px); overflow-x:hidden; overflow-y:auto }`；`.period-modal-content`/Space/section/Table 包装 min-width 约束；表内容 `overflow-x:auto`；保留 `.period-detail` 规则与确认/阻断/禁用语义）；T8 t22 **评审 pass**；T7 t23 **20/20** + 1440/1280 实测（wrap/doc/body 无横滚、body 内滚 1138>720/560、footer 846..878/686..718 视口内、5 表中 3 表内滚、Alert/按钮不裁切）；T9 t24 独立复拍 **G-1 closed、principle gap = 0、审计门禁通过**；**closed** |
| AF-P22-3 | low（已关闭/已补） | T8 t2/t3 证据留痕 F-01/F-02（T2/T3 报告声称 `exit 0` 但日志无 `exit_code`/sidecar、日志 mtime 早于最终文件等） | T7 t14/t20 统一重跑定向单测并落 `exit_code`/sidecar（API 69/69、Web 125/125、map 14/14；r2：Web 125/125、API 17/17）；T3 t12 补 `*-exit.txt` 与报告更正；T8 t13 确认 F-02/F-03 已补；**closed（证据项，非产品缺陷）** |
| AF-P22-4 | low（已关闭/已记录） | T8 t5 F-01：T6R 库存查询补偿报告将 16px/净 +4px 写作恒定，实际依赖 rows 视图 `stock-list` 两处 gap 与摘要两行；bucket/单行摘要净上移不同 | T7 t14/t20 实测 rows 门槛全过：1440 首行 386（≤480）/行高 70/可见 9 行（≥7）/筛选 1 行；1280 首行 412（≤540）/行高 70/可见 6 行（≥5）/摘要 2 行；`P19_QUERY_DENSITY` 1440 `wideFirstRowTop 388`/1280 `firstRowTop 414`/行高 75/可见 9/6；padding 24/24/24/24；T9 复核两行摘要 4px 行距可读；T6R 报告与 `P22_SPEC` 已注明前提；**closed（不阻断）** |
| AF-P22-5 | low（open residual，留用户） | **F-04 / R-7**：审计保存视图改筛选后工具栏保留选中视图名（P10 基线重置为全部）；未改 schema/key | T8 t6-r1/t6 登记；T7 t14/t20 复测仍保留；T9 R-7 记录；**留队长/用户决定，不写成已修复** |
| AF-P22-6 | low（open residual，保留） | **R-2（中低）** 审计首次勾选表头/首行下移 72px（`ant-pro-table-alert-info-content`；P10/P12 既有、P22 F-01 A 恢复；`/inbound` 同条件 0；与 AGENTS「勾选不得造成表格位移」及 P19 F-DR-08 先例冲突）；**R-3** 导航图标 glyph 14px（wrapper 16px token、antd iconSize 覆盖）；**R-4** 折叠浮层玻璃态（antd 默认，非 P22 引入）；**R-5** 健康覆盖度摘要无原因（原因在卡片）；**R-6** 恢复确认「原因」措辞（既有流为输入 `RECOVER`，P22 未改 restore-*） | T9 t15/t24；T8 t6/t13；T7 r2 §5；**均不阻断 L3，保留不写成已修复/已关闭**；R-2 若要求严格守规矩=需修复项（同步 `web-lists`，新 SHA），交用户；R-6 对齐规格文字或后续加字段。**（R2 取代：R-2 首次勾选位移由 R2-04/F19 重新验收，旧豁免不再沿用；其余 R-3…R-6 不变；见文首 R2 台账。）** |
| AF-P22-7 | low（acceptable deviation，7 项） | **D-1** 审计表结果列被右固定操作列遮挡（1440 仅 28/140px、1280 渠道+结果整列；表内横滚 112/272px；P10/P12 既有列宽、P11 D1 先例；页面 0 横滚）；**D-2** 审计首行 y≈585 vs B≈380（保留 P10 视图工具条行 + 切换行在结果区上方，5 行可见，无硬门槛）；**D-3** 切换行在结果区上方；**D-4** 账号无搜索；**D-5** 立即备份/刷新在子视图上方；**D-6** 导航无 chevron/组标题纯文字/@ant-design/icons；**D-7** 期间详情表内横滚 980/1050 vs 888/760 | T9 t15 判定 acceptable deviation（理由/影响见 `.local/p22-visual-audit.md` §6/§8）；t24 保持；**不阻断 L3；D-1/D-2 交用户决定后续口径**。**（R2 取代：D-1 结果列遮挡/D-2 审计行高涉及 F23/F19 范围由 R2-04 重新验收；D-3…D-7 仍按原记录；见文首 R2 台账。）** |
| AF-P22-8 | info（failed 证据留痕） | **T7 t14 L2 首轮未通过**（`81a61011`）：134 tests → 123 passed / 11 failed（F-PROD-01 5：`shell-p12:232`、`sidebar-ia:260/348`、`sidebar-table-layout:58`×2；F-TEST-01 5：`period-close:52/84/126/163/216`；F-TEST-02 1：`sidebar-ia:196`）；F-PROD-02 由独立探针量测发现（页面横滚 1578/1546，首跑被 F-TEST-01 挡住） | 失败冻结 `.local/evidence/p22/t7/failures/`（trace/error-context/screenshot + report/API 日志）；隔离：period-close:52 `0/5`、sidebar-ia:196 `0/5`、sidebar-ia:348 `0/5`（`isolation.log`/`isolation-report.json`）；归因 **产品 F-PROD-01/02 + 测试 F-TEST-01/02**（非 FL、非环境/共享状态）；修复 `78922e50` 后 T7 t20 134/134；T6R t16 R1/R2 两次 15/1（测试同步）→ R3 16/16；T3 t17 并发端口 r2 exit 1（环境）→ 独占 r3 5/5；**均未登记 FL，未使用 retries 刷绿**；详见 `E2E_FLAKE_LEDGER` P22 段 |
| AF-P22-9 | info（夹具/观察，不阻断） | 弹窗常量 `min(920px, calc(100vw - 32px))`/`calc(100vh - 240px)` 未入设计 token（组件级响应式常量）；阻断弹窗 5 表中 3 表保留表内横滚（数据未裁断）；body 内滚无持久滚动条指示（Alert 顶部可见、底边内容截断提示可发现）；fresh 库 2026-11 默认无待入账（余量 0），blocked 样本需隔离库播种（T7 播种 `RK-20261101-001`；T9 另加 2026-11 计划单验证「阻断 1 + 余量 1」；T3/T7 blocked body scrollHeight 1138 vs T9 1076 属夹具差异） | T9 t24 记录、T7 t23 §5；**不阻断、如实保留；不写成已修复/已消除** |
| AF-P22-10 | info（收口口径） | P22 收口状态：实现/独立验证/评审/视觉完成；G-1 closed、principle gap 0；F-01/F-02 实现/验证通过但 P22 验收未执行、不写已关闭；F-03 按静态提醒口径保留、不宣称实时联动；**无 open blocker/high/medium**；**P22 组级 L3 暂缓（用户 2026-12-17 17:35：与 P23 合并候选一起执行；P22 单独 L3 未执行）** | T10 t25 收口：`P22_ACCEPTANCE`、`P22_SPEC`、`DECISION_LOG` P22-17…P22-22、本文件、`E2E_FLAKE_LEDGER` P22 段、`IMPLEMENTATION_PLAN`/`PRODUCT_MASTER`/`P12_ACCEPTANCE`/`TEAM_TEST_GOVERNANCE` §28、`.local/p22-test-ledger.md`、`.local/evidence/p22/t10/closeout.md`；**P22 单独 L3 未执行（暂缓，与 P23 合并候选一起；合并/推送/预览/迁移另行批准）；用户验收未做；FL-05 维持关闭、FL-09/FL-20 维持 OPEN、不自动沿用 FL 例外** |

**P22 结论边界**：无 open blocker/high/medium；G-1（AF-P22-2）已 closed（T3 t21 / T8 t22 / T7 t23 / T9 t24）；F-01 medium（AF-P22-1）已 closed；证据项 F-01/F-02（T2/T3 low）与 F-01（T6R low）已补/已记录；F-04/R-7、R-2…R-6、7 acceptable deviations、弹窗常量/表内横滚/body 内滚/fresh 库夹具注记保留（不写成已修复）。**P22 组级 L3 暂缓（用户 2026-12-17 17:35：与 P23「资料与配置组专项整改」一起在合并候选上执行）；P22 单独 L3 未执行、用户验收未做、未合并/未 push/未预览；L2/T9/T8/T7 定向通过 ≠ L3 通过 ≠ FL 关闭 ≠ 可合并；合并/推送/预览需用户明确批准。** 证据 `.local/evidence/p22/`、`.local/p22-visual-audit.md`、`.local/p22-test-ledger.md`；报告 `.local/evidence/p22/t10/closeout.md`。

### P21 入出库柜号功能优化（2026-12-17 实现/独立验证/评审/视觉完成；T7 L2 pass、T9 视觉 pass、T8 终审 pass；**L3 R1 已执行未通过（`d2c3340b`；8 失败=产品 2/测试 3 项/FL 族 2）；修复 `36f7483b`、T8 t42–t45 pass、T7 t51 定向 pass；L3 R2 待新候选**；无 open medium+；残余 low/FL 保留；**P21 未验收；未合并/未 push/未预览**）

P21（入出库柜号功能优化，A+B）在分支 `codex/p21-container-number`（起点 P20 冻结 `47ca3862`，最终 HEAD `48397fd8`，产品/测试字节 `a557b326`，47ca3862..HEAD 129 files，迁移 122/61/最新 061，计数 40/15/23/7 不变，dist 163 files/8,135,149 bytes/index `1a39dfbd…`/聚合 `15dc8c88…`）完成。实现/独立验证/评审/视觉：T7 L2 **pass**（t34；preflight/build exit 0；Web 112/112；API 152/152；E2E 43 spec/209 首跑、`retries=0`、`workers=1`；`p21-container-w2` 11/11；`inbound-list-toolbar` 3/3）；T9 视觉 **pass**（t27 fail → T3 t35 修复 → t37 pass；F-01/F-02 关闭；0 principle gap、无新增 medium+）；T8 各评审与**终审 pass**（t39；无 open blocker/high/medium）。**无 open medium+ finding**；以下 low/边界保留，不写成已修复；证据在 `.local/evidence/p21/`（不进 Git），汇总见 `P21_ACCEPTANCE` §11、`DECISION_LOG` P21-21～P21-23 与 `.local/p21-test-ledger.md`。**P21 未验收；L3 R1 已执行未通过（`d2c3340b`）；修复 `36f7483b`（T8 t42–t45 pass、T7 t51 定向 pass）；完整 L3 R2 待新候选（用户 2026-12-17 提前授权直接跑）；未合并/未推送/未重建预览。**

| 编号 | 级别 | 问题 | 处理 / 归属 |
|---|---|---|---|
| AF-P21-1 | medium（已关闭） | T25-F-01（W2）：出库详情 `ShipmentMetrics` 把「trips 不可用」当成「无有效趟」，historyReadOnly 详情回退计划柜号；`/trips` 加载/失败时确认弹窗默认/提交可能清空首趟计划或当前趟柜号 | T3 t28 修复（`shipmentTripBriefs` 从只读 `/shipments` 派生历史推趟、`confirmTripsReady` gate、未知默认省略/已知空保留、摘要「暂不可核验」/失败重试）；T8 review-t17 Round 2（t29）**pass**；T7 L2 `p21-container-w2` 用例 6–9 与 11/11；T9 t37 无回归；**closed**（针对原 finding 范围） |
| AF-P21-2 | medium（已关闭） | T9 F-01：1280 详情顶部摘要超 `object-facts ≤90`（入库 98px、出库 112px） | T3 t35 修复（新增 `fact-value.tsx`：≤1280 对 >16 字符用既有 `OverflowText` 单行+完整 Tooltip+Esc/aria；1440 仍 >40；`≤90`/字号/字段/标签不变；CSS 零 diff）；T8 review-t35 **pass**；T9 t37 复验：1280 入库 76/出库 90、1440 76/90、64 字符 76/76、空 76、长 CJK 90/90、Tooltip 全文/Esc；**closed**；1281–1439 未测边界见 AF-P21-6 |
| AF-P21-3 | medium（已关闭） | T9 F-02：真实 060 旧库显式非空柜号确认 409 `SCHEMA_NOT_MIGRATED` 仅显示通用冲突，未显示迁移原因 | T3 t35 修复（新增 `schema-migration-error.tsx`：仅 409 + `serverMessage /未应用\s*061/` → 服务端中文迁移原因 +「当前输入已保留」；`ShipmentDialog` 迁移错误优先于 bucketConflict/通用 `RequestError`；`ChangeVehicleDialog` 同步；其他 409/422 不匹配走原提示）；T8 review-t35 **pass**；T9 t37 真实 060 复验：迁移原因/输入保留/弹窗保持/重试仍携带/换车迁移 409/其他 409·422 不回归；**closed**（合同验收项）；残余 R-01 全局 toast 见 AF-P21-4 |
| AF-P21-4 | low（open residual，保留） | R-01：真实 060 显式非空提交时，模态内迁移原因正确，但全局 `ErrorNotifications` 仍弹通用标题「该单据已被修改，请刷新后重试」 | T9 t37；来源为既有 `api/client.ts` 非 GET 失败统一通知 + `ApiError` 409 通用映射（t35 未改兜底）；T8 t39 记录为 **low residual**、不阻断 closeout/L3；用户可决定后续在全局通知层显示迁移原因/去重；**不写成已修复** |
| AF-P21-5 | low（open residual，保留） | R-02：出库详情「操作记录」仍显示「车牌」（`apps/api/src/features/audit/changes.ts:48` 共享审计映射，同时服务车辆主数据审计） | T9 t37；**T8 t39 裁决**：按现有 D7 枚举范围（入出库业务界面/导出 + 报表明细扩展列标签）作 **low residual**，不阻断 closeout/L3；**不宣称所有页面零「车牌」**；如需合并前解决，另立按动作上下文（出入库动作→车号；车辆档案→车牌）修复并复验后再合并；**不写成已修复** |
| AF-P21-6 | low（文档已收口/边界） | R-03：1280 紧凑阈值 16 未入规格；1281–1439 中间宽度未测 | T1 `48397fd8` 补记 `P21_SPEC` §6.6 / `P21_ACCEPTANCE` J-02/E-03/E-04；T9 t37 接受 1280 紧凑策略；**文档项已收口**；1281–1439 为已记录边界（不写成已测） |
| AF-P21-7 | low（既有，未改） | T9 F-03：确认/换车弹窗 Tab 轨迹含 1 步 BODY 哨兵（antd Modal）；F-04：列表车号/柜号 140/160 列长值单元格省略，视觉可能看不到「等N辆/个」后缀 | T9 t27/t37；均 low/acceptable deviation、不阻断；F-04 完整文本保留在 DOM/aria-label/Popover/导出，典型业务长度可完整显示；**不写成已修复** |
| AF-P21-8 | low（观察/边界） | T8 t36 F-01…F-04（1280 阈值规格/宽度边界、F-01 自动化未断言 1440 精确 76/90、ChangeVehicleDialog 迁移无独立 E2E、`serverMessage` 匹配维护性、T3 报告措辞）；T8 t29 R2-F-01（旧 052 无 053 Web 未验）；T7-T33-O1（outbound 保存视图菜单 Esc 后焦点回触发偶发，既有 DocumentViewMenu 竞态）；T3/T7 low（`ContainerNoField` 失焦 trim 不触发草稿 `onValuesChange`、共享组件位于 `features/inbound`、无独立 PATCH 仅柜号 Web 入口、草稿 PATCH 不带 `containerNo`、无新增专门键盘 E2E）；T2 早期日志无 `exit_code`（T7 L2 已含） | 各报告/T1 记录；low/边界、不阻断、**不写成已关闭**；P21 目标 060/061，旧 052 Web 如纳入兼容需另行修复；组合候选若仅剩既有 FL 等需豁免项，须用户针对组合候选另行明确批准（P21-20） |
| AF-P21-9 | info（收口口径） | P21 实现/验证/评审/视觉收口；P20 a11y 修复（t31 `e61a92e7`）/FL-05；L3 待组合候选 | T7 L2 pass（t34）、T9 t37 pass、T8 t39 终审 pass；P20 F03-01 的 `use-column-setting-a11y.ts` 修复关闭 FL-05（T7 t26 诊断 → t31 修复 → T7 t33 整 spec 3/3 + repeat5 5/5 → T7 L2 首跑 3/3；台账关闭见 `E2E_FLAKE_LEDGER` P21 段）；P21 期间测试失败/测试侧修复（新 spec 断言调试 1 failed/3 passed、`inbound-detail-c` U06 漂移）登记同上；**L3 未执行（P20+P21 组合候选，P21-20；用户提前授权）；P21 未验收、未合并/未 push/未重建预览；061 未应用任何常驻/预览/开发库；两组未启动、计费不做、P20-32 不变** |

| AF-P21-10 | medium（已关闭） | L3 R1（`d2c3340b`）产品回归 2 项：**E3** P21 列顺序（`mergeColumns` `autoAddOrders` 把未持久化的 `action` 插到默认前驱 `deliveryAddress` 后；新上下文右固定组 `action→status→postingState`；隔离 0/5）；**E6** P20 报表历史（`useReportState` 挂载归一化 `{movement:''}` 经 `change`→`setSearch` push 新增历史项；`page.goBack()` 回不到 stock-summary；隔离 0/5） | 修复 `36f7483b`：T6R t42 列顺序（仅对缺失 order 的 `containerNo` 按默认前驱插入并重编号 active 列；其他缺省列保持 legacy；已有 `containerNo.order` 原样 legacy；`column-config.ts` + `list-column-autoadd` 单测扩展）；T5 t43 报表归一化（`report-params.ts` `normalizedReportWriteTarget` + `use-report-state.ts` `setSearch(...,{replace:true})` + `reports-p20` 单测）；T8 review-t42/t43 **pass**；T7 t51 定向：`b6b-preferences` **3/3**、`report-interactions` **3/3**、报表回归 47/47、Web 单测 116/116；**清零（定向关闭；L3 R2 待验证）** |
| AF-P21-11 | low/环境（open residual，保留） | L3 R1 既有 FL 族 2 项：**FL-09**（`list-ux-a-resize` R1 55/54ms；T7 t51 首跑 0/2、repeat5 **2/10**（inbound 0/5、outbound 2/5，52–62ms））；**FL-20**（`b6i4-resize-performance` R1 55ms；T7 t51 首跑 2/2 + repeat5 10/10 = **12/12 未复现**） | FL-09/FL-20 **保持 OPEN**、不关闭、不改 50ms 阈值/不删断言；用户例外须针对 P20+P21 组合候选另行明确批准（不自动沿用旧例外）；证据 `.local/evidence/p21-l3/r1/`、`.local/evidence/p21/t7/r1fix/`、`E2E_FLAKE_LEDGER` FL-09/FL-20 行与 P21 L3 R1 段 |
| AF-P21-12 | info（L3 R1 收口口径） | L3 R1 未通过：完整 `npm run test` **1149 tests / 1147 pass / 2 fail / exit 1**；完整 `npm run test:e2e -- --retries=0 --workers=1` **主 711 pass/6 fail（exit 1）、目录 22/22 pass（exit 0）、总 exit 1**；单测 2（U1 P20 单测漂移、U2 P21 impact-map 缺显式引用）+ E2E 6（E1/E2 helper 4→5、E3、E6、FL-09、FL-20） | 测试侧 U1/U2/E1+E2 与产品 E3/E6 已由 `36f7483b` 修复（T2 t44、T3 t45、T6R t42、T5 t43；T8 review-t44/t45 pass）；T7 t51 定向复验 **pass**（五项定向关闭）；**新 SHA 上完整 L3 R2 待执行**（用户 2026-12-17 已提前授权直接跑；同 SHA 不重跑；失败冻结/分类/新 SHA 完整重做）；未合并/未推送/未预览/061 未应用；**不写 L3/验收/合并通过**；证据 `.local/evidence/p21/t10/l3-result.md`、`.local/evidence/p21/t10/l3-r1-closeout.md`、`.local/evidence/p21/t7/r1fix-verify.md` |

**P21 结论边界**：无 open medium+；T25-F-01、T9 F-01/F-02 已关闭（T3 t28/t35 修复 + T8/T9/T7 复验）；L3 R1 的产品 2 项（E3/E6）与测试 3 项（U1/U2/E1+E2）已由 `36f7483b` 修复并经 T8 t42–t45 / T7 t51 定向复验；R-01/R-02/R-03（文档项已收口）/F-03/F-04、T36 F-01…F-04、T29 R2-F-01、T7-T33-O1、T3/T7 low 保留；FL-09/FL-20 保持 OPEN（环境/性能；例外须用户针对组合候选明确批准）；**L3 R1 未通过、完整 L3 R2 待新候选；未最终验收、未合并/未推送/未预览/061 未应用**；L2/T9/T8/T7 定向通过 ≠ L3 通过 ≠ FL 关闭 ≠ 可合并；合并/推送/预览需用户明确批准。报告 `.local/evidence/p21/t10/closeout.md`、`.local/evidence/p21/t10/l3-result.md`、`.local/evidence/p21/t10/l3-r1-closeout.md`。

### P20 P18/P19 二次专项整改（Wave 7 收口，2026-12-16；T9 第 08 项 pass、W7-V03-01 closed、T113-F-01/T7-L2-F01 closed；T7 L2 pass、T8 终审 pass；**P20 未验收、P20 单独组级 L3 未执行（P20-33 延后组合候选）、未合并/未 push/未重建预览**）

> **2026-12-17 用户调整（P21-20）**：P20 未执行 L3 与 P21 L3 在 **P20+P21 组合候选**（P21 最终候选 = `master@73dd6d86` + P20 累计代码 + P21 柜号实现/测试 + 全部 P20/P21 closeout docs）合并执行；资料与配置组/系统管理组未启动、不纳入；P20 单独 L3 仍未执行；P20/P21 均未验收。本段历史记录保留；P20-33 原组合范围注明被 P21-20 调整。

P20（P18/P19 合并后二次专项整改，19 页）在分支 `codex/p20-p18p19-rectification`（基线 `master@73dd6d86`，Wave 7 最终 HEAD `182ae22b`，产品字节/dist `2a94d89b` 163 files/8,117,897 bytes）完成 Wave 0–7。本段登记 Wave 7 收口的 findings 与残余；更早 Wave 1–6 状态见 `P20_ACCEPTANCE` 与 `DECISION_LOG` P20-24…P20-31，历史 F-01…F-07/U-01…U-06 关闭/保留记录不改写。**无 open medium+ finding**；低残差保留不写成已修复；证据在 `.local/evidence/p20-wave7/`（不进 Git），汇总见 `P20_ACCEPTANCE` §11 与 `.local/p20-test-ledger.md`。

| 编号 | 级别 | 问题 | 处理 / 归属 |
|---|---|---|---|
| AF-P20-1 | medium（已关闭） | W6-08-F01 通用空/加载/错误+重试（17 页） | T9 t13 `f01-report.md` pass（16 页采集+1 页 N/A，无 open cell）；T9 t16 在最新 dist 复核 `/stock/query` F01；W6-08-F01 closed |
| AF-P20-2 | medium（已关闭） | W6-08-F02 operator 只读/权限受限态（19 页） | T9 t13 `f02-report.md` pass（6 页差异已验证 operator 无 admin-only 写入口+13 页 N/A）；t16 当前 query 复核（admin19/op18、onlyOperator=0、调整库存 onlyAdmin）；W6-08-F02 closed |
| AF-P20-3 | medium（已关闭） | W6-08-F03 A1–A10 逐页全量；W7-08-F03-01…04（9 页工具栏/列设置键盘、保存视图焦点陷阱+O-1、as-of 商品/仓库排序、sorter 2px 主色环） | T6R t11 修复、t14 修 T12-F-01/F-02；T8 t12 needs_revision（T12-F-01/F-02 medium、F-03/F-04 low）→ T8 t15 Round 2 pass；T9 `f03-recheck.md` 4 项 medium resolved、19 页矩阵无 open medium；T9 `f03-recheck/views.json` O-1 已修；W6-08-F03 closed |
| AF-P20-4 | low（open residual，保留） | W7-08-F03-05…09 | F03-05 自定义表头 Enter 排序后焦点落 BODY（details/ledger/variance）；F03-06 antd placeholder 对比度 1.83:1（13 页）；F03-07 antd focus outline 2.92:1（1,064 停点中 658；sorter 专用环 7.33:1）；F03-08 6 报表 RangePicker 结束输入无可访问名；F03-09 返回来源/列表后焦点落 BODY 或首个 INPUT（01/04/05/07/08/10/11）；不阻断、不写成已修复（T9 `item08-final-report.md` §6.2） |
| AF-P20-5 | low（closed as low residual） | W6-08-F04 页面专属子状态；F04-R01…R13 证据重采缺口 | T9 t16 `item08-final-report.md` §4：当前 dist 可补采子状态已补采（query F04、两终态只读、6 报表门槛等）；R01–R13 逐项理由/影响/裁决；无已知功能/视觉/无障碍/数据正确性影响；不写“全部子状态已验” |
| AF-P20-6 | medium（已关闭） | W7-V03-01 1280 查询筛选折行/首屏 4 行 <5（关联 V03/P20-32） | T6R t6 统一筛选控件宽度/最小宽度/按钮 middle（`010edfdd`），t18 窄屏筛选单行修复（`5948a772`）；T9 t20 `v03-recheck-r2.md` pass：1280 筛选 1 行、操作区同排、首屏 5 行（≥5）、搜索 input 235.7（>220）、owner112/warehouse120；1440 回归 1 行/9 行；T8 `review-v03-1280.md` pass；W7-V03-01 closed |
| AF-P20-7 | medium（resolved） | T12-F-01/F-02：`/exceptions`、`/cycle-counts` 列设置 ProTable 默认重置链接键盘不可达；保存视图弹层嵌套 Modal 让出判断只检查第一个 `.ant-modal-wrap` | T6R t14 修复（`use-column-setting-a11y.ts` 补 `tabindex/role/aria-label` 与 Enter/Space 激活；`workspace.tsx` 改 `.ant-modal-wrap` 全量可见性判断）；T8 `review-t11.md` Round 2 pass；T9 `f03-recheck.md` 独立复验两页重置两键与嵌套 Modal Tab/Shift+Tab 无泄漏；resolved |
| AF-P20-8 | low（已处理/留痕） | T12-F-03 报告测试计数误写；T12-F-04 未新增键盘 E2E | F-03 `f03-fix.md` 更正（stock-p20 +2 12→14、reports-p20 +1 9→10、共新增 3 条、总 24/24）；F-04 按队长裁决②：**不新增键盘 E2E**，以一次性只读 probe + T9 独立复验替代，T10 在 `P20_ACCEPTANCE` §11/`.local` 台账登记；不声称已有键盘 E2E |
| AF-P20-9 | low（open residual，既有） | 18px W6-07-O1：1280 `/stock/query` 表体内部 18px 内滚（994/976），页面横滚 0 | 既有基线（baseline/after-t83/t113 均 18），非本次/t18 引入；T9 t20 裁决原样记录、不阻断 V03；**不写零内滚**；如需消除另批改列宽/列定义 |
| AF-P20-10 | low（边界） | V08 方案 A 状态更正与 R-V08-01：V08 已实施（Wave 3 t57 `98198395`）/T9 t97 审计通过；R-V08-01 为最新构建全六表完整 P10/全量键盘未在 t22 逐表重跑的**低证据时效边界**（非产品 finding） | P20-34；T9 `v08-status-addendum.md` 更正 t16 `item08-final-report.md` §4.4/L24/L44/L86/L131/L134–137/L197 的 V08 过期表述；T7 t75 `list-default-view` 16/16、T8 pass；T7 L2 已跑 `list-default-view` 16/16；不写 T9 重新全量验证、不写 V08 未实施 |
| AF-P20-11 | info（收口/口径） | Wave 7 收口口径、残余观察与验证边界 | 第 08 项（F01–F04）T9 t16 pass；T113-F-01 closed（T5 `d6b0ae3d` 仅 `reports-ledger.spec.ts` 等待 antd 下拉动画 +15 行，T8 review-t1 pass，T7 L2 新字节首跑 5/5）；T7-L2-F01 closed（t24 `182ae22b` 仅 `stock-movements.spec.ts` helper +10/−3 走高级筛选，T8 review-t24 pass，T7 t25 首跑 2/2、repeat3 6/6）；T7 L2 pass（t17 首跑 20 spec/168 用例 167/167+1 测试漂移，修复后复用其余 19 spec 167/167；Web 24/24、API 5/5、preflight/build exit 0）；T8 终审 pass（`t8/final-review.md`）；**口径纠偏：Wave 7 增量（`93051dbe..HEAD`）零 API/契约/OpenAPI；P20 累计 vs `master@73dd6d86` 含 Wave 1–3 已评审只读查询契约/OpenAPI 增量（P20-25/26/27），无写接口/路由/权限/迁移**；低观察保留（clear 1px、CSS 注释算术文字已按实测订正、OBS-2 多选计数态不成立关闭、OBS-3/4/5/6、F03 O-2…O-6、T12-F-01 内部类名依赖、master-data 3 个 ProTable 内置列设置另批）；**P20 未验收、单独 L3 未执行（P20-33 延后组合候选）、未合并/未 push/未重建预览** |

**P20 结论边界**：无 open medium+ finding；W7-08-F03-01…04、W7-V03-01、T12-F-01/F-02、T113-F-01、T7-L2-F01 均关闭/resolved；W7-08-F03-05…09、F04-R01…R13、18px W6-07-O1、R-V08-01 low 保留（不写成已修复）；U-05/U-06 retained、F-01…F-07/U-01…U-04 历史不改写。**P20 未验收；P20 单独组级 L3 未执行（P20-33 延后组合候选）；L2/T2 通过 ≠ L3 通过 ≠ FL 关闭 ≠ 可合并；未合并/未 push/未重建预览；合并/推送/预览需用户明确批准。**

**P21 补记（2026-12-17；不改写以上 P20 历史结论）**：P20 F03-01 的共享列设置 a11y 钩子（`apps/web/src/components/BusinessList/use-column-setting-a11y.ts`）在 P21 期间由 T6R t31 修复（`e61a92e7`：关闭动画 leave 中不算打开 + 仅焦点在弹层内才接管键盘；T8 t32 评审 pass），使 FL-05 复发消除（T7 t26 诊断 → T7 t33 整 spec 3/3、repeat5 5/5 → T7 L2 首跑 3/3）；T7 t33 运行态 probe 复核 F03-01/F03-02 规定项无回归（P20 既有 F03-05/F03-09 low 保持）；P20 其他产品面零 diff。**P20 单独组级 L3 仍未执行；按 P21-20 与 P21 在 P20+P21 组合候选执行；P20 未验收、未合并/未 push/未重建预览；本节补记仅为证据归集，不改写 P20 验收/评审结论。**

**P20 回归修复补记（2026-12-17，P21 L3 R1 发现；不改写 P20 历史结论）**：P20 已提交代码的 2 项回归在 P20+P21 组合候选 L3 R1 首次暴露并在 `36f7483b` 修复：①**E6** `useReportState`（P20 Wave 2 `f09560fa` 新增）挂载归一化写回经 `useListState.change`→`setSearch` push 历史项，`report-interactions.spec.ts` 下钻后 `goBack()` 回不到来源页 → T5 t43 改为 `setSearch(target, {replace:true})`（正常筛选/翻页仍 push）；②**U1** `report-interactions.test.ts:123` 仍断言 P20 R01 前「与本期求交」`fromDay=2026-01-10`，与 P20 Wave 2 整月语义（`f09560fa`）不符 → T2 t44 仅测试侧改 `2026-01-01`。T8 review-t43/t44 pass、T7 t51 定向关闭（report-interactions 3/3、报表 47/47、API 5/5）；P20 其余产品面未改。P20 未验收；P20 单独 L3 未执行；组合 L3 R2 待新候选；不写通过。

### P19 库存组定稿还原与整改（2026-12-15 T9 收口、T38 合并态、T42 L3 R2、T44 L3 R3、T46 合并 master；**实现/验证/评审/设计复评完成（T30 r2/T35/T37 pass）；P0/P1/P2 32/32 关闭；T8/T11 findings 全部关闭；P18 已合并 master `2a73e1b2` 与收尾 `efcfbf20` 保留；P19 L3 R2（`fe2fa290`）未通过；第 3 次 L3（R3）单测 1121/1121、E2E 主 684/686（仅既有 FL-09：inbound 56ms、outbound 60ms）、目录 22/22，不写全绿、FL-09 OPEN、FL-20 通过不关闭；P19 最终候选 `94d89937` 已入；P19 已以 `--no-ff` 合并 master `dca16a9a` 并 push（`origin/master` 同步）；合并后收口 docs 本次提交后 `--no-ff` 合入 master；常驻预览待按最终 master 重建；生产/设备/现场验收未做**）

P19（库存组 11 页定稿还原与整改）在分支 `codex/p19-stock-remediation`（基线 `master d0626ed2`，代码 SHA `6ca3ad7d`）完成：T1 规格/台账 → T2/T3 后端 → T4/T5/T6 Web → T7 首轮验证 → T8 独立评审 needs_revision → T11 设计还原评审 needs_revision → T12/T14/T15/T16/T17/T18/T19/T20/T21/T22/T24/T26/T28/T29/T31/T32/T33/T34/T36 修复 → T23 二轮评审 **pass** → T25 R2 设计复评 needs_revision（R2-01 low）→ T34 修复 → T35 R3 设计复评 **pass** → T37 增量评审 **pass**。P0/P1/P2 **32/32 关闭**；22/22 组 HTML 对照覆盖；设计复评 **9 aligned / 2 acceptable deviation（low）/ principle gap 0**；迁移 **120 文件/最新 060**；计数 **40/15/23/7**；读接口零写入。原始数字、失败分类与证据见 [P19_ACCEPTANCE.md](P19_ACCEPTANCE.md)、`.local/p19-test-ledger.md`、`.local/p19-visual-audit.md`、`.local/p19-design-audit.md`、`.local/review-t8/`、`.local/review-t23/`、`.local/review-t37/`（`.local` 不进 Git）。**L3 未执行；不写通过/合并授权；生产/设备/现场验收未做。**

| 编号 | 级别 | 问题 | 处理 / 归属 |
|---|---|---|---|
| AF-P19-1 | high（已关闭） | T8 F-01：只看已选时页头「查截止」丢 cells、回退原筛选 | **T22 已修**：onlyCells 走 `stockAsOfSelectionHref`/`openAsOfSelection`（重核+范围确认）；T23 复评关闭 |
| AF-P19-2 | high（已关闭） | T8 F-02：客户图「当前筛选」在多货主时只取当前页货主 | **T22 已修**：服务端全筛选范围分页 `fetchStockOwners`，仅全范围单货主自动选中；T23 关闭 |
| AF-P19-3 | medium（已关闭） | T8 F-03…F-09（精确模式拆空格、受控即时刷新/Enter、packagingTrait 一致、未配置货主 v2 覆盖、from 整款来源、清单分隔符/上限截断、并排 viewFields） | **T22 已修**；T23 复评全部关闭（F-10 新增 9 组 E2E） |
| AF-P19-4 | low（已关闭） | T8 L-01…L-03（PNG 日期/分组文案/已选栏位移） | **T22/T32 已修**；T30 最终首勾选 0px、T23 关闭 |
| AF-P19-5 | medium（已关闭） | T11 F-DR-01/02：查询表头省略、首屏多选商品点选无效 | **T24 已修**（表头完整换行；隐藏 `productCodes` 注册 + 主查询提交 + Popover 内 Select）；T30/T35 关闭 |
| AF-P19-6 | medium（已关闭） | T11 F-DR-03/04：型号候选弹层裁切、多选仅按 `productCode` 丢货主身份 | **T26 新增 `ownerProducts`（货主+商品成对、≤200、422、不笛卡尔）+ T28 候选按货主+商品身份/弹层可读 + T34 可见标签/`+N 项已选`**；T35 关闭 |
| AF-P19-7 | medium（已关闭） | T11 F-DR-05：盘点列表 1280 内滚 136px、固定操作列遮挡状态/作废摘要 | **T29 已修**（列宽/scroll 收拢）；T31 修正测试选择器/测量；T30/T35 关闭 |
| AF-P19-8 | medium（已关闭） | T11 F-DR-06：客户图微信可读性不成立（390px 下正文约 5–6px） | **设计变更（P19-19）**：390px 有效字号 ≥10px 可执行验收；T24 版式（逻辑宽 480/2x 960/最小正文 16 → 13.0px@390、实显 10.33px）；T30/T35 复验关闭；撤回 T7「仍易读」无证据结论 |
| AF-P19-9 | low（已关闭） | T11 F-DR-07/08：循环详情货主列截断；首次勾选表体位移（同 T8 L-03） | **T29/T32 已修**（货主列完整；已选栏/内部提示不撑高，首勾选 0px）；T30/T35 关闭 |
| AF-P19-10 | low（accepted residual） | T23 R-01：A1 完整同样本流、真多货主 split、客户图复制降级/可发拦截分支无提交测试；密度 8/5 低于优化 9/6（门槛 7/5 达）、1280 查询 18px 内滚、截止 1280 KPI 2×2、详情包主吨副、概览最近变动 y=1071、候选长标签省略 | 记入 `P19_ACCEPTANCE` §6；不阻断 L3/评审；后续补测试/UI 清理 |
| AF-P19-11 | info（残余/边界） | T20 cleanup `try/catch+warn` 评审点；T37 观察共享 clone seed 缺 S9002 journal（夹具缺口，非产品）；真实微信客户端/原生 Excel（用 LibreOffice）/长图安全高度/写入态/异常有数据/显示方案服务端保存未独立验证 | 已登记 `P19_ACCEPTANCE` §6；不夸大为现场验收；待用户/后续补验 |
| AF-P19-12 | info（L3 R2 未通过；L3 R3 仅剩既有 FL-09，按用户例外候选可交付） | **L3 R2（`fe2fa290`）未通过**：单测 1121/1121；E2E 主 680/686（6 fail）、目录 22/22；5 项测试侧（共享状态/时序/测试漂移）+ 1 项既有 FL-09；无新增产品缺陷被证明。**L3 R3（第 3 次，候选 `ae1f5e2b`，代码树 `50d8de53`）**：完整单测 **1121/1121 exit 0**；E2E 主 **686 tests 684 pass / 2 fail（仅既有 FL-09：`list-ux-a-resize` inbound 56ms、outbound 60ms；4899.6s，exit 1）**、目录 **22/22（403.3s，exit 0）**；T39/T40/T41 修复在完整默认顺序生效；无新增产品/确定性/共享状态失败；FL-09 保持 OPEN、FL-20 本轮通过不关闭 | 5 项测试侧已由 T39 `b02b1639`（cycle schedule 3/3、组合 22/22）/T40 `0412b6cb`（web-lists+three-pages 41/41）/T41 `50d8de53`（stock-as-of 27/27、repeat5 5/5）修复（仅 tests/e2e，无产品改动）；**按用户 P19-22 例外：不写全绿（`test:e2e` exit 1）、候选可交付、不自动合并**；合并/推送需用户明确批准；P17 FL-09/FL-20 例外不构成 P19 合并授权；证据 `.local/evidence/p19-l3-r3/`、台账 §10 |
| AF-P19-13 | info（合并/环境） | P18 报表组已合并 master `2a73e1b2`（P18 L3b：单测 1101/1101、主 656/656、目录 22/22；证据 `.local/evidence/p18-l3b/`）；P19 分支合入 P18 master 为 merge `674f5d39`，冲突仅 `docs/IMPLEMENTATION_PLAN.md`、`docs/PAGE_INVENTORY.md`（保留 P18+P19 两段）与 `docs/api/openapi.json`（合并后重生成）；合并后 `.umi` 陈旧 | 已解决：`.umi` 经 `npm run setup -w @wms/web` 重新生成后 preflight/build 通过；P19 已以 `--no-ff` 合并 master `dca16a9a` 并 push（`origin/master` 同步）；合并后收口 docs 本次提交后 `--no-ff` 合入 master；常驻预览待按最终 master 重建（4311/5174，替换 P18/master 预览 PID 5332）；测试环境备注：tsx 缓存需 `--no-cache`（见 `P19_ACCEPTANCE` §5.3、`DECISION_LOG` P19-21/P19-25）；P18 原段落保留 |

**合并态（T38/T45/T46）与 L3 R2/R3（T42/T44）**：P18 已合并 master `2a73e1b2` 与收尾 docs `efcfbf20` 保留；P19 已合入 master `efcfbf20`（merge `f7e5a794`）并最终以 **`--no-ff` 合并 master `dca16a9a`**（parents `efcfbf20` + `94d89937`（P19 最终候选，代码树 `50d8de53`）），**`origin/master` 已同步 `dca16a9a`**；合并后收口 docs 将在本次提交后 `--no-ff` 合入 master；`docs/api/openapi.json` 合并后重新生成；迁移仍 **120 文件/最新 060**、计数 **40/15/23/7**、routes/侧栏/权限零 diff；P19 L3 R2（`fe2fa290`）未通过；**第 3 次 L3（R3）：单测 1121/1121；E2E 主 684/686（仅既有 FL-09 56/60ms；exit 1）、目录 22/22；按用户 P19-22 例外合并，不写全绿、FL-09 OPEN、FL-20 通过不关闭**；常驻预览待按最终 master 重建（4311/5174，替换 PID 5332）；生产/设备/现场验收未做；**不写 L3 全绿**。

**无 blocker/high 未关闭；T8 13 项与 T11 8 项 findings 全部关闭；L3 待执行。**

### P17 库存组全量改版（2026-12-14；**已按用户 2026-12-14 批准以 `--no-ff` 合并 master `828b33d4`（parents `88b75d9e` + `4b763662`）并 push；L3 R2 非全绿（仅既有 FL-09/FL-20），FL 保持 OPEN；预览按 master 重建**）

P17（库存概览/查询/截止/盘点/循环/异常包 + 两详情 + 新建/盘点/循环详情，共 11 页）在分支 `codex/p17-stock-redesign`（起点 `master 88b75d9e`）完成：T1 规格与台账 → 后端读模型/截止三表/盘点循环异常包 → Web 四卡 → T9 独立验证 → T11/T29/T33 三轮 needs_revision → T28/T30/T31/T32/T34/T35/T36/T37 修复 → T38 受限第 4 轮 **pass** → T39/T39b/T39c 修 L3 R1 → L3 R2（`90f51f7d`）非全绿（仅既有 FL-09/FL-20）→ 用户接受例外并批准合并。原始数字、失败分类、隔离与三结论见 [P17_ACCEPTANCE.md](P17_ACCEPTANCE.md) §5.4–§5.6、`.local/p17-test-ledger.md` §18–§20、`.local/evidence/p17-l3*/`（不进 Git）。**例外接受 ≠ L3 通过 ≠ FL 关闭；生产/设备/现场验收未做。**

| 编号 | 级别 | 问题 | 处理 / 归属 |
|---|---|---|---|
| AF-P17-1 | high（已关闭） | F-01：高级筛选「商品多选」发 `productCodes/productMode`，stock strict schema 不认，真实路由 422；聚合层/汇总/导出未支持 | **T28 `a7833657` 已修**：schema+谓词+摘要/仓库条/导出；真实路由 200；T36 补 visible/exportable 组合 |
| AF-P17-2 | high（已关闭） | F-02：截止汇总只回 name，前端按名称首次命中解析 code、`rowKey=name`，同名或 >200 目录会点错主体 | **T28 + T30 已修**：summary 回 `ownerCode/warehouseCode/productCode`，前端按 code 做 rowKey 与单家动作；同名/目录 E2E 通过 |
| AF-P17-3 | high（已关闭） | F-04R：截止新筛选 3 行、包/吨 InputNumber 被压成约 50px 不可用 | **T34 `c2d5d007` 已修**：两行栅格、输入区 ≥64px；stock-as-of 18/18、双尺寸截图 |
| AF-P17-4 | high（已关闭） | F-09R：web-exports 仍断言旧「商品编码」，实际「业务编码」，4/5 failed | **T35 `85c50e84` 已修**：列元数据切 `stockExportFields` 并真实回读；web-exports 5/5 |
| AF-P17-5 | medium（已关闭） | F-08R2：visible=false/exportable=true 时列表置 null 且导出写「未记录」，未按 exportable 导出真实值 | **T36 `6fbc2574` 已修**：visible 控列表/明细、exportable 控导出/预览；四组合 31/31；T38 pass |
| AF-P17-6 | low（已关闭） | F-21：设计审计矩阵仍为 T23 旧版，T34/T35 截图未回写 | **T37 已修**：矩阵更新到当前 SHA，principle gap 0，low 残余 L-01…L-05 列明 |
| AF-P17-7 | low（accepted residual） | F-03R：CSV/legacy 无历史名称来源说明（reconciliation 三表/预览已说明）；F-10 分行导出真实文件断言缺；F-14…F-20、L-01…L-05 低频/视觉 low | 记入 `P17_ACCEPTANCE` §7 残余；不阻断合并，后续 UI/测试清理 |
| AF-P17-8 | info（FL 例外，保持 OPEN） | L3 R2 唯一失败为既有 FL-09（`list-ux-a-resize` inbound/outbound）与 FL-20（`b6i4` outbound longtask>50ms）；隔离 b6i4 2/2、list-ux 1/2 | 用户 2026-12-14 接受环境/性能阈值例外（同 P15 口径）；**FL 保持 OPEN、不改 50ms、不删断言**；证据 `.local/evidence/p17-l3-r2/` |

### P4-1 出库作业清单 + 三端共用 API 043 收口（2026-12-02；**已按用户批准合并 master：merge `ee6480f`（parents `c08029a` + `d8336b1`）；代码 HEAD `d8336b1`；origin/master 同步；合并后收尾 `codex/p4-1-closeout`（仅 docs/.dsh）**；t3 pass → t4 修 F1–F3）

2026-12-02，P4-1（043 作业会话/作业项/作业事件、三端共用 7 条 API、Web 出库详情「本次作业清单」区块；作业项按条码或具体件重+件数登记、任意撤回、换包、整单保存/重开、撤回/替换痕迹；清单写入零库存/流水，发货后只读）在分支 `codex/p4-1-work-list`（起点 `master@c08029a`）收口：t1 `63dc7ad`（043/契约/API/测试）→ `9d414db`（impact-map）→ `21207d8`（docs）→ t2 `28e925c`（Web 区块/E2E/P4A-8）→ t3 独立验证与评审 **verdict=pass**（F1–F4 low）→ t4 `a5fa76f`（修 F1–F3）→ 收口 docs → **merge `ee6480f`**。验收 [P4_1_ACCEPTANCE.md](./archive/acceptance/P4_1_ACCEPTANCE.md)，实现口径 `DECISION_LOG` P4A-1…10，功能事实 `.dsh/features/work-list.md`。下表为 t3 发现与处理；**已合并 master、未写样本库、预览库 043 已应用且库存指纹未变；P2-6 顺延 044；FL-13/FL-09 保持 OPEN**。

| 编号 | 级别 | 问题 | 处理 / 归属 |
|---|---|---|---|
| AF-P4-1-1 | low（已关闭） | t3 F1：`work-list.add/replace` 审计未传 `productName`（registry 已声明），replace 未传 `reason` → 操作日志商品列为空、换包原因不入审计 | **t4 `a5fa76f` 已修**：add/remove/replace 审计带 `productName`，replace 带 `reason` 并在 `audit-registry` 声明；`work-list.test.ts` 断言 after_json 的 productName/reason |
| AF-P4-1-2 | low（已关闭） | t3 F2：items/lines/history 表格与件重弹窗存在内联中文字面量，绕过 `copy.ts` | **t4 `a5fa76f` 已修**：型号/未批/待保存/保存后显示/占位横线/计划包吨/千克单位改走 `copy.ts`；`check:preflight` 仍 0 命中 |
| AF-P4-1-3 | low（已关闭） | t3 F3：`apps/web/src/features/work-list/format.ts` 的 `itemStatusText` 为未使用导出 | **t4 `a5fa76f` 已删**（全仓无引用） |
| AF-P4-1-4 | low（已知边界，转 P4-2） | t3 F4：Web 只用 `newAttempt=false`，重开核对只读当前作业次；一旦 PDA/小程序开下一作业次，上一作业次有效项在 Web 无入口，且跨作业次条码唯一不能重加 | **不在 P4-1 扩**：`DECISION_LOG` P4A-9、`IMPLEMENTATION_PLAN` P4-2、`PRODUCT_MASTER` §7、`.dsh/features/work-list.md` §7 已登记 P4-2 需定义「历史作业次查看/汇总 + 跨作业次唯一/迁移」 |
| AF-P4-1-5 | info（口径） | P3-3b 前作业项重量取目录/扫码事实或现场登记，不校验库存桶余额；P4-2 需接 `sync_status` 的本地/待上传状态（043 已预留 `local/pending/uploaded`，服务端写入固定 `uploaded`） | P3-3b/P4-2 按批次定义；本批不改库存聚合/确认口径 |
| AF-P4-1-6 | info（L3 环境例外，保持 OPEN） | L3（`274a460`）主套件首跑 406/407，唯一失败 FL-09 `list-ux-a-resize.spec.ts:50` outbound 拖拽长任务 52ms（>50ms 阈值）；该项为用户 2026-11-30 已接受的环境 flaky（`DECISION_LOG` L-6），非 P4-1 改动路径 | 证据冻结 `.local/evidence/p4-1/fl-09/` + `p4-1-l3-e2e.log`；隔离 `--repeat-each=5` **10/10 未复现**；登记 `E2E_FLAKE_LEDGER` R15；**FL-09 保持 OPEN**，L3 首跑非全绿如实记录、不重跑刷绿 |

### P3-3a 单据行批次/等级/计量模式/具体件重 042 收口（2026-12-02；分支 `codex/p3-3a-line-batch-grade`，**已合并 master：merge `3ace2b1`；docs merge `679b014`**；t3 needs_revision → t5 修复 → t6 复审 pass）

2026-12-02，P3-3a（042：入库行/出库行加可空 `batch_id`/`batch_no_snapshot`/`grade`、`measure_mode`、入库具体件重 `piece_weights_json`；**层级 = 商品/型号 → 批号 → 等级（等级依附批次，无批号=无等级）**；服务端校验批次属单据货主+行商品+启用；Web 行编辑/详情）在分支 `codex/p3-3a-line-batch-grade`（起点 `master@2346e2d`）收口：t1 `d51842d`（042/契约/API/测试）→ t2 `985104b`（Web）→ t5 `42addb8`（E2E 定位器/impact-map/等级候选/截图）→ t4 `d74196c`/`d0345cf`/`b20f029`（B 四类异常、换商品 422、文案）→ 等级依附批次修正 `591b553` → t7 **needs_revision**（T7-1…5）→ t9 `8c8a049` 修 T7-1/2/3 → t10 **verdict=pass** → t8 收口（L3 见验收 §4）。t3 独立验证 **needs_revision**（F1–F4），t6 复审 **verdict=pass**。**第三方定案：042 按 B 收口（服务端归属校验 + FK 只保证批次存在 + 验收 SQL 四类异常 0），A（`product_id` + 复合 FK + 行商品/单头货主一致 + 有批次行 `product_id` 非空）是 P3-3b 前置、不在 042。** 规格 [P3_3A_SPEC.md](P3_3A_SPEC.md)，验收 [P3_3A_ACCEPTANCE.md](./archive/acceptance/P3_3A_ACCEPTANCE.md)，实现口径 `DECISION_LOG`「P3-3a …」P3A-1…16（P3A-10 旧口径保留为已废弃历史；P3A-16 合并与预览）。下表为本批非阻塞发现/已关闭项与已知边界；**已合并 master（merge `3ace2b1`；docs merge `679b014`，origin/master 同步）**、预览 042 已应用、库存指纹未变；未写样本库。

| 编号 | 级别 | 问题 | 处理 / 归属 |
|---|---|---|---|
| AF-P3-3A-1 | info（已关闭） | t3 F1：新增批次/等级 combobox 后，`master-b6a.spec.ts` 旧 `.ant-form-item`+`.first()` 定位 strict mode 命中 3 个控件，隔离 1/1 稳定失败 | **t5 `42addb8` 已修**：改按 `.receipt-line` 首个 `[role=cell]` 作用域；修复后 1/1 + `--repeat-each=2` 2/2，未删断言/未加 retry；旧写法失败证据 `.local/evidence/p3-3a/master-b6a-before-fix.log` |
| AF-P3-3A-2 | info（已关闭） | t3 F2：`apps/api/src/features/document-lines/` 无 impact-map 映射（fail closed）；web inbound 映射未含 master-b6a | **t5 已补**：`document-lines` → line-batch-grade/inbound-template/outbound-editor-c，master-b6a 纳入 inbound/document-lines；impact 单测 18/18、`--base=origin/master --dry-run` exit 0 |
| AF-P3-3A-3 | low（已关闭，规格收窄） | t3 F3：「等级候选 = 常量 + 货主历史值」只有常量实现 | **收窄规格**：`DECISION_LOG` P3A-5 与 `P3_3A_SPEC` §3.2 改为「仅 `batchGradeSuggestions` 五常量，历史值候选后置」；实现不扩 |
| AF-P3-3A-4 | low（已关闭） | t3 F4：布局/视觉变化缺 1440/1280 截图 | **t5 已补**：`.local/evidence/p3-3a/` 8 张（入库第二行/件重弹窗、出库详情、出库编辑）+ `capture-meta.txt`；截图不进 Git、未改测试基础设施 |
| AF-P3-3A-5 | info（已修） | t6 非阻塞备注：`DECISION_LOG` P3A 块末尾「规则④」仍写「建议常量 + 货主历史值」 | **t4 已统一**为「仅五常量，历史值后置（P3A-5）」，与规格/实现一致 |
| AF-P3-3A-6 | info（已知边界） | 042 按 B：行上无 `owner_code`/`product_id`，库层无法表达批次复合外键；「行商品不能唯一定位」需应用层显式拒绝，不能静默取首行。**两层验收**：HTTP 建单用软删商品 + 原批次 → 入库/出库均 **409 `MASTER_DATA_INACTIVE`**（主数据校验先拦，零写入）；函数/服务层直接调用批次校验 → **422 `LINE_PRODUCT_NOT_UNIQUE`**（0/多条都拒绝）。不能把函数层 422 写成 HTTP 行为 | **t4 已补** `LINE_PRODUCT_NOT_UNIQUE` + 验收 SQL §10 四类异常（两表分别计数 + 逐行清单，清 NULL 不算修复）+ 上述两层测试；**A 归 P3-3b 前置、完成时点=P3-3b 使用件重库存前，不在 042** |
| AF-P3-3A-7 | info（已修） | 出库编辑「完整明细（无 id）格式换商品」原先走 409 `PLAN_LINES_IMMUTABLE`，与「商品不可修改」语义不符；初版 422 文案又提示「删除该行后重新添加」，与删行 409 矛盾 | **t4 `d0345cf`+`b20f029` 已修**：换商品 422 `LINE_PRODUCT_NOT_EDITABLE`，文案固定「出库计划保存后不能更换明细商品」（不再提示删除后重加）；删行/改计划数量保持 409（`boundary-http` 既有用例复跑通过）；`id` 格式严格对象不携带 `productCode`（传了契约 422）；三类失败均零写入、整笔回滚。若将来允许改商品/货主，旧 `batchId` 必须按最终单头+行商品重验 |
| AF-P3-3A-8 | medium（已修正，已关闭） | 用户更正商品层级：**商品/型号 → 批号 → 等级**，等级依附批次，不存在「无批号但有等级」；此前文档/测试按「等级独立、可无批次」实现，不成立 | **t4 `591b553` 修正；t9 `8c8a049` 修 T7-1/2/3；t7/t10 复审 pass，t8 收口**：042 两表 CHECK、`LINE_GRADE_REQUIRES_BATCH`、Web hydrate 不清空/切批清空写 null、编辑提交不回退旧值；测试四组合 + UI 联动 + 库层拒绝；文档收回「等级独立」（P3_3A_SPEC/ACCEPTANCE/DECISION_LOG P3A-10 历史行/P3A-13/DEVICE_ENDPOINT_SPEC/MULTI_OWNER_SPEC/.dsh）。**P3-3b 桶键 = 型号 + 批号 + 等级 + 具体件重，无批号件重可建桶、无批号无等级**。已合并 master（merge `3ace2b1`；docs merge `679b014`），预览 042 已应用、库存指纹未变 |

### 基础多用户 041 收口（2026-12-02；**已按用户授权以 `--no-ff` 合并 master：merge `e8061a8`（parents `88451d9` + `d7c6b3b`），代码 HEAD `d7c6b3b`，origin/master 同步 `e8061a8`；合并后收尾在 `codex/multi-user-closeout`（仅 docs/.dsh）；t4 评审 verdict=pass；t5 收口；FL-13 OPEN、AF-MU-2/3/4/5 保留）

2026-12-01/02，基础多用户 041（`owner.role ENUM('admin','operator')` + `disabled_at`、存量回填 admin、管理员账号管理 API 与系统维护页「账号」页签、登录/鉴权返回角色、按 `requireRole('admin')` 的路由级守卫、仓管员页面入口隐藏）在分支 `codex/multi-user-basic`（起点 `master@88451d9`）完成：t1 `066bc31`（041 迁移/契约/账号 API/登录角色）→ `91711dc`（t1 docs/.dsh）→ t2 `79da52f`（路由级角色守卫与正反向测试）→ t3 `d9c9a2a`（Web 账号页签与角色可见性）→ t5 收口（本文/验收/台账/`.dsh`）。t4 独立复核 **verdict=pass**；规格见 [MULTI_USER_SPEC.md](MULTI_USER_SPEC.md)，验收见 [MULTI_USER_ACCEPTANCE.md](archive/acceptance/MULTI_USER_ACCEPTANCE.md)，实现口径见 `DECISION_LOG`「基础多用户 041」MU-1…18。下表为本批 t4 非阻塞发现与已知边界，均未阻断验收。

| 编号 | 级别 | 问题 | 处理 / 归属 |
|---|---|---|---|
| AF-MU-1 | info（已关闭） | t4 F1：规格 §10.1 仍写「行内选择」调角色，代码实际为独立弹窗 + 二次确认（antd 行内 Select 会被列表刷新打断） | **t5 已改 §10.1**：改为「点『调整角色』打开独立弹窗、单选后二次确认」，与 `DECISION_LOG` MU-15 和代码一致 |
| AF-MU-2 | low（记录，不修） | t4 F2：管理员自我降级或重置自己密码后，前端 `authKeys.session` 缓存（staleTime 30s）仍显示旧角色；`/accounts` 写操作只失效 `accountKeys`。API 每请求读 `owner.role`，403 `ROLE_NOT_ALLOWED` 兜底，无越权 | **本批不扩代码**：规格 §10.1 已写明该缓存窗口与 403 兜底；后续可在账号写成功后按需失效 `authKeys.session` |
| AF-MU-3 | low（记录，不修） | t4 F3：`tests/e2e/impact-map.json` 的 `apps/api/src/features/auth/` 只映射 `identity.spec.ts`，单独修改账号 API 时 L1 不会自动跑 `accounts.spec.ts`（当前 `routes.ts`/`contracts` 映射为 all，实际批次收口会覆盖） | **本批不改 impact-map**（t3 已把 `features/auth/` 映射追加 `accounts.spec`，API 目录映射仍只 identity）；后续小批把 `apps/api/src/features/auth/` 追加 `accounts.spec.ts` |
| AF-MU-4 | info（已知边界） | t3 未按角色隐藏侧栏「系统维护」菜单项；仓管员点击后进入 `/maintenance` 得到页内 403 中文说明且不渲染页签、不发账号请求，`maintenance/*` API 全部 403 | **规格 §10.2 已写明**；若要求菜单级隐藏另开小批（只影响导航可见性，无越权） |
| AF-MU-5 | info（后续批次） | 单据编号页当前只有只读预览、无写表单；打印配置（`PRINT_SPEC`/B9）尚未实现，本批无对应路由 | 规格 §2.1/§10.2 已登记：将来落地单据编号写表单与打印配置时必须 admin-only |

### P3-0c 撤销/更正业务日期收口（2026-12-01；**已按授权合并 master：merge `b1e95db`，代码 HEAD `3b657db`，origin/master 同步；收尾 `codex/p3-0c-closeout` 仅 docs/.dsh**；t3 评审 verdict=pass）

2026-12-01，P3-0c（撤销/批量撤销/数量更正可选 `effectiveBusinessDate`；缺省原业务日=该单全部流水最晚日；显式非未来日期；只改反向/差额流水归属日；审计 before/after+来源；F1 统一；日期更正同步数量更正流水；Web 三抽屉与 as-of 刷新）在分支 `codex/inventory-corrections`（起点 `master@359519a`）完成：提交 `c0cf5f0`（t5 文档治理）→ `04052c3`（t6 运行器）→ `1f1f738`（t1 API）→ `a5c152c`（t2 Web）→ `a7f08ff`（t4 前置 A/B/C 修复）。t3 独立验证与评审 **verdict=pass**（F-A medium、F-B/F-C low 已在 `a7f08ff` 修复；F-D/F-E 由 t4 登记/补齐）。**无 schema 变更、无新迁移、039 未改；已按用户授权以 `--no-ff` 合并 master：merge `b1e95db`（parents `359519a` + `3b657db`），代码 HEAD `3b657db`，origin/master 同步 `b1e95db`；未写样本库。** 验收见 [P3_0C_ACCEPTANCE.md](./archive/acceptance/P3_0C_ACCEPTANCE.md)；实现口径见 `DECISION_LOG`「P3-0c 撤销/更正业务日期」与 `REPORT_SPEC` §11.4。

| 编号 | 级别 | 问题 | 处理 / 归属 |
|---|---|---|---|
| AF-P3-0C-1 | info（口径已登记） | 显式用户日期复用 `stock_journal.effective_date_source='business_date'`（039 CHECK 仅三值，不扩枚举），来源靠审计 `effectiveBusinessDateBasis='user'` 区分，容易被误读为「来自单据业务日期」 | **已登记、不扩枚举**：`DECISION_LOG` P3C-2/规则③ 与 `REPORT_SPEC` §11.4 写明；审计 before/after 同时给 basis 与原日期列表 |
| AF-P3-0C-2 | low（派生列边界） | 039 的 down/up 重迁移对撤销/更正流水仍按 P3-0a「操作日」回填，与 P3-0c 运行时默认（原业务日/全部流水最晚日）不同；仅影响派生归属日，不改数量、`stock`、单据与审计 | **记录、不改 039**：039 未动，验收 §5 与 `REPORT_SPEC` §11.4 写明；若后续要求 down/up 也按 P3-0c 回填，须单独迁移批并补「回填前后逐业务日 as-of 一致」用例，不得顺手改 039 |
| AF-P3-0C-3 | low（覆盖边界，已修复） | t3 F-C：更正抽屉「新业务日」按全部行计算缺省，服务端按有变动（差额≠0）行计算；多行出库只改一行且未改选日期时，界面默认日期可能与实际记账日不同 | **已修复（`a7f08ff`）**：抽屉按差额≠0 行计算并回退全行；现有 E2E 为单行场景，多行出库缺省日无专门 E2E（由 API 定向用例与类型检查覆盖）；如需补 E2E 另立 |
| AF-P3-0C-4 | info（已修复） | t3 F-A/F-B：撤销缺省只取 confirm 流水，若该单已有记到更晚日期的数量更正流水，撤销反向记到更早确认日会使 as-of 在两者之间为负；未改日期时审计 before 取最早日、after 取最晚日，易误读为改过日期 | **已修复（`a7f08ff`）**：撤销缺省改为该单全部流水（confirm+数量更正）最晚日；审计 before 用 default 同口径（未改日期时 before=after）；新增「确认 11-30 +1、更正 12-01 +1、撤销默认」as-of 逐日非负用例 |

### P3-0a/b 库存真实性收口：039 流水业务日期、截止库存查询/导出与待确认清单（2026-12-01；**已按授权合并 master：merge `8eee934`，代码 HEAD `614b2b2`，origin/master 同步；收尾 `codex/p3-0-closeout` 仅 docs/.dsh**；t4 评审 verdict=pass，t5 收口）

2026-12-01，P3-0a/b（039 给 `stock_journal` 加 `effective_date`/`effective_date_source` 并回填、所有库存写入路径写归属日、日期更正同步派生归属日、只读 `GET /api/v1/stock/as-of` 与 XLSX/CSV 导出、Web 库存页「截止日查询」抽屉）在分支 `codex/inventory-asof`（起点 `master@d76cc12`）完成：提交 `ccc7f61`（039 + 归属日写入/回填）→ `722c249`（截止库存 API/导出/待确认）→ `7e54b49`（Web 抽屉）→ `a5071e3`（验收/台账/`.dsh` + owner 选择 helper 修复）→ `614b2b2`（L3 R10 回填）。t4 独立运行时验证 11/11 PASS、相关 E2E 12 spec 34/34、`npm run test` 791/791、`build`/`check:preflight` exit 0、`openapi` 无 diff，评审 **verdict=pass**（无阻断）；t5 收口（验收/台账/`.dsh`/L3 完整 test+E2E：R10 主 391 + 目录 20 全绿，前两次各 390+1 failed）。**已按用户授权以 `--no-ff` 合并 master：merge `8eee934`（parents `d76cc12` + `614b2b2`），代码 HEAD `614b2b2`，origin/master 同步 `8eee934`；合并后收尾在 `codex/p3-0-closeout`（仅 docs/.dsh）。** 不改当前库存/报表默认口径；未写样本库 `maozhi_dev_sample`。验收见 [P3_0_ACCEPTANCE.md](./archive/acceptance/P3_0_ACCEPTANCE.md)；实现口径见 [DECISION_LOG](DECISION_LOG.md)「P3-0a/b 库存真实性」。**FL-11（既有 `reports-charts` turnover 时序 flake）仍 OPEN，R10 只是未复现——L3 通过 ≠ FL-11 解决。**

| 编号 | 级别 | 问题 | 处理 / 归属 |
|---|---|---|---|
| AF-P3-0-1 | medium（边界，已关闭） | t4 F1：出库日期更正后**继续发货**时，运行时新批次流水取发货批次 `business_date`，而 039 回填/down-up 对同单所有 `outbound.confirm` 取「最新日期更正优先」；同单归属日可能不一致（实测 `live=[2026-11-10,2026-11-10,2026-11-25]` vs 回填 `=[2026-11-10,2026-11-10,2026-11-10]`）。仅影响派生归属日，不影响包/吨、`stock`、单据与审计 | **已关闭（P3-0c `a7f08ff`）**：运行时出库确认改为「最新日期更正 > 发货批次日期 > 单据日期」，与 039 回填一致（039 未改）；新增 F1 用例断言日期更正后继续发货两笔 confirm 归属日均为最新更正日，as-of 一致 |
| AF-P3-0-2 | low（预防字段） | t4 F4：待确认行 `effectiveBusinessDate` 对未入账单恒等于 `businessDate`——日期更正只允许已入账单据（入库 `posting_state/status=confirmed`、出库 `partially_shipped/confirmed/short_closed`），未入账单不可能存在更正；Web 悬停原业务日期与双日期字段当前无真实场景 | **记录、本批不改**：作为 P3-0c 支持未入账业务日期修改时的预防字段；届时补真实更正用例，避免把「无覆盖代码」误当已验证能力 |
| AF-P3-0-3 | low（口径提示） | t4 F5：历史截止日下的待确认出库「待发量」取**当前**实发/更正口径的未发量（复用 `web-lists/outbound-actual`），不是截止日时点余额 | **记录、本批不改**：验收/规格 §3 与界面「不计入上方汇总」提示已注明；若 P3-0c 需要时点余额再单独设计 |
| AF-P3-0-4 | low（展示口径） | t4 F6：待确认清单按单头一行；商品筛选命中多商品单据时，包/吨为整单合计（含其他商品），与所选商品口径不一致且无提示 | **记录、本批不改**：规格 §3 明确「按单据合计」；后续如改为按商品行展示需同步 API/UI 并补多商品单据用例 |
| AF-P3-0-5 | low（不可达防线） | t4 F7：导出超 `WEB_EXPORT_MAX_ROWS`（100000）422 分支与待确认 `truncated`（>200）分支无夹具测试；按仓/货主/商品聚合现实不可达 10 万行 | **记录，不伪造"已验证"**：规格记为不可达防线；若后续放宽聚合/导出范围需补夹具或 mock 上限测试 |
| AF-P3-0-6 | low（可选加固） | t4 F8：Web 导出下载在 `link.click()` 后立即 `URL.revokeObjectURL`，个别浏览器/慢磁盘可能中断下载；Chromium E2E 已验证正常 | **记录、本批不改**：可选改为 `setTimeout` 延迟回收或在下载事件后回收 |
| AF-P3-0-7 | low（历史审计局限） | t4 F9：截止行 JOIN `master_products` 并要求 `inventory_eligible=1`、名称取当前主数据；商品改名/停用会让历史截止行改名或消失（与 t2 约定一致，属历史审计局限） | **记录、本批不改**：规格 §3 记录该边界，避免被当作「与当时主数据完全一致的快照」；若需历史名称快照另立批次 |

补充：**F3（运维）** 常驻预览库 `maozhi_preview_ee33f6c8441a55c0`（`.local/mysql/fixed-preview.json`）仅应用到 038，`.local/fixed-preview.mts` 启动断言「全部迁移 applied」，用当前 HEAD 重启预览会失败；`maozhi_dev_sample` 为旧 schema（`stock_journal` 无 `owner_code`）不是预览库。**处理：合并后由队长/用户确认，对预览库应用 039 后再重建并重启 5174/4311**（本批只读评估，未执行迁移）。

### 多货主 P2-5 收口：038 自定义字段索引/回填、按值筛选与导出列（2026-12-01；已按用户授权合并 master：merge `d9a031f`，代码 HEAD `6e2d679`、收尾 `7add1f0`、origin/master 同步；t3 独立验证、t4 评审 pass、t6 修复 + t7 复核 pass、t5 收口、t8 合并后收尾）

2026-12-01，P2-5（038 `custom_field_index` + `custom_field_index_jobs`、可搜索字段回填、入/出库与商品/批次/货主列表按 `cf.<fieldKey>` 筛选、导出 `custom:<fieldKey>` 列）在分支 `codex/multi-owner-p2-5`（起点 `master@bf8d016`）完成：提交 `b2a490b`（038/回填/筛选/导出 API）→ `f299942`（Web 筛选抽屉与导出列）→ `6e2d679`（文案白名单修复）→ 收尾 `7add1f0`（验收/台账/`.dsh`）。t3 独立验证（038 up/down/再迁移、验收 SQL 11 条完整性全 0、7 类对象历史回填 7/7 `succeeded`、API 42/42、库存/流水/单据指纹零变化）、t4 评审 **verdict=pass**、t6 修复 `web-ux-b-copy` 白名单 + t7 复核 **pass**（完整影响 E2E 主 387/387 + 目录 20/20，`retry=0`）；t5 L3 完整 `npm run test` **782/782**、完整 `npm run test:e2e` 主套件 **387** + 目录套件 **20**（exit 0、无 retry）。**已按用户授权以 `--no-ff` 合并 master：merge `d9a031f`（parents `bf8d016` + `7add1f0`），代码 HEAD `6e2d679`、收尾 `7add1f0`，origin/master 同步 `d9a031f`；合并后收尾在 `codex/p2-5-closeout`（仅 docs/.dsh）。** 合并说明覆盖 **038**（索引/回填/筛选/导出列）、**t6 文案白名单修复**与**三条非阻塞 AF**（AF-P2-5-1/2/3，见下表）。验收见 [P2_5_ACCEPTANCE.md](./archive/acceptance/P2_5_ACCEPTANCE.md)；实现口径见 [DECISION_LOG](DECISION_LOG.md)「多货主 P2-5 实现批」。本批不改库存/流水/单据状态，索引是派生数据，未写样本库 `maozhi_dev_sample`，未做 P2-6 导入。

| 编号 | 级别 | 问题 | 处理 / 归属 |
|---|---|---|---|
| AF-P2-5-1 | low（后续小修） | t4 观察①：`GET /master/custom-fields/index-status?onlySearchable=true` 仍返回 `active=0` 但 `searchable=1` 的字段；Web 筛选抽屉已按 `active` 过滤（t2 修复），筛选对 inactive 字段一律 422 `CUSTOM_FIELD_NOT_SEARCHABLE`，无数据泄漏或错筛 | **登记后续小修、本批不改代码**：把「可搜索」接口语义统一为 `active+searchable`（过滤或返回明确状态）；验收记录 §7.2-1 |
| AF-P2-5-2 | low（窄竞态） | t4 观察②：停用字段与正在运行的 backfill 并发时，worker 可能在 `clearCustomFieldBackfill` 删除索引后，继续为该字段写入旧索引行（单用户、本地数据量小；筛选对 inactive/不可搜索 422，搜索与导出不可见） | **登记后续小修**：运行中禁停/禁改可搜索，或回填完成时按定义状态二次清理；`scripts/sql/verify-custom-field-index.sql` 的 `indexed_non_searchable` 会暴露；验收记录 §7.2-2 |
| AF-P2-5-3 | info（跨批） | t4 观察③：数字字段校验用安全整数上限，而索引列 `value_number DECIMAL(20,6)`；极端大值可能出现校验通过但库层越界（当前 Web 输入与本地数据量不触发） | **归 P2-4 校验/列精度后续**：统一数字上限与列精度（收窄校验或加宽列）；不属 P2-5 搜索/索引语义；验收记录 §7.2-3 |
| AF-P2-5-4 | info（已修复） | t2 影响 E2E 首跑 `inbound-list-b` 2 条失败：`index-status` 默认返回 `searchable=1` 的停用字段，筛选抽屉渲染后污染精确标签断言 | **已关闭（t2 `f299942`）**：筛选抽屉只列 `active` 字段；复跑 inbound/outbound/document-list-filters + 新增 spec **15/15**；t6/t7 完整影响 E2E `unexpected=0/flaky=0/retry=0`，未用 retries 刷绿 |

### 多货主 P2-4 收口：037 自定义字段值/动态字段（2026-11-30；已合并 master：merge `891cf36`；代码 HEAD `76ea66a`、收尾 `793e936`、origin/master 同步；t4 评审 pass、t7 复核 pass；t5 收口、t8 合并后收尾）

2026-11-30，P2-4（037 为 7 类对象表加 `custom_fields JSON NULL`、服务端按字段定义校验/存取、Web 动态字段区）在分支 `codex/multi-owner-p2-4`（起点 `master@04a3f72`）完成：提交 `dc622a8`（037/契约/API/测试）→ `5f8e51f`（Web 动态字段）→ `969deec`（入库 Web 列表 rowToken 修复）→ `76ea66a`（回退超范围 `.dsh`），用户 docs-only `388ba23`（PRODUCT_MASTER/DECISION_LOG/README/AGENTS）随分支，收尾 `793e936`（验收/台账/.dsh）；t4 评审 **verdict=pass**、t7 复核 **pass**。**已按用户授权以 `--no-ff` 合并 master：merge `891cf36`（parents `04a3f72` + `793e936`），代码 HEAD `76ea66a`、收尾 `793e936`，origin/master 同步 `891cf36`；合并后收尾在 `codex/p2-4-closeout`（仅 docs/.dsh）。** 验收见 [P2_4_ACCEPTANCE.md](./archive/acceptance/P2_4_ACCEPTANCE.md)；实现口径见 [DECISION_LOG](DECISION_LOG.md)「多货主 P2-4 实现批」。本批不改库存/流水/单据状态，不建索引、不做搜索/回填/字段值导出，未写样本库 `maozhi_dev_sample`。

| 编号 | 级别 | 问题 | 处理 / 归属 |
|---|---|---|---|
| AF-P2-4-1 | low（后续批） | t4 观察 A：`packages/contracts/src/custom-fields.ts` 注释写「`null`/省略表示不改（更新）」，但 master/batch/outbound 更新只把 `undefined` 当不改；`null` 实测按空对象处理（可选字段清空、带必填 422）。Web 只发 `undefined`，当前无消费者命中 | **登记后续批、本批不改代码**：统一为「`null` 视同 `undefined`」或把契约改成「`null`=清空」并补测试；证据 `.local/evidence/p2-4/reviewer-t4-null-semantics.txt`，验收记录 §7.2-A |
| AF-P2-4-2 | info（集成边界） | t4 观察 B：启用「商品必填自定义字段」后，`POST /master/products/import` 不带字段值会逐行 422（导入模板无自定义字段列）；7 类表单/详情不受影响，属正确必填校验 | **已关闭（2026-12-04，P2-6）**：导入模板已包含 `active` 自定义字段列（`自定义字段：<标签>`，必填列缺失即逐行错误、类型/小数位/日期/下拉/布尔按 P2-4 定义校验），商品/批次导入不再因「无字段列」整批 422；旧一次性端点已删除，见 `P2_6_SPEC` §4.3/§11 与 `P2_6_ACCEPTANCE` §6 |
| AF-P2-4-3 | info | t4 观察 C：`.dsh/features/master-data.md` 写「详情与列表同一读模型」，t6 后 Web 入库列表刻意不返回字段值（`webInboundRowSchema` omit） | **已关闭（t5）**：更新 `.dsh` 为「详情与 `/api/v1/inbound` 列表返回；Web 入库列表不返回、不参与选中校验」，并补 Web 动态表单/详情行为；验收记录 §7.2-C |
| AF-P2-4-4 | info | t1 遗留风险：`tests/e2e/custom-fields.spec.ts` 用例结束后保留启用态「商品-数字-必填」字段，主套件共享临时库，后续 spec 造商品/单据不提交该字段会 422 | **已关闭（t2）**：P2-3/P2-4 E2E 每个用例 afterEach 按 suffix 停用本轮字段定义；受影响 E2E 37/37、38/38 通过，L3 完整 E2E 见验收记录 §4 |
| AF-P2-4-5 | info（口径） | Web 入库列表不返回字段值，与「详情/列表同一读模型」的旧描述冲突 | **设计取舍、已登记**：列表不展示字段值（P2-5 才做导出列），`rowTokens` 与选中导出/详情必须同形；详情与 API 列表仍返回值，不视为丢值（t6/t7） |

### 测试预检 L0/L1/L2/L3 收口（2026-11-30；已合并 master：merge `effd89b`；代码 HEAD `a0974ca`、origin/master 同步；t4 与 t7 复核 pass；AF-TP-1/2 已关闭）

2026-11-30，测试预检批（L0 文案静态扫描 + allowlist、L1 impact-map 变更路径→E2E、L2/L3 跑测口径）在分支 `codex/test-preflight`（起点 `master@2ad1eb2`）完成：提交 `1d30587`（L0）→ `46b236c`（L1）→ `cef7ac3`（L2/L3 口径 + `check:preflight` + design-tokens B0 基线）→ `b8609fd`（t5 收口文档）→ `8b5436c`（t6 impact-map 漏判修复）→ `a0974ca`（t8 文档同步最终字节）。只改测试基础设施/脚本/文档，不改产品代码/接口/契约/迁移/库存。t4 只读复核 **verdict=pass**（@`cef7ac3`）；t7 复核修复 **verdict=pass**（@`8b5436c`）：未跟踪/删除与 `scripts/` 漏判关闭，e2e-impact 单测 18/18、全部脚本 108/108。`check:preflight` exit 0、`check:copy` 0 命中、custom-fields dry-run 只选 `custom-fields.spec.ts`、未映射/未跟踪未知路径 exit 1；t4 复核中一次非 dry-run 误触 E2E 已中止并按 `e2e-teardown` 回收临时库，无残留、产品代码零改动。验收见 [TEST_PREFLIGHT_ACCEPTANCE.md](TEST_PREFLIGHT_ACCEPTANCE.md)；口径见 [DECISION_LOG](DECISION_LOG.md)「测试预检 L0/L1/L2/L3（生效）」与 `AGENTS.md`「验证与证据」。**已按用户授权以 `--no-ff` 合并 master：merge `effd89b`（parents `2ad1eb2` + `a0974ca`），代码 HEAD `a0974ca`，origin/master 同步；合并后收尾在 `codex/test-preflight-closeout`（仅 docs/.dsh）。未跑完整 L3、未写样本库。**

| 编号 | 级别 | 问题 | 处理 / 关闭证据 |
|---|---|---|---|
| AF-TP-1 | low | t4 观察：L1 用 `git diff --diff-filter=ACMR`，未 `git add` 的新文件不计入变更、删除产品文件也不选 spec（实测未跟踪新文件 → 「变更 0 个路径」exit 0） | **已关闭（t6 `8b5436c` + t7 pass）**：变更集并入 `git status --porcelain -z --untracked-files=all` 与 `--diff-filter=D`；实测未跟踪 inbound 新文件 → 变更 1、13 个 inbound spec；未跟踪未知 → exit 1；删除产品文件 → `business-date.spec.ts`；删除 spec → exit 1 fail closed；探针恢复、工作区干净 |
| AF-TP-2 | low | t4 观察：`scripts/` 整体 skip，仅 6 个 E2E 服务器/夹具脚本映射 `all`；`scripts/mysql/test-database.ts` 等 E2E 环境脚本改动不选 E2E | **已关闭（t6 `8b5436c` + t7 pass）**：移除 `scripts/` 整体 skip（skip 16→15），新增 `scripts/` 与 `scripts/mysql/` → `all`，六个 E2E 服务器/夹具脚本仍显式 `all`；实测 scripts/mysql/test-database、e2e-api、e2e-list-fixtures、verify-inventory-posting、copy/scan 均 119 spec、exit 0 |
| AF-TP-3 | info | t4 观察：`master-data/custom-fields/` 最长前缀只选 `custom-fields.spec.ts`，字段配置页壳/基础资料页签回归不在 L1 选中 spec 内 | **设计取舍、已登记**：页壳回归由 L3 完整 E2E 兜底；若需 L1 覆盖，另行增补 impact-map 并保持批次口径一致 |
| AF-TP-4 | info | L0 接线前 `check:design-tokens` exit 1：8 条未登记基线（`app-header/style.css` 5、`sidebar-menu/style.css` 3，AF-WLS-5 记录、相对 master 无 diff、非本批引入） | **已登记（`cef7ac3`）**：按 allowlist 机制记 `batch B0`（基线遗留、非清理批、待 UI token 批迁移后删除）；`B0` 不得用于新增裸值；清理后 `check:design-tokens` 现有项应下降、条目删除 |


### E2E P0 止血批验收收口（2026-11-30；已合并 master：merge `5c9c638`；代码 HEAD `e939734`、收尾 `1f35f89`、origin/master 同步；t6 复核 pass）

2026-11-30，E2E 稳定性 P0 止血批按 [E2E_STABILITY_AUDIT.md](./archive/plans/E2E_STABILITY_AUDIT.md) §11 完成 P0-1…P0-4，并跑 W1 干净全量（1 worker、`--retries=1`）；提交 `49096e5`（证据留存）→ `9449c4b`（MySQL 清理/调参/回收）→ `b75a075`（登录收敛）→ `e939734`（paste 修复），前置 `dc04d72` 仅审计文档。t6 只读复核 **verdict=pass**（逐项复算 + 补跑 `npm run test` 731/731），无阻塞项；验收见 [E2E_P0_ACCEPTANCE.md](./archive/acceptance/E2E_P0_ACCEPTANCE.md)，台账规则见 [DECISION_LOG](DECISION_LOG.md)「E2E 稳定性 P0 止血与证据/台账门槛」与 [E2E_FLAKE_LEDGER.md](E2E_FLAKE_LEDGER.md)。**已于 2026-11-30 按用户授权以 `--no-ff` 合并 master（merge `5c9c638`，代码 HEAD `e939734`、收尾 `1f35f89`），origin/master 同步；合并后收尾在 `codex/e2e-p0-closeout`（仅 docs/.dsh）；未写样本库、未改业务语义。**

| 编号 | 级别 | 问题 | 处理 / 归属 |
|---|---|---|---|
| AF-E2E-P0-1 | info | 审计 §5.10 证据链缺失：主套件 `test-results/` 不留存、API `LOG_LEVEL=silent`，失败无法复盘（FL-03/04/05/07 停在「待确认」） | **已关闭（`49096e5`）**：`outputDir=.local/e2e-artifacts/main`、JSON 报告、`LOG_LEVEL=info` + stdout 落 `e2e-api.log`、失败 screenshot；故意失败用例实测产出 trace/error-context/截图/报告/API 日志（`.local/evidence/p0-1-smoke/`） |
| AF-E2E-P0-2 | info | 审计 §5.7 共享状态 P0：单轮 19 次 HTTP 登录逼近 20 次/15 min 单 IP 限流，尾窗余量仅 2 次（FL-03 疑似） | **已关闭（`b75a075`）**：非鉴权用例改服务级会话；W1 主套件登录 **5 次**（4×200 + 1×429 锁定用例预期），唯一 429 在 `/auth/login`，ECONNREFUSED/RESET=0；identity/AuthGate 覆盖保留 |
| AF-E2E-P0-3 | info | 审计 §5.5/§5.6 环境 P0：MySQL 残留 312 test + 1,153 restore + 1,175 `mr_*`；临时库不回收（Windows 下 SIGTERM dispose 不执行） | **已关闭（`9449c4b`）**：删除 1,467 schema + 1,175 账号（0 失败）；buffer 128M→1G、redo 100M→512M，冷启动 72s→0.9s、重启后 MY-014089/084 零新增；e2e-api 启动指针回收 + 超龄 sweep、Playwright `globalTeardown` 结束删库；W1 跑后 `maozhi_test_*=0`、指针不存在、MySQL 未重启 |
| AF-E2E-P0-4 | **high** | 审计 §5.1 产品 P0（FL-06）：批量粘贴「检查并加入待录」在 500 ms 锁窗内被 antd loading 静默吞点击，用户「点了没反应」 | **已关闭（`e939734`）**：`useSubmitLock` 新增可选 `lockMs`（默认 500 ms 不变），paste 传 0 且 inspect 按钮 `disabled` 并入 `lock.busy`；新增确定性回归用例（旧代码稳定失败、trace 5.8 MB 留档），修复后 repeat5 通过并在 W1 首跑通过；写路径防连点/幂等键未削弱 |
| AF-E2E-P0-5 | low（转后续） | restore 演练每轮新建约 3 个 `maozhi_restore_*` + 3 个 `mr_*`；t2 sweep 只回收超龄 restore 库，**不删对应账号**，长期会重现审计里的孤儿账号累积 | **未关闭、合并后仍转后续批**：需先确认 B8a-2 断言不依赖账号残留，再把「超龄 restore 库 + 对应 `mr_*` 账号」一起纳入 sweep；本轮 3 个 restore 库为 <120 min 的演练证据，未清理 |
| AF-E2E-P0-6 | info（口径） | 目录套件每轮约 22 次 UI 登录（`catalog-helpers.loginCatalog` + 2 个门禁用例）；与主套件 5 次登录不同源 | **已登记、未改**：目录套件每例新建独立 API 实例（各自内存限流器），不占主 API 4313 的 ≤6 预算；若未来要求全仓单一登录预算，需另批评估 |
| AF-E2E-P0-7 | info（口径） | W1 的 `retries:1` 仅用 CLI 执行，`playwright.config.ts` 的 `retries` 仍为默认 0；P1-2「retries 写入配置 + first-run/flaky 统计」未在本批实施 | **已登记、未改**：本批只做 P0；W1 报告给出首跑/重试数字（本轮首跑全绿、flaky=0）。若合并后把 retries 固化为策略，须另批登记并补台账模板 |

### Web 加载态小批收口（已合并 master；merge `89cb29e`；代码 HEAD `5c6fff4`、收口 `3d35c62`；t2 验证 pass + F1/F2、t5 修复 + F3、t6 复核 pass、t7 最终评审 pass、t3 rebase 复核 pass）

2026-11-29，Web 加载态小批（路由切换页面骨架、列表统一骨架、刷新保留旧数据、详情/表单骨架、图表 fallback、无障碍与慢网验收）在分支 `codex/web-loading-states`（起点 `master@9ad3385`）完成，提交 `3fde3b6`（实现）→ `cca7317`（加载态 E2E）→ `bf847e0`（F1/F2 修复）→ `3ec9e13`（F3 测试补强）→ `fb61214`（编号页加载态断言适配）；改动仅 `apps/web/src` + `tests/e2e` + 本次 docs/.dsh，无 api/契约/迁移/库存/小程序/PDA，无新依赖。t4 收口跑完整 `npm run test` **731/731 pass**（fail/skip/cancelled 0，约 25m07s）、`npm run build` exit 0、完整 `npm run test:e2e` 主套件 **377 passed / 1 failed** + 目录套件 **20 passed**（唯一失败为已知布局测量抖动，见 AF-WLS-7）；定向加载态 **9 passed**、修复回归 **39 passed**。验收记录、双宽/慢网证据见 [WEB_LOADING_STATE_ACCEPTANCE.md](./archive/acceptance/WEB_LOADING_STATE_ACCEPTANCE.md)。**2026-11-30：本批已 rebase 到 `master@62faf3a`（`codex/loading-rebase-w1`，原分支备份 `codex/web-loading-states-pre-p0`=`84b6cb8`），产品代码零语义变化；上列提交号为 rebase 前，映射见验收记录 §3。** rebase 后按 W1 口径重跑：完整主套件首跑 **377 expected + 2 flaky / 0 unexpected**（44.6 min，重试后 379/379）、目录套件 **20/20**、定向加载态 **9/9**、HTTP 登录 **5**（≤6）、ECONNREFUSED=0、MySQL 未重启、测试库 0 残留（见 AF-WLS-9）；2 条 flaky 为 FL-09 长任务阈值，已由用户 2026-11-30 接受为环境 flaky（见 AF-WLS-10）。**已按用户授权以 `--no-ff` 合并 master：merge `89cb29e`（parents `62faf3a` + `3d35c62`），代码 HEAD `5c6fff4`、收口 `3d35c62`，origin/master 同步 `89cb29e`；合并后收尾在 `codex/loading-closeout`（仅 docs/.dsh）。**


| 编号 | 级别 | 问题 | 处理 / 关闭证据 |
|---|---|---|---|
| AF-WLS-1 | medium | t2 F1：列表骨架表头/列宽与加载后不一致（慢网列数 15→22→21、scrollWidth 2224→3008→2708；商品反查未按 `productCodes` 过滤、固定列未参与排序、列偏好异步到达重排） | **已关闭（t5 `bf847e0`）**：删除独立 `ListSkeleton`，`ListTable` skeleton 模式复用真实列管线 + `usePreferences.ready` 门 + 骨架期不写回列偏好/resize/sort。t6/t7 同字节复核：1440 入库 21 列/2708、1280 出库 16/2189、stock 12/1826、`productCodes` 22/3008，骨架与加载后 keys/宽度/fixed 逐项相等；`web-list-states` 增加 skeleton→loaded 表头逐列 `toEqual` |
| AF-WLS-2 | low | t2 F2：工作台 Trend 的 Suspense 包住整个 section，fallback 期「近14天趋势」标题缺失，下方内容下移 86px | **已关闭（t5 `bf847e0`）**：抽出 `TrendPanel` 卡片壳由工作台与懒加载 Trend 共用，fallback 渲染同壳 + 280px 图表位 + 22px 折叠每日明细占位；实测 fallback/loaded section 均 366px、下方内容位移 0、标题保留（t6/t7 复核） |
| AF-WLS-3 | info | t2 F3 要求补测试：五菜单需逐次断言 `page-loading`；列表 E2E 需对比 skeleton→loaded 表头序列/列数，不只断言 th 非 0/6 行 | **已关闭（t5 `3ec9e13`）**：`web-loading-route` 五菜单每次点击后断言 `page-loading` 可见 + `aria-busy` + `aria-label` 再等卸载；`web-list-states` 首载捕获骨架 `th[data-column-key]` keys/宽度并与 loaded `toEqual`。定向 9 passed |
| AF-WLS-4 | info | t6/t7 非阻塞观察：列偏好未就绪的短窗口内结果区只渲染 `role=status` 占位（无表壳） | **非阻塞、登记**：这是「先稳定列再画骨架」的设计取舍（L-2），常规网络毫秒级不可见；慢网下无白屏、无横向溢出。若后续要求该窗口也出表壳，需另立决定并保证列集合不重排 |
| AF-WLS-5 | info | `npm run check:design-tokens` exit 1，8 条「新增违规」位于本批未改动的 `app-header/style.css`、`sidebar-menu/style.css` | **非本批引入**：两文件相对 master 无 diff，属基线遗留；本批新增/修改文件 0 违规；`check:hover-tooltip` 通过 |
| AF-WLS-6 | info | 验证边界：仅 Chromium + 本地合成库/独立临时库；完整 E2E 与定向验证不等于实体设备或生产验收 | **边界声明**：未写 `maozhi_dev_sample`、未做实体设备/生产验收；已按用户授权以 `--no-ff` 合并 master（merge `89cb29e`、代码 HEAD `5c6fff4`、收口 `3d35c62`、origin/master 同步），合并后收尾仅 docs/.dsh |
| AF-WLS-7 | low | 完整主套件两轮均在 `outbound-editor-consistency.spec.ts:58` 失败：`document.scrollWidth - innerWidth = 95`，发生在「客户」下拉打开时测量（首轮另有 `numbering.spec` 路由骨架 locator 冲突，已修） | **已隔离、非本批产品回归**：`numbering` 为 test-only locator 适配（`fb61214`，复跑 4/4）；`outbound-editor-consistency` 单独复跑 **1/1**、全部 `master-*` 前置后 **33/33**，两种隔离均不复现，判为完整套件负载/顺序下的布局测量抖动（弹出层宽度计入 `scrollWidth`）。未改产品代码与断言；合前若再跑完整套件，以当次结果为准 |
| AF-WLS-8 | info | 完整 E2E 未一次全绿（rebase 前 377/378 + 目录 20/20） | **已由 AF-WLS-9 更新**：rebase 后 W1 首跑 377 expected + 2 flaky / 0 unexpected，重试后 379/379；首跑失败见 AF-WLS-10，不再按「未全绿」重复记录；如实保留历史行 |
| AF-WLS-9 | info（收口） | rebase 收尾缺 W1 口径的完整主套件 + catalog 证据（旧证据在 rebase 前旧基线上） | **已完成（t2/t4）**：`codex/loading-rebase-w1`（`master@62faf3a`）上跑 `npx playwright test --retries=1` 首跑 **377 expected + 2 flaky / 0 unexpected**（44.6 min，exit 0）、重试后 **379/379**；catalog **20/20**（4.7 min）；定向加载态 **9/9**；登录 **5**（4×200 + 1×429 锁定用例预期）、ECONNREFUSED/RESET=0、MySQL 未重启（Uptime 10988→11620s）、测试库 0 残留。加载态三项：五菜单骨架 2/2、列表列一致 4/4 + stock-source 3/3、趋势 fallback dev 探针 366px/位移 0（生产构建本轮未重启常驻预览，见验收记录 §6 边界）。t3 独立复核 **pass**（逐项复算 + `npm run typecheck` exit 0）。证据 `.local/evidence/w1-loading-rebase/`（不进 Git） |
| AF-WLS-10 | low（已接受例外） | W1 首跑 2 条 flaky：`list-ux-a-resize.spec.ts:50` inbound/outbound 拖拽预览期出现 1 个 `longtask` 51/61ms，超 `>50ms` 断言 | **用户 2026-11-30 接受为环境 flaky，不阻断合并**：隔离 `--repeat-each=5` 分支 **6/10**、同机 master `62faf3a` 基线 **3/10**（更差），本批未改该 spec 与拖拽路径；首跑失败已留 trace/error-context/截图/JSON 报告并登记 [E2E_FLAKE_LEDGER.md](E2E_FLAKE_LEDGER.md) FL-09（开放，性能阈值）；例外口径见 [DECISION_LOG](DECISION_LOG.md)「加载态批合并门槛例外」。**仅重试通过不冒充全绿** |


### 多货主 P2-3 验收收口（已合并 master；merge `e9b1152`；代码 HEAD `d651b5f`、收尾 `1df00e2`、origin/master 同步；t2 F1–F5→t5、t3 T3-1/T3-4→t7、t8 复核 pass、t9 最终评审 pass、t4 收口）

2026-11-30，P2-3（036 自定义字段定义 + 字段定义 API/契约 + 基础资料第 7 页签 + 字段清单 CSV 导出）在分支 `codex/multi-owner-p2-3`（起点 `master@8ca5356`）完成实现与三轮修复：提交 `93c794f`（036/契约/API/Web/测试/openapi/验收 SQL）→ `df10f99`（验收记录/台账/批次表/.dsh）→ `da315f6`（t5：导出字段清单 + F1–F5）→ `d651b5f`（t7：CSV 公式注入 + 审计去重限定）→ `55b2581`/`1df00e2`（t4 收口：文案测试白名单/验收台账/.dsh）。**已按用户授权以 `--no-ff` 合并 master：merge `e9b1152`（parents `8ca5356` + `1df00e2`），origin/master 同步 `e9b1152`**；合并后收尾在 `codex/p2-3-closeout`（仅 docs/.dsh）。验收记录见 [P2_3_ACCEPTANCE.md](./archive/acceptance/P2_3_ACCEPTANCE.md)；t4 完整 `npm run test` **737/737**、完整 `npm run test:e2e` 主套件 **381 passed（44.6m）** + 目录套件 **20 passed（4.7m）**，exit 0；首次 E2E 的文案误报见 AF-P2-3-5。**未写样本库。**

| 编号 | 级别 | 问题 | 处理 / 关闭证据 |
|---|---|---|---|
| AF-P2-3-1 | info | t2 判 failed 的 F1–F5：字段清单导出缺失、PATCH 审计 target_kind、审计投影字段、036 数字 `decimal_places` NULL 放行、测试标题 6→7 | **已关闭（t5 `da315f6`）**：补 CSV 导出/按钮与 API、custom-field 路由 target_kind、投影五字段与去噪、CHECK 收紧、标题修正；API 5/5、E2E 2/2、受影响 E2E 37/37、完整 test 736/736 |
| AF-P2-3-2 | **blocker**→closed | t3 的 T3-1：CSV 导出未做公式注入防护（违反 `WEB_UX_SPEC` §443 与 `csv-writer`）；T3-4：审计 before≠after 去重全站生效 | **已关闭（t7 `d651b5f`）**：文本列 `^[=+\-@]` 加 `'` 前缀、数字列跳过；去重限定 `custom-field.*`；t8 复核 pass、t9 最终评审 pass；定向 API 11/11、E2E 4/4 |
| AF-P2-3-3 | low | t8 T3-2：`.dsh` 仍写「字段清单导出未实现」，`P2_3_ACCEPTANCE` 仍把导出列「不做」并称已更新 `.dsh`（实际 t5 未改） | **已关闭（t4）**：更新 `.dsh/features/master-data.md`/`.dsh/overview.md`；验收记录移除「不做」项并如实写明 t5 未改 `.dsh`、t4 补 |
| AF-P2-3-4 | info（范围例外） | t8 T3-3：F4 必须改 `apps/api/migrations/036_custom_field_defs.up.sql`，该路径不在 t5 派发 inScope（仅到 apps/api/src） | **接受并已登记（t4/t10）**：只改 036 CHECK 一行（数字 `decimal_places` 非空 0–6）；合并前 036 未应用到任何持久库，合并后随 merge `e9b1152` 进入 master；036 up/down/再 up 与验收 SQL 在独立临时库通过，`migrate.ts` checksum 未报「已变更或中断」 |
| AF-P2-3-5 | low | t4 首次完整 E2E 中 `web-ux-b-copy.spec.ts` master 用例误报：新增已批准页签「字段配置」命中禁词正则「字段」 | **已关闭（t4）**：仅在该用例正文扫描前剔除已批准页签名「字段配置」（`P2_SPEC` §3.4/`UX_STANDARDS` §9），不放开其他开发词；定向 `web-ux-b-copy` 5/5，随后完整 E2E 主套件 **381 passed（44.6m）** + 目录套件 **20 passed（4.7m）**，exit 0 |

### 多货主 P2-2 验收收口（已合并 master；merge `ed698d5`；代码 HEAD `917271e`、收口 `bd5d4c3`、origin/master 同步 `ed698d5`；t2 独立验证 pass、t3 评审 pass、t4 收口）

2026-11-29，P2-2（035 批次主数据 + 批次 API/契约 + 商品页签内「商品/批次」子视图）在分支 `codex/multi-owner-p2-2`（起点 `master@eab83c4`）完成，提交 `81734d1`（035/API/契约）→ `ac4eb9c`（Web 子视图 + E2E）→ `917271e`（docs/.dsh）→ `bd5d4c3`（收口），**已按用户授权以 `--no-ff` 合并 master（merge `ed698d5`），origin/master 同步 `ed698d5`**，验收记录见 [P2_2_ACCEPTANCE.md](./archive/acceptance/P2_2_ACCEPTANCE.md)。t2 独立验证 **pass**（035 up/down/再迁移、复合外键拒绝跨货主、`active` CHECK、库存与单据零变化、API 422/幂等/无 DELETE、E2E 4/4）；t3 评审 **pass**，仅提 1 条 low（T3-1，验收记录计数沿用旧值），收口已更正并关闭；t4 收口跑完整 test 731/731、build 0、主 E2E 374 passed + 2 项无关抖动隔离 5/5、目录 E2E 20/20。**未写样本库。** 合并后收尾在 `codex/multi-owner-p2-2-closeout`（仅 docs/.dsh）。

| 编号 | 级别 | 问题 | 处理 / 关闭证据 |
|---|---|---|---|
| AF-P2-2-1 | low | T3-1（t3）：`P2_2_ACCEPTANCE` §4 把「受影响 E2E」写成 15/15（实际同命令 7 个 spec 为 20/20）、把旧迁移适配写成 18/18（实际 4 个文件为 19/19），属记录计数沿用实现阶段局部运行值 | **已关闭（t4 收口）**：按收口复跑结果改为「受影响 E2E 20/20（7 spec）」与「旧迁移适配 19/19（4 文件）」，并在验收记录写明命令与文件清单；合并前完整 test/E2E 另列，不复用局部计数 |
| AF-P2-2-2 | info | 035 成为最新迁移后，4 个旧迁移用例的「`migrateUp` 到最新 → `migrateDown` 一次」假设会先回退 035 | **已处理（t1，非缺陷）**：owner-base/owner-p1-3/product-sku-identity/inbound-per-line 改用既有的 `rewindTo(db, target)` 显式回退到目标迁移，只改测试断言顺序、不改产品代码/迁移 SQL；t2 复跑 19/19、t3 复核确认 |

### 多货主 P2-1 验收收口（已合并 master；merge `03c09e6`；代码 HEAD `e0f6a5a`、origin/master 同步 `03c09e6`；t3 评审 pass、t9 最终复核 pass）

2026-11-29，P2-1（F1 预检 + 034 商品/SKU 身份）在分支 `codex/multi-owner-p2-1`（起点 `master@67bba7e`）完成，提交 `03c86c5`（F1）→ `70ddb66`（034）→ `f70594c`（API/契约）→ `7da107d`（Web）→ `16d225b`（openapi）→ `dbb2ad2`（t2 修复）→ `a7f900f`（t6 修复）→ `71fe969`（t4 收口）→ `e0f6a5a`（引用修正），**已按用户授权以 `--no-ff` 合并 master（merge `03c09e6`）**，验收记录见 [P2_1_ACCEPTANCE.md](./archive/acceptance/P2_1_ACCEPTANCE.md)。T2-1…T2-6（t2 验证 failed）、T6-1…T6-3（t6 复核 failed）与 T3-1（t3 评审 low）**均已关闭**；T3-2 与两条信息项转后续批次。**未写样本库。**

| 编号 | 级别 | 问题 | 处理 / 关闭证据 |
|---|---|---|---|
| AF-P2-1-1 | **blocker** | T2-1（t2）：新商品 `code = UUID`，库存概览/来源表/调整抽屉/扫码工作台/更正 aria-label/生命周期预览/盘点发现/条码交接/报表列与 XLSX 直接显示内部 UUID | **已关闭**（`dbb2ad2`）：编码展示规则收敛到 `@wms/contracts/product-code`（`isInternalProductCode`/`productLabel`/`displayProductCode`），t2 列出的位置逐个改完并补 movement-drawer/movement-table/盘点行；列表/导出经 `listCellText` 统一掩码；库存流水行补 `productName`（API join）使商品列显示品名。证据：`product-code-display` 1/1、E2E `product-code-hidden` T2-1（新建 UUID 商品→入库确认→`/stock` 与来源页正文无 UUID）、导出类 26/26 |
| AF-P2-1-2 | medium | T2-2（t2）：商品筛选栏 `nowrap` 挤压，1440/1280 下关键字/外部编码不可用 | **已关闭**（`dbb2ad2`）：`Toolbar` 增加 `wrap`，商品筛选栏换行 + OwnerSelect 弹性宽度 + 外部编码输入加宽。证据：E2E T2-2 实测 1440/1280 关键字 189px、外部编码 149px、无整页横向滚动，两个筛选项均可实际过滤；截图 `.local/evidence/p2-1/product-filters-{1440,1280}.png` |
| AF-P2-1-3 | low | T2-3（t2）：导入表头「分类/扣带颜色」与界面「商品分类/扎带颜色」不一致，未知列被静默丢弃 | **已关闭**（`dbb2ad2`）：表头统一「商品分类/扎带颜色」并兼容旧别名，未识别列 422 `PRODUCT_IMPORT_HEADER` 列出可用列，Web 提示文案同步。证据：`product-sku-identity` T2-3 |
| AF-P2-1-4 | low | T2-4（t2）：`externalCode=''` 占用唯一键，同货主第二条空编码 422 | **已关闭**（`dbb2ad2`）：`externalCode`/`unit` 空串归一 NULL。证据：T2-4 断言两条空编码均 200、库中空串 0 行 |
| AF-P2-1-5 | low | T2-5（t2）：`b6b/stock-diagnostic`、`b6i/*` 夹具缺 `owner_code`（032/033/034 后 NOT NULL） | **已关闭**（`dbb2ad2` 商品+库存；`a7f900f` 补 `b6i/capacity.ts` 四处 INSERT 与入/出库单列名）。证据：`npx tsx scripts/b6i/verify-capacity.ts` 跑到底（四类 100001 行、导出 422 `EXPORT_TOO_LARGE`） |
| AF-P2-1-6 | low | T2-6（t2）：商品列表 `ORDER BY code`（UUID）导致新建商品不在第一页 | **已关闭**（`dbb2ad2`）：改 `created_at DESC,code`（UUID 不参与主序、同毫秒 code 兜底）。证据：T2-6 用例 + `boundary-master` 605 行分页仍绿 |
| AF-P2-1-7 | low | T6-1（t6）：`catalog-handoff.spec` 断言仍是「编码在前」，与 `productLabel(name, code)` 新顺序不一致 | **已关闭**（`a7f900f`）：改为「隔离验证商品 · TEST-ERP · 61 包」并加注释禁止回退。证据：目录套件 20/20（t7 4.7m、t8 15.5m） |
| AF-P2-1-8 | low | T6-2（t6）：`scripts/b6i/capacity.ts` 夹具缺 `owner_code`、仍用 `supplier_code` | **已关闭**（`a7f900f`）：商品/库存/出库单补 `owner_code`、入库单改 `owner_code`，注释标明适用迁移版本；脚本实跑通过 |
| AF-P2-1-9 | low | T6-3（t6）：小程序详情页与 PDA 扫码页仍显示商品 `productCode`（新商品为 UUID） | **已关闭**（`a7f900f`，经队长确认同批修、只改显示）：小程序 `utils/product-code.js` + `present()` 生成 `productLabel` 并从页面数据剔除 `productCode`；PDA 新增 `ui/ProductLabel.kt`、`ScanScreen` 商品行改「品名 · 历史编码」。证据：miniapp 5/5（含新增用例）、PDA `ProductLabelTest` 3/3 + `assembleDebug`/`lintDebug` BUILD SUCCESSFUL；未改扫码协议与库存链路 |
| AF-P2-1-10 | low | T3-1（t3）：`docs/api/openapi.json` 未含库存流水新增的 `productName` | **已关闭**（t4）：`npm run openapi` 重新生成并提交（+21 行），`ENDPOINTS.md` 无差异 |
| AF-P2-1-11 | low（转后续） | T3-2（t3）：商品编码展示规则有三份同构实现（`@wms/contracts` TS、小程序 CJS、PDA Kotlin），任一处改动须同步另两处 | **不阻塞、转后续**：三端均有用例覆盖（`product-code-display`、miniapp 用例、`ProductLabelTest`），代码注释已标注同源；如需合并为单一来源，另立决定（不属 P2-1 范围） |
| AF-P2-1-12 | info（转 P2-6） | 报表/库存筛选输入框仍按用户输入回显商品编码；用户无法输入 UUID，风险低 | **不阻塞、转 P2-6**（全局商品引用重做时彻底隐藏），已在 `DECISION_LOG`「多货主 P2-1 实现批」规则②登记 |
| AF-P2-1-13 | info | `model` 列仍可空（002 首次导入的历史行没有规格，空值不参与唯一键），与 `P2_SPEC`「规格必填」存在口径差 | **已文档化**：新商品由 API/界面强制必填（`PRODUCT_MODEL_REQUIRED`），历史行保持可空以免误拦改名/停用；收紧该列需另立迁移与台账 |

### 多货主 P1-5 回归收口（2026-11-29，pass；F1/F2 转后续批次，F3/F4 非阻塞）

2026-11-29，P1-5 由设计收口批独立成员（reviewer）**只读**执行：核对 master `b29d333`（验证时 HEAD `17c4527`，其间提交均 docs-only、`apps/packages/scripts/tests` 差 0），完成 033 应用与 checksum、四表 owner 空值/孤儿、按货主分区的聚合对账、031↔033 逐仓逐品比对、联系人/默认货主/停用/同名约束与零「供应商」核对；复用 P1-3 完整 test **717/717**、主 E2E **372/372**、目录 E2E **20/20**、build exit 0 与迁移演练 PASS。**结论：pass，无阻塞项；P2 go = 有条件（F1 须在 P2-1/034 前修，F2 须在 P3-1 前修）**，见 [P1_5_REGRESSION.md](./archive/acceptance/P1_5_REGRESSION.md) §8。下表 F1–F4 均为非阻塞；同记录 §8.1 的 F5/F6 为信息项（名称快照语义正确、`maozhi_dev_sample` 仍 031 属既定），此处不重复。

| 编号 | 级别 | 问题 | 处理 / 归属 |
|---|---|---|---|
| AF-P1-5-1 | medium | **F1**：`scripts/verify-owner-base.ts` 失败分类过时——`defaultOwners` 期望 1 却按「≠0 即失败」判定；`legacyNull` 在 032 后新建货主时必然 >0（预览克隆 `S0002` 建于 032 之后）也被判失败；且硬编码 `.local/mysql/dev.json`（031 库），直跑 `npx tsx scripts/verify-owner-base.ts` 报 `Table 'maozhi_dev_sample.master_owners' doesn't exist` 并 exit 1；把同一检查集指向 033 克隆得 `failures=[[defaultOwners,1],[legacyNull,1]]`、exit 1 | **P2-1/迁移 034 前必须修或参数化**（同时写入 `IMPLEMENTATION_PLAN` P2-1 前置与 P2 开工门禁④）：改期望值表（`newOwnerColumns=5`、`defaultOwners=1`、`outboundOwnerNullable=0` 等）、`legacyNull` 降为信息项或按迁移时点核对、库名参数化并在验收记录写明库名。**本批只登记，不改脚本**（不写代码）；性质是验收工具误导，不是数据缺陷 |
| AF-P1-5-2 | low | **F2**：`scripts/sql/verify-inventory-posting.sql` 的窗口函数按 `(warehouse_code, product_code)` 分区、**未含 `owner_code`**；该 SQL 被 `tests/e2e/inventory-posting.spec.ts` 直接执行并断言 `balanced=1`。P1-3 起同仓同商品可有两个货主，会跨货主串行产生 `chain_breaks>0` 的**假失败**（当前所有库只有默认货主数据，372/372 未暴露） | **P3-1 前必须修（硬门禁，已写入 `IMPLEMENTATION_PLAN` P3 前置与 P3-1 行）**：把 `PARTITION BY` 加 `owner_code`（或改测试口径）；P1-5 已用 owner 版 SQL 得到 0 不平衡（`./archive/acceptance/P1_5_REGRESSION.md` §5.1-1/§8.1 F2）。本批只登记，不改 SQL/测试 |
| AF-P1-5-3 | low | **F3**：本地 3307 实例残留 **1226 个 `maozhi_*` 库**：`dev` 1、`dev_sample` 1、`preview` 1、`test_*` 217、`restore_*` 1004、`heat/theme` 2；其中 **56 个已应用 033**（按 `maozhi_` 前缀的 `dev` / `dev_sample` / `preview` / `test_*` / `restore_*` 枚举） | **非阻塞、后续处理**：不影响 P1-5 结论，但（a）「033 已应用」必须按库声明、不能笼统说「已迁移」，（b）实例资源占用与误连风险。清理属破坏性操作，须用户确认后另做；本批未删任何库 |
| AF-P1-5-4 | low（证据边界） | **F4**：本地**没有任何非默认货主的单据/库存/流水持久数据**（56 个已应用 033 的库含预览克隆，`outbound/inbound/stock` 非默认货主计数均为 0）；「全货主合计 = 各货主之和」「多货主出库/盘点」「同名双货主」只有单测/E2E 证据（`owner-p1-3.test.ts`、`stocktake-owner-guard.test.ts`、`owner-filter.test.ts`、E2E `owner-filter.spec.ts`），无持久化数据证据；同名货主结构上允许（`name` 无唯一约束）但无专项用例 | **非阻塞、后续**：不得据此宣称「多货主数据已验收」；P2 期间库存零变化的前提下不构成阻塞；若需演示多货主数据，须另立受控造数/应用决定（备份 + 指纹 + 用户确认），不得静默写开发样本库（同 `./archive/acceptance/P1_5_REGRESSION.md` §8.1 F4/§8.3 条件 D） |

### 多货主 P1-3 验收收口（已合并 master；merge `580ee89`；代码 HEAD `6c509d9`、收口提交 `20c6433`；评审 pass）

2026-11-28，P1-3 在分支 `codex/multi-owner-p1-3`（起点 `master@f74f3e7`）按固定顺序完成 G1 盘点歧义守卫 → 放开 G0 → 迁移 `033_outbound_owner_required`，并补 G4 停用守卫测试、货主页签剩余列与 F4 空态；实现提交 `763d5ee`/`4f597f7`/`3971379`/`1b32dff`/`77355b2`，修复提交 `6c509d9`，收口提交 `20c6433`，验收记录见 [P1_3_ACCEPTANCE.md](./archive/acceptance/P1_3_ACCEPTANCE.md)。t2 独立验证全部交付项通过并提 O1/O2（非阻塞）；t3 评审并入 T3-1/T3-2（=O1/O2）与 T3-3；t5 修复并补 API 用例；t6 复核 **pass**；t7 最终评审 **pass**（T3-1/T3-2/T3-3 关闭，提非阻塞 T7-1）；t4 收口关闭 T7-1 并补全量 test/build/E2E 记录；t8 最终复核 **pass**（提非阻塞 T8-1：三处文档 HEAD 引用滞后）；**已按用户授权以 `--no-ff` 合并 master（merge `580ee89`，代码 HEAD `6c509d9` + 收口提交 `20c6433`），origin/master 同步 `580ee89`**；合并后 t9 收尾关闭 T8-1。**O1/O2/T3-3/T7-1/T8-1 均已关闭，无遗留阻塞项。**

| 编号 | 级别 | 问题 | 处理 / 关闭证据 |
|---|---|---|---|
| AF-P1-3-1 | low | O1（t2）：库存调整「多货主未传 `ownerCode`」经 `ensure` 抛 409，与文档 422 不一致 | **已关闭**（`6c509d9`）：`stockOwnerForCell` 改显式 `AppError(...,422)`；`owner-p1-3.test.ts` 断言 status=422+code 且库存不变；t6/t7 独立 HTTP 复核通过 |
| AF-P1-3-2 | low | O2（t2）：库存调整「无任何库存行且未传 `ownerCode`」回退默认货主，与 P1-3 删除回退矛盾 | **已关闭**（`6c509d9`）：改为 422 `STOCK_ADJUST_OWNER_REQUIRED`（「库存调整必须指定货主」），`defaultOwner`/`OwnerRef` 删除；用例断言无写入、显式 `ownerCode` 正常入账；t6/t7 复核通过 |
| AF-P1-3-3 | low | T3-3（t3）：`scripts/sql/verify-owner-base.sql §7.9` 仍断言「非默认货主库存必须为 0」，G0 已放开 | **已关闭**（`6c509d9`）：§7.9 与 §7.5 的 `*_non_default` 改历史/信息项，与 `verify-owner-base.ts` informational 口径一致；t6/t7 复核通过 |
| AF-P1-3-4 | low | T7-1（t6/t7）：`.dsh/features/inventory.md` 仍写「无行默认货主」 | **已关闭**（t4）：改为「未传时只取唯一库存行货主；多货主 → 422 `STOCK_ADJUST_OWNER_AMBIGUOUS`；无库存行 → 422 `STOCK_ADJUST_OWNER_REQUIRED`，不回退默认货主」，§3.2 同步补显式 `ownerCode` |
| AF-P1-3-5 | info | P1-3 受影响 E2E 首轮 2 项为本批空态改动；t4 全量主套件首轮 369/372，3 项为 P1-3 口径遗留（G0 旧断言、owner 页签横向滚动、出库草稿未选货主） | 已修测试夹具与 owner 页签滚动属性；t4 最终主套件 **372/372**、目录套件 **20/20**，见 `archive/acceptance/P1_3_ACCEPTANCE.md` §5.3/§5.7；不以单轮/单测替代完整套件结论 |
| AF-P1-3-6 | low | T8-1（t8）：`archive/acceptance/P1_3_ACCEPTANCE.md`/`AUDIT_FINDINGS.md`/`IMPLEMENTATION_PLAN.md` 三处 HEAD 仍写 `6c509d9`，与分支收口提交 `20c6433`/merge `580ee89` 不一致 | **已关闭**（t9 收尾）：三处统一为「代码 HEAD `6c509d9` / 收口提交 `20c6433` / merge `580ee89`」，见 `codex/multi-owner-p1-3-closeout`（仅 docs/.dsh） |

### 多货主 P1-2 货主过滤验收收口（已合并 master；merge `f860510`；F4/F6 转后续）

2026-11-28，P1-2 在分支 `codex/multi-owner-p1-2`（起点 `master@d4906e9`）完成契约 `owner` 过滤、14 个 P1 页面筛选/显示与 E2E，实现提交 `5f5b9d1`/`160afda`/`a0837c7`/`962c643`/`18c6d61`/`5226d0d`，验收记录见 [P1_2_ACCEPTANCE.md](archive/acceptance/P1_2_ACCEPTANCE.md)。t2 独立验证核心通过并提 F1–F5；t3 评审 `needs_revision` 并新增 F7（high，报表查询/重置清空 owner）；t5 修复 F1/F2/F3/F5/F7（仅 `apps/web` + `tests/e2e`）；t6、t7 复核 **verdict=pass**；已按用户授权以 `--no-ff` **合并 master（merge `f860510`，代码 HEAD `5226d0d`）**，**origin/master 同步 `f860510`**。t4 收口复跑 `npm run test` **709/709 pass**、`npm run build` exit 0、完整 E2E 见 `archive/acceptance/P1_2_ACCEPTANCE.md` §5.1（两轮 369/371 + 失败项隔离重跑，不写成单轮全绿）。**F1/F2/F3/F5/F7 已关闭**，以下为转后续项：

| 编号 | 级别 | 问题 | 处理 / 归属 |
|---|---|---|---|
| AF-P1-2-1 | low | F4：`ownerFilterCopy.inactiveEmpty`（「该货主已停用，历史无记录」）已定义未使用；停用且无历史仍显示页面通用空态 | **P1-3 已关闭**：`components/owner-filter/owner-state.tsx` 的 `OwnerEmpty` 按所选货主状态选用 `inactiveEmpty`，入库/出库/库存三处空态接入；`tests/e2e/owner-filter.spec.ts` 断言「停用货主 URL → 已停用标签 + 历史无记录空态 + 查看全部货主」 |
| AF-P1-2-2 | low | F6：`reports/diagnostics.ts` 的 `sourceDiagnostics` 只按 warehouse/product 统计软删/未识别/不可验证等对账元数据，未按 owner 作用域；G0 阶段不可见，P1-3 后与合计/明细口径不一致 | P5-1/P5-3 报表按货主重构时补 `owner` 作用域与断言；t5 按队长决定只登记 |
| AF-P1-2-3 | low | `/audit` P1 不加货主过滤（`P1_2` §2 第 13 行、Q3：按单号/时间溯源）；派发文案「audit 读模型」与详细规格冲突时按规格执行 | 如后续需按 owner 溯源另立批补读模型；P1 保持现状 |
| AF-P1-2-4 | low | 报表月度/周转/库龄只按 owner 过滤，未按货主分组/加列；明细仅加货主列（`P1_2` §10：P1 只加筛选与列） | P5-1 报表按货主与层重构 |
| AF-P1-2-5 | low | 库存列表行键、待发与库龄投影仍按 `(warehouse, product)`；同仓同品多货主行显示依赖 G0「非默认货主库存恒为 0」，P3 双层/owner 行键时需重构 | P3-1/P3-6 |
| AF-P1-2-6 | info | 开发样本库 `maozhi_dev_sample` 未应用本批（本批无迁移、未写入）；常驻预览 4311/5174 仍为旧构建快照（fixed-preview 启动时复制 dist），未重启 | 合并后如需预览，经用户确认切到 `master@f860510` 重新构建；E2E 使用随机临时库 |
| AF-P1-2-7 | low | 完整主套件两轮均 **369/371**：首轮 `app-header` 滚动吸顶在加载骨架期滚动（t4 test-only 改为等首行数据，3/3 通过）+ `scan-paste-retry` 负载；复跑 `b6b-resizable-columns`/`list-ux-a-resize` 负载抖动，各自 `--repeat-each=2` 12/12 通过；两轮均无货主断言失败 | 已隔离重跑排除；合前若再跑完整套件以当次结果为准；不为抖动改产品代码 |

### 多货主 P1-1 验收收口（032；已合并 master；6 条 low 转后续批次）

2026-11-28，P1-1 **已按用户授权合并 master**（merge `f1e78ff`，origin/master 同步 `f1e78ff`；代码 HEAD `747e36d`，收口文档 `ea69c0a`）；开发样本库仍 031。t2 独立验证、t3 评审、t6/t9 复核均 pass；t4 收口复跑完整 `npm run test` **708/708 pass exit 0**、`npm run build` exit 0、完整 E2E 见下。以下 6 条均为非阻断后续项，本批不改代码：

| 编号 | 级别 | 问题 | 处理 / 归属 |
|---|---|---|---|
| AF-P1-1-1 | low | `stocktakeOwner` 过渡期按整仓 distinct owner 解析，不是按商品；同仓多商品多货主时可能误判歧义 | P1-3 G1 同批改为按商品判定；P5-2 盘点 `owner_code` 落地后移除守卫 |
| AF-P1-1-2 | low | 新单货主选择器仍列出全部启用货主；G0 仅服务端拦截非默认货主并返回 422 | P1-2 候选接口只返回默认货主给新单；P1-3 放开前不得依赖前端置灰 |
| AF-P1-1-3 | low | `outbound_orders.owner_code` 过渡期可空，服务端固定写默认货主 | P1-3 **033** 收紧 NOT NULL 并删除默认货主回退 |
| AF-P1-1-4 | low | B 类 28 文件的 owner 过滤/证据限定未做，单默认货主下正确 | 最迟 P1-3 G1 / P1-4；P5-1 报表按货主 |
| AF-P1-1-5 | low | 完整 E2E 存在定位/负载相关抖动：t5 首轮 356/361（5 个非清单 spec，单独 18/18）；t4 串行 360/361（仅 `boundary` B4a R1 strict-mode 双匹配，t8 限定关键信息 region 后 `--repeat-each=3` 6/6，t9 独立 6/6，合计 12/12） | 均已单独重跑排除，未发现货主/编码断言失败；E2E 单独串行执行，合并前以 t4 360/361 + boundary 12/12 为准 |
| AF-P1-1-6 | low | 032 后 `stock`/`stock_journal` 含 `owner_code`，027 旧备份基线指纹不可比 | 027 基线重建时补 owner；本批未改 `maintenance/baseline.ts` |

### Web 壳 mix header 收尾（F1/F2 文档项已处理；F3 测试脆点跟进）

2026-11-27 合并推送 `codex/web-shell-mix`（merge `28c7dc0`）。收尾处理两条 low：
- **F1**：`AGENTS.md` / `DECISION_LOG` 的 `antd info/demo/token`、`antd lint` 原按本地 bin 写，仓库未安装 `@ant-design/cli`；已改为优先本地、未安装用 `npx --yes @ant-design/cli@<版本>`，离线以本地类型为准。
- **F2**：`SHELL_MIX_ACCEPTANCE:23` 将 24px 内距写成 `.content-layout`，实际在 `.content-page`；已改。
- **F3（测试跟进）**：`tests/e2e/outbound.spec.ts:178` 全局文本断言在双处展示时 strict mode 歧义；出库页本批零改动、单独 `--repeat-each=3` 3/3、完整主套件通过，属既有 test-only 脆点，后续测试硬化。

### 全栈审计 P2 量测 F10/F11/F12（F10、F11 已修；F12 维持跟踪）

本机合成数据量测，规模按最小集：F10 基础/5 万/10 万行 `operation_log`、F11 1/50/200 条粘贴候选、F12 基础/1,000 条待确认入库。关键数据：备份读锁窗口约 0.51 s → 2.54 s → **8.18 s**，时间主要花在逐表基线指纹（OFFSET 分页近似平方增长）；粘贴清点 **200 条 = 200 次请求**，本机回环 0.80–0.87 s；通知扫描 1,000 个活跃对象**稳态约 1.48 s**、扫描状态 120 KB（包上限 64 MiB）。量测批未改代码、未改锁/原子性/去重规则；F16 未量测。详见 [量测报告](./archive/design/MEASUREMENT_F10_F12.md)。

**F10 已修（2026-11-27，分支 `codex/fix-backup-lock`）**：备份逐表基线指纹改为主键键集分页（单列 `pk > ?`；复合主键展开为 `(a > ?) OR (a = ? AND b > ?)`），每页仍 500 行；内容哈希、锁语义与顺序、dump、恢复核验、任务/审计/失败重试不变，视图无主键保留 OFFSET 兜底。同机同日同驱动：10 万行基线 **7.84 s → 0.66 s（−91.6%）**、备份总耗时 **8.29 s → 1.18 s**、最大写等待 **8.17 s → 1.06 s**；5 万行 2.23 s → 0.46 s；增长比 3.51 → 1.44。项目测试 698/698、构建 exit 0。详见 [F10 备份持锁验收]()。

**F11 已修（2026-11-27，分支 `codex/f11-paste-batch`，merge `0bb4ebf`，已合并推送）**：粘贴清点候选校验由「每候选 1 次 GET」改为只读 `POST /outbound/:id/scan-candidates/check`，每批 ≤100、200 条 2 请求，逐条返回 `{ barcode, acceptable, reasonCode, reason }`（5 个原因码，与逐条 GET 精确命中语义等价），失败只重试该批；旧 GET 保留。本机回环实测 200 条 **200 请求 / 0.80–0.87 s → 2 请求 / 中位 13.08 ms**（50 条 1 请求 / 中位 7.36 ms），阈值 ≤2 请求/≤300 ms 与 ≤1 请求/≤150 ms 均达标。无迁移（最高仍 031），不改库存写链、鉴权与全局 10 KiB 限额；项目测试 706/706、构建 exit 0，受影响 E2E 2 passed，未重跑全量 E2E。已以 `--no-ff` 合并推送 `master`（merge `0bb4ebf`）。详见 [F11 验收记录](archive/acceptance/F11_PASTE_BATCH_ACCEPTANCE.md)。

F12 仍维持跟踪、未改代码。

### 全栈审计 P2/P3 F08/F09/F14/F17（已修 / 已关闭）

起点 `master@2736b32`，分支 `codex/fix-stocktake-notify` 以 `--no-ff` 合入并推送 `master`。无新迁移（最高仍 031），不改接口契约、库存写链、鉴权语义与 UI；F17 按既有决定关闭、未改代码。逐项修前复现、修后验证与未覆盖环境见 [本批验收]()。

| 编号 | 级别 | 问题 | 修复 | 证据与状态 |
| --- | --- | --- | --- | --- |
| F08 | P2 | 盘点合计错误沿用单格吨数上限 | 合计口径独立换算（`decimalSumToGrams`），单格四位小数与 100 克精度不放宽 | `stocktake-aggregate` 2/2、盘点读模型专项 23/23；已修 |
| F09 | P2 | 通知定时触发到 Web 角标缺端到端验证 | E2E 启动器注入扫描回调；仅通知调度可按可控间隔启动/停止，生产 60 秒语义不变 | 新 E2E 1/1、消息相关 E2E 7/7；已修 |
| F14 | P3 | 命令说明未披露 E2E 会建库、播种、删库 | `AGENTS.md` 与 `README.md` 各补一句；隔离保护不变 | 文档更新；已修 |
| F17 | P3 | 消息修饰键打开是否也须等已读成功 | 既有决定：修饰键保留浏览器原生动作并异步标读；不改代码 | `OPS_PAGES_SPEC` §9.3、Layout D 决定、消息相关 E2E；已决 / 关闭 |

### 全栈审计 P2/P3 Web 缺陷 F06/F07/F13/F15（已修）

起点 `master@4e18340`，分支 `codex/fix-web-audit-ux` 以 `--no-ff` 合入并推送 `master`。无迁移、不改接口契约与库存写链。F15 复核为对象页改版后已满足，本批未改代码，只补 1440 证据。逐项修前复现、修后验证与未覆盖环境见 [本批验收]()。

| 编号 | 级别 | 问题 | 修复 | 证据与状态 |
| --- | --- | --- | --- | --- |
| F06 | P2 | 盘点详情返回丢失列表上下文 | 列表筛选/页码写入 URL；单号与「查看」携带列表来源；详情返回恢复筛选与页码；工作台待办与侧栏直达详情以进行中列表为来源 | `stocktake-context` 3/3，`stocktake` 3/3；已修 |
| F07 | P2 | 未登录直达条码目录停在重试态 | 目录页套 `AuthGate`；401 不再被自定义重试覆盖；共享 401 兜底保留目的地址 | `catalog-ui-states` 5/5，完整目录套件 20/20；已修 |
| F13 | P3 | 404 无应用内出口 | 保持独立结果态，增加「返回工作台」与「登录」 | `not-found` 2/2；已修 |
| F15 | P3 | 入库详情标题缺 16px 线性图标 | 复核对象页改版已满足，无代码改动 | DOM 断言 16px/无底色 + 1440 截图；已修 |

### 工作台首次失败重试与视图测试（已关闭）

工作台与侧栏订阅首次失败后保留错误供手动刷新。车号关联测试使用工作台区块定位；两条列表测试在视图菜单核验选中态。用户确认范围内的测试修订各连续三次通过，最终完整主套件 344/344、目录 18/18。已随 `codex/workbench-refine@a695b60` 合入本地 master。[验收记录](./archive/acceptance/WORKBENCH_REFINE_ACCEPTANCE.md)

### 入库随货单号、车号前缀计数（跟踪中）

MySQL 8.0.46 独立合成库 10,000 张入库单，两字段各命中 10 单。包含及字面前缀的 COUNT 均为 ALL（估算 9,822 行），分页按 inbound_created 顺序扫描后过滤。vehicle_id 外键索引不能覆盖车号快照。接受当前计数全扫；当入库单行数 >50,000 或该查询 p95 >300ms 时补索引，按实际查询复验 EXPLAIN。本批已随 `codex/list-filters@a6352c9` 合入本地 master，迁移仍到 031。该性能事项继续跟踪。[验收记录](archive/acceptance/LIST_FILTERS_ACCEPTANCE.md)

### 顶栏面包屑随页面移动（已修）

标题前缀给列表、详情面包屑分别增加 20px、52px 内距，详情另有宽屏正文居中补偿。移除这两处偏移后，1280、1440、1920、2560 展开均为 232px，折叠均为 88px。正文、标题与返回箭头边界均与改前一致。功能提交 `568a740` 已本地合并。[坐标与截图](archive/acceptance/HEADER_BREADCRUMB_PIN_ACCEPTANCE.md)

验收观察：账号菜单按 Esc 后触发按钮的焦点断言在两轮完整主套件中间歇失败，独立续跑和最终自动重试均通过。首次全量另有两项拖拽长任务和一项车牌文本定位失败，三项在后续完整主套件首次通过。各轮原始结果与断言见[自动化验证](archive/acceptance/HEADER_BREADCRUMB_PIN_ACCEPTANCE.md#自动化验证)。

### AF-064 至 AF-069｜已关闭

收尾分支 `codex/af-064-069@4af7c09` 已合并到本地 `master`。[批次表](IMPLEMENTATION_PLAN.md)

下表保留 2026-11-22 草稿批的六项原始失败及当时的影响。在草稿分支和起点 `master@c859244` 使用相同用例、断言与阈值逐项复验，失败位置及实际值相同，当时列为推送前置。六项各独立通过 3 次，补充出库确认用例独立通过 3 次，最终双套件一次 347/347、退出 0，六项推送阻塞已解除。[逐项判定与最终验收]()

| 编号 | 级别与影响 | 用例名 | 失败断言 | master 实测 |
| --- | --- | --- | --- | --- |
| AF-064 | P3，全文提示残留 | outbound：实际截断才展示全文，不产生原生 title | 放宽已聚焦的单号文本后，`getByRole('tooltip')` 数量应为 0 | 仍有 1 个全文提示。[用例](../tests/e2e/hover-tooltip.spec.ts) |
| AF-065 | P2，行选择回归缺口 | 体验A outbound 行点击/键盘/交互与文本选择排除，勾选零位移 | 首行独立吨数单元格 `td[data-export-field="plannedWeightGrams"]` 应可见 | 匹配 0 个。计划吨数和包数在同一单元格，无法执行该步选中文字的断言。[用例](../tests/e2e/list-ux-a-selection.spec.ts) |
| AF-066 | P2，改名后快照的界面回归缺口 | B6a 新建商品立即回填入出库，改名后开始时库存保留；1440/1280资料抽屉 | 入库详情应能精确定位到可见的「界面新建腈纶」 | 精确匹配 0 个；详情单元格为「界面新建腈纶 · UI-680bc65a」。[用例](../tests/e2e/master-b6a.spec.ts) |
| AF-067 | P2，消息列表重试恢复未通过验收 | B8c加载、列表错误与未知角标分开，重试恢复 | 解除故障后点击重试，`getByRole('table')` 应可见 | 表格匹配 0 个，页面显示「暂无消息」。[用例](../tests/e2e/messages.spec.ts) |
| AF-068 | P3，标签样式断言依赖组件类名 | B1a 未知状态/流水类型中文回退灰色显示，无异常和伪流程 | 状态标签应匹配 `/ant-tag-default/` | 实际类名为 `ant-tag ant-tag-filled css-dev-only-do-not-override-2wmhmh t1-theme`。[用例](../tests/e2e/numbering.spec.ts) |
| AF-069 | P3，窄屏发货明细列宽偏差 | AF-054 商品列保持宽度与省略提示，窄屏仅表内横向滚动 | 1280px 视口下，商品列表头宽度应满足 `toBeCloseTo(200, 0)` | 实测 226px，偏差 26px，断言允许偏差小于 0.5px。[用例](../tests/e2e/shipment-layout.spec.ts) |

草稿批单测 687/687、相关 E2E 26/26。用户仅批准本地合并，功能合并为 `3ef3fa7`。全量主套件 305/329，目录套件 18/18；主套件首轮失败的 24 项中，18 项独立复验通过。[验收记录]() · [分支复验](../.local/evidence/form-drafts/recheck.log) · [master 对照](../.local/evidence/form-drafts/control.log)

### 顶栏、详情标题与对象空态（已修）

上批测量标题组外框，现测可见页题文字。四种组合均对齐，返回提示在下方避开单号与标签，账号按钮整宽受限，铃铛使用角标。数量行按实际项数等宽。夹具 WL-RK-000001 直接写入，无登记审计属正常；真实登记待确认单能查到登记事件。对象空态现为「暂无操作记录」。[本批验收](archive/acceptance/APP_HEADER_DETAIL_FIXES_ACCEPTANCE.md)

### 内容顶栏与折叠导航（已修）

该批将返回提示改为向右，后由「顶栏、详情标题与对象空态」的下方提示取代。折叠时 ProLayout 把图标放入透明标题容器，现保留导航图标与可访问名称，盘点快捷入口沿用原目标及计数。1280 和 1440 实测面包屑与标题组同移 144px，长显示名省略，详情两种返回均恢复原列表查询。[验收记录]()

### 入出库列表序号与出库窄屏首屏（已修）

原统一下限会将窄列抬至 80px。列宽现按定义取下限，两页的序号表头与数据格均实测 56px，旧偏好、刷新及视图恢复通过。出库表在 1280 下从两侧各使用 16px 现有留白，默认待发列与右固定区重叠为 0px。[验收记录](archive/acceptance/LIST_ROW_NUMBER_ACCEPTANCE.md)

### 出库详情状态、待发量与批次证据（已修）

部分发货单的页头和吸底栏均可见待发量，短关保留关闭时的未发量。三行样本在两档首屏的表尾底边均为 477.94px，操作区底边为 687.88px。批次读取失败时可在明细区重试，并继续查看主单与审计。[验收记录](archive/acceptance/OUTBOUND_DETAIL_OBJECT_ACCEPTANCE.md)

### 入库详情有效数量、日期失败与追溯入口（已修）

原单与当前有效量在发生数量更正后并列，日期读取失败时仍可查数量证据。两个折叠入口实测 77px，1440 档首条审计行底边 884px，1280 档待确认审计入口与吸底栏相距 25.1px。[验收记录](archive/acceptance/INBOUND_READING_ORDER_ACCEPTANCE.md)

### 入库详情双栏高度不均与时间戳换行（已修）

明细、操作与记录按单栏顺序显示。两档视口的单据信息三列高度差均为 30px，时间列固定 160px，整页横向溢出 0px。最近三条记录和查看全部通过隔离用例验证。[验收记录](archive/acceptance/INBOUND_OBJECT_PAGE_ACCEPTANCE.md)

### 出库计划建档入口与备注标签不一致（已修）

新建计划可从客户、仓库及商品下拉底部建档并选中。第二行建档后，原行商品、计划量、车牌和整单备注均保留。两态的「单据备注（选填）」与车牌星号已通过浏览器核对。[验收记录](archive/acceptance/OUTBOUND_EDITOR_CONSISTENCY_ACCEPTANCE.md)

### 入库详情重复信息与无更正区块占高（已修）

合计逐行汇总后仅显示一次，待确认按钮在合计下方 8px。空数量更正和空日期记录分别收起，完整记录可查。终结阻断保留原因，终态保留回执。1440×900、1280×800 同一单据实测与纯视口菜单核对见[验收记录](archive/acceptance/INBOUND_DETAIL_FINISH_ACCEPTANCE.md)。

### 出库部分发货计划编辑提示与字段错误遮挡（已修）

部分发货页在计划输入旁显示每行有效已发和待发，包、吨分别校验。1440 复验曾发现首错已获焦点、错误底边仍越过吸底栏；页面将首错滚到视口中央，双宽的字段可见性和错误底边检查均通过。欠发和溢发文字按各自单位分别着色。[验收记录](archive/acceptance/OUTBOUND_EDITOR_C_ACCEPTANCE.md)

### 出库详情主读失败与发满后重试（已修）

从列表进入后主读失败，页面保留已知业务单号、返回和重试入口。发满后丢响应时，本机保留已提交的快照，按原键和原正文重送，复验只生成一个批次、只扣一次库存。另一会话先发满时，本机收起尚未提交的录入。七态入口已核对，短关、撤销、作废和历史单据按状态显示只读回执或提示。[验收记录](archive/acceptance/OUTBOUND_DETAIL_C_ACCEPTANCE.md)

### 出库历史只读标识与高级筛选回车（已修）

MySQL 将历史判定表达式的零值返回为字符串，`c5214cd` 在列表与详情显式按数值读取。出库单号移入抽屉后，按 Enter 曾只保留输入内容，`0e10867` 恢复单号键盘提交。当前单、两种历史状态、历史来源、跨页选中及查询空态均有隔离回归。[验收记录](archive/acceptance/OUTBOUND_LIST_B_ACCEPTANCE.md)

### 入库列表停在最左时右侧冻结阴影缺失（已修）

入库自定义样式把右阴影也绑定到左侧滚动条件。`ffa6149` 删除三条覆盖后，原生表格在最左显示右阴影。双宽验收检查了默认列以及调整固定位置后的布局；表头与表身实际绘制一致。[验收记录](./archive/acceptance/INBOUND_NATIVE_SHADOWS_ACCEPTANCE.md)

### 下拉候选缺值时列位置不一致（已修）

`d5b9941` 给编码和复制按钮各留固定宽度，型号或司机缺失时保留列位。商品、供应商、仓库、客户、车辆、分类均经双宽浏览器实测，长名称与长型号有独立的截断提示。[验收记录](archive/acceptance/MASTER_OPTION_COLUMNS_ACCEPTANCE.md)

### 列固定偏好回退、分组遮挡与单号移位导出（已修）

`e65a6fe` 区分未设置与主动取消固定，并保留必显列的固定操作。实测发现虚拟列表占位元素会越过组边界拦截点击，已限制命中范围。单号移位曾触发导出 422；入出库汇总现按单号字段校验并放置合计说明。双宽与非零数量样本通过。[验收记录](archive/acceptance/LIST_COLUMN_FIXING_ACCEPTANCE.md)。

### 入库列表重复状态与表身阴影裁切（已修）

`51ad4b0` 修正入账列本地渲染被共享展示逻辑覆盖，以及固定列外侧阴影被整格裁掉的问题。1440 与 1280 的表头和表身均通过实测；历史状态、未知状态、长单号和 XLSX 对照通过。[验收记录](archive/acceptance/INBOUND_STATUS_SHADOWS_ACCEPTANCE.md)。

### 入库列表视图焦点及重置（已修）

工具栏验收发现 Enter 应用视图后触发按钮再次打开、重置后输入框仍保留旧单号。`ba7a843` 修正按键默认行为及表单初始化，两项在隔离浏览器复验通过。[验收记录](archive/acceptance/INBOUND_LIST_TOOLBAR_ACCEPTANCE.md)。

### 入库列表三项收尾验收

勾选后工具栏折行曾使表格下移 40px，`0665ed8` 限定入库按钮组不折行，双宽与原零位移断言通过。扩展定向中出库 200 行可见断言有一次超时（未证实原因）；最终全量保持原断言通过，未修改出库页面。[验收表](archive/acceptance/INBOUND_LIST_HEADER_ACCEPTANCE.md)。

> 每次验收/审计发现的问题都记在这里，修复后改状态并附 commit。
> 状态只有四种：**待修 / 已修 / 计划内 / 不修**。Codex 开发慢，这份台账就是待办队列。

### AF-063｜非审计页面错误诊断展示请求路径与追踪号（已修）

入库详情等业务页面复用 `apps/web/src/components/RequestError.tsx` 的诊断折叠区，会展示请求路径和追踪号。登录审计详情「原始数据」以外不应展示这些字段。后续单独盘点调用方和异常态回归；U06 不修改共享错误组件，不记为已修。

本批已移除页面错误与全局通知的诊断入口。登录审计详情的原始数据区仍按需显示追踪号。已验证列表重试与返回、登录过期跳转及写入失败通知。[AF-063 验收](archive/acceptance/AF_062_063_ACCEPTANCE.md)

### Layout C 入库详情 U06 本地合并验收

首轮全量主套件 260/261：明细合并商品名称与编码后，原名称不能独立定位。已修（`47a64df`），未更改原 B6a 断言；定向 3/3，最终全量 261＋18 全绿。AF-063 仍待修。[详情验收记录](archive/acceptance/INBOUND_DETAIL_C_ACCEPTANCE.md)。

### Layout B 入库列表全量门禁（2026-11-20）

后续「入库列表状态快捷筛选」：首轮主套件 257/259；历史标签混入 XLSX 测试对照值与非历史单号 flex 收缩导致的提示回归均已修（`aa3d09e`、`77c74a9`）。两例定向复验及最终全量 259＋18 通过。[归因与实测](archive/acceptance/INBOUND_LIST_CHIPS_ACCEPTANCE.md)。不改原有性能门槛或导出字段。

| 问题 | 状态 | 实测与边界 |
|---|---|---|
| 两项列重排在虚拟树等不到拖放指示 | 已修 | `59d95b7` 后两项各 3/3、最终全量均通过；真实拖放、刷新、跨会话偏好与重置断言未放宽。 |
| 丢响应重试在登录准备消耗共享 HTTP 配额，未到建单步骤 | 已修 | 首轮 trace 为 `RATE_LIMITED`；原用例单跑 3/3。`64a3cd3` 复用已有隔离库会话，最终全量第 253 项通过；未改产品限流、幂等键或正文断言。 |
| 入库连续拖宽偶发超过 50 ms（参见 AF-056 历史） | 待修 | 首轮 51 ms；本轮独跑 2/3，第三次第二手势松手期间 57 ms，宽度和 10 次保存均正确。最终全量本项通过。采样未见整机持续饱和；具体长任务来源未证实，保留门槛，不标记为已修。 |

首轮 252+18，最终 256+18 且退出 0。逐次耗时、失败断言、资源样本和证据索引见[入库列表验收表](archive/acceptance/INBOUND_LIST_B_ACCEPTANCE.md)。

### 入库明细连续键盘录入（2026-11-20）

| 问题 | 状态 | 复核 |
|---|---|---|
| 选中商品后按 Tab，焦点进入退场浮层的复制按钮，打断包数、重量、行备注的录入顺序 | 已修 `a72c6ff`，本地合并 `5b5947e` | `master@eba052c` 对照 3/3，`046267c` 复现 3/3，修复后 3/3 通过。现在 Tab 进入本行包数，展开时可按 F2 定位复制按钮。焦点轨迹见 `.local/evidence/keyboard-focus-20261120-152325/focus-summary.json`。 |

### 全站悬浮提示（2026-11-20）

| 问题 | 状态 | 复核 |
|---|---|---|
| 入库、出库列表逐格挂载 Typography，拖宽时出现超过 50 ms 的长任务 | 已修 `80d9d07` | 同一用例三轮对照：基线 0 次，逐格挂载共 22 次，改为悬停或聚焦时只测当前格后三轮均为 0 次；保留原门槛。见[连续拖宽对照](archive/acceptance/HOVER_TOOLTIP_ACCEPTANCE.md#连续拖宽归因与轻量化复验)。 |
| 入库删除首行的确认框缺少 DOM 锚点，补锚点后删除图标的 Tooltip 又遮住确认按钮 | 已修 `d843f68` | 1280、1440 两档均在弹层稳定后测量：原版按钮在屏外；仅补锚点时命中 Tooltip 而非吸底栏；确认期间收起提示后均命中按钮内文字，真实鼠标点击使两行变为一行。两档各通过三次。 |

位置、中心命中元素及点击结果见 `wms-e2e-control` 工作树 `.local/evidence/tooltip-confirm-20261120-103549/` 下的 `red.log`、`layer.log` 与 `final-target.log`。

### 入库逐行入账与复制单据（2026-11-19）

| 问题 | 状态 | 复核 |
|---|---|---|
| 登记页已读取商品状态，断网后提交仍等待在线查询，影响建单错误提示 | 已修，合并 `47aed42` | 商品校验离线复用已读状态，仍检查商品是否启用，且保留商品、包数与重量必填规则。全站主套件第 206 项验证提示、保留输入和重试，耗时 6.1 秒。 |
| 首轮并行负载下入库列宽拖拽出现五次超过 50 ms 的长任务 | 不修，隔离复测通过 | 同一提交 `a3f59ec` 在隔离全站中入库、出库各完成十次保存，超过 50 ms 的长任务均为零。此次结果可核实通过门槛，首轮超限的具体原因仍未定位。 |

隔离运行的原始记录为 `wms-e2e-control` 工作树 `.local/evidence/inbound-031-isolated-20261119-231500/full-e2e.log`。主套件 238/238、目录套件 18/18。

### 入库登记表格化（2026-11-19）

| 问题 | 状态 | 复核 |
|---|---|---|
| 四卡录入首屏难以看到商品，明细每行重复标签 | 已修 `76c7ccc`、`6f4d438`，合并 `3f3666d` | 1440 下首行底边 y=814、吸底栏顶边 y=896。1280 表内可横滚 160px，页面宽度与视口一致。2560 编辑器宽 1400px。[验收记录](archive/acceptance/INBOUND_COMPACT_TABLE_ACCEPTANCE.md) |

### B7c-4c 入库登记试点合并前回归（2026-11-19）

| 问题 | 状态 | 修复或后续工作 |
|---|---|---|
| 目录用例的登录 helper 以「工作台」子串判定登录，跳转完成前可能误命中登录页标题 | 已修 `f58d1b4` | 先等目标 URL，再精确匹配工作台标题。目录套件连续三次各 18/18，全站主套件 226/226、目录 18/18。[回归日志](../.local/evidence/b7c-4c-f58d1b4/full-e2e.log) |
| Playwright 目录配置的 `testMatch` 和主配置的 `testIgnore` 匹配完整路径，父目录含 `catalog-` 时会误收集或排除主套件用例 | 待修 | 建议按文件 basename 匹配，并在父目录含 `catalog-` 的 checkout 核对目录 18 项、主套件 226 项。本批在 `wms-e2e-control` 隔离目录完成验证。 |

### B7c-1 工作台试点（2026-11-18）

| 设计问题 | 验收结果 | 状态 |
|---|---|---|
| U01 共享侧栏宽于规格 | 展开 208px、折叠 64px；1280 下入库表头、表体、固定列与库存合计、待发/可发回归通过 | 已修 `0acbd24` |
| U02 工作台长吨数换行、四卡不齐 | 1280/1440 下 `2143.3142 吨` 完整同行；四卡主数字距各自内容左缘均为 0px，卡高差 0px | 已修 `0acbd24` |

功能合并 `0acbd244851db57006bc6970ba87f95132984b4a`，本轮完整回归见[验收记录]()。

### B8d 全栈审计 P1（2026-11-18，用户验收通过）

编号对应[全栈审计](./archive/plans/FULLSTACK_AUDIT.md)，不与既有 `AF-` 编号混用。[修复与验收记录](./archive/acceptance/FULLSTACK_P1_ACCEPTANCE.md)含逐项复现与验证；合并提交 `a13c3c4`。

| 编号 | 修复内容 | 修复提交 | 状态 |
| --- | --- | --- | --- |
| F01 | 停用品有余额才纳入全仓快照；明盘、盲盘均可正常回写 | `a100492` | 已修 |
| F02 | 切换手册旧承接步骤标废，明确不承接未完成单据、不迁移历史单据 | `0caf32d` | 已修 |
| F03 | 恢复报告按仓库、商品和删除标志逐行核验，不受行序影响 | `5956b6a` | 已修 |
| F04 | 入库新建与清点批量单独放宽请求上限；清点分批，失败只重试该批 | `8a734ee` | 已修 |
| F05 | 从流水左连接有效库存，单独列出缺失的库存格 | `e1f3280` | 已修 |

### 既有收尾记录

2026-11-18 B8c收尾复核：用户验收通过，646/238/0；029已在 `maozhi_dev_sample` 完成备份、迁移前后指纹核验与真实消息冒烟。3小时待确认入库通知生成且重复扫描不新增，确认后解除，已读角标即时减少，活动未读过期保护与已读/已解除过期清理均通过；B8全部完成，无新增未关闭AF。功能合并提交 `83ca2a5` 已推送，收尾后不开始B7c。证据见 `archive/acceptance/B8C_ACCEPTANCE.md` 与 `.local/evidence/b8c-closeout/`。

2026-11-17 B8b收尾复核：用户验收通过，629/234/0；028已备份后应用开发样本库，55张原表原有列指纹一致；资料/会话/锁定及SQL清锁冒烟通过，未改密码，52张无关表指纹一致。功能已非快进合并推送 `d122652`。本批验证期间的迁移夹具、时间前提与E2E登录限流准备问题已在 `0b9e6b8` 修正并由完整套件通过，无新增未关闭AF；不改变既有问题状态。证据见 `archive/acceptance/B8B_ACCEPTANCE.md`，不开始B8c。

### P3-0d 收口登记（2026-12-01；**已按授权合并 master：merge `4bf50e0`，代码 HEAD `c8cf3f8`（产品代码 `5873c2a`），origin/master 同步；收尾 `codex/p3-0d-closeout`**；t4 评审 pass）

| ID | 发现 | 处理 | 状态 |
|---|---|---|---|
| AF-P3-0D-1 | t6 改变建单语义后，`DECISION_LOG` P3D-9/P3D-13 与 `P3_0D_SPEC` §5/§6 仍写「建单不拦/未做建单即拒绝」 | P3D-9/P3D-13 标**已废弃**并注明被 P3D-17（建单守卫）取代；规格 §5 增加建单守卫行、§6 改为关账月建单/改日期 409；验收记录 t2 的确认/发货守卫为防御纵深（t6 后 API 建不出关账月 pending 单，测试以直写模拟 040 前存量数据） | **已修（t5 收尾文档）** |
| AF-P3-0D-2 | `guard.ts` 的 `PERIOD_CLOSED` 文案对建单场景说「不能新增或移动该月库存流水」，未区分单据 | 不随收尾改产品代码（改文案产生新 SHA 并需重跑 L3）；待文案批统一为「该期间已关账，不能再新增或变动该月单据与库存流水」 | 计划内（文案批） |
| AF-P3-0D-3 | `GET /accounting-periods` 先并入全部已落库期间再截断 24 个月：超出窗口的已关账月份没有 UI 入口（详情 API 仍可访问） | 待 Web 期间列表批增加「更早月份」入口或分页 | 计划内（Web 批） |
| AF-P3-0D-4 | Web 建单页未预先感知关账月：关账月仍可打开新建表单，保存时由 API 409 返回中文原因（t6 后） | 待 UI 批在日期字段旁提示并禁用提交，或提前禁用建单入口 | 计划内（Web 批） |

证据：`docs/archive/acceptance/P3_0D_ACCEPTANCE.md` §5、`docs/DECISION_LOG.md` P3D-17、t4 独立评审记录。**已按授权合并 master（merge `4bf50e0`）；AF-P3-0D-1 已修，AF-P3-0D-2/3/4 保留为计划内（文案批 / Web 批），不因合并关闭。**

## 1. 硬伤（影响正确性或上线）

| ID | 发现日 | 问题 | 位置 | 证据 | 处理 | 状态 |
|---|---|---|---|---|---|---|
| AF-060 | 11-17 | 看板时效旧假设漏计有发货短关，缺少终态排除计数 | `analysis/duration`、分析契约 | 用户B7b-2验收修正；原实现仅出库confirmed参与均值 | 有发货短关按最后发货计时，撤销/作废/零发货短关分方向返回中文原因及排除数；缺终态时间另计无法归期数。修复 `1abb264`，功能合并推送 `19b88faaa2db8e2152f3b8abd51ff2d494114e87`；完整test565/565、看板E2E3/3、build exit0，B7b验收基线561/221/0。性能四组各30次全部有效，首屏p95最高1909.70ms；详见B7B_2_ACCEPTANCE | 已修 `19b88fa` |
| AF-001 | 11-10 | 复选框按撤销资格禁用，历史单无法勾选导出 | `BusinessList/table.tsx` | 全表 checkbox disabled | 改为永远可选，撤销时过滤 | 已修 B6b |
| AF-015 | 11-11 | `frozen` 仍作为单据状态、阻断确认 | `B5C_SPEC` vs `confirm.ts` | 文档无 frozen，代码要求 frozen | 结束扫码改写 `scan_closed_at`；仅兼容历史状态 | 已修 B4d (`b03e9e2`) |
| AF-016 | 11-11 | 冻结要求扫码数严格等于计划，短装/溢发永远过不去 | `scan/freeze.ts` | 原逻辑比较扫码与计划数量 | 去掉相等校验；80 扫/100 计划可结束且不改状态 | 已修 B4d (`b03e9e2`) |
| AF-017 | 11-11 | 016 down 只守两张新表，`outbound_lines.scan_*` 快照不在守卫内 | `db/migrate.ts` 016 条目 | 有扫码无发货时回退会静默丢列 | down 前检查两项扫码快照、结束时间与发货/更正证据 | 已修 B4d (`b03e9e2`) |
| AF-018 | 11-11 | 016 缺 `scan_closed_at`，未迁移历史 frozen | `016_outbound_shipments.up.sql` | 文件无该列 | 增加关闭时间并迁移历史 `frozen` 到 `open` | 已修 B4d (`b03e9e2`)；迁移夹具通过 |
| AF-019 | 11-11 | 016 未应用开发库、未提交 | 工作区 | 文件为 `??` | 备份后应用 `maozhi_dev_sample` 并完成扫码结束/发货冒烟 | 已修 B4d (`1464054`)；016 applied，冒烟通过 |
| AF-020 | 11-11 | `actual_*` 在 §4 写成列，§11 说是读模型 | `OUTBOUND_FACT_SPEC` §4/§11 | 两处矛盾 | 已标注“由发货记录汇总” | 已修 |
| AF-031 | 11-11 | Web 没有「结束扫码」入口，只有 PDA 调 freeze | `apps/web` | 全库无 freeze 调用 | B5c 页面补 | 计划内 B5c |
| AF-057 | 11-14 | 盘点未入账清单/ACK 未覆盖部分发货，日期更正未纳入盘点窗口守卫 | `stocktake/unposted.ts`、日期更正链路 | B6e-1 只读核对；现有出库发货确认已在锁仓内 | B6e-3规格2d1d20c、实现74b2fa3：部分发货/行锁、已收数与时间/未收妥数、读数与发现行版本签名、日期更正窗口；专项12/12、浏览器1/1，1440/1280已复核。完整509/173/0全绿（E2E155+18，失败/跳过/重试0），见 STOCKTAKE_SPEC §16.1；无迁移、未合并推送 | 代码完成，待用户验收 |

## 2. 交互与体验

| ID | 发现日 | 问题 | 位置 | 处理 | 状态 |
|---|---|---|---|---|---|
| AF-002 | 11-10 | 排序只有升/降，无第三态 | 列表表头 | 加 null，取消回默认 | 已修 |
| AF-003 | 11-10 | 枚举列（状态）可排序，无业务意义 | 列表列定义 | 移除 sorter | 已修 |
| AF-004 | 11-10 | 宽屏下列宽手柄不出现 | `use-column-layout` | 去掉“必须溢出”条件 | 已修 |
| AF-005 | 11-10 | 拖拽列宽卡顿约 0.5 秒 | 拖拽实现 | 拖动期改 DOM，松手提交 | 已修 |
| AF-006 | 11-10 | 排序体感卡 | 列表渲染 | 保留旧数据 + 即时箭头 | 部分修（绘制仍 579ms） |
| AF-007 | 11-11 | 错误直接显示 `Unexpected token` | 请求层 | 错误分类 + 中文文案 | 已修 |
| AF-008 | 11-11 | 界面出现“口径/快照/校验”等开发词 | 全站文案 | 替换 50 处 | 已修 |
| AF-009 | 11-11 | 商品/客户要手打精确值 | 查询与表单 | B6g-1 持久化拼音检索已合并 `2e86824`；B6g-2 现有 MasterSelect/车辆 300ms/1 字符接入已完成、用户验收通过，406/153/0，已合并推送 `51aad21`；其他控件及最近使用/多值粘贴不在本批 | B6g-2 已完成并合并；本项不整体关闭 |
| AF-010 | 11-11 | 只能点复选框选中行 | 列表 | 单击行切换 | 已修 |
| AF-034 | 11-11 | 商品表仍有 `min/max_alert_tonnes`，但预警不做 | DB | 随下次主数据迁移删列 | 计划内 |
| AF-058 | 11-15 | B7a-3 明细方向单选被空多选参数覆盖，查询仍显示全部方向 | `reports/filters.tsx` | 单选变化时移除旧多选参数；保留原回归断言，入库恢复24条且全范围对账不变 | 已修 B7a-3 `9cadae1` |
| AF-059 | 11-15 | 新增报表对账行按外层宽度计算会裁切，周转/库龄合计标签落入默认隐藏列 | `BusinessList/table-summary`、报表合计 | 复用ResizeObserver读取表格实际宽度，按可见宽度换行；标签放默认可见列；1440/1280截图与容器/列对齐断言通过 | 已修 B7a-3 `9cadae1` |
| AF-061 | 11-17 | 恢复前提预检409的明确提示被通用单据冲突文案覆盖 | `web/api/errors.ts`、维护页 | 仅恢复接口409且正文精确匹配时显示固定管理员提示；其他正文/接口/状态安全过滤不变。错误回归4/4、真实trust=0页面拒绝、恢复E2E3/3、build均通过；修复e975f33，功能合并c27bc7f | 已修 B8a-2 `c27bc7f` |
| AF-062 | 11-19 | P2：热力图按日净额（入−出）着色。样本窗口 183 天，116 个已知日中有 51 天为负，全部落入「净减少」同一色块，无法区分这些天的收发忙闲 | 看板收发热力图；[开发样本库克隆窗口](./archive/design/B7C_3D_HEATMAP_EVIDENCE.md) | 建议以吞吐量（入库量绝对值＋出库量绝对值）显示忙闲，净额移至 tooltip。本次仅登记，不改指标 | 已修。改用吞吐量着色，净额列于 Tooltip 末行。[AF-062 验收](archive/acceptance/AF_062_063_ACCEPTANCE.md) |

## 3. 页面与功能缺口

| ID | 发现日 | 问题 | 影响 | 处理 | 状态 |
|---|---|---|---|---|---|
| AF-049 | 11-12 | 出库详情「计划/已发/待发」列宽不足，`30.0000 吨` 的「吨」换行 | 数字读不断，违反“数字不换行” | 列加宽 + nowrap | 已修 B5c-3 |
| AF-050 | 11-12 | 差异列同时出现 `-60 包（欠发）` 与 `-18.0000 吨（欠发）`，标签重复 | 视觉噪音 | 只保留一个状态词 | 已修 B5c-3 |
| AF-051 | 11-12 | 确认弹窗「差异：1 包 / 0.3000 吨」无正负号、无「溢发」标识 | 分不清多发还是少发 | 加符号与状态词 | 已修 B5c-3 |
| AF-052 | 11-12 | 溢发原因标签渲染成「入账验收商品 · 溢发原因」 | 标签与店名拼接，读不懂 | 只写「溢发原因」，商品名单独一行 | 已修 B5c-3 |
| AF-053 | 11-12 | 「本次实发」输入框单位在框外、包与吨输入框宽度不一 | 视觉不齐 | 单位放框内后缀，统一宽度 | 计划内 B6j |
| AF-055 | 11-13 | 入库/出库列表状态列被右侧固定操作列遮挡，中文状态只显示首字（「待」「未」），「原始」列头也被裁 | 状态是核心信息，读不全 | 状态组默认 140、最小 90、nowrap，固定在操作列左侧；scroll.x 覆盖全部可见列宽 | 已修 B6j-4，本地验证通过 |
| AF-054 | 11-12 | 分批发货明细商品列过窄，长商品名、合同号和备注换行挤压，空值占位增加行高 | 商品识别困难 | 商品最小 200 + 两行省略/Tooltip；三数量列各 130、实发列 160、差异列 200；表格内部横向滚动。1280 复测：差异两行左对齐、逐行 nowrap，默认未横滚时「（欠发）」完整可见 | 已修 B5c-3 |
| AF-011 | 11-11 | 小程序只有登录/出库/详情 3 页 | 查不了入库、库存、流水 | B8d 补页 | 计划内 B8d |
| AF-012 | 11-11 | 出入库单缺柜号、合同号、行备注、收货地址快照 | 发货信息不全 | B4e | 计划内 B4e |
| AF-013 | 11-11 | 根路径 `/` 仍是出库列表 | 没有工作台 | B7b-1：`/`工作台、`/outbound`独立列表，已知旧参数保留重定向；非快进合并 `0217a573e4a6573f126c46867e6f64fba5464566` 并已推送；test/E2E/build 546/218/0，证据见 [B7B_1_ACCEPTANCE.md](./archive/acceptance/B7B_1_ACCEPTANCE.md) | 已修 `0217a57` |
| AF-014 | 11-11 | PDA 文案仍写“扫码事实/冻结后才出库” | 与新口径矛盾 | B4f 改文案 | 已修 B4f |
| AF-032 | 11-11 | `scan-records` / `scan-candidates` 接口不存在 | 清点工作台无法实现 | B4g | 计划内 B4g |
| AF-041 | 11-11 | 库存/盘点/报表及目录后续能力未完成 | 页面与目录能力未完全符合规格 | B6f/B6e/B7a/B6d | B6d-1/2 已完成并合并推送 `7e5ecff`；B6d-3a 已合并推送 `17bc1e2`，423/158/0；B6d-3b 整版候选放弃/显式重建/交接投影及已放弃重传提示已验收完成并合并推送 `d221154`，435/160/0，023 已应用开发样本库且冒烟通过。B6d 全部结束；B6f-1 库存页骨架已验收完成并合并推送 `0c70973`，435/161/0，保留库存与调整口径，无新增迁移。B6f-2a 本页待发/可发已验收完成并合并推送 `ae20ebd`，446/164/0；合并前完整 E2E 主146+目录18一次全绿，固定列判定规则已提交 `da741c7`。B6f-2b 固定合计行/库龄合并已完成、用户验收通过，已合并推送 `7f751d8`，checkout/merge/push/远端核对 exit 均 0；实现 `9c59f33`、验收 `3df1f01`，468/168/0 全绿，完整 E2E 修正旧库存断言定位后主150+目录18全绿，50行1次列表HTTP/1次库龄批量SQL，1440/1280已复核；B6f-2c 行内Peek/商品流水/调整确认已完成、用户验收通过，已合并推送 `c56591a`，规格 `fd3a9ca`、实现 `7dfaac4`、验收 `b449c3a`，471/170/0 全绿，checkout/merge/push/远端核对 exit 均0；Peek支持200组合且50/100/200各1次请求/1条SQL，流水页返回保留库存筛选。B6f 整体完成，收尾时停止。B6e-1盲盘已完成、用户验收通过，已合并推送 `9c788ed`；test 483/483、build通过，收尾完整E2E主153+目录18=171/171一次全绿、exit 0，原两条拖拽性能断言通过且门槛未改；保留首轮151/153、两项性能复验2/2、目录18/18的历史记录和AF-056。024已备份、恢复指纹核对并应用开发样本库，HTTP盲盘/揭示/重复拒绝/默认明盘冒烟通过，库存流水不变，冒烟单保留且窗口已释放；1440/1280已复核，checkout/merge/push/远端核对exit均0。完成收尾文档合并推送后停止，不开始B6e-2。盘盈、锁仓补全（AF-057）、批量/键盘/默认折吨均后置。上述停止与后置为B6e-1阶段记录。随后获授权的B6e-2独立发现行现已代码完成、待用户验收：规格8a28c12、迁移/API 9d1fcc8、页面188801a；test 497/497、build exit 0，完整E2E主154+目录18=172/172一次全绿、exit 0，1440/1280已复核。025仅测试库验证，未应用开发样本库、未合并推送；四笔提交后停止，见STOCKTAKE_SPEC §15.1。锁仓补全（AF-057）、批量/键盘/默认折吨继续后置。B6e-2随后已用户验收通过并收尾完成，功能合并推送4ea1ede，497/172/0沿用；025备份、51表恢复指纹核对后应用开发样本库，最终applied且3个触发器齐全、50张原业务表不变。开发账号触发器权限失败经既有本地管理员核对恢复，未改全局设置。实际HTTP发现行预览/3包0.8123吨回写/单条流水/完成状态/已有库存与重复422/终态改删409均通过；其他库存与原流水不变，窗口释放、冒烟记录保留。checkout/merge/push/远端核对exit均0，完成状态经codex收尾分支非快进合并推送后停止，不开始B6e-3；详见STOCKTAKE_SPEC §15.2。≥50% warning/前端确认等仍列 backlog，B6e剩余步骤/B7a 等仍计划内，B6e-3随后已代码与验证完成待用户验收：规格2d1d20c、实现74b2fa3，509/173/0全绿，部分发货清单/签名/行锁与日期更正窗口见§16.1；无迁移、未合并推送。本项不整体关闭 |

> AF-014 复验：完整 E2E 117/117 通过（主配置 108/108，目录配置 9/9），0 失败，exit 0。

> B8a-2 收尾（2026-11-17）：用户验收通过，B8a全部完成，完整基线609/231/0。仅本地3307正常重启后trust=1持久生效；启动脚本超时exit1、后续独立验证exit0均如实留证。027备份后应用样本库，54张原表数据不变；新备份baseline、新/旧恢复报告、隔离库保留与账号锁定、trust=0预检拒绝并明确提示均通过，49张业务表恢复前后指纹一致。AF-061已关闭；追加错误回归4/4、恢复E2E3/3与完整build均exit0，不宣称重新完整610/231运行。功能merge及当次远端HEAD为`c27bc7f04d19c304fd6f50f9e414a844a97598f8`，指定checkout/merge/push/远端核对exit均0，合并树与e975f33一致。合并后批次/审计记录在codex/b8a-2-closeout提交并非快进合并推送；用户既有B7c等文档修改保留不纳入本批。证据见[B8A_2_ACCEPTANCE]()；停止，不进入下一批。

> B8a-1 收尾（2026-11-17）：用户验收通过，588/E2E228、build通过；E2E首轮206/210，4项旧50ms性能断言在空闲环境原样复测4/4、目录18/18，跳过0，不宣称首轮一次全绿。026已按备份→52表指纹→应用→实际页面冒烟完成开发样本库迁移，51张原表不变；真实备份/下载SHA/篡改409/只删超策略副本/实际停库健康503与恢复/连点单任务均通过，冒烟后48张业务表不变。功能合并与当次远端HEAD为`2881fcbda1940f721c1f03e934e8643463ce5bd0`，checkout/merge/push/远端核对exit均0。收尾文档经codex分支非快进合并推送；既有B7c文档修改保留，不纳入本批。详见[OPS_PAGES_SPEC §6.6](OPS_PAGES_SPEC.md#66-b8a-1-用户验收后收尾2026-11-17)；停止，不开始B8a-2。

> B7d 收尾（2026-11-17）：导航与行点击交互修复通过用户验收，565/222/0；内部页面同标签路由、Link原生Ctrl/Cmd新标签、导出_blank、单击即时选中及双击最终选中均通过完整回归，无视觉改版。功能合并推送 `eb44ff2be4287adc1e34a815d1e84fbac7eac2a8`，checkout/merge/push/远端核对exit均0，合并树与已验收分支一致。合并后更新批次与本审计记录；详见[B7D_ACCEPTANCE.md](archive/acceptance/B7D_ACCEPTANCE.md)。既有无关B7c文档修改保留，未纳入本批；完成后停止，不开始B8a。

> B7b 收尾（2026-11-17）：工作台与数据看板全部完成，用户验收基线561/221/0。时效修正后按指定消息 `merge: b7b-2 dashboard` 非快进合并推送，功能合并与当次远端HEAD均为 `19b88faaa2db8e2152f3b8abd51ff2d494114e87`，checkout/merge/push/核对exit均0。合并后完成状态经codex收尾分支非快进合并；只进行本批收尾，不开始B7d。既有无关B7c文档修改保留，未纳入本批。

> AF-041 进展（2026-11-14）：B6e-3 已独立合并 `e6dadbd`；B7a-1 报表共享外壳与 basis 控制已完成，全量 `npm run test` 509/509、`npm run test:e2e` 主 168/168 + 目录 18/18 均通过。首轮报表文案断言已修正并全量复验；拖拽性能断言未失败，门槛未改。AF-041 整体仍为计划内，其他库存、报表和目录缺口继续按各自批次处理。

> AF-041 进展（2026-11-15）：B7a-2 月报/周转/库龄图表与汇总卡已在 `codex/b7a-2-report-charts` 完成本地实现和验证；`npm run test` 515/515，完整 `npm run test:e2e` 主 177/177 + 目录 18/18，`npm run build` exit 0。月报与周转默认日期预设可修改，图表按所选日期范围在同一快照响应中服务端聚合；新增 token 违规 0。B7a-3 交互与表底对账等仍未做，AF-041 整体保持计划内；未合并或推送。

> AF-041 收尾（2026-11-15）：用户已验收 B7a-2，通过后要求的日期更正计数展示（隐藏 UUID）和收发表头短标签已完成，1440/1280 已复核；收尾 test 515/515、build exit 0、token 新增 0。完整 E2E 主套件两次均 180/181，唯一失败为 B6e 盲盘创建页下拉层关闭动画期间切至 1280 的即时宽度断言；独立连续复验 3/3 通过，目录套件独立完整 18/18。报表回归及拖拽性能断言通过，门槛未改。已请求确认仅补该 B6e 用例的关闭等待，当前未改盘点代码或测试、未合并推送。详见 B7A_2_ACCEPTANCE 收尾记录，AF-041 继续保持计划内，B7a-3 未开始。

> AF-041 测试收尾（2026-11-15）：盲盘用例下拉动画竞态，已改为等待隐藏；非产品缺陷。按用户授权仅在该用例选择盲盘后增加下拉层隐藏条件等待，不使用固定延时，不改产品代码、其他测试、共享帮助函数、原流程或断言门槛；完整 `npm run test:e2e` 重跑主 **181/181** + 目录 **18/18**，共 **199/199**、失败 0、exit **0**，盲盘和两项拖拽性能断言均通过。test **515/515**、build exit **0**、token 新增 **0** 沿用同一产品代码验证；合并条件已满足，用户已授权合并推送，B7a-3 未开始。

> AF-041 合并收尾（2026-11-15）：B7a-2 已按用户授权以 `--no-ff` 合并为 **`49b4ab42ad8087bc61ebcbba65268ff30d3e7f94`**，包含报表修复 `a59fb1e` 和单用例等待修正 `506685b`；checkout/merge exit 均 **0**，合并代码树与验收分支一致，最终验证 **515/199/0**。合并后由 `codex/b7a-2-closeout` 提交完成状态，通过非快进合并一并推送 master。报表后续 chips、下钻和表底对账等未实施，AF-041 整体保持计划内，不开始 B7a-3。

> AF-041 进展（2026-11-15）：B7a-3 视觉chips、六条新页下钻、库龄band与今天截止保护、四页表底对账、原快照XLSX与文件名已完成本地实现和验收。规格 `bb4ab96`、交互 `19fe0fd`、对账/导出 `9cadae1`；完整test **519/519**、build exit **0**，完整E2E主 **191/191** + 目录 **18/18** = **209/209**、exit **0**，本轮完整命令一次全绿。token新增0，四页1440/1280已复核。后续入账不改变已查看快照的导出，过期/淘汰返回409指定提示；没有新增迁移/依赖或库存写入。两项拖拽性能断言均未观测超限长任务，未改50ms门槛；AF-056历史问题继续归B6i。四笔提交后停止，未合并/推送，未做实体设备或生产验收；详见B7A_3_ACCEPTANCE，AF-041整体保持计划内。

> AF-041 合并收尾（2026-11-15）：用户验收 B7a-3 通过，功能分支已按指定消息 `merge: b7a-3 report interactions` 非快进合并为 **`c45e681905822c113da3484ab775bc234d055e85`** 并推送 origin/master，checkout/merge/push/远端核对 exit 均 **0**。B7a-1/2/3 三步全部完成，最终 **519/209/0**；本次仅合并和文档收尾，沿用同一产品代码已验收的完整测试。完成状态由 `codex/b7a-3-closeout` 提交后非快进合并推送；AF-041 其余缺口和 AF-056 性能历史记录继续保留，不将它们标为已修。收尾后停止，不开始 B6i。

## 4. 性能债

| ID | 项 | 数值 | 处理 | 状态 |
|---|---|---|---|---|
| AF-024 | 排序结果绘制 p95 | 历史579ms（请求仅10.6ms）保留；用户2026-11-16确认生产排序绘制p95仍为275–310ms，目标150ms未达（本次文档收尾未重测） | B6i-3虚拟滚动评估后放弃：与列宽拖拽预览、排序回顶冲突，官方无现成兼容方案；候选已撤回，原始基线与失败证据见B6I_3_ACCEPTANCE。三笔文档已合并3fb5e8f，收尾eee00c3已推送；B6i-3b记忆化不做，预期收益30–60ms，需改动列布局与选择逻辑，风险大于收益 | 接受排序绘制p95 275–310ms，不再优化；不宣称150ms目标达成；停止，不开始B6i-4 |
| AF-025 | 反查翻页 p95 | 历史850–900ms保留；B6i-2同夹具前后各30次，入/出库724/752→390/397ms | 首查合并COUNT/汇总、现有商品索引驱动、同筛选翻页复用；第5页筛选COUNT=0，全业务hash一致；见B6I_2_ACCEPTANCE | 达500ms目标，已随e815de5合并推送 |
| AF-026 | 10 万行导出 | 历史45.6秒保留；B6i-1统一夹具改前库存108.85s/审计44.07s/入库21.84s/出库22.98s | B6i-1通用导出键集已实现；改后库存10.43–10.84s/审计12.61–12.80s/入库12.92–13.00s/出库15.12–15.17s，SQL等待占比均<50%，100000行逐字段hash与列序一致；见B6I_1_ACCEPTANCE。列表与阈值未改；无新索引/026 | 作为B6i-2分支前置提交随e815de5合并推送；本轮未重测导出 |
| AF-027 | 周转率冷首屏 | B6i-2同夹具前后各30次，冷p95 1523→1184ms，仍未达800ms；热1256→880ms。B6i-2b评估确认冷首屏p95 1184.47ms；代表trace主线程Scripting 660.88/773.37ms（85.45%），SQL await p95 126.04ms | B6i-2将周转SQL从38条减至12条并复用请求内日期计算；B6i-2b评估A/B/C：COUNT合并预估省10–16ms、服务端缓存不能改善冷启动、chunk预加载只对应34ms网络区间和3.16ms主线程解析/编译，均放弃。证据见B6I_2B_ACCEPTANCE及.local/evidence/b6i2b/diagnosis | B6i-2部分完成；B6i-2b评估后放弃；周转纳入B6i-3复测 |
| AF-056 | 出入库列表拖拽偶发长任务 | B6g-1 首轮 59ms、专项 62ms；首组三次为 67ms（失败）/无长任务（通过）/无长任务（通过）；之后正式连续三次无长任务（通过），完整主套件通过且本轮入库观测 2902.3ms；详见 B6G_ACCEPTANCE | B6e-1 完整 E2E 首轮又观测入库 51ms、出库 83ms；两项单独复验 2/2 通过，观察窗口约 2960/2990ms、超限长任务均未观测到。用户验收后收尾完整E2E一次153+18=171/171全绿，入库/出库观察窗口2819.8/2964.4ms、无超限长任务，无需启用例外合并条件。保持 50ms 门槛与原断言，B6i 继续定位与收敛长尾；失败 trace 已独立留存于 .local/evidence/b6e-1-e2e-first-*-resize-trace.zip，收尾日志 .local/evidence/b6e1-closeout/e2e-full.log；PerformanceObserver 的“无”不等于 0ms，本次通过不关闭历史问题。B6e-2完整E2E一次172/172全绿，入库/出库观察窗口约2824.6/2979.0ms，均未观测到超限长任务，50ms门槛与断言未改；日志.local/evidence/b6e-2-e2e-full.log，历史问题继续归B6i；B6e-3完整E2E一次173/173全绿，入/出库观察窗口2929.6/2910.5ms，均未观测超限长任务，门槛与原断言不变；日志.local/evidence/b6e-3/e2e-full.log，历史问题仍保留。B6i-4仅A完成待用户验收：dev完整连续入/出库各10次，松手超50ms=0/10，任务观察窗均0，10次宽度320/220与松手位置一致；继续保留`PerformanceObserver`未观测任务不等于0ms的限制。完整test533/533、build0、E2E195+18全绿；首次E2E发现stock fixed summary表不跟随DOM提交已修并全量重跑。原50ms和拖拽断言未改，未切production环境；详见B6I_4_ACCEPTANCE及`.local/evidence/b6i4/final-e2e.log`。用户已验收，代码合并 `8943ab3`；功能分支推送exit0、远端HEAD核对一致。**已修 B6i-4**（50ms门槛与原拖拽断言保留）；完整本地测试/E2E已通过，尚不代表实体设备或生产验收 | 已修 B6i-4 |

## 5. 上线能力

| ID | 项 | 现状 | 处理 | 状态 |
|---|---|---|---|---|
| AF-028 | 打印真实模板联调 | 未做；`seq` 参数未加 | B9 前完成 | 待办 |
| AF-029 | 切换脚本与演练 | 只有方案 | B10 | 待办 |
| AF-030 | 备份恢复演练 | 未跑真实恢复 | B10 | 待办 |
| AF-042 | 打印模板 JSON 未入库 | 只在本地目录 | 拷入 `docs/references/print-templates/` | 待办 |

## 6. 文档与流程

| ID | 问题 | 处理 | 状态 |
|---|---|---|---|
| AF-021 | `UX_STANDARDS` 的 frozen 映射与代码不一致 | 改“过渡期仍可能出现” | 已修（根本修复看 B4d） |
| AF-022 | README 实现状态表过期 | 补 B4d/B4g | 已修 |
| AF-023 | README 漏登记 `B5C_SPEC`、`OUTBOUND_FACT_SPEC` | 已补 | 已修 |
| AF-033 | 文档从 11 份涨到 44 份，开始重复 | 冻结规则：只增量、不新增大文档 | 已修 |
| AF-035 | 台账“未合并”与仓库状态脱节 | 每次合并后当场改状态 | 已修（流程） |
| AF-036 | 批次编号两套（UI-x / B-x） | 统一以 B-x 为准 | 已修 |
| AF-037 | 扫码“事实”与审计“事件”混用 | 术语表统一：扫码记录 / 操作记录 | 已修 |

## 7. 明确不修（避免重复讨论）

| ID | 项 | 原因 |
|---|---|---|
| AF-043 | 往来对账 | 只做仓储账 |
| AF-044 | 库存预警 | 无场景，字段将删 |
| AF-045 | 车辆合并 | 车牌唯一，不需要 |
| AF-046 | 小程序退货上下文 | 小程序不交易 |
| AF-047 | 历史单据迁移 | 切换只导期初 |
| AF-048 | 前后端权限体系 | 单用户 |

## 8. 使用方式

1. 每次验收先看本表“待修/计划内”，确认没有遗漏；
2. 新发现问题追加，ID 递增，不删旧行；
3. 修复后把状态改为「已修 + 批次/commit」，保留原问题描述；
4. 每批合并后核对一次：本批涉及的 AF 是否都已关闭。

### 8.1 视觉问题判定（截图不足时）

长截图会被缩放，且表格固定列在不同宽度下布局不同，**不能只凭图片下结论**。判定一个视觉问题，至少满足两条：

1. **原生像素裁切**：把问题区域按原始分辨率裁出来看，不缩放整张长图；
2. **代码佐证**：查列宽、`tableLayout`、`scroll.x`、`ellipsis`、`nowrap` 等配置；
3. **两张以上一致截图**：不同状态或不同宽度下都能复现，排除渲染中间态；
4. **数据条件**：确认是否只在长文本、有备注、有合同号等特定数据下出现。

只满足一条时，结论写「疑似」并注明缺哪项证据，不直接要求返工。

**固定列遮挡不算缺陷**：表格有横向滚动、内容切在 `fixed: 'left'` / `fixed: 'right'` 列边缘时，这是正常交互，滚动即可看到全文。

判定顺序：

1. 先看有没有横向滚动条：有 → 固定列遮挡，正常，不报；
2. 没有滚动条但文字溢出且无省略号 → 查该列是否配 `ellipsis`；
3. 有省略号但 tooltip 为空 → 数据问题，报。

**不要只凭截图里“文字被切”就判定列宽不足。**

### P24 多货主条码目录与全页管理（2026-12-19 合并/推送/预览）

- 独立评审 t32 **pass**（F-01…F-11 关闭）；设计审计 t9 **pass**（principle gap 0；P-01/P-02/P-03 关闭）；残余 R-01 low、AD-03/04/05 不阻断。
- L3 R1（`2a34b4f1`）未通过（测试夹具/共享状态）；L3 R2（`695e7a04`）未通过但仅剩 **FL-09 既有 OPEN**（`list-ux-a-resize` inbound longtask 53ms>50ms；隔离 1/4 通过）；完整单测 1204/1204、目录 38/38、主 749/750；无新增 FL。
- 用户 2026-12-19 明确指示合并、推送、重建预览：`--no-ff` 合并 master **`02cf8092`** 并 push；预览重建到 master 当前 HEAD（`maozhi_preview_ee33f6c8441a55c0`，迁移 062 已应用）。**FL-09 保持 OPEN、不关闭、不写全绿、例外仅本批；L3 未判定通过；不合并后续批次。**
- 残余：R-01 low/AD-03/04/05；设备现场未验；PDA 离线选桶页不做；真实样本单位/A 列/136 组对照/目录货主待确认。B9 打印独立任务未纳入 P24。

## R2 全站布局/列表体验/恢复与全站文案（2026-12-22，t28 最终收口；代码候选 `0bcdf8ce`，append-only）

> 本节回写 R2 最终状态；历史发现/旧 accepted deviation 保留，不覆盖 R1 历史。完整 L3 未执行，未 merge/push/预览/迁移/发布；FL-09/FL-20 保持 OPEN。

| Finding/残余 | 严重度/状态 | 结论与证据 |
|---|---|---|
| R2-T8-F01 / G-01（库龄“不可归龄+吨数”截断） | medium/principle gap → **closed** | t29 `601540f7` 源码（库龄列 168px、ellipsis:false、正常换行）；t30 复评 pass；t32 最终 headed 三档 12 状态/截图：7/7 行完整可读；t27 最终复评确认。 |
| R2-T8-F02 / G-02（report/stock 末行裁切、未整行取整） | medium/principle gap → **closed** | t29 contentInset + ceil；t32 三档 stock-query planned=full=7、summary/turnover 9/9/5、aging 7/8/4、partial=false；t30/t27 复核关闭。 |
| R2-T8-F03（1280 默认 1168 拖拽 longtask>50ms；官方门禁显式展开绕过） | medium → **closed（用户方案 A 交互变更）** | 用户 2026-12-22 选择轻量预览（R2-15）；t29 `601540f7` 实现；t29 官方 dev run9 2/2、repeat3 6/6 longTasks=[]；t32 最终 HEAD 官方 `list-ux-a-resize` 2/2 + `b6i4-resize-lifecycle` 2/2（默认 sider64/clientWidth1168、longTasks=[]）；不以显式展开 1024 绕过；FL-09/20 不关闭。 |
| R2-T8-F04（reports-details 满数据截图/长文本/筛选折行独立 headed 证据） | low → **open** | t26/t32 该页仍为加载骨架；未补拍满数据详情；不写满数据 details 视觉通过；交后续补测/F04 保留。 |
| R2-T8-F05（F22 未知结果仅内存 ref、弹窗锁闭） | low → **open** | t29/W3 未改 F22；未知三分/同键同正文保留；刷新/外部导航丢失风险仍在，后续单独立项。 |
| R2-W3-F-W3-01/02（W3 首轮 t26：stock-as-of 6 处、maintenance-restore 2 处旧断言/定位失败） | medium → **closed** | t31 `0bcdf8ce` 仅改两 E2E spec 新文案/定位并保留原语义/强度；t31 自测 31 passed、t32 最终代表组 38/38 pass；t27 复核关闭。 |
| R2-W3-F-W3-03（billing-migration 排除理由不准确） | low → **closed** | t31 不改产品；scan 分 44 OpenAPI+8 纯内部+1 billing-migration 内部迁移回退守卫；HTTP requireBilling 仅委托 contracts `BILLING_TEXT.notMigrated`；防回归单测 23/23；t32/t27 复核通过。 |
| R2-T27-L01（库存库龄报表 empty 提示“也不补 0。；仅…”双标点） | low → **open** | t27 文案审计发现；语义/验收不阻断，留后续文案小修；未声称零瑕疵。 |
| R2-T27-L02（`docs/references/print-templates/` 16 个只读参考 JSON 旧词） | low → **open（O-9 只读边界）** | 独立统计 `快照`24/`数据合同`29（t14 45行含 README/manifest）；非运行时加载；O-9 不改资产/指纹；full 只扫 TS/TSX，不扫 JSON/二进制；未来对外使用需另批 B9 资产更新/重发布，不能称模板 JSON 清零。 |
| R2-T27-L03（台账/文档终态收口） | low → **t28 已回填** | t28 回写 R2_COPY §13/§14、R2_ACCEPTANCE §9/§10 排除口径 44+8+1；review-377 351 行/b9-17 17/new-candidates 28 状态最终回填（历史备份保留）；R2-N-013 处置改写；历史行保留，不写全部 low 关闭。 |
| FL-09 / FL-20（R1 既有性能 flake） | **OPEN（未关闭）** | R2 不继承 R1 例外、不放宽 50ms 阈值、不删断言/不加 retry；F03 方案 A 缓解新默认态性能，但不关闭 R1 FL-09/FL-20；详见 `E2E_FLAKE_LEDGER` R2 段。 |

**其他边界/未实测（不得写通过）**：原生 2560×1440、真实系统 125% 未实测（1920×945/1440×960/1280×800 已实测；2560×1271/1305 仅 headless 参考）；满数据打印/计费、count-variance 满数据、reports-details 满数据截图（F04）、B9-0/U-09/实体套打未验；W3 扫描边界见 R2-T27-L02；完整 L3/merge/push/预览/业务库迁移/发布未执行，完整 L3 需用户另行批准。依据：`r2-final-review.md`、`r2-stage-review-r2.md`、`r2-w3-review.md`、`r2-copy-audit.md`、`r2-w3-reverify.md`、`r2-stage-verify.md`。
## R2 完整 L3 第一次（L3-R1）与测试修复发现回填（2026-12-22，t38；append-only）

> 原始 L3-R1 失败记录不因修复改记通过；第二次完整 L3 未执行/未通过。FL-09/FL-20 保持 OPEN；E-T41-01 为环境观察项，不关闭 FL、不写产品已修。

| Finding/观察 | 严重度/状态 | 结论与证据 |
|---|---|---|
| L3-R1-01（main E2E 加载 SyntaxError） | blocker/测试代码 → **closed** | `tests/e2e/stock-three-pages.spec.ts:1985` 非法正则缺 `/`（t15 引入）使 main 0 tests；t35 `28ac24b5` 修为合法正则并保留件数/scope chip 断言；t41 独立 `--list` 783 tests/165 files exit0，stock-three-pages 实际 36/36 pass；t37 复核关闭。 |
| L3-R1-02（27 条 API 旧断言） | high/测试 → **closed** | t34 `d49b5081` 更新 20 个 `apps/api/tests` 文件（实际 20 文件；约 28 处替换覆盖 27 fail），保留 code/status/data/outcome/数字/合计/行列/权限/幂等/零写入/强度；t36 独立定向 95/95 pass exit0（585.6s），t37 复核关闭；无产品改动。 |
| L3-R1-03（catalog 4 specs 7 旧断言） | medium/测试 → **closed** | t35 `28ac24b5` 更新 5 E2E 文件（含 stock-three-pages L3-R1-01 与 catalog 7 处）；t36 独立 catalog 4 specs 26/26 pass exit0（10.0m，无 skip/flaky），t37 复核关闭；导出数据/行数/列/权限/错误/定位保留。 |
| F-L3R1-04（shipment-ui 旧出库状态标签） | high/测试 → **closed** | t36 第一轮复验 FAIL（历史保留）：`shipment-ui.spec.ts:61` 旧 `出库状态：已终结`，实际 `已短关`；t40 `d4c90c30` 改为 `出库状态：已短关`（保留短关记录/未发证据/无开始发货按钮）；t41 独立 shipment-ui 6/6 pass、静态旧标签 0 命中，t37 复核关闭；产品未改。 |
| E-T41-01（bucket-switch 首跑冷启动 dev 代理未就绪） | **环境观察（OPEN/保留，不分配 FL 编号、不关闭 FL）** | t41 @`d4c90c30` 7 specs 首跑 60 passed/4 failed（8.1m，64 tests）：4 fail 全为 bucket-switch 最早已执行 seedCell POST `/api/v1/master/products` 收到 Umi dev HTML `<!DOCTYPE`（页面/断言前，`Unexpected token '<'`）；同 SHA 无代码/测试修改，暖机探针返回 JSON 422 后定向复跑 bucket-switch **4/4 pass exit0（48.4s，非 Playwright retry）**；其余 6 spec 首跑全过。7 specs 64 唯一 tests 均有 d4 通过记录，但**不是单次 64/64 全绿**；下次完整 L3 前需确保 dev 代理就绪/预热；不写成产品已修/FL 关闭。 |
| 其余未关闭 low/边界（延续 t27/t28，不因测试修复变化） | 保持 OPEN/边界 | R2-T27-L01 库龄报表双标点；R2-T27-L02 只读模板 JSON 旧词（O-9，full 只扫 TS/TSX，非运行时）；F04 reports-details 满数据截图/长文本/筛选折行证据缺口；F05 F22 未知结果 ref 仅内存/弹窗锁闭；L03 台账已由 t28 回填；2560×1440 原生/真实125%、满数据打印/计费、count-variance 满数据、B9-0/U-09/实体套打未实测；FL-09/FL-20 OPEN；完整 L3 第二次未执行/未通过；未 merge/push/预览/迁移。 |

- 测试修复范围/强度：`4c23599f..d4c90c30` 56 files 全 `tests/`（20 API +36 E2E，+186/−153）；相对已审 W3 代码候选 `0bcdf8ce` 非测试/docs 改动 0；无删测试/无放宽/无 retry/sleep/fixme；t37 校验断言 added=removed=76。新代码候选 `d4c90c30d0971e8c854f73eb45434de10291cf31`；t38 docs-only commit 基于该 HEAD，最终含 docs HEAD 由回传/台账登记。证据 `.local/review-rectification/{r2-l3-r1-report.md,r2-l3-r1-fix-verify.md,r2-l3-r1-fix-verify-r2.md,r2-l3-r1-fix-review.md,r2-l3-r1-ledger.md}`。
## R2 完整 L3 第二次（L3-R2）与修复发现回填（2026-12-23，t48；append-only）

> 原始 L3-R2 失败记录不因后续修复改记通过；第三次完整 L3 未执行/未通过。FL-09/FL-20 保持 OPEN；E-T41-01/E-T46-01 为环境观察，不关闭 FL、不写产品已修。

| Finding/观察 | 严重度/状态 | 结论与证据 |
|---|---|---|
| P01（t42 `b6b-resizable-columns.spec.ts:21` inbound1280 勾选表体 y392→407 +15px） | 初始按产品，t43 重分类为**测试时序** → **closed（不写产品已修）** | t42 L3-R2 记录后 t43 `5c2d40c5` 仅 b6b spec +61/−3；诊断：列设置 Popover/Tooltip 退场未完成，unselected scrollY23/docHeight983/overlay可见，selected scrollY4/docHeight968/overlay0；toolbar/container/body 文档坐标 top=415/462 前后一致、x/w/h 不变；built-dist 探针无位移/无折行。修复仅 b6b 增加 `waitForColumnChromeSettled`（overlay隐藏+scrollY0+两帧 rAF稳定）和 scrollY/文档坐标/overlay 防御断言，保留 selected.rect==unselected.rect 及全部列宽/对齐/50行/保存/导出/批量断言，displacementPx 改实测。t46 b6b 4/4 pass（1.9m，四例 displacementPx=0、rect/scrollY同、15列宽一致）；F19 list-ux-a-selection 4/4 + list-status-layout 4/4、F02 r2-t29-table-height 5/5；t47 复核 PASS 关闭。 |
| P02（t42 `owner-filter.spec.ts:288` dashboard1280 `scrollWidth-innerWidth=8px`，右侧统计按钮被裁） | **产品布局 → closed（已修复）** | t44 `314823cd` 仅 `apps/web/src/features/analysis/dashboard.css` +7：`@media (max-width:1366px) .an-filters { grid-template-columns: repeat(2,minmax(0,1fr)); }`；根因固定四列在1280第四列约220px容不下W3较长统计方式Segmented（固有宽约250px），控件溢出约28px至约1288，页面溢出8px。修复不缩字号/不隐藏/不改查询权限路由文案/token；1440保持四列。t44 owner-filter 11/11 pass（1.8m，五路径×1440/1280共10组 overflow≤1；1280 2×2四筛选/统计按钮完整单行/无裁切；页面高1112→1176仅多一行），preflight/build exit0；t46 11/11、t47 目视与代码复核 PASS 关闭。 |
| 12 条 main 测试失败 | 测试旧文案/选择器/t6 → **closed** | t42 main 14 fail 中除 P01/P02 外 12 条：accounts:102、master-p11:271、outbound-bucket-ui:661/775、outbound-manual:10、p5-2-owner-statements:626、reports-basis:143、reports-charts:17×2、shipment-layout:6、stock-pending:36、workbench-kpi-layout:39。t45 `638159e1` 仅 10 个 tests/e2e +32/−15 修复（旧058→当前业务升级句；两处条件重库存明细/条件重明细；按钮带入本趟扫码记录；当前多趟说明；N-004去掉数值水位否定断言；tooltip exact 目标；accounts 1440视口恢复；workbench t6 1280默认64→显式208后原布局断言），保留数据/数值/权限/隐藏/预填/实发/确认/导出/布局强度；t46 10 specs 55/55 pass exit0 6.2m、main --list 783/165 exit0；t47 复核全部关闭。 |
| E-T41-01（bucket-switch 冷启动 dev 代理未就绪） | 环境观察（历史保留，OPEN/不分配 FL、不关 FL） | t41 首跑4 fail→同 SHA 暖机后4/4 pass 历史记录保留；**t42 完整 L3 已预热 Umi dev/API 后 bucket-switch 全部通过、本次未复现**；仍保留环境观察，不写成产品已修/FL 关闭；下次完整 L3 前继续确保代理就绪/预热。 |
| E-T46-01（产品/F19 四 spec 组合首跑 b6b 列表夹具数据未就绪） | **环境观察（OPEN/保留，不分配 FL 编号、不关 FL）** | t46 在 HEAD `638159e1` 产品/F19 四 spec 组合首跑 **20 passed/3 failed（23 tests，3.3m，exit1）**：3 fail 全为 b6b 前三条 `toHaveCount(50)` 读到0行（beforeAll `seedListEvidence` 240行夹具冷启动数据就绪时序，位于 t43 helper 之前第63行）；第4条 b6b 与 owner-filter11、list-status4、list-ux4 全过；原失败截图/trace/error-context 冻结 `l3-r2-fix-verify/e2e-fail-artifacts-product-f19/`。同 SHA 同测试无改动，b6b 单独隔离复跑 **4/4 pass exit0，1.9m（非 Playwright retry）**；不是 t43 断言/F19/F02产品失败；不关 FL、不写单次全绿/不继承例外；第三次 L3 前建议预热列表夹具/代理。 |
| low R2-T47-O1（overlay 退场等待仅局域 b6b） | low/边界 → **OPEN 观察** | t43 仅改 b6b spec，`column-helpers.ts` 未改；其他复用同 helper/同类列设置退出的 spec 在第三次完整 L3 仍可能遇到同类时序；保留低风险观察项，不阻断本次修复复验/评审，不视为已修。 |
| 其余残余/边界（延续 t27/t28/t38/t41） | 保持 OPEN/边界 | F04 reports-details 满数据截图/长文本/筛选折行证据缺口；F05 F22 未知结果 ref 仅内存/弹窗锁闭；R2-T27-L01 库龄报表双标点；R2-T27-L02 只读 print-templates 16 JSON 旧词（O-9；full仅扫TS/TSX，不称模板JSON清零）；L03 已由 t28 回填；2560×1440原生/真实125%、满数据打印/计费/count-variance满数据、B9-0/U-09/实体套打未实测；t39 26 main specs未全量动态重跑；FL-09/FL-20 OPEN；第三次完整 L3未执行/未通过；未 merge/push/预览/迁移/发布。 |

- 范围/强度：`544363a0..638159e1` 共 **12 files +100/−18**（t43 1 test + t44 1 CSS + t45 10 tests），无 API/contracts/迁移/scripts/docs/package/权限/路由/写链/新库；无删 test/无 retry/sleep/fixme/force/放宽阈值；t47 核验通过。新代码候选 `638159e145e55513bc10062870bf6b6265cd0a6e`；t48 docs-only commit 基于该 HEAD，最终含 docs HEAD 由回传/台账登记。证据 `.local/review-rectification/{r2-l3-r2-report.md,r2-l3-r2-ledger.md,r2-l3-r2-fix-verify.md,r2-l3-r2-fix-review.md}`。
## R2 完整 L3 第三次（L3-R3）与 P14 测试修复发现回填（2026-12-23，t53；append-only）

> L3-R3 原始 FAIL 记录不因后续修复改记通过；第四次完整 L3 未执行/未通过。FL-09/FL-20 保持 OPEN；E-T41-01/E-T46-01 为环境观察（本次预热未复现，历史保留，不关 FL）。

| Finding/观察 | 严重度/状态 | 结论与证据 |
|---|---|---|
| F-L3R3-01（t49 `analysis-dashboard.spec.ts:215` P14 1280 `.an-field` top distinct 期望1实得2） | medium/**测试** → **closed（测试侧）** | 根因：t44/P02 已按批准在 ≤1366 将 dashboard `.an-filters` 改为 2×2，旧 P14 仍要求 1280 四字段一行，未同步；P02 本身 t46 owner-filter 11/11 已验证，无新产品/环境回归。t50 `f1ad144e`（父 `1a831b06`；仅 `tests/e2e/analysis-dashboard.spec.ts` +15/−2）P14 标题更新；保留 `.an-field` toHaveCount(4)，新增 `expect.poll` rounded top 分组断言 `.toEqual(width === 1440 ? [4] : [2, 2])`（1440 四字段一行；1280 两行每行2/2×2）；原 `.an-kpi`4/`.an-top-col`3/`.an-row-2-1 .an-section`2 top distinct=1 及无横溢/1440页高/图表ready/卡片高度108圆角8字号28/URL请求/390移动/双宽及390截图/metrics 全保留；无删/放宽/retry/sleep/force/改阈值/改产品。t50 preflight exit0、定向16/16 pass 1.5m、--list 783/165；t51 独立复验 **PASS**（16/16 pass exit0 96.0s/1.6m，P14 3.9s，隔离快照沿用预热，无E-T41/E-T46复现）；t52 独立评审 **PASS**（无未关闭 blocker/high/medium、无 needs_revision；范围/强度真实，dashboard.css 1366 2×2 规则仍在最终 HEAD、与批准 P02/t46 一致，不写产品已修）。t49 unit 1344/1344 + catalog 39/39 + main 782 passed/1 failed 历史保留并适用。 |
| R2 完整 L3 第三次总体（t49 @`1a831b06`/代码 `638159e1`） | **FAIL**（unit/catalog 绿，main 782/783/1 fail）→ 唯一失败已关闭，**不写 L3 通过** | 完整单测 1344/1344 pass exit0（≈87m37s）；catalog 39/39 pass exit0（13.3m）；main 783 tests/782 pass/1 fail/0 skipped/0 flaky/exit1（93.6m）；wrapper exit1/约1h46m54s。unit/catalog 全绿不抵销 main 1 failed；未重试/未改阈值/未删放宽/未享例外；第三次为用户 2026-12-23 明确批准的预算例外（`R2-L3-R3-AUTHORIZATION-2026-12-23.md`），不自动第四次；未 merge/push/预览/迁移/发布。 |
| E-T41-01（bucket-switch 冷启动 dev 代理未就绪）/E-T46-01（b6b 列表夹具冷启动） | 环境观察（历史保留，OPEN/不分配 FL、不关 FL） | t49 开工先清缓存/临时库并预热 Umi dev/API（4313/5176、4312/5175）与列表夹具；正式 main `bucket-switch`/b6b 全过，**两项本次均未复现**；t41/t46 历史失败证据保留，不写产品已修/FL 关闭/单次全绿；t51 隔离快照沿用 t49 预热，无复现；第四次前继续确保代理与夹具预热。 |
| low R2-T47-O1（overlay 退场等待仅局域 b6b） | low/边界 → **OPEN 观察** | `column-helpers.ts` 未改；其他复用同 helper/同类列设置退场的 spec 仍可能有时序风险；第三次 L3（t49）全量 main 除 P14 外未出现，但该项不视为已修，第四次继续观察。 |
| 残余/边界（延续 t27/t28/t38/t41/t48） | 保持 OPEN/边界 | F04 reports-details 满数据截图/长文本/筛选折行证据缺口；F05 F22 未知结果 ref 仅内存/弹窗锁闭；R2-T27-L01 双标点；R2-T27-L02 只读 print-templates 16 JSON 旧词（O-9；full仅扫TS/TSX，不称模板JSON清零）；L03 已由 t28 回填；2560×1440原生/真实125%、满数据打印/计费/count-variance满数据、B9-0/U-09/实体套打未实测；t39 26 main specs未全量动态重跑；**FL-09/FL-20 OPEN**；**第四次完整 L3 未执行/未通过**，本批已用3次（t33/t42/t49），第四次须用户另行明确批准并登记预算原因；不自动执行/不授权 merge/push/预览/迁移/发布。 |

- 范围/强度：`1a831b06..f1ad144e` 仅 **1 file +15/−2**（`tests/e2e/analysis-dashboard.spec.ts`）；无产品/CSS/API/contracts/迁移/scripts/docs/其他测试/字体；无删 test/无 retry/sleep/fixme/force/放宽阈值；t51/t52 复核通过。新代码候选 `f1ad144ed5fd10cedd9269fbffb21565ddb5bc48`；t53 docs-only commit 基于该 HEAD，最终含 docs HEAD 由回传/台账登记。证据 `.local/review-rectification/{r2-l3-r3-report.md,r2-l3-r3-ledger.md,r2-l3-r3-fix-verify.md,r2-l3-r3-fix-review.md,R2-L3-R3-AUTHORIZATION-2026-12-23.md}`、`.local/evidence/review-rectification/r2/{l3-r3,l3-r3-fix-dashboard,l3-r3-fix-verify}/`。
## P25 库存查询页优化合并后记录（2026-12-27）

- P25 已实现/独立验证/评审（principle gap 0），R-01…R-07、V-01…V-05 及 FL-28 已按证据关闭；最终用户仅对 R3 唯一失败既有 **FL-20**（`b6i4-resize-performance.spec.ts:27` outbound 104ms>50ms）批准一次性例外验收。**FL-20 保持 OPEN**，FL-09 OPEN；R2 原 11 条非 P25 时序/共享状态观察未关闭（仅复核，无新 FL 登记）；不把 R3 写成通过/全绿。
- 残余：FL-20/FL-09 OPEN；1280 页脚下方约 67px PageShell 留白；真实长货主/仓库显示名换行或多/长 chips 折行可能增高的后续边界；AD-10（覆盖移入 Tooltip）、AD-11（footer 紧凑）；L-02 low。
- 2026-12-27 用户批准合并并推送：最终验收基线 `4f99656a` 以 `--no-ff` 合入 master（**e984e5d5**，parents f1a275c8+4f99656a），`git push origin master` exit0，`git ls-remote origin refs/heads/master` 核对一致；合并后仅 docs 收尾，不改产品/测试，未重建常驻预览。详见 `P25_ACCEPTANCE` §6、`DECISION_LOG` P25-19…P25-23。

## P13-WX 最终整合合并后记录（2026-12-28）

- 用户回复“按推荐走”仅批准合并到 master（不 push/不重建预览/不同步验收副本/不发布）。执行前 master=`origin/master`=`4afe9987`、tracked clean、原 3 untracked 保留；`git merge --no-ff 425f0a05` exit0，merge commit **`3202639d722e8a5b091b10a0609f95e9acc527d0`**（parents `4afe9987` + `425f0a05`），树 `e263d936…a5543` 与 `425f0a05^{tree}` 相同；未 push。
- 合入内容为最终整合线（master `4afe9987` + P13-WX 候选/验收修复等；t4 审计 PASS）。L3 仍只绑定 `e97f7f5f` 代码/测试字节：unit 1992/1992；E2E main 842/842 + catalog 39/39 = 881/881；exit0、0 failed/skipped/flaky、全 retry0、无短路；证据 90 文件/SHA256SUMS 89/89。`425f0a05` 仅 docs-only 收口。
- 本次合并后未发现新的审计 finding；FL 状态不因合并改变：FL-31 OPEN（已修复验证通过，暂留待用户决定）、FL-32 OPEN（A 仅等待；未改产品/未降 a11y）、FL-04/23/26/29/30/09/20 OPEN；FL-27 与 P25 FL-28 已关闭；无新 FL。**L3 通过 ≠ FL 关闭 ≠ 已发布/已采用。** 未重建预览（4311/5174 PID 29840；4336 PID 28184 未动）；验收副本未动；D6 真机/微信平台/隐私合规仍未完成。
- 合并后仅 docs 收尾（本记录及 `DECISION_LOG` P13WX-75、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`P13_WX_ACCEPTANCE` 补记），不改产品/测试、不重跑 L3；后续改产品/测试须新 SHA 重做完整 L3。

- 2026-12-28 用户“按推荐做”后执行 push + 预览重建：`git push origin master` exit0（`4afe9987..65ef00ec`），远端 master=`65ef00ec`；`npm run build` exit0；本地预览 DB `maozhi_preview_ee33f6c8441a55c0` 通过本地 admin 应用唯一待应用迁移 `065_outbound_line_grade_only`（68/68，无数据改写；pview 用户无 CREATE 权限的尝试未生效）；旧预览 PID 29840 正常关闭，新 launcher 11300 / server 3292，health 200 且 X-Preview-Head=`65ef00ec`/branch=master/dirty=false，Web 5174/stock/query 200；4336/验收副本未动。无新增 finding；L3 仅绑定 `e97f7f5f`；FL 状态不变。