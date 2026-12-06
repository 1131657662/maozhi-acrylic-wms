# F11 粘贴清点批量候选校验验收记录

本批起点 `master@262b4de`，分支 `codex/f11-paste-batch`，**已以 `--no-ff` 合并推送 `master`**（merge `0bb4ebf`），合并状态「已合并推送」。只做 F11 一项：把 Web 粘贴清点的候选校验从「每候选 1 次 `GET /outbound/:id/scan-candidates`」改为批量端点，每批 ≤100 条，逐条失败原因保留。不做 F12、F16、打印（B9）与切换（B10）；无新迁移（最高仍 `031_inbound_line_evidence`，下一号 032 未使用）；不改库存写链、鉴权语义、PDA 与小程序。全部测试与量测只用一次性 `maozhi_test_*` 库，未写 `maozhi_dev_sample`、未连接生产；量测驱动在 `.local/f11-measure.ts`，证据在 `.local/evidence/f11/`，均不进 Git。

## 分支提交

| 提交 | 内容 |
| --- | --- |
| `6a2e917` | 前置规则：常驻队长 + 一批一队（`AGENTS.md`、`DECISION_LOG`，非 F11 实现） |
| `5b6ff9d` | F11 规格与决策（`OUTBOUND_FACT_SPEC` §5.1、`DECISION_LOG`） |
| `16491f1` | 契约：批量校验请求/响应、5 个原因码与中文文案、条码规则常量 |
| `894b2aa` | API：只读 `POST /outbound/:id/scan-candidates/check` + API 测试 |
| `3c58979` | Web：paste-check 按批 ≤100、失败只重试该批；Web 单测；E2E 适配 |
| `5bf88dd` | 用户要求的 UI 组件/外部库引入规则登记，**不属 F11 实现范围**，合并说明需单列 |
| `c8a2f61` → `99541b2` | 生成契约文档先因越界回退（c8a2f61），复核后按授权重新生成并消除条码长度双份来源（99541b2；`docs/api` +218 行） |
| `0bb4ebf` | `--no-ff` 合并提交到 `master` 并推送（`merge: f11 batched scan candidate check`）；合并后状态文档在 `codex/f11-merged-docs` 单独提交后再合并推送 |

## 规格与实现要点

- 端点 `POST /outbound/:id/scan-candidates/check`：`outboundId` 走路径，体 `{ productCode, barcodes }`，`barcodes` 1–100（复用 `SCAN_PASTE_SUBMIT_LIMIT`）；Web 每次最多 200 条即两批。超 100/空数组 422 `VALIDATION_ERROR`，单据不存在 404，`productCode` 非本单 422 `PRODUCT_MISMATCH`。
- 响应 `{ items: [{ barcode, acceptable, reasonCode, reason }] }`，与请求等长同序、不合并不丢弃；只读、无写入、无幂等键。原因码全集 `available` / `already_recorded` / `duplicate_in_request` / `not_in_order` / `bad_format`，中文原因集中在 `scanCheckReasonText`，判定顺序「请求内重复 → 格式 → 目录/本单商品 → 本单已录 → 可计入」。
- 服务端每批一次只读快照：整单读取一次 + 目录 `IN` 一次 + 本单已录 `IN` 一次，不在批内逐条回表；走默认 10 KiB 全局 JSON 限额，**不加入** 256 KiB 白名单（100×64 字符合法正文实测 6,738 B）。F04 的每批 100 条、`inbound` 与 `scan-records/batch` 256 KiB 不变。
- Web 侧：本地保留「待录清单/本次输入内重复」与格式预检；其余按 ≤100 顺序发送，失败批及其后未发送条码由 `PasteCheckError.pending` 带回，重试只发该批，已返回批次不重发，结果按原粘贴顺序回填；`pending` 期间锁定输入框与「计入」按钮。
- 旧逐条 `GET /outbound/:id/scan-candidates` 保留，不废弃、不改语义（片段搜索 ≥4 字与翻页继续使用）。

## 修前修后（1/50/200 条，本机回环、一次性库）

修前数字来自 [审计量测报告 §3](../design/../design/MEASUREMENT_F10_F12.md)（每候选 1 次请求，每档 3 轮）；修后为 `.local/f11-measure.ts` 真实 HTTP 复测（服务端 request 计数、预热 1 次不计、每档 3 轮）。

