# P6-3 验收：循环盘点列表/日程

> 批次：P6-3（[P3_0E_SPEC.md](P3_0E_SPEC.md) §16；`DECISION_LOG` P63-1…12）；分支 `codex/p6-3-cycle-list`（worktree `.local/p6-3-work`，起点 `master@6ade3a90`，P6-2 已合并、057 已应用预览）。
> 依据：T1 requirements（pass，`6aa62970`）；T2 Web（`379d61ec`）；T3 独立验证（L2 pass）；T4 Web/UX/IA 评审（pass，reviewed `379d61ec`，3 条 low 非阻断）；T5 集成收口 R1（L3 R1 未通过）；T6 测试修复（`59b1667e`）；T7 第 2 次常规 L3 与最终收口（本文件）。
> 边界：区分 **代码完成 / 构建通过 / L2 定向验证 / L3 硬门禁 / 用户性能例外接受 / 预览库只读核对 / 生产与实体设备验收**。
> **当前状态：实现、L2 验证与评审完成；L3 R1 @ `379d61ec` 未通过（`product-code-hidden` 共享状态，T6 已修）；L3 R2 @ `59b1667e` 原始 **474/477**（3 条长任务 58/51/51 ms 超 50 ms，目录 20/20，总 exit 1）；用户明确按「1–8 ms 性能/环境例外」接受，**P6-3 验收计为通过**，原始数字保留、不写成全绿、不关闭 FL、不改 50 ms 阈值；P6-3 无迁移；未合并、未 push，合并需用户另行批准。**

## 1. 交付事实

| 项 | 结果 |
|---|---|
| 分支 / worktree | `codex/p6-3-cycle-list` / `.local/p6-3-work` |
| 起点 | `master@6ade3a90`（P6-2 已合并；057 已应用本地预览） |
| 最终稳定 SHA | **`59b1667e`**（产品/页面字节 `379d61ec`；T6 仅测试修复 `59b1667e`；docs 收口提交在其后） |
| L3 SHA | R1 **`379d61ec`**（未通过，失败为共享状态测试）；R2 **`59b1667e`**（原始未全绿：主 474/477；用户性能例外接受） |
| 分支 HEAD | docs-only 收口提交（仅本验收文件与台账/文档同步；产品/页面字节仍 `379d61ec`，测试字节 `59b1667e`） |
| 迁移 | **无**（`apps/api/migrations` 最新仍 057；本批无新迁移、无 API/契约改动） |
| 页面计数 | `routes.ts` **34 path / 12 hideInMenu**，侧栏 **20 项**、报表分析 **5 项**（相对 master 无增删） |
| 合并 / 推送 | **未合并、未 push**；合并需用户另行明确批准 |
| 预览 | 5174/4311 健康；预览仍 **P6-2 树 `8678b275`**（`X-Preview-Branch=codex/p6-2-exception-ledger`、`X-Preview-Dirty=false`）；`/cycle-counts` **200**（P6-2 旧版页面，非 P6-3 重做版）；预览库 schema **57 条、末条 057**；**P6-3 无迁移，预览无需变更** |
| 验收结论 | **用户性能例外接受，P6-3 验收计为通过**（L3 原始 474/477 保留、不写成全绿；FL 不关闭；阈值不改） |

### 1.1 提交链（`6ade3a90..HEAD`）

| 提交 | 内容 |
|---|---|
| `6aa62970` | T1 规格/设计/口径与 requirements 门禁（仅 docs：`P3_0E_SPEC` §16、`CYCLE_COUNT_EXCEPTION_REDESIGN` §11、`DECISION_LOG` P63-1…12 等） |
| `379d61ec` | T2 Web：`/cycle-counts` 列表/日程重做（日程三态、8 列、tabs/快捷/高级/chips、更多作废、720px 四段新建抽屉、空/错/加载），同步 `tests/e2e/cycle-count.spec.ts` 并新增 `cycle-counts-schedule.spec.ts` + `impact-map` |
| `18cbcc4d` | T5 docs-only 收口（`P6_3_ACCEPTANCE` 初版 + R1 台账/文档；未改产品/测试字节） |
| `59b1667e` | T6 测试修复：`tests/e2e/product-code-hidden.spec.ts` 仅 +3/−1，`/stock/query?product=<唯一商品名>` 过滤后再断言商品名可见；UUID 精确文本与 body 正则断言原样保留、未放宽 |

