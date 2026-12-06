# 审计 F08/F09 修复与 F14/F17 收口验收记录

本批起点 `master@2736b32`，分支 `codex/fix-stocktake-notify`（规格/决策 `ea2e8b5`、实现 `4ffede6`、测试 `d7a8993`），以 `--no-ff` 合入并推送 `master`。只处理审计 F08、F09，并完成 F14 核验与 F17 关闭；不包含 F10–F12/F16 量测、打印（B9）与切换（B10）。无新迁移（最高仍 `031_inbound_line_evidence`，下一号 032 未使用），不改接口契约、库存写链、鉴权语义与 UI 文案；设计 Token 新增 0。所有浏览器证据来自本机 Playwright 一次性测试库，不是实体设备或生产验收；日志在 `.local/evidence/f08-f09/`，不进 Git。

## F08 盘点合计吨数边界

**修前复现：** 新增 `apps/api/tests/stocktake-aggregate.test.ts` 后先跑原代码：两个商品各 `50000000.0000` 吨（单格合法上限内），建单回读在 `read-model.ts:40` 经 `decimalToGrams` 抛「数据库重量必须为四位小数的字符串」。合计 `100000000.0000` 吨超出单格 8 位整数吨限制。日志：`f08-red.log`（1 失败，exit 1）。

**修后验证：** `db/weight.ts` 新增合计专用 `decimalSumToGrams`：BigInt 精确换算、允许合计超过单格上限、结果必须是安全整数克（含负差异），超范围明确报错；`stocktake/read-model.ts` 的快照/实盘/差异三个合计字段改用它。单格 `decimalToGrams`、`DECIMAL(12,4)`、四位小数与 100 克精度一律未改，发现行仍按整数克相加。

- `stocktake-aggregate` 2/2：建单、列表、明细与差异读数均得到 `100000000000000` 克（安全整数，契约 `.int().safe()` 通过）；纯函数边界证明单格 9 位仍拒绝、合计 `1e14` 克通过、超过 `Number.MAX_SAFE_INTEGER` 拒绝。
- 盘点读模型专项（aggregate、capture、window、integrity、integrity-versions、positive、discovery-http）23/23。
- 正常量级数据行为不变：既有盘点用例全部通过，未改断言。

## F09 通知定时触发到角标端到端

**修前复现：** 新 E2E 先跑原代码，测试控制口 `127.0.0.1:4314` 直接 `ECONNREFUSED`；代码核对确认 `scripts/e2e-api.ts` 未注入扫描回调，且 E2E 下 `scheduleEnabled(NODE_ENV=test)` 默认关闭调度。日志：`f09-red.log`（1 失败，exit 1）。

**修后验证：**

- `scripts/e2e-api.ts` 按 `server.ts` 的方式注入 `(now) => scanMessages(db, now)`；`MaintenanceScheduler` 增加仅通知的 `startNotifications(intervalMs)` / `stopNotifications()`，默认间隔仍是 `MAINTENANCE.schedulerIntervalMs`（60 秒），生产 `start()`、备份调度与失败重试语义未改，`server.ts` 未改。
- 启动器新增仅监听 `127.0.0.1:4314` 的测试控制口（`POST /notifications/start?intervalMs=`、`POST /notifications/stop`），只存在于 `scripts/`，未注册进 `createApp`。
- 新 E2E（`messages.spec.ts` 第 5 例）按顺序证明：浏览器时钟安装后先由调度时钟跑一轮结算既有提醒（记录基线）→ 夹具只直插一条 2 小时前待确认入库、**不直接调用扫描** → 短间隔调度轮生成该提醒 → API 未读数 +1 → 推进浏览器 60 秒轮询 → 侧栏角标由基线变为 `未读 N+1 条`；同时断言 `notification_scan_state.last_status='succeeded'`，`finally` 停止定时器。
- 失败路径保留中文提示：`侧栏轮询，点击先跳转，异步标读失败在目标页提示` 1/1 通过（读取失败显示「消息读取失败，请重试」、标读失败在目标页中文提示），本批未改产品错误路径。
- 消息相关 E2E：`messages.spec` 5/5 + `messages-layout.spec` 2/2 = 7/7。

## F14 文档核验

核对 `AGENTS.md:71` 与 `README.md:121`：两处都已写明 E2E 使用独立临时 MySQL 库、不复用预览服务/样本库/登录态，缺的是「建库并播种」和「正常结束删除」。各补同一句：AGENTS 为「启动会新建并播种独立临时库，正常结束删除该库（异常终止可能残留 `maozhi_test_*`）」，README 为「启动会建库并播种测试数据，正常结束删除临时库」。据此把 F14 标为已修，隔离保护不变。

## F17 关闭

`docs/OPS_PAGES_SPEC.md` §9.3 与 `docs/DECISION_LOG.md` 的 Layout D 条已裁决：普通点击先跳转、再异步标读，写入失败在目标页提示；修饰键点击保留浏览器原生动作并异步标读。`apps/web/src/features/messages/use-message-page.ts:16-24` 与该决定一致，`messages-layout` 2/2 与 `messages` 5/5 覆盖了普通点击、Ctrl 打开新标签、失败提示与轮询。本项不是代码缺陷，本批不改代码，标「已决/关闭」；修饰键标记失败时提示仍留在原页面，不新增交互。

## 完整回归（本机实测）

| 验证 | 结果 | 日志 |
| --- | --- | --- |
| `npm run test` | 691/691 通过，失败/取消/跳过/待办均 0，退出码 0（约 18.9 分钟） | `test-full.log` |
| `npm run build` | 严格类型检查与 Web 生产构建通过，退出码 0 | `build.log` |
| 盘点读模型专项（7 个文件） | 23/23 | `stocktake-read-model.log` |
| 消息相关 E2E（`messages.spec` + `messages-layout.spec`） | 7/7 | `messages-e2e.log` |
| 新增 F08 单测 | 2/2 | `f08-green.log` |
| 新增 F09 调度单测 | 2/2（含原有阻塞用例） | `f09-scheduler-unit.log` |
| `npm run check:design-tokens` | 现有 10、新增 0、待清理 0 | `design-tokens.log` |

## 未覆盖环境与边界

- 未重跑约 47 分钟的全量主套件与目录套件；本批只跑消息相关 E2E 与盘点读模型专项，结论不外推为全量 E2E 全绿。
- 未做实体 PDA、微信真机、生产或切换验收；控制口与短间隔只用于自动测试，不代表生产调度行为改变。
- 本批未连接或写入开发样本库；E2E 使用一次性 `maozhi_test_*` 库，正常结束删除，异常终止可能残留。
- F10–F12、F16 仍按原审计状态保留，未量测、未关闭。