| 候选数 | 修前请求数 | 修前耗时 ms | 修后请求数 | 修后耗时 ms（3 轮） | 中位 | 目标 | 判定 |
| ---: | ---: | --- | ---: | --- | ---: | --- | --- |
| 1 | 1 | 11.7 / 8.3 / 7.9 | 1 | 7.03 / 7.00 / 7.16 | 7.03 | 参考 | — |
| 50 | 50 | 286.5 / 236.9 / 220.3 | 1 | 6.41 / 7.36 / 7.79 | 7.36 | ≤1 请求、≤150 ms | 达标 |
| 200 | 200 | 850.0 / 867.7 / 799.5（0.80–0.87 s） | 2 | 12.99 / 13.08 / 14.47 | 13.08 | ≤2 请求、≤300 ms | 达标 |

复审（t8）在新 HEAD 独立复测同口径：50 条 1 请求中位 7.44 ms、200 条 2 请求 15.58/14.62/14.33 ms（中位 14.62）、1 条 7.90 ms，结论一致。200 条请求数由 200 降为 2（−99%），耗时由约 0.8 s 降到约 13 ms，阈值未放宽。

## 逐条等价证据

- API 用例（`apps/api/tests/scan-candidates-check.test.ts`）：10 行混合输入（可计入、本单已录、已撤销、他商品、目录缺失、无映射、短码精确命中、非法格式、请求内重复）逐条与旧 `GET` 精确命中比较，`acceptable`、`reasonCode` 与中文原因全部一致；`items` 与请求等长同序，不合并、不丢失。
- 真实 HTTP 抽样（同一量测脚本）：`recorded/revoked/available/missing` 四类 `F11_EQUIVALENCE reasons=already_recorded/already_recorded/available/not_in_order`，与逐条 GET 的 status 映射一致。
- 复审独立复测：逐条等价 11/11（对照 master 旧客户端）与 7/7（旧 GET status 映射）；校验前后 7 张表摘要相同，未写 `scan_facts`、`operation_log`、`stock`。
- 错误与鉴权：仅登录 Web 渠道，读接口不要求同源写校验（与逐条 GET 一致）；401/403/404/413/422 与 `PRODUCT_MISMATCH`、`SCAN_QUERY_SHORT` 语义未变。

## 测试与构建（本机实测）

| 验证 | 结果 |
| --- | --- |
| `npm run test` | **706 pass / 0 fail**，exit 0（含新增 API 2 条与 Web 6 条） |
| `npm run build` | 严格类型检查 + Web 生产构建通过，exit 0 |
| 受影响 E2E（仓库现有启动器，临时库 + API 4313 / Web 5176） | `scan-paste-retry` 1 passed（首次校验 2 请求、第二批 413 后只重试该批，校验共 3 次且第 3 次正文=第 2 次；计入 100+100 复用原键）；`scan-workbench` 1 passed |
| 生成契约 | `npm run openapi` 重跑无 diff，`docs/api/ENDPOINTS.md` +1 行、`docs/api/openapi.json` +217 行 |
| 迁移与写链 | `apps/api/migrations` 相对 master 0 改动、无 032；`record.ts`/`confirm.ts`/`shipments`/`stock`/`fact`/`freeze` 等写链 diff 0 |

## 未覆盖与边界

- 未重跑全量主套件（111）与目录套件（9），只跑受影响 2 个 spec；未做实体设备、真机与生产验收。
- 量测为单机回环、一次性库、每档 3 轮样本，不含真实网络 RTT 与并发业务负载；绝对数值不外推为生产结论。
- 本批无版式/颜色/布局改动（仅行为与文案状态「检查中…」），按验证规则未截图。
- 分支上的 `5bf88dd`（UI 组件规则）与本批无关；`c8a2f61` 是生成物回退的中间态，最终由 `99541b2` 补齐，合并说明与批次表需分别列出。

## 结论

F11 代码完成、契约与生成文档一致、单测/构建通过，本机回环 1/50/200 三档请求数与耗时均达标，逐条失败原因保留且与旧逐条接口等价。**已按用户授权以 `--no-ff` 合并推送 `master`（merge `0bb4ebf`），状态「已修」**；本记录仍只是本地测试与本机量测证据，不等于实体设备或生产验收。