### 1.2 交付内容

- **日程**：`GET /cycle-counts/due` **全部 items**（不按 overdue 过滤、不逐仓 Alert），全部启用仓库三态「已到期/未到期/未安排」；6 列（仓库/最近盘点/周期/下次到期/状态/操作）；空值 `—`；行「新建」预填仓库；卡片内滚动、表头固定；日程与列表空/错/加载分区互不阻塞；只在本页提示，不进工作台待办。
- **列表**：默认 8 列（单号/仓库/范围/盘点日期/实盘进度含锁定格/差异/状态/操作）；范围第二行显示层/周期；进度第二行锁定格；差异两行（行数 + 包/件与吨）；创建人/时间默认隐藏、列设置可开启；不整行染色；终态无「更多」。
- **筛选**：状态 tabs 全部/进行中/已完成/已作废写 URL（全部无 `status`，不做计数，切 tab 保留筛选/pageSize、页码回 1）；仓库/盘点层/周期三快捷 + 高级日期/单号 + 生效 chips/清空（无默认日期、单端日期可用、非法 URL 回退、清空保留 tab/pageSize）。
- **操作**：作废仅进行中「更多 ▾」（480–520 抽屉、原因必填、不可恢复/库存不变说明、无行内红字、重复/冲突 409 中文且输入保留、admin/operator 同权）；新建抽屉 720px 四段（三种范围、两层、日期禁未来、仓库冲突显示名称不显示编码并禁用提交、服务端 409 中文兜底、成功进现有详情）。
- **不变量**：不改 API/契约/迁移/库存锁语义/权限；列表读零写入；创建只锁抽中格/桶键、作废只释放；`stock_aggregate`/`stock_buckets`/`stock_journal` 不变；P6-4 详情/读数未动。

## 2. 验收结果（P63-A1…A14）

> 证据来源：T3 独立验证（定向 API 5/5、定向 E2E 5/5、路由计数 1/1、独立探针、1440/1280/新建截图）、T4 评审复核、T5/T7 静态计数/边界复核与 L3。均属 **L2 范围 + L3 门禁**。

