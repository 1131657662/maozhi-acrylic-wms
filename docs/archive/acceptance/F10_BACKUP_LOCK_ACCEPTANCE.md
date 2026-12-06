# F10 备份基线指纹键集分页验收记录

本批起点 `master@ae4731c`，分支 `codex/fix-backup-lock`，四笔提交（规格/决策 `2b0f021`、测试 `5af138e`、实现 `06d54d1`、验收），以 `--no-ff` 合入并推送 `master`。单批只做 F10（量测后续）：把备份逐表基线指纹从 `LIMIT 500 OFFSET n` 改为主键键集分页。不做 F11、F12、F16、打印（B9）与切换（B10）；无新迁移（最高仍 `031_inbound_line_evidence`，下一号 032 未使用），不改 `LOCK TABLES ... READ` 语义与顺序、dump 命令、恢复核验、接口契约、库存写链、鉴权与 UI；设计 Token 新增 0。全部测试与量测只使用一次性 `maozhi_test_*` 库，未写 `maozhi_dev_sample`、未连接生产；驱动与原始日志在 `.local/evidence/f10-keyset/`，不进 Git。

## 修前复现（先红）

新增对照用例 `apps/api/tests/maintenance-baseline-paging.test.ts` 后先跑原实现：7 项中 6 项哈希对照与视图兜底通过，唯一失败为「主键表不再使用 OFFSET」。日志 `test-red.log`：`pass 6 / fail 1`、exit 1，失败信息列出 3 条 `SELECT * FROM \`f10_multi\` ORDER BY \`id\` LIMIT ? OFFSET ?`。提交 `5af138e` 有意保留该红用例，`06d54d1` 实现后转绿。

## 实现

- `apps/api/src/features/maintenance/baseline-tables.ts`：普通表改为按主键键集分页。单列主键用 `pk > ?`；复合主键用与行比较等价的字典序展开 `(a > ?) OR (a = ? AND b > ?)`（三列及以上按同一规则展开）。每页仍取 `RESTORE.fingerprintPage = 500`，`JSON.stringify(row) + '\n'` 的行序列化与 `sha256` 更新顺序不变，因此同一冻结数据的内容指纹与旧读法逐字节一致。
- 视图没有唯一非空主键，继续使用全列排序的 `LIMIT ? OFFSET ?` 兜底，行为不变；当前迁移没有视图，该路径由测试夹具覆盖。
- 未改 `backup-snapshot.ts` 的锁顺序（`SET lock_wait_timeout` → 列表 → `LOCK TABLES` → dump → 基线 → `UNLOCK TABLES`）、`dump.ts` 命令与参数、恢复核验、任务/幂等/审计/失败重试，也未改 `packages/contracts`。

## 对照用例

文件：`apps/api/tests/maintenance-baseline-paging.test.ts`（7/7 通过，日志 `test-green.log`）。

- 夹具：空表；3 行单页；恰好 500 行整页边界；1203 行多页非整页；中文、超长文本、emoji、NULL、空串、负数/极值 DECIMAL 与 DATETIME；复合主键（`tenant VARCHAR + code VARCHAR`，1203 行、含中文与大小写主键）；单列字符串主键（含大小写与中文）；视图（`UNION ALL` 重复行与 NULL）。
- 每个夹具同时对照三种结果：被测实现、测试内旧 `LIMIT ? OFFSET ?` 副本、独立全表扫描；断言内容哈希与行数三者一致。
- 另用 `installProbe()` 记录 SQL，断言普通表内容查询不再出现 OFFSET、后续页使用 `WHERE` 键集条件、单页读取不超过 500 行；视图夹具断言仍保留 OFFSET 兜底。

## 执行计划与一致性证据

`EXPLAIN` / `EXPLAIN ANALYZE`（一次性库，日志 `explain.log`）：

| 查询 | 访问方式 | 实际读取 | 实际耗时 |
| --- | --- | ---: | ---: |
| 100k 行，键集 `id > 50000 LIMIT 500` | `Index range scan` `(50000 < id)` | 500 行 | 0.457 ms |
| 100k 行，旧读法 `LIMIT 500 OFFSET 99000` | `Index scan` 从头 | 99,500 行 | 75.7 ms |
| 20k 行复合主键键集 | `Index range scan` `(a=5 AND 500<b) OR (5<a)` | 500 行 | 0.277 ms |