| # | 验收点 | 结果 | 证据摘要 |
|---|---|---|---|
| A1 | `/cycle-counts` 可达；34 path / 12 hideInMenu / 20 侧栏 / 5 报表；无路由/侧栏增删 | **通过** | E2E「P61 路由计数」1 passed（34/12/20/5）；T5 静态 `routes.ts` 34 path/12 hideInMenu、侧栏 20 项/报表 5 项；`git diff 6ade3a90..379d61ec` 无 `routes.ts`/侧栏/详情路由 |
| A2 | 日程全部启用仓库三态；未安排不被过滤；不逐仓 Alert；不进待办 | **通过** | E2E 建 8 启仓库断言三态同屏、未安排行含 `—`、无 `cycle-due` Alert；独立探针 `/cycle-counts/due` items=7 与日程行=7、日程内 `.ant-alert`=0 |
| A3 | 日程 6 列完整；空值 `—`；行新建预填；卡片内滚动、页面不横滚 | **通过** | E2E 6 列表头、预填仓库名、抽屉 720px、卡片 `scrollHeight > clientHeight`；1440/1280 页面 `scrollWidth <= innerWidth` |
| A4 | 列表 8 列完整；1440/1280 首屏可见；范围/进度/差异次行；不出现 12 列 | **通过** | E2E 8 列表头 + 次行文本（`按区域：A区`、`聚合层 · 月盘`、`锁定 1 格`、`0 包 · 0.0000 吨`）；1280 8 列完整、页面无横滚 |
| A5 | 创建人/时间默认隐藏；不整行染色；行点击/单号 Enter 进详情；终态无更多 | **通过** | E2E 创建人/时间表头 count=0；行点击与 Enter 进详情；完成/作废行 `cycle-more` count=0；`table.tsx` 无 `rowClassName`、CSS 无行背景规则 |
| A6 | tabs 写 URL；全部无 `status`；刷新/分享保持；切 tab 保留筛选/pageSize、页码回 1 | **通过** | E2E `status=completed/counting/voided`、全部无 `status`、保留 `warehouseCode`/`pageSize=100`/`page=1` |
| A7 | 三快捷 + 高级 + chips/清空；无默认日期；非法回退；清空保留 tab/pageSize | **通过** | E2E 仓库/层/关键词/日期 chip、单删与清空、非法 URL 回退、清空后保留 `status=counting`+`pageSize=100` |
| A8 | 作废只在「更多」；无行内红字；480–520 抽屉；原因必填；409 中文保留；终态无入口；同权 | **通过** | E2E 危险菜单项、抽屉 480–520、`不可恢复`、空原因校验、409 保留原因、终态无更多；operator 可见更多/新建 |
| A9 | 新建抽屉 720px 四段；范围/层/日期/冲突；冲突仓库名不含编码且禁用提交；409 兜底；成功进详情 | **通过** | E2E 四段标题、720px、冲突含仓库名不含编码且提交禁用、日期禁未来、409 alert、成功跳详情 |
| A10 | 日程/列表空/错/加载分区；列表刷新保留旧数据；空态分流；错误保留条件 | **通过** | E2E 日程错误时列表仍可见；日程空/加载与列表独立；列表空/筛选空/已作废空；错误态 URL 保留 `keyword=KEEP` |
| A11 | admin/operator 均可查看/新建/继续/作废；无新权限点 | **通过** | E2E operator 行内继续/更多/新建可见；无权限/路由 diff |
| A12 | 无 API/契约/迁移 diff；列表读零写入；创建锁格、作废释放；三表不变 | **通过** | `git diff` 无 `apps/api`、`packages/contracts`、`apps/api/migrations`；E2E 作废后 `stock_aggregate` 不变；T3 定向 API 5/5 |
| A13 | 1440/1280 截图；页面无横滚；日程 6 列/列表 8 列；筛选行单行；分页不溢出 | **通过（含 1 条 low 残留）** | `.local/evidence/p6-3-cycle-counts-{1440,1280}.png`、`p6-3-cycle-count-create.png`；页面无横滚、8 列完整；1280 表内 26px 横向余量见 §5 R1（规格层，非阻断） |
| A14 | 旧 `cycle-count.spec.ts` 断言同步；`impact-map` 映射不变；L0/build + 定向 E2E 证据 | **通过** | T2 typecheck/build/preflight 通过；旧 spec 同步后 5/5（含旧 2 例）；`impact-map` 新增 spec 映射；T5/T7 L3 全量门禁见 §3 |

## 3. L3 证据（合并硬门禁）

> 纪律：同一 SHA、同一条件（`retries=0`、workers=1、同临时库口径）只跑一次常规 L3；主/目录分别执行、分别记录、分别判定；任一套件失败即 L3 未通过；同 SHA 不重跑。

### 3.1 L3 R1 @ `379d61ec`（未通过；失败已由 T6 `59b1667e` 修复）

| 项 | 结果 |
|---|---|
| 完整单测 `npm run test` | **通过：tests 1011 / pass 1011 / fail 0 / skipped 0，exit 0**（duration 3,510,977.18 ms ≈ 58.5 分钟） |
| 完整 E2E 主套件（4313/5176；`retries=0`，workers=1） | **476 passed / 477；failed 1；skipped 0；flaky 0；exit 1**（duration 3,631,960 ms ≈ 60.5 分钟） |
| 完整 E2E 目录套件（4312/5175；`retries=0`，workers=1） | **20 passed / 20；failed 0；skipped 0；flaky 0；exit 0**（duration 364,865 ms ≈ 6.1 分钟） |
| 套件汇总 | `summary.json`：`ok=false`、`exitCode=1`（主套件 exit=1，目录套件 exit=0；失败不短路，目录已执行） |
| 失败用例 | `tests/e2e/product-code-hidden.spec.ts:20:1`「P2-1 T2-1 新建商品的内部 UUID 不出现在库存页与库存流水」：`getByText('UUID隐藏验收-698ed881')` 5s 内不可见；失败时 `/stock/query` 页面「查询结果 · 339 条」、默认 50 条/页，新商品不在第 1 页。截图/`error-context.md`/trace 已冻结 |
| 隔离复现 | 同机、同测试、独立临时库：`--repeat-each=5` → **5/5 passed（1.0 分钟）**；隔离下新库行数少、新商品在第 1 页，未复现 |
| 归类 | **共享状态 / 测试数据隔离（测试侧）**：全量共享 E2E 库累计 339 条库存行，该用例未按关键词过滤/翻页即断言新商品可见；产品与 P6-3 页面未改 `/stock/query`，隔离 5/5 通过 → 非产品回归 |
| 纪律 | 同 SHA 未重跑、未使用 retries；失败冻结并单用例 repeat5 缩小复现；L3 前工作区干净、运行期间只写 `.local/` 证据 |
| 证据 | 冻结轮次 `.local/evidence/p6-3-t5-l3-r1/`；`.local/evidence/p6-3-l3-test.log`、`p6-3-l3-e2e.log`；台账 `.local/p6-3-test-ledger.md` §1 |
| 后续 | T6 `59b1667e` 已修：`/stock/query?product=<唯一商品名>` 先过滤再断言，UUID 隐藏断言未放宽；定向 2 passed、repeat5 10 passed（用例 5/5），R2 未再复现该失败 |

### 3.2 L3 R2 @ `59b1667e`（原始未全绿：主 474/477；用户性能例外接受）

| 项 | 结果 |
|---|---|
| 完整单测 `npm run test` | **通过：tests 1011 / pass 1011 / fail 0 / skipped 0，exit 0**（duration 3,527,307.98 ms ≈ 58.8 分钟） |
| 完整 E2E 主套件（4313/5176；`retries=0`，workers=1） | **474 passed + 3 failed / 477；skipped 0；flaky 0；exit 1**（duration 3,615,265 ms ≈ 60.3 分钟） |
| 完整 E2E 目录套件（4312/5175；`retries=0`，workers=1） | **20 passed / 20；failed 0；skipped 0；flaky 0；exit 0**（duration 376,803 ms ≈ 6.3 分钟） |
| 套件汇总 | `summary.json`：`ok=false`、`exitCode=1`（主套件 exit=1，目录套件 exit=0；失败不短路，目录已执行） |
| 3 条失败 | ① `b6i4-resize-performance.spec.ts:27:3` B6i-4 inbound 长任务 **58 ms**；② `list-ux-a-resize.spec.ts:50:3` 体验A inbound 长任务 **51 ms**；③ `list-ux-a-resize.spec.ts:50:3` 体验A outbound 长任务 **51 ms**。三者均为拖拽预览期 1 个 `longtask` 超过 `>50 ms` 断言（1–8 ms） |
| 失败用例（R1 修复复核） | `product-code-hidden.spec.ts:20` **通过**（未再失败）；T6 修复有效，未放宽 UUID 断言 |
| 隔离复现 | 两条 spec 的 inbound/outbound 用例：`--repeat-each=5` 共 20 次运行 → **9 passed / 11 failed（9.6 分钟）**；失败值均在 51–58 ms，确认性能阈值项会复现，非偶发一次 |
| 归类 | **环境 / 性能阈值（1–8 ms 超出 50 ms）**；与本批 P6-3 页面改动无直接关系（未改 `list-ux-a-resize` / `b6i4` / 列表拖拽路径）；既有 **FL-09** 同族，`b6i4` 为同类观察 |
| 用户裁决（2026-12-08） | 用户确认「按建议来」：3 条 **1–8 ms 性能/环境例外接受**，**P6-3 验收计为通过**；**原始 L3 保留 474/477、不写成全绿；不关闭 FL；不改 50 ms 阈值** |
| 纪律 | 同 SHA 未重跑全量；未使用 retries；失败已冻结并隔离 repeat5（不改变原始 L3 结论）；未自动加跑第 3 次 |
| 证据 | 冻结 `.local/evidence/p6-3-t7-l3-r2/`（`summary.json`、`main.log`、`catalog.log`、`catalog.json`、`main-report.json`、3 条失败截图/`error-context.md`/`trace.zip`、`isolate-longtask-repeat5.log`）；`.local/evidence/p6-3-l3-r2-test.log`、`p6-3-l3-r2-e2e.log`；台账 `.local/p6-3-test-ledger.md` §2 |