键集每页只读取一页数据，不再随偏移量增长；一致性仍由既有 `LOCK TABLES ... READ` 覆盖 dump 与基线采集全程保证，本批未改锁策略。另以三档量测的产物字节数与修前完全一致（123,921 / 8,313,110 / 16,513,416 字节），佐证 dump 未变。

## 修前修后（同机同日、同一驱动）

驱动为 `.local/measure/f10-f12.ts`，修前/修后各跑基础、5 万、10 万行 `operation_log` 一轮；原始输出 `prefix-*.log`、`postfix-*.log`。

| `operation_log` | 指标 | 修前 | 修后 | 变化 | 目标 | 判定 |
| ---: | --- | ---: | ---: | ---: | ---: | --- |
| 基础 | 基线指纹 | 224.6 ms | 243.9 ms | +8.6% | ≤修前 110% | 达标 |
| 基础 | 备份总耗时 | 617.3 ms | 647.8 ms | +4.9% | ≤修前 110% | 达标 |
| 基础 | 最大写等待 | 528.3 ms | 554.7 ms | +5.0% | 参考 | — |
| 50,000 | 基线指纹 | 2,230.6 ms | 457.7 ms | −79.5% | ≤700 ms | 达标 |
| 50,000 | 备份总耗时 | 2,646.5 ms | 930.5 ms | −64.8% | ≤1,200 ms | 达标 |
| 50,000 | 最大写等待 | 2,554.5 ms | 838.1 ms | −67.2% | ≤1,200 ms | 达标 |
| 100,000 | 基线指纹 | 7,839.5 ms | 657.0 ms | **−91.6%** | ≤1,200 ms | 达标 |
| 100,000 | 备份总耗时 | 8,293.6 ms | 1,178.7 ms | **−85.8%** | ≤1,800 ms | 达标 |
| 100,000 | 最大写等待 | 8,173.3 ms | 1,061.0 ms | **−87.0%** | ≤1,800 ms | 达标 |

5 万→10 万基线耗时增长比由修前 **3.515** 降到修后 **1.435**（目标 ≤2.5），符合近线性。基础档的绝对差异来自同机当日抖动；三档均在确认阈值内，未放宽任何目标。10 万行写阻塞从约 8.2 s 降到约 1.06 s，备份窗口从约 8.3 s 降到约 1.18 s。

## 完整回归（本机实测）

| 验证 | 结果 | 日志 |
| --- | --- | --- |
| `npm run test` | **698/698** 通过，失败/取消/跳过/待办均 0，退出码 0（约 20.0 分钟） | `full-test.log` |
| `npm run build` | 严格类型检查与 Web 生产构建通过，退出码 0 | `build.log` |
| 维护/恢复相关测试（B8a-1 维护 26 项 + B8a-2 恢复 18 项） | 44/44，含真实备份 SHA、隔离恢复与基线核验 | `full-test.log` |
| 新增 F10 对照用例 | 7/7（红：6/7） | `test-green.log`、`test-red.log` |
| `npm run check:design-tokens` | 现有 10、新增 0、待清理 0 | `design-tokens.log` |
| F10 三档量测 | 均达确认阈值，见上表 | `prefix-*.log`、`postfix-*.log`、`explain.log` |

## 未覆盖与边界

- 量测为单轮样本、本机回环、无真实网络与并发业务负载；绝对数值是下限，不外推为生产验收，未做统计显著性声明。
- 本批不改 UI，未重跑浏览器 E2E；未做实体设备、切换（B10）或生产验收。
- 视图 OFFSET 兜底只在测试夹具中验证；当前迁移没有视图。
- F11、F12、F16 未改代码、未重新量测；F11/F12 在台账维持跟踪。

## 结论

F10 的硬指标全部达成：10 万行基线指纹降到 657 ms、备份总耗时 1,179 ms、最大写等待 1,061 ms；内容哈希、锁语义、dump 与恢复核验均未改变。F10 标为已修，本批合并推送后停止，不开始下一批。