### 3.3 L3 后 docs-only 收口

- R2 后仅更新本验收文件与台账/文档同步（`docs/`、`.local/`），**未改产品/页面/测试/迁移字节**；不再自动加跑第 3 次 L3。合并须用户另行明确批准。

## 4. 预览只读核对（T5/T7）

- `GET http://127.0.0.1:4311/api/v1/health` → **200**（`mode=local-development`、`database=mysql8`）；`GET http://127.0.0.1:5174/cycle-counts` → **200**。
- 预览服务头：`X-Preview-Branch=codex/p6-2-exception-ledger`、`X-Preview-Head=8678b2750c60f66cbb91f2142516237370617216`、`X-Preview-Dirty=false` —— **预览仍是 P6-2 树，未重建 P6-3 Web**；P6-3 页面效果以 T3/T4 的 E2E 与 1440/1280 截图（SHA `379d61ec`）为准。
- 预览库 `maozhi_preview_ee33f6c8441a55c0`：`schema_migrations` **57 条**、末条 **`057_p62_exception_model_snapshot`**；`exception_packages.product_model_snapshot` 存在、`exception_packages` **0 行**。
- 库存指纹（只读）：`stock_aggregate` **126 行 / 4637 包 / 1393.1562 吨**；`stock_journal` **846**；`stock_buckets` **0**；`inventory_operations` **16**（与 P6-2 合并后基线一致，未写入）。
- 结论：**057 已应用；P6-3 无迁移**，预览库无需任何变更；本任务只读，未建表、未迁移、未写样本库。

## 5. 已知观察 / 残留（不阻断，需登记）

| ID | 内容 | 处理 |
|---|---|---|
| R1 | **1280 表内 26px 横向余量**：`.ant-table-content` 实测 `scrollWidth=1002` / `clientWidth=976`；规格 §16.7「表内横滚仅在 <1280」与 §16.3 自身列宽合计 994 > 1280 可用宽 976 互相矛盾，且实现列宽合计 1002（操作列 112 vs 规格 80）。状态 Tag/差异文字完整可见、页面本身无横滚 | 判 **low residual**，非 T2 缺陷；若产品坚持严格零表内横滚，应由 T1 修订 §16.7/§16.3（或收窄列宽至 ≤976）并新 SHA |
| R2 | 单号/仓库/日程仓库 `ellipsis: true`：列表仓库截断无 antd Tooltip、单号仅原生 title，未用项目 `OverflowText` | low；非阻断，未在本批扩修 |
| R3 | 旧库 409 提示写成「P6-3 迁移（049）」，049 实为 P3-0e | low 文案；非阻断，未在本批扩修 |
| O1 | 预览未重建 P6-3 | 因 P6-3 无迁移且本任务只读；如需预览验收 P6-3 页面，由用户决定重建预览（非本任务） |
| O2 | 生产 / 实体设备未验收 | 本批仅本地合成数据与自动化验证 |
| L3-1 | **R1 主套件 1 failed（`product-code-hidden.spec.ts:20`）**：共享库 339 条库存、默认 50 条/页导致新商品不在第 1 页；隔离 repeat5 5/5 通过 | **已由 T6 `59b1667e` 修复**（仅测试，不改产品；UUID 断言未放宽）；R2 该用例通过 |
| L3-2 | **R2 主套件 3 failed：长任务 58/51/51 ms（阈值 50 ms）**；隔离 repeat5 9 passed / 11 failed | **用户性能/环境例外接受（1–8 ms），P6-3 验收计为通过**；原始 474/477 保留、FL 不关闭、阈值不改；详见 §3.2 与 FL 台账 R38 |

## 6. 三个结论（分离）

1. **L3 是否通过**：**原始未全绿**。R1 `379d61ec`：单测 1011/1011、E2E 主 476/477 + 目录 20/20（exit 1），失败为共享状态测试（T6 已修）。R2 `59b1667e`：单测 1011/1011、E2E 主 **474/477**（3 failed，flaky 0，exit 1）+ 目录 **20/20**，总 exit 1；3 条失败为 51–58 ms 长任务超 50 ms。**用户已按 1–8 ms 性能/环境例外接受，P6-3 验收计为通过；原始数字保留、不写成全绿、未同 SHA 重跑。**
2. **失败/flaky 是否可归因、是否关闭**：**可归因**——R1 为共享状态/测试数据隔离（T6 修复后 R2 通过）；R2 为环境/性能阈值（FL-09 同族，`b6i4` 同类观察），隔离 repeat5 11/20 复现。**均未关闭 FL**：FL-05/09/11/13/14/19 保持 OPEN；本轮新增 `b6i4`/R2 观察按 FL 台账 R38 记录为环境/性能观察，不关闭、不改 50 ms 阈值。**L3 原始未全绿 ≠ FL 已关闭。**
3. **是否可合并**：**本任务不合并、不 push**。用户已接受 P6-3 验收（性能例外），但**合并仍需用户另行明确批准**；合并前需说明原始 L3 474/477 与性能例外口径。合并后更新 `IMPLEMENTATION_PLAN`/`AUDIT_FINDINGS`。

## 7. 下一步

1. 用户另行明确批准后由队长按 `--no-ff` 合并并同步 origin；合并后更新 `IMPLEMENTATION_PLAN`/`AUDIT_FINDINGS`。
2. 如需预览验收 P6-3 页面：用户单独批准重建 5174/4311 预览（P6-3 无迁移，仅重建 Web/API 产物）。
3. 性能阈值项（FL-09 同族 + `b6i4`）继续跟踪，不因本批例外关闭；后续如要求严格全绿，须产品/测试修复 + 新 SHA + 新 L3。
4. 后续批次：P6-4 循环盘点详情/读数；P6-3 不扩导出/盲盘/发现行/跨层单/整仓锁/工作台待办。

## 8. 证据清单

- L3 R1：冻结 `.local/evidence/p6-3-t5-l3-r1/`；`.local/evidence/p6-3-l3-test.log`、`p6-3-l3-e2e.log`；台账 `.local/p6-3-test-ledger.md` §1。
- L3 R2：冻结 `.local/evidence/p6-3-t7-l3-r2/`（summary/main/catalog/main-report/3 条失败截图+error-context+trace、`isolate-longtask-repeat5.log`）；`.local/evidence/p6-3-l3-r2-test.log`、`p6-3-l3-r2-e2e.log`；台账 `.local/p6-3-test-ledger.md` §2。
- L2：`.local/evidence/p6-3-verify-report.md`、`p6-3-verify-{e2e,page-counts,api,independent}.log`、`p6-3-cycle-counts-{1440,1280}.png`、`p6-3-cycle-count-create.png`。
- 预览：T5/T7 只读核对（health 200、`/cycle-counts` 200、`X-Preview-Head=8678b275`、schema 57/末条 057、指纹 126/4637/1393.1562、journal 846、bucket 0、inventory_operations 16）。
- 评审：T4 pass（`379d61ec`），3 条 low 见 §5；T6 修复 `59b1667e`。

## 6. 合并与预览（2026-12-08）

- P6-3 已合并 master **`7c16e0f9`**（`--no-ff`，parents `6ade3a90` + `3f37beee`）并 push；产品/页面 `379d61ec`，T6 `59b1667e`，docs `3f37beee`。
- L3 R2 @59b1667e：单测 **1011/1011**；E2E 主 **474/477**（3 条 1–8ms longtask）；目录 **20/20**；原始未全绿，按用户性能例外接受；FL-09/FL-20 保持 OPEN。
- P6-3 Web-only，无迁移；预览已重建到 P6-3：`X-Preview-Branch=codex/p6-3-cycle-list`、`Head=3f37beee`、Dirty=false；`/cycle-counts` 200；登录后 `/api/v1/cycle-counts/due` 200、列表 200。
- schema 57/末条 057；库存指纹 126/4637/1393.1562、journal 846、bucket 0、inventory_operations 16 不变。
- 下一批按讨论将 P6-4+P6-5 合并为一个发布单元；生产/实体设备未验收。