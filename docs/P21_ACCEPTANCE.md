# P21 入出库柜号功能优化 · 验收方案（P21_ACCEPTANCE）

> 状态：**实现完成；T7 L2 pass（t34）/ T9 视觉 pass（t37，F-01/F-02 关闭）/ T8 终审 pass（t39）已记录；§3 A/B 验收矩阵 78 行已按证据更新为「已执行·通过」/「已执行·部分」并注明边界；L3 未执行（待 P20+P21 组合候选，`DECISION_LOG` P21-20；用户 2026-12-17 已提前授权直接跑）；未合并、未推送、未重建预览；未最终验收、不写验收/L3 通过。** 本轮 T10 closeout 只改 docs 与 `.local` 台账/报告，未改产品/测试/迁移、未跑测试/构建/L3、未 commit/push；L3 数字/结论只落 `.local/p21-test-ledger.md` 与用户报告。
>
> 批次：**P21（入出库柜号功能优化）**；范围 = 用户确认书的 **A+B**，**C 后续**，计费/费用快照/按柜收费/计费预留不做。配套规格：[P21_SPEC.md](P21_SPEC.md)；决策：[DECISION_LOG.md](DECISION_LOG.md) P21；批次：[IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) P21。
>
> 起点：P20 冻结分支 `47ca3862`；P21 分支 `codex/p21-container-number`（主工作区，requirements commit `1d32b800`；最终 HEAD `48397fd8`，产品/测试字节 `a557b326`）。本文的验收对象是 P21 实现（已实现；T7 L2/T9/T8 证据见 §11），不是 P20 的复验；P20 的冻结/结论与历史验收记录不回写、不替代。按用户 2026-12-17 与 P21-20，P20 未执行的组级 L3 与 P21 L3 在 P21 最终候选合并执行。

---

## 0. 验收原则

1. **用户确认后再开发、再验收（已确认）**：D1–D7 已于 2026-12-17 全部按建议确认（P21-19）；T7/T8 的评审通过不等于用户确认，不等于实现完成。实现已完成（T7 L2/T9/T8 独立验证/评审已记录，见 §11）；§3 已按证据更新状态；完整 L3 未执行。
2. **不预写结果**：§3 状态列已按独立验证/评审记录、命令退出码、实际数字、截图/量测、隔离库与数据快照更新为「已执行·通过」/「已执行·部分」，边界与残余（L3、旧 052 Web、报表 spec 回归、operator 专项 E2E、1281–1439 等）逐项注明；未执行、未留证、无法复现的项不得写成通过。
3. **正向 + 负向**：每项至少覆盖正常业务场景与一个负向/边界场景；列表/搜索的计数与导出要核对数据库与页面/文件结果，不只看页面是否打开。
4. **证据边界**：代码完成、构建通过、定向测试、完整 L3、视觉/设计复评、用户验收互相独立；一个层级的通过不替代另一个。当前实现完成，L0/L1/L2、独立验证/评审、视觉/设计复评已执行并记录；完整 L3 未执行（待 P20+P21 组合候选），用户验收未进行。
5. **用户确认书优先**：A+B 同批验收；C（打印、计费/费用快照/按柜收费、完整更正留痕）不在本批，不得按 C 项缺失判 P21 失败，也不得把 C 项写成已完成；计费预留不设计。
6. **不变量红线**：不改库存计算/流水/桶/有效量/状态机/权限/角色/路由/侧栏/端侧；仅迁移 061 一列；无新写接口/新 UI 库/字体；P20 与既有 FL 例外不自动延续。违反即阻断。
7. **证据只落 `.local/`**（不进 Git）；数据/脚本/截图/量测/失败冻结/测试台账均放 `.local/evidence/p21-*` 或 `.local/p21-*`；仓库内只写验收记录（实现阶段）与文档同步。

---

## 1. 验收范围与不变量核对

### 1.1 范围（必须全过；否则 P21 不通过）

- **A**：061 + 趟次柜号 + 契约/API 读写 + 表单（入库/出库/确认/趟次/换车）+ 列表列 + 快速预览/详情/发货记录/趟次记录 + 导出 + 复制/草稿 + 旧库降级。
- **B**：`keyword` 柜号匹配 + 高级筛选 `containerNo` + 多趟任一命中/去重/合计/导出 + UI 回填/chips/URL/保存/默认视图。
- **共享**：车号文案统一（入出库 + 报表明细扩展列标签按 **D7 已确认（2026-12-17）纳入**，主数据车辆档案/`vehicles` 保留「车牌」）；列设置/默认视图自动补柜号并保留原设置（仅入/出库 kind；其他页不变，D-10）；空值 `—`；角色/权限/旧 URL/旧能力回归。

### 1.2 计数与迁移（验收时实测记录，不能只凭文档）

| 指标 | P21 预期 | 验收时核对 | 执行结果（2026-12-17） |
|---|---|---|---|
| path / hideInMenu / 侧栏 / 报表 | **40 / 15 / 23（2/2/6/7/3/3） / 7** 不变 | 路由/侧栏清单与 `routes.ts`/sidebar 文件、计数脚本或等价实测；相对 P20 冻结基线零新增/删除 | **已核对（diff）·通过**：`routes.ts`/侧栏/权限/页面零 diff（T8 t39 §1.3；47ca3862..HEAD 129 files）；计数维持 P20 基线 **40/15/23/7**；P21 未单独运行计数脚本（以零 diff 核对） |
| 迁移 | 起点 120 文件/60 组/最新 060；P21 后 **122 文件/61 组/最新 061** | `apps/api/migrations` 文件数与 `schema_migrations`；仅新增 061；不改既有迁移 | **已实测·通过**：**122 个 SQL 文件 / 61 组 / 最新 `061_outbound_trip_container_no`**（T2/T7/T8 实测；p21-migration 2/2；既有迁移零改） |
| 新增结构 | 仅 `outbound_trips.container_no VARCHAR(64) NULL` | 数据库 `SHOW COLUMNS`/`SHOW INDEX`；无唯一约束、无索引；`outbound_shipments`/`outbound_orders`/`outbound_trip_vehicle_changes`/库存/流水表结构零变化 | **已实测·通过**：`container_no VARCHAR(64) NULL`，无唯一/索引/CHECK/默认（p21-migration 2/2）；`outbound_shipments`/`outbound_orders`/`outbound_trip_vehicle_changes`/库存/流水零改（T8 t39 §1.2–1.3） |
| 新增路由/写接口 | 0 | `routes.ts` 零 diff（渠道/权限挂载不变）；无新 API 端点和写链；无新 UI 库/字体/依赖 | **已核对·通过**：`routes.ts` 零 diff；无新端点/写接口/写链/UI 库/字体/依赖（T8 t39 §1.3；`package.json`/lock 零 diff） |
| 新增页面 | 0 | 不新增/删除 Web 路由（含隐藏）、侧栏项、权限点、角色 | **已核对·通过**：无新增/删除 Web 路由（含隐藏）/侧栏项/权限点/角色（T8 t39 §1.3） |

---

## 2. 数据、环境与证据前提

- **隔离**：仅使用一次性隔离测试库（`maozhi_test_*`/独立临时库）或独立创建的一次性验收库（如 `maozhi_p21_*`）；独立端口/服务；**不写** `maozhi_dev_sample`、常驻预览库 `maozhi_preview_*` 或生产库；不复制有效会话/密码散列；验收后停服务并清理临时库/进程（4313/5176/4312/5175 无残留、`maozhi_test_*` 清理）。
- **数据场景**：至少准备（合成数据，不用真实生产信息）：
  - 入库单：无柜号、单柜号、64 字符、前后空格、内部空格、非 ISO 字符串、重复柜号（跨单）；
  - 出库单：无趟次只有计划柜号；计划有/无柜号；首趟（显式开趟/扫码或工作清单隐式开趟/确认自动开趟）；多趟不同车/不同柜；同车多柜；同柜多车；同柜重复；部分趟次空；首趟确认后第二趟；空车换车（旧趟保留）；取消空趟；当前 loading/weight_pending；已确认/已取消趟不可改；旧库/历史（061 前 confirmed 趟次 NULL、计划有柜号）；legacy 无趟次单；
  - 旧库档：`060_display_scheme` fixture（未 061）；最新库（061）；必要时 `052`/`053` 更旧档；**旧库 060 还需预置「计划柜号非空、无趟次」单，用于首趟四路径（显式/扫码/工作清单/确认自动）未传/显式 null/显式非空的对照**；
  - 列偏好/视图：预置旧 `list-preferences`（完整 order、部分 order、只存宽度、隐藏/固定/重排过车号）与旧 `b6b-list-views`/`b6b-list-default-view`（含车号筛选/列设置）；预置旧 URL 无 `containerNo`。
- **角色**：admin 与 operator 各验证允许/禁止；历史只读单；operator 可填柜号但不能做 admin-only 操作。
- **证据**：命令/退出码/用时、测试报告、数据库查询输出（结构/行数/指纹）、API 实际请求响应、页面截图（1440×960、1280×800）、DOM/aria/焦点/键盘步骤、导出文件回读（XLSX/CSV）；截图不替代测试。
- **数据快照/指纹**：迁移前后核对 `outbound_trips` 除新列外、`outbound_shipments`、`outbound_orders`、`stock_aggregate`/`stock_buckets`/`stock_journal` 数量与关键和值/散列；历史不变量。

---

## 3. A/B 逐项验收矩阵（正向 + 负向）

> 状态已按 T7 L2（t34）、T9 视觉（t27/t37）、T8 终审（t39）、T2/T3/T6R/T1 证据更新为「已执行·通过」/「已执行·部分」并注明边界；L3 未执行。编号用于验收记录/评审引用；可按派发合同合并场景，但不得漏项。
>
> **编号说明**：本节 `A-xx`/`B-xx`/…`J-xx` 是**验收分组编号**（A 字段规则与入库、B 出库多趟、C 表单、D 列表、E 预览/详情/记录、F 搜索筛选、G 导出、H 迁移/旧库、I 角色/回归、J 视觉/可访问性），**不是**用户阶段 A（字段/界面）或 B（搜索/筛选）；阶段划分见 §1.1。引用时写 `验收 A-…`/`验收 B-…` 或带组名，避免与阶段 A/B 混淆。
>
> **已确认项（D，2026-12-17 全部按建议）对验收行的影响**：下表列出各 D 影响的验收行；行内已按 D# 确认口径定稿，表中其余行（如 SR/MT/EX 样本）同样按确认口径执行。D1（有效趟次/摘要/导出/搜索含取消）→ D-05、D-06、E-02、E-04、F-07、G-03、G-04、MT-10、MT-15、EX-01…EX-06、SR-01…SR-04（摘要/导出口径）；D2（移除出库 owner 侧送货人）→ C-02；D3（入库 1440/1280 表单/详情几何）→ C-01、C-02、E-03、E-04、J-02；D4（保留车号表头排序/不新增柜号排序）→ D-01、D-08；D5（搜索标签/提示）→ F-01、F-02、F-05；D6（维持既有可见列导出 + 多趟完整文本/屏显差异）→ G-01、G-03、G-04、G-06、EX-07；D7（报表明细扩展列标签范围）→ C-03、I-03。其余未标 D 的条目按已冻结口径执行；D 确认后由 T1/收口人同步本表。

### 3.1 字段规则与入库（A）

| 编号 | 验收判据（正向 / 负向） | 证据/方法 | 状态 |
|---|---|---|---|
| A-01 | 柜号选填、自由输入：非 ISO 字符串（如 `ABC-123/测试柜`）可保存；空提交/纯空白/未传→数据库 NULL，不存空串。负向：>64 字符被拒（前端限制或服务端 422，不截断后保存）；不因格式/校验和/大小写/内部空格被拒绝。 | API/单测 + DB 查询 + UI 输入；检查边界 64/65、`'  A B  '`→`A B`。 | 已执行·通过（T2 契约 normalize/trim/64/422 单测；T7 L2 API 152/152；T9 t27 表单 placeholder/maxLength 64、无必填星号；边界：UI 64/65 未单列自动断言，T8 review-t15 L-03） |
| A-02 | 去首尾空格：前后空格、Tab/换行按所选 trim 口径去除；内部空格保留；保存/回显/搜索/导出按 trim 后值。 | API/DB/UI/导出；组合输入样本。 | 已执行·通过（T2 契约/API trim 单测；T7 L2；T9 t37 回显；边界：失焦 trim 不触发草稿 onValuesChange（W1 low 边缘，提交/失焦显示已 trim）） |
| A-03 | 允许重复：同单多趟、跨单、跨入库/出库同柜号均可保存/查询/显示；无唯一约束/唯一索引；负向：不出现 409/500 唯一冲突，不对重复做自动合并/去重。 | API + 迁移结构查询 + UI 列表/Popover/导出；两单同柜。 | 已执行·通过（p21-migration 无唯一/无索引；p21-trip-container 重复柜号；T9 t37 多趟同柜；T7 L2 209/209） |
| A-04 | 不参与库存：带/不带/重复柜号的入库/出库，在计划/有效量/库存汇总/流水/桶/成本/月单/对账结果上无差异；库存写链源码无 `containerNo` 参数参与计算。 | 两组同数据对照（仅柜号不同）的库存/流水指纹；源码只读核对。 | 已执行·通过（p21-trip-container 库存/流水指纹对照；T8 t39 源码核对 containerNo 不参与库存；API 14/152 批） |
| A-05 | 入库一单一个柜号：表头 `inbound_receipts.container_no` 正确保存/回填/读取；入库列表/预览/详情顶部摘要/详情信息/导出的柜号一致；行级无柜号字段；多行入库不会产生多个柜号。负向：无柜号单显示 `—`，不显示空白/`null`/「历史未记录」。 | API + DB + UI 入出库页面；多行入库单；空/有值两态。 | 已执行·通过（p21-list-search、p21-export；T7 L2；T9 t27/t37 列表/预览/详情/导出；空值 —） |
| A-06 | 入库表单：柜号位于车号旁常驻；补充信息无柜号输入/无摘要柜号/填写柜号不触发补充信息自动展开；其余补充字段自动展开/折叠不丢值/错误定位不变；草稿/编辑回填保留，新建空白为空。 | E2E + 截图（1440/1280）+ 表单元数据；对照旧行为。 | 已执行·通过（T3 W1；T7 L2 inbound-form 9/9、inbound-vehicle 6/6；T9 t37 双宽表单；补充信息无柜号、填写不展开） |
| A-07 | 入库搜索/筛选/导出：`keyword` 完整/部分命中单号或入库柜号；高级筛选 `containerNo` 包含匹配；与货主/仓库/日期/状态等 AND；导出与列表同筛选、空值 `—`。 | API + E2E + 导出回读；组合搜索。 | 已执行·通过（p21-list-search、p21-export；T7 L2 inbound-list-b 5/5、inbound-list-chips 3/3；T9 t37 搜索/chips/导出） |

### 3.2 出库多趟、写入与历史（A）

| 编号 | 验收判据（正向 / 负向） | 证据/方法 | 状态 |
|---|---|---|---|
| B-01 | 首趟默认：新建出库单填计划柜号 C1；**`p61Ready=true`** 时首趟创建（显式 `POST /trips`、扫码/工作清单隐式开趟、确认时自动开趟三种路径）未显式给柜号时，趟次 `containerNo=C1`；显式给 `null`/空则不取计划值，为空。**旧库交叉（T7-F01）**：`fixture('060_display_scheme')`、计划柜号非空、首趟未传 `containerNo` 时，显式/扫码/工作清单/确认自动四路径均**不应用计划默认**、趟次 NULL、按旧行为成功、不 409、零阻断；显式 `null`/空同样成功 NULL；仅请求显式非空 `containerNo` → 409 `SCHEMA_NOT_MIGRATED`、零写入（与 H-05 交叉执行）。负向：修改计划 C2 不追溯已存在首趟（C1）；首趟已清空为空后，修改计划/重新打开确认不得自动补回 C1；旧库不得因计划柜号非空而阻断开趟/确认。**能力标志交叉（T8 t20 F-01）**：新库 061 `GET /outbound/{id}/trips`/`/shipments` 顶层 `containerReady=true`；旧库 060 为 false；Web 以 `useTrips`/`useShipments` 的 `data.containerReady` 控制首趟预填（true 才按计划默认，false 不预填；旧响应缺字段 default false）。 | API 集成（三条开趟路径 × 新库/旧库）+ DB/响应 + UI 确认弹窗；多场景；`containerReady` true/false 响应。 | 已执行·通过（p21-trip-container 8/8：新库首趟默认 + 真实 060 四路径不套计划默认/仅显式非空 409；T7 L2 API 152/152；T9 t37 真实 060 Web 首趟空默认/空提交 200；Web 旧库信号用例 9） |
| B-02 | 后续趟默认空：第 2 趟及以后未传柜号时 `containerNo=null`，不继承上一趟或计划C1；显式给值才写入；换车新趟同样默认空（见 B-05）。负向：首趟确认 C1 后第 2 趟默认不得为 C1；不得用上一趟柜号。 | API + UI 确认弹窗第 2 趟；DB/响应。 | 已执行·通过（p21-trip-container；T7 L2 p21-container-w2 11/11；T9 t27/t37 第 2/3 趟默认空、无残留；/trips 未就绪 gate 用例 8） |
| B-03 | 当前趟保存：`PATCH /trips/{id}` 可只传 `containerNo`（`lines` 可缺省、出现时仍 `min(1)`）保存/清空当前 loading/weight_pending 趟；同时传 lines 时保持原四态校验/upsert/status 逻辑；**lines 存在但未传 containerNo → 保持当前趟柜号（不更改/不清空，缺省=保持服务端当前值）；Web `ShipmentEntry` 草稿保存未编辑柜号时可不携带 containerNo（P21 不新增 Web 仅改柜号入口；如产品以后要求草稿写柜号另立需求）**；`lines` 与 `containerNo` 全缺 422（空保存仍被拒）；`status` 仅在 lines 存在时可提交。负向：已确认/已取消趟 PATCH→409 `TRIP_NOT_OPEN`；非法长度/未知字段按 schema 拒绝；不影响其他趟。 | API + 单测（PATCH 仅柜号仅 API 契约、不要求 Web 专项入口；当前趟 UI 编辑入口见 C-05/C-06）；Web 草稿 PATCH 省略 containerNo 场景；四态/状态/旧断言回归。 | 已执行·通过（p21-trip-container：PATCH 仅柜号/lines 缺省/已确认取消 409/空保存 422；T1 记录 Web 草稿 PATCH 可不带 containerNo（缺省=保持）；确认弹窗 Web 始终携带） |
| B-04 | 确认保存本趟：`POST /shipments`（及 `/confirm`）传 `containerNo` 时，只写入本次确认趟：非空覆盖、`null`/空清空、未传保持当前趟值；**Web 确认弹窗提交始终携带 `containerNo`（trim/空→null）；API 未传仍保持当前趟值（兼容旧客户端/既有 API 语义）**；确认后 `/trips`、`/shipments`、列表 `trips[]`、详情/导出读到该值；`payloadFor` 幂等白名单包含 `containerNo`，同键重试返回首次结果；确认审计 after 为 `tripContainerNo`（计划柜号仍为 `containerNo`）。负向：修改/确认第 2 趟不得改已确认第 1 趟；`vehicleNo` 与趟次不一致仍 409；已确认趟不可再次确认；旧库非空 409。 | API + 幂等重放 + DB + 审计查询 + UI 确认/刷新；多趟；Web 始终携带/API 未传保留两态。 | 已执行·通过（p21-trip-container：确认幂等 payloadFor 含 containerNo/同键异柜 409/只写本次趟/审计 tripContainerNo；T9 t37 真实 060 与 061 确认/重试） |
| B-05 | 换车：`POST /trips/{id}/vehicle` 只允许空趟；不同车号时旧趟置 `cancelled` 且保留原车号/原柜号；新趟使用传入柜号，未传/空为 null；不继承旧柜号/计划；换车弹窗可填新柜号且默认空；审计 before/after 含旧/新柜号；`outbound_trip_vehicle_changes` 结构与旧行为不变。**同车号（T8-F02）**：请求未携带 `containerNo` → 保持既有 200 `unchanged`（不建新趟、不写）；携带 `containerNo`（含 `null`/空）→ 422 `TRIP_VEHICLE_UNCHANGED`、提示「车号未变化，请直接修改当前趟柜号」、零写入、不静默丢弃；Web 换车弹窗同车号拦截并显示提示。负向：有装车明细/草稿内容不可换车（既有 409）；换车不得覆盖已确认其他趟；新趟不因第 1 趟取消而继承计划 C1；同车号 + 柜号不得返回 200 静默忽略。**旧库 060 交叉（T7R2-F02）**：`p61Ready=false` + 同车号 + 携带非空 `containerNo` → 先 409 `SCHEMA_NOT_MIGRATED`（schema 优先，零写入）；携带 `null`/空 → 422 `TRIP_VEHICLE_UNCHANGED`（零写入）；未携带 → 旧 200 `unchanged`；与 H-05/H-06 交叉。 | API + UI 换车弹窗（同/不同车号、带/不带柜号）+ DB/审计/历史列表；旧/新趟；旧库 060 交叉。 | 已执行·通过（p21-trip-container：换车旧趟保留/同车号三态/旧库 060 交叉；T7 L2 p5-1-trips-plan 7/7；T9 t37 换车弹窗迁移 409 与同车号提示） |
| B-06 | 取消空趟：柜号保留原值、不被清空/覆盖；取消趟不可再编辑；不参与摘要（D1）但在列表 Popover/详情/趟次记录可见（含已取消状态）。负向：取消后再开新趟不继承旧柜号；取消趟柜号仍可被搜索命中但订单只出现一次。 | API + UI + 搜索/弹窗；取消后新趟。 | 已执行·通过（p21-trip-container 取消保留；T7 L2 取消趟 E2E；T9 t37 Popover/趟次显示已取消；搜索含取消、摘要不含取消值） |
| B-07 | 计划柜号独立：`PATCH /outbound/:id`/`/plan` 仅改表头；trims、空→null（含 `editShipmentPlan` 修空串）；不修改任何已有趟次；不追溯；已确认/终态锁定按既有规则。负向：不得通过编辑计划/数量更正/业务日期更正/DATE 更正修改已确认柜号；不开放已确认单据直接改柜号；历史只读单不可开趟/不可改。 | API + DB + 源码只读 + 权限负向；已确认单/历史单。 | 已执行·通过（p21-trip-container 计划编辑空串归一/不追溯；p21-list-search；T8 t39 审计范围核对；已确认单不开放直接改柜号） |
| B-08 | 并发/幂等/版本：相同 revision 的两次开趟/保存/换车/确认只有一次成功；幂等重试同键同 payload 返回首次结果；同键不同柜号按既有冲突规则；不产生重复趟/覆盖其他趟。负向：`revision` 过期/`EXPECTATION` 不匹配按既有 409；所有失败零写入、柜号不落库。 | API 并发/重放单测；`saveCommand/replayCommand` 场景；DB 零写入。 | 已执行·通过（p21-trip-container 并发/幂等/revision；p21-list-search；T7 L2 API 152/152 零失败） |
| B-09 | 旧数据/历史：061 前已有趟次（含 053 铸出的 confirmed）`container_no` 全部 NULL；即使表头计划柜号非空也不复制；历史发货记录 item `containerNo=null`；legacy 无趟次单列表 `trips:[]`；历史只读单不产生新趟。负向：升级后不得回填/猜测/补造；旧数据不能显示计划值冒充已确认柜号。 | 061 前后 DB 查询/指纹；API + 列表/详情/发货记录/导出。 | 已执行·通过（p21-migration 零回填含 053 confirmed/cancelled；T7 L2 p21-container-w2 用例 6 历史只读统一 —；T9 t27/t37 历史/旧库 NULL→—） |
| B-10 | 重复/部分空：同一柜号跨趟重复可保存；不同趟部分有、部分无；`trips[]` 逐趟保留 null，摘要按有效趟次非空不同值计数（D1），导出空位 `—` 不省略；无唯一报错。 | API + 列表/Popover/导出；构造 3 趟 A/B/A、全 A、A/空、取消/有效混合。 | 已执行·通过（p21-list-search A/B/C/D/E；p21-export；T9 t37 G 多趟/取消/空；摘要按去重有效趟计数） |
| B-11 | 写链/库存不变量：上述所有柜号操作（开趟/保存/换车/确认/取消/计划编辑）前后 `stock_aggregate`/`stock_buckets`/`stock_journal`/有效量/计划/待发/单据状态等与不改变柜号时一致；除新列外结构/数据零变化；无新写接口/路由/权限。 | 指纹对照（同单同操作有/无柜号两组）+ 源码 diff + 计数。 | 已执行·通过（p21-trip-container/p21-migration 指纹；T8 t39 diff：无新写接口/路由/权限，库存/流水/状态机零改） |
| B-12 | 契约：`tripStartInputSchema`/`tripSaveInputSchema`/`tripVehicleInputSchema`/`shipmentInputSchema`/`tripSchema`/`shipmentSchema`/`outboundTripBriefSchema`/`webOutboundRowSchema`/`webInboundQuerySchema`/`webOutboundQuerySchema` 新字段通过解析；**`tripListSchema`/`shipmentListSchema` 顶层只读 `containerReady: boolean default false` 通过解析；新库 061 true；旧库 060/旧响应 false（default false）；未 053 `/trips` 409、`/shipments` false**；旧响应/旧库缺字段可解析（默认）；strict 仍拒绝未知键、缺失必填；422/409 错误码与中文提示可回归（含同车号 + `containerNo` 422 `TRIP_VEHICLE_UNCHANGED` 与未携带时旧 200 `unchanged`）。 | API/契约单测 + OpenAPI 生成物断言；新/旧响应样本；`containerReady` true/false 断言。 | 已执行·通过（p21-list-search 契约 strict/default；openapi-schemas 受影响批次；T7 L2 API 152/152；containerReady true/false 断言；同车号 422/未携带 200） |
| B-13 | 审计（T7-F08）：`outbound.plan.create/update` 的 before/after 含计划 `containerNo`，`audit-registry` fields 展示「柜号」；`outbound.trip.open` after 含 `containerNo`；`outbound.trip.draft` before/after 含 `containerNo`；`outbound.trip.vehicle-change` before `oldContainerNo`/after 新趟 `containerNo`；`outbound.confirm` after 为 `tripContainerNo` 且计划 `containerNo` 不被覆盖；审计详情/摘要显示业务中文字段、不显示内部 ID/库值（原始数据折叠区按既有例外）；动作集/危险级别/权限零变化（无新增动作）。负向：不得把计划柜号写进确认 `tripContainerNo` 或把 trip 字段命名为与计划冲突；失败/零写入不产生虚假成功审计。 | API 集成/单测（含 `p5-3-audit-registry.test.ts`）+ 审计查询/详情/摘要 UI + 源码动作集核对；plan/trip open/draft/vehicle-change/confirm 五类。 | 已执行·通过（p21-trip-container 五类审计；p5-3-audit-registry 回归；T8 t39 仅展示字段/无新动作；low 残余 R-02 操作记录「车牌」见 §11，未写成已关闭） |

### 3.3 表单、确认、趟次与草稿/复制（A）

| 编号 | 验收判据（正向 / 负向） | 证据/方法 | 状态 |
|---|---|---|---|
| C-01 | （D3 已确认 2026-12-17）入库表单布局/柜号：1440 三列 `货主/仓库/送货人` + `车号/柜号` 同行；1280 两列 `货主/仓库`、`送货人跨两列`、`车号/柜号` 同行；柜号 label `柜号（选填）`、无星号、≤64；补充信息无柜号/无摘要柜号/填写不展开；业务日期等其余自动展开/折叠不变；不改其他字段顺序/校验。 | E2E + 1440/1280 截图 + DOM/aria；新旧行为对照。 | 已执行·通过（T3 W1；T7 L2 inbound-form/inbound-vehicle；T9 t37：1440 三列、1280 送货人跨两列、车号/柜号同行；商品输入 1440 491–523 / 1280 405–437、吸底 64/可用 736） |
| C-02 | （D2/D3 已确认 2026-12-17）出库表单布局/收货人：1440 `货主/客户/仓库` + `收货人/车号*/柜号`；1280 `货主/客户`、`仓库/收货人`、`车号/柜号`；owner 侧重复「送货人」已移除（按 D2）；未选客户时收货人禁用占位；切换客户清 contact 规则保留；编辑态只读快照/可编辑车号+柜号位置正确；补充信息规则同 C-01。 | E2E + 双宽截图 + 切客户/未选客户场景 + 编辑态。 | 已执行·通过（T3 W1 D2 移除送货人；T7 L2 outbound-form 5/5、outbound-editor-consistency 1/1；T9 t37 出库 1440/1280 排布、编辑回填、未选客户禁用占位） |
| C-03 | 校验与文案：车号必填（出库）/选填（入库）、柜号统一选填；不接受 ISO 格式/重复限制；超长/含首尾空格输入按 §2.1 处理；错误中文提示且保留输入；入出库业务范围不出现「车牌」（主数据车辆档案/车辆字段默认例外）；字段/提示/aria 标签含「车号」「柜号」；**既有测试定位器漂移按 `P21_SPEC` §9.2 清单更新（`车牌`→`车号`、`将新建车牌`→`将新建车号`、`柜号`→`柜号（选填）`、补充信息旧断言），保留等价/更强断言，不删不放宽**。D7 报表明细标签按用户确认结果；若 D7 不纳入，仅入出库范围强制。 | E2E + 静态文案扫描 + 定向 grep（inbound/outbound/contracts list-display；report-fields 按 D7）；负向输入；既有 spec 漂移清单核对。 | 已执行·通过（T3/T8 review-t15/t17 静态入出库业务 0「车牌」；T9 t27/t37 D7；D7 报表明细 vehicleNo 标签「车号」（report-fields.ts:121）；例外：操作记录共享审计映射 R-02 low 未改） |
| C-04 | 草稿/回填/复制：草稿保存/恢复保留柜号；编辑回填保留原单计划柜号与趟次各自柜号；新建空白空；复制历史入库新建柜号空（其余字段按原模板）；出库无复制入口不新增；表单重置/再新建不沿用上次输入。负向：复制后不得带出原单柜号；不因移动字段破坏草稿键/恢复。 | E2E + 浏览器 localStorage 检查 + API 保存数据；复制入库/新建/编辑/草稿恢复；出库无入口检查。 | 已执行·通过（T3 W1 复制清空/草稿/回填；T7 L2 inbound-template 7/7、web-ux-b-drafts 2/2；新建空白、出库无复制入口；失焦 trim 草稿边缘见 A-02） |
| C-05 | 确认弹窗：本次车号+柜号相邻，车号必填；首趟默认按 §5.4（**`p61Ready=true`**：无当前趟且该单尚无任何趟次/下一趟为第 1 趟且无已确认→计划值；当前趟已有值→该值；后续/换车新趟空；已有有效首趟清空为空时不再补计划；**旧库 `p61Ready=false` 一律不预填计划值、默认空，空提交成功、显式非空 409**；**Web 消费（T8 t20 F-01）：确认弹窗/`ShipmentEntry` 以 `useShipments` 的 `data.containerReady`（当前趟相关用 `useTrips` 的 `data.containerReady`）判断——true 才按首趟默认；false 不预填、默认空，空提交成功，显式非空仍 409；旧响应缺字段 default false**）；第 1 趟确认后打开第 2 趟为空，不残留 C1；切换趟/关闭重开重置；失败/取消保留输入；提交成功刷新当前趟、列表、预览、详情、发货记录；1280 下两列不溢出、不遮挡摘要/差异。负向：第 3 趟不得残留第 1/2 趟值；首趟清空后确认不得被重新填计划值；旧库计划柜号非空也不得预填；409/422 不清空输入。 | E2E（首趟、第二/三趟、切换、清空、失败、重新打开、旧库）+ 双宽截图 + 请求 payload 捕获；API 配合验证；`containerReady` true/false Web 消费。 | 已执行·通过（T9 t37 真实 060 F-02 关闭：迁移原因+输入保留+弹窗保持+重试仍携带；T7 L2 p21-container-w2 11/11 含首趟/后续/切换/失败/旧库；low 残余 R-01 全局 toast 见 §11） |
| C-06 | 趟次/换车 UI（T8-F02）：当前趟卡片与历史表在车号后显示柜号，空 `—`；**当前趟/历史为只读展示，P21 Web 不新增 `PATCH` 仅柜号的独立保存按钮；确认弹窗为当前趟柜号主要编辑入口**（`ShipmentEntry` 可提供只读上下文）；**Web 趟次草稿保存（`ShipmentEntry`）未编辑柜号时可不携带 `containerNo`（缺省=保持服务端当前值）；确认弹窗提交始终携带 `containerNo`（trim/空→null）；如产品以后要求草稿写柜号另立需求**；取消/确认/换车旧趟均保留；换车弹窗柜号默认空、可填、旧趟保留；同车号拦截并提示「车号未变化，请直接修改当前趟柜号」（不提交、不静默忽略）；不把计划柜号当作已记录当前趟柜号；表宽调整后 1280 页面不横滚、表内横滚、操作列可达。 | E2E + 双宽截图 + 趟次数据/接口；换车（同/不同车号）/取消/确认场景；`PATCH` 仅柜号仅 API 契约验证，不要求 Web 专项入口；Web 草稿保存 PATCH 可不带 `containerNo`、确认提交带 `containerNo`（非空/null）两态。 | 已执行·通过（T3 W2；T7 L2 p5-1-trips-plan 7/7、shipment-ui 6/6、p21-container-w2；T9 t37 当前/历史/换车/同车号/1280 无页面横滚；无 PATCH 仅柜号 Web 入口） |
| C-07 | 键盘/焦点/错误/禁用：Tab 顺序车号→柜号；输入/确认/换车/取消/Esc/焦点归还符合既有；无意外提交；错误提示/回焦/422 定位；禁用/只读控件不进入 Tab、不伪装可编辑；历史只读单/无权限用户无可用编辑动作。**验证方式沿用 P20 T12-F-04 裁决②：不新增专门键盘 E2E；由非实现者一次性只读 probe + 手动键盘步骤并独立复验；既有键盘/焦点 E2E 保留回归。** | 键盘 probe/手动步骤记录 + DOM/aria + 既有键盘 E2E 回归；operator/admin；不把既有 E2E 当作新键盘 E2E。 | 已执行·通过（P20 T12-F-04 裁决②：T9 t37 键盘/焦点/Esc/回焦 + T7 t33 运行态 probe；既有键盘回归；low F-03 Modal BODY 哨兵） |

### 3.4 列表、多趟摘要、Popover 与列偏好（A）

| 编号 | 验收判据（正向 / 负向） | 证据/方法 | 状态 |
|---|---|---|---|
| D-01 | （D4 已确认 2026-12-17：保留车号排序）列表列：入库/出库均有独立「柜号」列，紧随「车号」后（车号 140/柜号 160）；默认显示、不强制冻结；出库车号表头为「车号」；列 key 为 `containerNo`；默认顺序/其余列序不变；`listFields` 含标签/字段；行字段与展示语义按 §6.2（出库行 `containerNo` 仍计划值，列显示派生值）；保留 `sortBy=vehicleNo` 按表头值（若 D4 保留）；`containerNo` 不设 sorter。负向：不得合并/替换车号列、不得隐藏柜号、不强制固定、不新增柜号排序。 | E2E 列头/DOM/列顺序/宽度 + API 契约/单测 + 截图（1440/1280）。 | 已执行·通过（p21-list-search 标签/宽度；T7 L2 p21-container-w2 11/11；T9 t37：车号 140/柜号 160、紧随、不冻结、containerNo 无 sorter、vehicleNo 保留 sorter） |
| D-02 | 列调整与偏好：柜号列可调宽、重排、左右固定、隐藏；刷新/重登后保留；导出按可见列；恢复默认列设置恢复柜号默认位置/宽度/显示；既有车号/其他列宽/顺序/固定/显隐不被破坏；服务端 `list-preferences` 接受 `containerNo`。 | E2E 列设置 + API 偏好读取/保存 + 新会话/重登；截图。 | 已执行·通过（T7 L2 web-list-preferences 3/3、list-column-fixing 3/3、b6b-resizable-columns 4/4；T9 t27/t37 旧列偏好保留；服务端 list-preferences 接受 containerNo） |
| D-03 | 已有列设置自动补列：预置旧服务端偏好（完整 order、部分 order、仅宽度、重排、隐藏/固定过车号）→ 升级打开后自动出现柜号列、位于车号后、默认可见；其他列相对顺序/宽度/固定/显隐保留；不要求用户重置；再次打开幂等；不改列 key/schemaVersion/存储结构；服务端不自动写入偏好直到用户操作。 | seed 旧偏好 + E2E/单测（`mergeColumns` 纯函数用例）+ 旧/新存储比较；覆盖 `resetAll`/`resetWidths`。 | 已执行·通过（T6R list-column-autoadd 9/9；T7 L2 p21-container-w2 用例 2 旧偏好带列宽/隐藏/固定；T9 t37 自动补列、原设置保留、不回写、幂等） |
| D-04 | 旧保存视图/默认视图自动补列：预置旧 `b6b-list-views` 与 `b6b-list-default-view`（含旧列配置/车号条件）→ 应用视图/进入默认视图后柜号列自动补入且原列设置/条件/默认标记保留；旧视图不被判失效；含 `containerNo` 的新视图可保存/应用；`KIND_KEYS` 已接受；旧 URL/旧默认视图/重命名/删除行为不回归。负向：不得要求用户重建视图；不得把旧视图清空/覆盖/降级为全部；不得提高 schemaVersion/改 key。 | seed 旧视图 + E2E + 单测；保存/默认视图回归；清 localStorage 场景。 | 已执行·通过（T6R 单测含 P10 key/schema/优先级；T7 L2 list-default-view 16/16；T9 t37 旧保存视图+默认视图自动补列、不失效、key/schema 未改） |
| D-05 | （D1 已确认 2026-12-17）多趟摘要：判定有效趟次（本方案建议非取消）；不同车/不同柜：`首值 等N辆/等N个`，N=去重不同值个数；同车同柜重复不多报「等N」；部分趟空柜：只统计非空不同值；无有效趟回退表头计划值；有有效趟但无柜号→`—`（不回退计划）；仅取消/取消+有效混排按规则；061 前历史趟 `containerNo=null`→`—`、计划值不冒充实发；每趟对象配对不取最后一趟。负向：同单两趟不同柜，摘要不得只显示最后一趟；不得车号数组/柜号数组分别排序拼装；不得按趟数虚增；不得对无效/取消趟计数（按 D1 确认口径）。 | API 行摘要 + 共享 helper 单测 + E2E 多趟样本（不同车/同车多柜/同柜多车/重复/部分空/取消/历史）+ 截图。 | 已执行·通过（T2 summarizeOutboundTrips 单测；T7 L2 E2E；T9 t37 A–G：等2辆/去重/取消不计/无有效回退/有有效无柜号 —/历史不冒充实发） |
| D-06 | （D1 已确认 2026-12-17）完整查看 Popover：两列触发器在 `trips.length>0` 可用（hover/focus/click 或等价，键盘可达）；按 `tripNo` 升序显示全部趟次（含取消/当前）与状态，柜号空 `—`；逐趟车号-柜号不配错；行内状态中文；不裁剪为命中趟；单趟/多趟/仅取消均正确；`trips.length=0` 不显示空浮层；点击/双击不误触行预览/选择；Esc 关闭回焦；长列表内部滚动；1280 不溢出/不遮挡关键列；`aria-label` 含完整对应。负向：不得只显示最后趟、不得隐藏其他趟、不得把不同趟的车号/柜号配错、不得依赖原生 tooltip 作为唯一可访问名。 | 功能 E2E（hover/click/行事件/不误触行预览/不裁剪）+ 键盘 probe/手动步骤（focus/Enter/Space/Esc/焦点归还；**不新增专门键盘 E2E，按 P20 T12-F-04 裁决②**）+ DOM/aria + 截图；所有多趟样本。 | 已执行·通过（T7 L2 p21-container-w2 11/11；T9 t37 Popover 全量含取消/逐趟配对/中文状态/aria/Esc 回焦；长值单元格省略 F-04 low acceptable） |
| D-07 | 列表空/错/加载/权限/双宽：无结果/空柜号/无趟显示规则正确；`trips[]` 请求失败/加载有明确非伪造状态（不能静默画成无趟/错误摘要）；列表/预览不写库；admin/operator 可见/导出；1440/1280 页面零横滚、表内横滚、左右固定/操作列可达、表头不截断、不缩字号；不隐藏必要字段；不破坏既有结果条/批量栏/状态 tabs/分页/选择。 | E2E 两宽/失败注入/角色 + 截图 + 回归 spec；规范检查。 | 已执行·通过（T7 L2 p21-container-w2 用例 7/8 /trips 失败/未就绪 gate；T9 t37 双宽 0 横滚、表内横滚；F-04 low） |
| D-08 | （D4 已确认 2026-12-17：保留车号排序）行字段兼容：`webOutboundRowSchema.strict` 解析新行成功（`trips`/摘要字段）；旧字段 `containerNo`/`vehicleNo` 仍为表头值用于旧消费者/筛选/排序；`sortBy=vehicleNo` 仍按表头车号排序（D4），`containerNo` 不进入排序枚举；新增字段进入 rowToken/viewToken（导出快照变化正确 409，不静默）。 | API/契约单测 + E2E 排序/选择/导出快照；旧消费者字段断言。 | 已执行·通过（p21-list-search/契约 strict/行字段；T7 L2 排序/导出快照回归；containerNo 不进排序枚举） |
| D-09 | `/outbound/trip-summaries` 回归（T7-F09）：响应结构与既有语义不变（不新增硬依赖/不扩字段用于多趟展示）；列表车号/柜号列、Popover、预览详情多趟不得用 `currentTrip`/`lastTrip` 生成摘要；既有 `p5-1-trip-summary.test.ts` 保持通过；负面：若实现顺手扩展字段/依赖 lastTrip，须按规格评审（本批不做）。 | API 契约/回归单测 + 前端源码只读核对；`p5-1-trip-summary.test.ts`。 | 已执行·通过（p5-1-trip-summary 3/3；T7 L2 API 57/57 + E2E p5-1-trips-plan；trip-summaries 结构未扩） |
| D-10 | 跨页列偏好回归（T8-F01）：`mergeColumns` **仅 `containerNo` 自动插入规则**仅 `kind=inbound\|outbound`；`audit`/`stock`/6 张报表等旧偏好（完整 order、部分 order、仅宽度）升级后列序/宽度/固定/显隐与改动前一致（默认不触发新算法）；单测覆盖 `kind` 边界；其他页面旧偏好/默认视图不失效、不要求重置。 | 单测（kind 边界、旧偏好）+ 受影响页 E2E/回归或快速验证；对比升级前后列状态。 | 已执行·通过（T6R list-column-autoadd 9/9 覆盖 8 个其他 kind × 5 组旧偏好与 legacyMerge deepEqual；T7 L2 list-default-view/web-list-preferences 回归） |

### 3.5 快速预览、详情、发货记录与趟次记录（A）

| 编号 | 验收判据（正向 / 负向） | 证据/方法 | 状态 |
|---|---|---|---|
| E-01 | 入库快速预览：车号旁显示柜号，空 `—`；其余 facts/明细/footer/导航/不写库存不变；长柜号不破坏布局。 | E2E 预览 + 双宽截图；空/有值/长值。 | 已执行·通过（T3 W1；T7 L2 list-preview 3/3、inbound-list-b 5/5；入库预览车号旁柜号、空 —；长值不破坏布局） |
| E-02 | （D1 已确认 2026-12-17）出库快速预览：车号 label「车号」、旁显柜号（摘要/回退规则同 D-05）；新增趟次区块按 `tripNo` 升序显示全单全部趟次（含取消/当前）与车号/柜号/中文状态，空 `—`；不只显示最后趟、不隐藏；不写库存/不确认/不发货；确认/换车后重新打开（必要时刷新）看到最新数据；失败/加载不显示假值；1280 抽屉不溢出。 | E2E 多趟预览/确认后刷新/失败注入 + 截图 + 网络请求核对。 | 已执行·通过（T9 t27 C/D：facts 车号+柜号、发货趟次区块在 facts 后明细前全宽、含取消、空 —、抽屉 720/0 横滚、只读；T7 L2 p21-container-w2 预览；确认/换车后刷新） |
| E-03 | （D3 已确认 2026-12-17）入库详情顶部摘要：车号后常驻柜号，空 `—`；长柜号按 **§6.6/J-02 紧凑策略（≤1280 >16 字符 OverflowText 单行省略+Tooltip/Esc；1440 >40 OverflowText、≤40 完整换行）**；原单据信息柜号保留，且**单据信息空柜号定向渲染 `—`（局部特判 `value \|\| '—'`，共享 `snapshotText`/`detailValue`/`text.missing` 不改；`document-extra-fields-display.test.ts:63` 保持）**；B 信息顺序/唯一吸底主操作/危险动作分层不变；摘要高度/首屏/1280 几何复核；加载/错误不空白假值。 | E2E + 双宽截图 + 几何量测 + 既有详情回归 spec；单据信息空/有值两态 DOM 核对。 | 已执行·通过（T9 t37 F-01 关闭：1280 76px、1440 76px；空/64 字符/长 CJK 76；单据信息空 —；7 项/标签/14px 不变；边界 1281–1439 未测（R-03）） |
| E-04 | （D1/D3 已确认 2026-12-17）出库详情顶部摘要：车号后常驻柜号；车号标签「车号」；摘要按有效趟次（无有效趟回退计划），有效趟无柜号显示 `—`；**顶部摘要紧凑策略同 §6.6/J-02（≤1280 >16 字符 OverflowText；1440 >40；≤90/不缩字号/不隐藏）**；计划柜号在「单据信息」标「计划柜号」，**其空柜号同样定向渲染 `—`（局部特判，共享 helper 不改）**，不与趟次混淆；趟次记录逐趟可读；空/历史不把计划值当实发；B 顺序/操作结构不变；几何复核。 | E2E + 双宽截图 + 几何量测 + 多趟/历史/空场景；单据信息空/有值两态。 | 已执行·通过（T9 t37：1280 90px、1440 90px；A/C/D/E/G/空计划；计划柜号标签/空 —；边界 1281–1439 未测（R-03）） |
| E-05 | 发货记录：每条 shipment 行在车号后显示该趟柜号，不合并多趟；空 `—`；历史/旧库 null 显示 `—`；展开 meta 同步；表头「车号」；列宽重定后 1280 页面零横滚、表内横滚、操作/展开可达；不改变发货记录数量/批次/有效量/审计。 | E2E + 双宽截图 + API/DOM；历史/多趟/空。 | 已执行·通过（T9 t27 发货记录车号/柜号列、A 行1 C1/行2 —、D 两行 —、历史 —；T7 L2 shipment-ui 6/6、outbound-detail 3/3） |
| E-06 | 趟次记录：当前趟与历史表在车号后显示柜号；每趟独立、取消/换车旧趟保留；空 `—`；历史只读；表宽调整后 1280 页面零横滚、表内横滚；不显示内部 ID/库值；不做只显示最后趟。 | E2E + 截图 + API/DB；换车/取消/已确认/旧数据。 | 已执行·通过（T9 t27/t37 当前趟/历史表车号+柜号、取消/换车旧趟保留、空 —；T7 L2 p5-1-trips-plan 7/7） |
| E-07 | 预览/详情/记录的空/错/加载/禁用/权限/键盘：具体到 E-01–E-06；空柜号 `—`，不出现空白/`null`/历史未记录；**详情「单据信息」柜号空值 `—`（见 E-03/E-04；不改变共享 helper/其他字段）**；失败保留错误/重试；禁用/只读无假可编辑；operator/admin 权限不变；键盘/Esc/焦点归还沿用既有（键盘验证方式按 C-07/P20 T12-F-04）。 | E2E + 手动键盘/失败注入 + 角色；空/有值/失败三态。 | 已执行·通过（T9 t37 空/错/加载/禁用/权限与键盘；T7 L2 用例 7/8/9/11；low F-03/F-04 保持） |

### 3.6 搜索与筛选（B）

| 编号 | 验收判据（正向 / 负向） | 证据/方法 | 状态 |
|---|---|---|---|
| F-01 | （D5 已确认 2026-12-17：入库「单号 / 柜号」、出库「关键字」；提示「支持部分单号或柜号」）入库顶部搜索：`keyword` 完整/部分匹配入库单号或入库柜号；组合筛选（货主/仓库/日期/状态等）AND；原单号搜索保留；空/特殊字符（`%`/`_`/`!`）转义正确不报错；不因 keyword 改变结果行 shape。 | API + E2E + 特殊字符/部分/组合；搜索明细及总数。 | 已执行·通过（p21-list-search；T7 L2 inbound-list-b 5/5、inbound-list-chips 3/3；T9 t37 D5 aria/placeholder/chips；%/_/! 转义 API 单测） |
| F-02 | （D5 已确认 2026-12-17：入库「单号 / 柜号」、出库「关键字」；提示「支持部分单号或柜号」）出库顶部搜索：`keyword` 匹配出库单号/计划柜号/任意趟柜号（完整/部分）；单号搜索保留；命中计划值或任一有效/取消趟均能找出所属单；组合条件 AND；空/转义正确；每单只出现一次。 | API + E2E + 多趟/组合/特殊字符；`trips[]` 仍全量返回。 | 已执行·通过（p21-list-search A/B/C/D 多趟命中/取消；T7 L2 p21-container-w2；T9 t37 取消趟命中、每单一次） |
| F-03 | 高级筛选独立柜号：入库/出库筛选抽屉都有 `containerNo` 输入（label 柜号、placeholder、maxLength 64）；入库匹配表头；出库匹配计划柜号 OR 任意趟；**包含匹配**（如 `4567` 命中 `TGHU4567890`/`MSCU14567`）；与货主/客户/仓库/日期/状态/类型/车号/商品反查等 AND；不改变顶部快捷条件布局/筛选区宽度。负向：不能用前缀语义漏命中；未知参数仍 422；`containerNo` 空参数不生效。 | API + E2E；部分/完整/组合/前后空格/空值；抽屉布局回归。 | 已执行·通过（p21-list-search；T7 L2 document-list-filters 3/3、inbound-list-chips 3/3；T9 t37 高级筛选柜号部分匹配/回填/URL/chips） |
| F-04 | 多趟命中去重与统计（T7-F04 修正）：同一单多趟/计划值同时命中 `4567` → 列表 1 行、`total` 1、`summary.documents` 1、`statusCounts` 对应只 1、匹配数量/重量不重复累计；分页总数/每页条数正确；导出 1 行；取消趟命中同样只 1 行。**普通 `keyword`/`containerNo` 查询响应不含 `matchedTotals`（字段缺失正常，不判失败）；仅当同一查询同时带 `productCodes`（并按 `productMode=any\|all`）时，追加 `matchedTotals.documentCount=1`、匹配行/数量不重复断言**。负向：不得 JOIN 倍增行/合计；不得把同一单的多趟命中算成多单；不得隐藏该单。 | API 集成（count/summary/statusCounts/export；另设 productCodes+productMode 组合断言 matchedTotals）+ E2E + DB 对照；构造多趟命中样本。 | 已执行·通过（p21-list-search：total/summary/statusCounts/matchedTotals 仅 productCodes 组合、不倍增；T9 t37 B 3 趟同柜 UI 1 行/API total=1；导出 1 行） |
| F-05 | （D5 已确认 2026-12-17：入库「单号 / 柜号」、出库「关键字」；提示「支持部分单号或柜号」）UI 链路：`containerNo` 出现在高级筛选回填、URL、chips、保存视图/默认视图的 `KIND_KEYS`；刷新/返回/收藏 URL 正确回填；chips 移除/清空恢复；与 keyword/其他条件组合；旧 URL/旧视图（无 `containerNo`）仍有效，不因新键被误判失效；`keyword` 文案/aria 按 D5。 | E2E 搜索→刷新/返回/chips/保存视图/默认视图/旧 URL；API/契约；DOM/aria。 | 已执行·通过（T6R business-list-p21-helpers 3/3 + T3 p21-web-lists；T7 L2 list-default-view/web-list-preferences；T9 t37 旧 URL/旧视图有效、chips/URL 回填） |
| F-06 | 旧库搜索：`p61Ready=false` 时出库只按表头计划柜号匹配 `keyword`/`containerNo`，不拼 EXISTS、不 500；结果与 061 前数据一致、不丢/不误导；入/出库旧库列表/合计/导出正常；旧库非空写仍 409。 | 旧库 fixture（060）API + E2E + 组合；对比结果集。 | 已执行·通过（p21-trip-container/p21-list-search 真实 060 仅计划柜号、不 500；T7 L2 API 152/152；T9 t37 真实 060 查看/提交；边界：Web 060 搜索未单列 E2E） |
| F-07 | （D1 已确认 2026-12-17）搜索不改行内容：命中某趟时列表行的 `trips[]`/Popover/预览仍展示全单全部趟次；摘要按 D1 有效趟次；取消趟命中时摘要可能不含取消值，但完整查看/趟次记录标已取消；不对行做裁剪/隐藏。 | API + UI 多趟命中、取消趟命中；对照全量行。 | 已执行·通过（p21-list-search trips 全量不裁剪；T7 L2 p21-container-w2；T9 t37 取消趟命中摘要不含取消值、Popover 标已取消） |
| F-08 | 查询参数边界：`containerNo`/`keyword` 长度、空/纯空白、重复参数、未知参数等按契约 422/trim/默认；不因柜号搜索产生库存/写操作；搜索期间导出快照/令牌语义不变。 | API 契约/边界单测 + 导出验证；旧参数回归。 | 已执行·通过（p21-list-search 空参数/未知参数 422/trim/超长；T7 L2 API 152/152；无库存写操作） |

### 3.7 导出（A/B）

| 编号 | 验收判据（正向 / 负向） | 证据/方法 | 状态 |
|---|---|---|---|
| G-01 | （D6 已确认 2026-12-17：维持既有可见列导出；**基线已按可见列导出**）导出字段/选择：入库/出库 `listFields` 含 `containerNo`（标签柜号；出库车号标签「车号」）；默认导出含柜号列；在列设置隐藏柜号后该列不进入导出/显示；重新显示恢复；导出列顺序随可见列；导出字段清单/requestedFields 接受新列；不新增导出字段多选面板；不输出内部 ID/UUID。**保留现有 `web-exports.spec.ts:148-171` 可见列行为与测试，不按陈旧 P8 改为全字段导出。** | API 导出 + E2E 列设置/导出面板 + XLSX/CSV 回读；可见/隐藏两态；既有 `web-exports` 回归。 | 已执行·通过（T2 listFields/listCellText；T7 L2 web-exports 5/5 保留可见列行为；T9 t27/t37 导出列含车号/柜号、隐藏不导出） |
| G-02 | 入库导出：一单一行；柜号值/trim 正确；空 `—`；其他字段空值按既有规则不变；筛选/排序列/可见列与列表一致；数量/重量合计不重复。 | 导出文件回读 + 列表对照 + DB。 | 已执行·通过（p21-export XLSX 回读入库柜号/空 —/表头；T7 L2；T9 入库搜索/导出） |
| G-03 | （D1/D6 已确认 2026-12-17）出库多趟导出（样本 A/B/C）：订单仍一行一单；车号/柜号按有效趟次 `tripNo` 升序完整对应：2 趟 → `第1趟 V1；第2趟 V2` / `第1趟 C1；第2趟 —`；3 趟同值 → 也逐趟列出；1 趟 → 值无前缀；部分空 → 对应位置 `—`；取消趟不进有效导出文本；**历史多趟全空柜号（有效趟≥2）→ `第1趟 —；第2趟 —`，不得合并为单个 `—`**；数量/重量只累计一次（不随趟数增加）；空值 `—`；不同车/柜不配错。 | 导出文件逐格回读 + 列表/摘要对照 + DB；样本 A/B/C/D。 | 已执行·通过（p21-export 6 样本 XLSX 回读；T9 t27/t37 A/B/C/D/G 单元格：逐趟对应、取消不入、全空逐趟 —、数量/重量不放大） |
| G-04 | （D1/D6 已确认 2026-12-17）导出回退/历史（唯一规则）：**无有效趟（无趟或不含有效趟，含仅取消趟）→ 表头计划车号/计划柜号（空 `—`）；有效趟=1 且柜号空 → `—`（不用计划）；有效趟>1 且各趟柜号 NULL → 按趟 `第1趟 —；第2趟 —`（计划值不冒充实发）；有效趟部分空 → 对应趟 `—`，不省略**；旧库导出正常降级；legacy 无趟次单按计划值。 | 导出 + DB + 旧库/历史场景；样本 D（有效≥2/有效=1/无有效/仅取消四态）。 | 已执行·通过（p21-export 无有效/仅取消/单趟/全空多趟；T9 t37 D/E/F 与 G；历史计划值不冒充实发） |
| G-05 | 导出一致性：带 `containerNo`/`keyword` 搜索条件的导出记录集合、行数、排序与列表一致；`scope=page\|selected\|all`、选中校验、`viewToken`/`rowToken` 机制不变；导出期间趟次柜号变化 → 409 `EXPORT_VIEW_CHANGED`（正确，不静默换快照）；导出上限/范围校验不变。 | API + E2E；搜索后导出、选中、分页、快照变化注入（修改柜号后导出）。 | 已执行·通过（p21-export + 导出保护回归 23；T7 L2 web-exports 5/5；边界：P21 未单列「导出期间改柜号 409」注入 E2E，依赖既有 export-protection/viewToken 回归） |
| G-06 | （D6 已确认 2026-12-17）屏幕 vs 导出：**导出列沿用现有可见列实现（基线行为，非本批改变）**；屏幕摘要/Popover 与导出完整对应文本的记录集、数量/重量、趟次关系一致；文本差异符合 D6（设计明确），不以此判缺陷；`matched_lines` 导出字段固定、不叠柜号；CSV/XLSX 一致；表头/标签「车号」「柜号」；无「车牌」。 | 对照截图/列表/DOM 与导出文件；`matched_lines` 回归；静态断言；既有可见列 E2E 保留。 | 已执行·通过（T9 t27/t37 XLSX vs 屏幕/DB 对照；D6 差异已确认；matched_lines 固定；CSV/XLSX 既有回归；无车牌） |

### 3.8 迁移 061、旧库与契约/OpenAPI（A）

| 编号 | 验收判据（正向 / 负向） | 证据/方法 | 状态 |
|---|---|---|---|
| H-01 | 061 应用：列 `outbound_trips.container_no` 为 `VARCHAR(64) NULL`、无唯一/无索引/无 CHECK/默认 NULL；无 `outbound_shipments` 新列、无新表；其他表/列结构不变；迁移登记顺序/最新为 061；总文件 122/61 组（实测）。 | 数据库 `SHOW COLUMNS`/`SHOW INDEX`/`information_schema` + `schema_migrations` + 文件数。 | 已执行·通过（p21-migration 2/2：VARCHAR(64) NULL、无唯一/索引/CHECK/默认、无 shipments 新列；122 文件/61 组/最新 061） |
| H-02 | 零回填：升级前所有既有 `outbound_trips`（含 053 回填 confirmed、含 cancelled）新列均为 NULL；不复制 `outbound_orders.container_no`；行数/其他列数据不变；对既有发货/库存/流水指纹零变化。 | 升级前后快照/指纹/行数对比；DB 查询；迁移测试。 | 已执行·通过（p21-migration 零回填含 053 confirmed、行数/指纹不变、计划柜号不复制） |
| H-03 | down/再 up：无柜号值时 down 成功（列消失、其它表/数据不损坏）；存在任一非空 `outbound_trips.container_no`（含 cancelled）时 down 被守卫拒绝并保留列、数据不变；清空/新建空值后可 down；再 up 恢复新列并保持数据；既有其它迁移/数据不回退。 | 迁移演练 + 断言错误信息；数据库/指纹；单元/集成测试。 | 已执行·通过（p21-migration：空值 down 成功、有值含 cancelled 拒绝、再 up 恢复） |
| H-04 | up preflight（按 `P21_SPEC` §4.2 必须实现）：列已存在时 up 失败并给出明确迁移状态提示（fail closed）；不重复 ADD、不破坏 checksum；迁移状态机行为不变。 | 迁移集成；手工模拟半应用列存在。 | 已执行·通过（p21-migration：列已存在/表缺失 up preflight fail closed，不破坏 checksum） |
| H-05 | 旧库 060 兼容：`p61Ready=false`；trip/list/shipments 读 `containerNo:null`、`trips[]` 仍出旧趟、摘要按 §4.3（有效趟但柜号 null→`—`）；筛选/搜索只匹配计划柜号；**首趟/后续开趟、保存、换车、确认的空柜号（未传/空/null）均按旧行为成功、不套计划默认**（计划柜号非空也一样）；**仅请求显式非空柜号写 → 409 `SCHEMA_NOT_MIGRATED` 中文提示、零写入**；不 500、不静默丢失；与 B-01 交叉覆盖四路径（显式/扫码/工作清单/确认自动）；**能力标志（T8 t20 F-01）：`/trips` 顶层 `containerReady=false`、`/shipments` 顶层 `containerReady=false`（060 旧库）；旧响应缺字段 default false；Web 据此不预填首趟计划值（与 C-05 交叉）**；**同车号换车交叉（T7R2-F02）：携带非空 `containerNo` → 先 409（schema 优先，即使同车号）；携带 `null`/空 → 422 `TRIP_VEHICLE_UNCHANGED`；未携带 → 旧 200 `unchanged`；均零写入**；旧库既有能力回归。 | `fixture('060_display_scheme')` 系列 API + E2E + DB 零写入断言；对照旧/新库；四路径首趟未传 + 显式 null + 显式非空；同车号 × containerNo（非空/null/未携带）交叉；`/trips`/`/shipments` 顶层 `containerReady=false`。 | 已执行·通过（真实 060 API 四路径不套计划默认/仅显式非空 409 零写入/同车号三态；T7 L2 API 152/152；T9 t37 真实 060 Web F-02 关闭；low R-01 全局 toast/R-02 见 §11） |
| H-06 | 更旧库（无 053）：`/trips` 既有 409；**`/shipments` 顶层 `containerReady=false`（旧响应缺字段 default false）**；列表 `trips:[]`/摘要 null/不 500；**`p61Ready` 先判 `p51Ready`/表存在，未 053 不执行 `SHOW COLUMNS`、不抛错**；所有柜号相关读路径/列表/筛选/导出在该旧库不 500；**无 053 库不评估 `p61Ready`/同车号优先级（`/trips` 既有 409）**；旧库读/写降级符合矩阵；不改旧行为。 | 现有旧库 fixture 测试 + API 断言（无 053 档）；`/shipments` 顶层 `containerReady=false`；日志无未捕获异常；无 053 调用不进入 p61Ready。 | 已执行·通过（p21-migration 052 fixture：p61Ready 先判 p51Ready、不 SHOW COLUMNS、trips:[]、/trips 409、/shipments false；边界：旧 052 Web 未验，T8 t29 R2-F-01 low 保留） |
| H-07 | 迁移链测试：§4.9 的 9 个文件在 060 down 前补 061 down（`p18-display-scheme.test.ts` 必须改）；动态 fixture 兼容；新增 P21 迁移测试覆盖 up/down/再 up/列/零回填/守卫/旧库 409；旧断言不删/不放宽。 | 单测/集成命令与记录；diff 核对；失败先证旧断言失效。 | 已执行·通过（9 迁移链测试补 061 down；T7 L2 migration 批 29/29；新增 4 个 P21 测试；旧断言未删/放宽） |
| H-08 | 契约/OpenAPI：生成物 `docs/api/openapi.json`/`ENDPOINTS.md` 重生成并包含新字段/查询/列表行字段；`openapi-schemas.test.ts` 通过或同步新断言；契约解析旧/新响应；无未审查的 schema 变化；文档/接口一致。 | `npm run openapi` + diff + 单测；契约测试。 | 已执行·通过（npm run openapi exit 0；openapi-schemas 受影响批次；docs/api 含 containerNo/containerReady/trips[]；T8 t39 生成物核对） |
| H-09 | 权限/路由/写链不变量：`routes.ts`/侧栏/权限挂载零 diff；无新增端点/写接口/权限点/角色；库存/流水/桶/状态机/审计动作集不变；`outbound_trip_vehicle_changes` 等表结构不变；不改端侧。 | 源码 diff + 计数 + 路由/API 清单；源码核对。 | 已执行·通过（T8 t39：routes.ts/侧栏/权限/审计动作/库存/流水/状态机零 diff；无新写接口/表；无新依赖） |

### 3.9 角色、旧能力、术语与回归

| 编号 | 验收判据（正向 / 负向） | 证据/方法 | 状态 |
|---|---|---|---|
| I-01 | 角色：admin/operator 均可读列表/预览/详情/导出、可使用搜索/筛选，并在允许的单据/趟次填柜号；operator 不获得 admin-only（撤销/更正/短关/批量撤销等）；历史只读单不开放；无新增 403/权限门禁；未登录/无权限仍按既有。 | 角色 E2E/API + 源码权限核对；operator/admin 两账号。 | 已执行·通过（边界：P21 未新增 operator 专项 E2E；admin/operator 隔离库凭据、T9 t27/t37 可读/导出与既有权限门禁、P21 无新权限点/角色；完整角色面留 L3） |
| I-02 | 旧 URL/旧参数/旧列 key/旧视图：无 `containerNo` 的 URL、旧筛选/排序/分页参数、旧保存视图/默认视图、`viewToken`/导出三范围、`kind`/列 key 行为保持；旧能力回归：列设置/默认视图/行预览/批量/状态 tabs/分页/导入导出/清点工作台/作业清单等不受损；R05 报表明细/流水既有 spec 不因本批被破坏（P21 不改其路径，作为回归）。 | 受影响既有 E2E 清单 + 定向回归（`web-lists`、`list-default-view`、`web-list-preferences`、`list-preview`、`web-exports`、`reports-*`/`reports-ledger` 等按实际清单）；旧 URL 手测/自动化。 | 已执行·部分（T7 L2 209/209 含 list-default-view/web-list-preferences/web-lists/list-preview/web-exports/p5-1-trips-plan/p5-2-owner-statements 等旧能力；边界：报表既有 spec（reports-*）未在 T7 L2 受影响清单运行，留 P20+P21 组合 L3） |
| I-03 | 术语：入出库业务范围（inbound/outbound/contracts `list-display.ts`）定向 grep/静态扫描「车牌」命中 0（主数据车辆档案/`vehicles`/`masterCopy.plate`/默认 placeholder 与历史文档除外）；**报表明细扩展列标签「车号」按 D7 用户确认结果执行（若 D7 不纳入，该项仅检查入出库范围，不判失败）**；柜号/车号字段标签/提示/错误/导出/aria 统一；既有测试定位器漂移按 `P21_SPEC` §9.2 更新。 | 定向 grep/静态扫描 + 文案表检查 + E2E；记录允许例外文件清单；D7 结果记录。 | 已执行·通过（T3/T8 静态入出库 0「车牌」；T9 t37 D7；report-fields 标签「车号」；残余 R-02 操作记录共享审计映射仍「车牌」low，不宣称所有页面零车牌） |
| I-04 | 边界不扩：不改 P20 报表/库存筛选区现状与结论；不改资料与配置组/系统管理组；PDA/小程序零 diff；计费/费用快照/打印/完整更正留痕零实现；不新增 UI 库/字体/图表库；不改车辆档案/导入模板「车牌」。 | 全批 diff/依赖/前后端目录核对；`apps/pda`/miniapp 零 diff；包依赖零新增；源码检索确认无 C/计费实现。 | 已执行·通过（T8 t39：无 C/计费/打印/更正实现；两组未启动；PDA/小程序零 diff；无新依赖/UI 库/字体；车辆档案保留车牌） |
| I-05 | 空态/错误/加载/禁用：列表/预览/详情/确认/趟次/导出在空、失败、加载、禁用、未知、历史只读、旧库等状态不显示假值/0/空白/内部值；错误有中文与重试/定位；不因新增 Popover/区块遮挡或改变行高/批量位移；不改变既有结果条/批量栏行为。 | E2E/失败注入/双宽截图 + DOM；列出场景与结果。 | 已执行·通过（T7 L2 用例 7/8/9/11 失败/未就绪/旧库/空；T9 t27/t37 空/错/加载/禁用/历史只读；无假值/库值） |
| I-06 | 文档/台账同步：P21_SPEC/ACCEPTANCE/DECISION_LOG P21/IMPLEMENTATION_PLAN/PRODUCT_MASTER/P15/WEB_UX/PAGE_REDESIGN/P5_1/LIST_DEFAULT_VIEW/MASTER_DATA/INBOUND_OUTBOUND_LIST_REDESIGN/TEAM_TEST_GOVERNANCE（§27 生效）的 P21 状态与内容一致；用户 2026-12-17 确认已登记（P21-19/P21-20）；未修改历史验收结论；未把「requirements 确认」写成「实现/验收/L3 通过」；未启动范围外改造。 | docs diff 逐文件核对；状态词检索（待执行/未实现/未通过；禁止验收通过/L3 通过断言）；引用链路可达。 | 已执行·通过（T10 closeout docs：P21_SPEC/ACCEPTANCE/DECISION_LOG/IMPLEMENTATION_PLAN/PRODUCT_MASTER/各规格/TEAM_TEST_GOVERNANCE/E2E_FLAKE_LEDGER/AUDIT_FINDINGS 同步；用户确认已登记；未把实现/验收/L3 写成通过；未启动范围外改造） |

### 3.10 视觉、1440/1280 与可访问性（实施后）

| 编号 | 验收判据（正向 / 负向） | 证据/方法 | 状态 |
|---|---|---|---|
| J-01 | 双宽视觉：1440×960 与 1280×800 真实构建下，入库/出库表单、列表、预览、详情、确认弹窗、发货记录、趟次记录、筛选/导出相关态均无页面横向滚动、无遮挡/重叠/截断关键字段；列表表内横滚正常、左右固定列/操作列可见；Popover 不溢出视口/不遮挡关键操作；不缩字号、不隐藏必要字段；不改变既有默认固定列/信息架构（入库 A/出库 B）。 | 1440/1280 截图 + 量测（scrollWidth/位置/DOM）+ 对照 P20 基线；存 `.local/evidence/p21-*/`。 | 已执行·通过（T9 t27+t37 双宽截图 137 张；aligned、0 principle gap；F-01 关闭；F-04 low acceptable；0 横滚；不缩字号/不隐藏字段） |
| J-02 | （D3 已确认 2026-12-17）表单/首屏几何：入库/出库表单 1440 三列/1280 两列；1280×800 第一行商品输入 top≤520px、bottom≤700px；吸底栏内容可用高度≥720px（栏高≤80px）；出库编辑/入库表单字段/车号柜号同行；详情 `object-facts`≤90、`OUTBOUND_OBJECT` foot/actions 等 P15 既有阈值复核；**详情顶部摘要紧凑策略（T8 review-t35 F-01 / T9 t37）：≤1280 对 >16 字符 `FactValue` 用 `OverflowText`（单行省略+完整 Tooltip+Esc/aria），1440 仍 >40 用 `OverflowText`、≤40 完整换行；仅 ≤1280 媒体查询生效、按字符长度阈值（非可视宽度）；`object-facts` ≤90 不变、不缩字号/不隐藏字段/不改标签项数；实测 1280 入库 76/出库 90、1440 入库 76/出库 90；64 字符 76/76、空 `—` 76、长 CJK 90/90；1280 省略项 focus Tooltip 全文/Esc、1440 20/19 字符无 `.ellipsis`；1281–1439 未单独实测（R-03 边界）**；若超阈值按 D3 处理（先 token/间距/布局，不缩字号/不隐藏；改阈值须用户批准）。 | 真实构建量测 + 截图；记录实际数字/前后对比；失败即 finding；含 1440/1280 双宽、focus/Esc/aria。 | 已执行·通过（T9 t37：1280 入库 76/出库 90、1440 76/90；64 字符 76/76、空 76、长 CJK 90/90；表单商品输入 1440 491–523/出库 487–519、1280 入库 405–437/出库 401–433；吸底 64/可用 736；边界 1281–1439 未测（R-03）） |
| J-03 | 可访问性 A1–A10（P20_SPEC §2.8 定义，适用项逐项记录）：A1 可见焦点环；A2 Tab 顺序；A3 焦点陷阱/Esc/回焦（Popover/确认/换车/列设置/抽屉）；A4 图标/触发器可访问名（含完整趟次 aria-label）；A5 对比度/token；A6 焦点归还/返回来源；A7 KPI/摘要链接 aria-label（适用处；无 KPI 的 P21 页面记 N/A 并说明）；A8 图表键盘替代（P21 无图表，记 N/A 并说明）；A9 表格/列设置/分页/行内操作/Popover 键盘；A10 证据与结论。负向：不得用「组件存在/单测通过」替代键盘实测；不得删断言、加 retries/fixme/放宽阈值。**验证方式沿用 P20 T12-F-04 裁决②：不新增专门键盘 E2E；一次性只读 probe + 手动键盘步骤 + 独立复验；既有键盘/焦点 E2E 回归。** | 键盘 probe/手动步骤 + DOM/aria/焦点记录 + 截图 + 既有自动化回归；逐项 N/A 须说明理由；报告 `.local/`。 | 已执行·通过（T9 t27/t37 a11y A1–A10 适用项 + T7 t33 运行态 probe；Popover/确认/换车/列设置 Esc/回焦/aria；F-03 BODY 哨兵 low；A7/A8 N/A；P20 T12-F-04 裁决②未新增键盘 E2E） |
| J-04 | 视觉证据与设计审计：截图须来自真实构建与隔离数据（非设计稿/旧图/伪造）；实现 1440/1280 关键态齐全；设计理念审计（列表/表单/详情/预览/弹窗；菜单/层级/密度/操作主次/组件语言）由非实现者执行，结论 `aligned`/`acceptable deviation`/`principle gap` 逐页记录；`principle gap` 阻断；不引入新 UI 库/字体/缩字号。 | `.local/evidence/p21-*/` 截图/量测；独立审计报告 `.local/p21-visual-audit.md`（如有）；结论只登记指针。 | 已执行·通过（T9 t27 fail → T3 t35 修复 → t37 pass：F-01/F-02 关闭、0 principle gap、无新增 medium+；报告 .local/evidence/p21/t9/visual-audit.md、visual-recheck.md；low 残余 R-01/R-02/R-03/F-03/F-04） |
| J-05 | 不伪造/L3 不预写：本文及实现验收记录不得出现未执行的通过结论；L3 是否执行、何时执行、在哪个候选 SHA 执行由用户确认；证据/数字只落 `.local`；`L3 通过 ≠ FL 关闭 ≠ 可合并`。 | 文档检索/评审；L3 台账/候选与用户确认记录。 | 已执行·通过（T10 closeout：L3 未执行/待组合候选 P21-20，本轮未跑测试/构建/L3；未验证项未写成通过；L3 结果只落 .local/p21-test-ledger.md 与用户报告） |

---

## 4. 迁移验收（专项）

### 4.1 执行项（实施/验证阶段；本文未执行）

1. 在隔离库构建 060 基线（`fixture('060_display_scheme')`），准备既有入库/出库/多趟/发货/库存/流水数据；记录结构/行数/关键指纹与历史趟次。
2. 应用 061：断言最新 `061_outbound_trip_container_no`；列类型/可空/无唯一/无索引；历史行新列 NULL；其它结构零变化；迁移文件数 122/61 组（实测）。
3. 写业务值后尝试 down：断言守卫拒绝、列/数据保留、错误文案；清空/用空值库再 down 成功、列消失、其它数据/指纹不变；再 up 恢复并断言。
4. 旧库未 061：只读/空柜号写/非空柜号写 409/列表/筛选/导出/发货记录/趟次读取按 `P21_SPEC` §4.3；**首趟未传/空/null 不套计划默认、成功 NULL；显式非空才 409**；核对零写入/不 500。
5. 迁移链测试更新与 `npm run openapi`（实施阶段）；对照旧断言证明变更原因，不能删断言/放宽。
6. 证据：`.local/evidence/p21-migration/`（输出/查询/fingerprint/测试报告），不进 Git。

### 4.2 阻断判据

- 历史柜号被回填/计划值被复制；down 在有数据时仍删列；旧库非空写静默成功或 500；**旧库首趟未传/空/null 被计划默认触发 409/阻断既有业务**；其它表结构/库存/流水数据变化；迁移文件计数与预期不符；仅 061 结构变化未达成；任何一条即阻断，不进入合并/验收。

---

## 5. 多趟与换车/历史/草稿场景清单（执行时逐条留证）

| 场景编号 | 数据/操作 | 预期（按 §P21_SPEC §3/§5/§6） |
|---|---|---|
| MT-01 | 计划 C1；显式开首趟（未传柜号） | 首趟 C1；计划 C1；审计 after containerNo C1 |
| MT-02 | 计划 C1；扫码/工作清单/确认隐式开首趟（未传） | 首趟 C1（与显式一致） |
| MT-03 | 计划 C1；首趟显式传 `null`/空 | 首趟 NULL，不带入 C1 |
| MT-04 | 首趟 C1 已建；改计划 C2 | 首趟仍 C1；计划 C2；无追溯 |
| MT-05 | 首趟确认 C1；新开第 2 趟未传 | 第 2 趟 NULL；不继承 C1/计划 |
| MT-06 | 首趟 C1 已清空为空；改计划 C2/重开确认 | 仍空；不被计划回填（新建首趟之前的状态） |
| MT-07 | 空车换车：旧趟 V1/C1；换 V2 传 C2 | 旧趟 cancelled 保留 V1/C1；新趟 V2/C2；计划不变；审计旧/新柜号 |
| MT-08 | 空车换车：未传 C | 新趟 V2/NULL；旧趟保留 C1 |
| MT-09 | 取消空趟 V1/C1；新开一趟 | 取消趟保留 V1/C1（C1）；新趟 NULL；不继承 |
| MT-10 | 确认第 2 趟传 C3 | 第 2 趟 C3；已确认第 1 趟 C1 不变；列表/发货/导出按 D1 |
| MT-11 | 保存当前趟仅 `containerNo`（lines 缺省；**仅 API 契约，不要求 Web 独立入口**） | 成功；更新柜号；status/行不动；旧“空保存”仍 422 |
| MT-12 | 已确认/取消趟 PATCH | 409 `TRIP_NOT_OPEN`；数据不变 |
| MT-13 | 已确认单改计划/数量/日期更正 | 不改变任何已确认趟柜号；计划/数量/日期规则照旧 |
| MT-14 | 历史单/旧库/legacy | 历史只读；061 前趟次/发货柜号 NULL；无 053 列表 `trips:[]`；不 500；非空写 409 |
| MT-15 | 同柜重复/部分空/多趟 | 允许；`trips[]` 逐趟保留；摘要/导出按 D1/D6；不配错 |
| MT-16 | 复制历史入库/草稿/编辑 | 复制清空；草稿保留；编辑回填；新建空；不残留旧模板值 |
| MT-17 | 第 1 趟确认后打开第 2 趟确认弹窗/切换/关闭重开 | 柜号为空；不残留 C1；输入失败保留；清空后不补计划 |
| MT-18 | 并发/幂等（同键/不同键/旧 revision） | 一成功一冲突/幂等回放；不产生重复/错写；零写入失败 |
| MT-19 | 同车号换车（**新库 `p61Ready=true`**）：当前趟 V1；请求 `vehicleNo=V1`，分别不带/带 `containerNo`（null/空/C2） | 不带→200 `unchanged`、不建新趟、不写；带（含空/null）→422 `TRIP_VEHICLE_UNCHANGED`、零写入、不静默丢弃；UI 拦截同车号并提示；改柜号走确认弹窗；旧库交叉见 MT-21 |
| MT-20 | 旧库 060 + 计划柜号 C1 非空；首趟未传/显式 `null`/显式 C2（显式/扫码/工作清单/确认自动四路径） | 未传/null→趟 NULL、成功、不套计划默认、不 409；显式非空 C2→409 `SCHEMA_NOT_MIGRATED`、零写入；旧库既有业务不阻断 |
| MT-21 | 旧库 060（`p61Ready=false`）+ 同车号换车：当前趟 V1；请求 `vehicleNo=V1`，分别携带非空 C2 / `null` / 空 / 未携带 | **非空 C2 → 先 409 `SCHEMA_NOT_MIGRATED`（schema 优先，即使同车号）**、零写入；**`null`/空 → 422 `TRIP_VEHICLE_UNCHANGED`、零写入**；未携带 → 旧 200 `unchanged`、不建新趟/不写；不返回 200 静默忽略非空柜号，不出现 500；与 H-05/H-06/B-05 一致 |

> 每条记录：API 请求/响应、DB 查询、UI 截图（必要时）、审计记录；MT-01–MT-21 全部覆盖，缺项不得签收。

---

## 6. 搜索/去重样本与核对表

| 样本 | 数据 | 搜索/筛选 | 预期 |
|---|---|---|---|
| SR-01 | 出库单 A：趟1 V1/C1、趟2 V2/C2（有效） | keyword `C1`；`containerNo=C1` | 返回 A 1 行；`total=1`；summary 只计 1 单；数量/重量不重复；导出 1 行；普通查询响应不含 `matchedTotals`（缺失正常） |
| SR-02 | 出库单 B：C1 被 2 个有效趟命中 | keyword/containerNo `C1` | B 1 行；`total=1`；导出 1 行；摘要按 D1（不同值计数）；不把两趟算成两单 |
| SR-03 | 出库单 C：仅取消趟 C9 | keyword/containerNo `C9` | 命中 C 1 行；摘要不含 C9（有效趟为空→回退计划值）；Popover/趟次显示已取消；total 1；导出按 D1/D6（若 D1 搜索含取消已确认） |
| SR-04 | 出库单 D：计划 C0，趟次 C1/C2 | keyword/containerNo `C0` | 能命中 1 行（计划 OR 趟）；摘要按有效趟 C1/C2，计划 C0 不作趟值；导出按有效趟 |
| SR-05 | 入库单 E：C7 / 另一单同 C7 | keyword `C7`；`containerNo=7` | 返回 E（及另一单）；部分匹配包含；每单 1 行；合计不重复 |
| SR-06 | 组合：出库单 A + 客户/仓库/日期 + `containerNo=C1` | 组合筛选 | 只有满足全部条件的记录；chips/URL/回填正确；保存/默认视图接受 `containerNo`；旧视图仍有效 |
| SR-07 | 特殊字符/空白 | keyword/`containerNo= ' % '` 等 | 按转义处理不 500；空/纯空白不生效；超长按契约 422 |
| SR-08 | 旧库 060 | 同上只按计划值 | 行为符合旧库矩阵；不 500；不拼 EXISTS |

> 每个样本记录列表行/`total`/`summary`/`statusCounts`/分页/导出文件；`matchedTotals` 仅在查询带 `productCodes`（+`productMode`）的商品反查组合时返回并核对 `documentCount`/匹配行，普通 `keyword`/`containerNo` 查询不返回该字段属正常。核对 DB 计数，不能只看 UI。

---

## 7. 导出样本与核对表

| 样本 | 出库单有效趟次 | 屏幕摘要/弹出 | 导出车号/柜号单元格 | 行数/数量重量 |
|---|---|---|---|---|
| EX-01 | 2 趟：V1/C1，V2/空 | 车号 `V1 等2辆`，柜号 `C1`；Popover 逐趟含第 2 趟空柜 | `第1趟 V1；第2趟 V2`；`第1趟 C1；第2趟 —` | 订单 1 行；数量/重量只累计一次 |
| EX-02 | 3 趟：全 V1/C1 | `V1`、`C1` | `第1趟 V1；第2趟 V1；第3趟 V1`；`第1趟 C1；第2趟 C1；第3趟 C1` | 订单 1 行；合计不随趟数增加 |
| EX-03 | 1 有效 V1/C1 + 取消 V2/C2 | 摘要仅 V1/C1；Popover 两趟（含已取消） | 有效导出 `V1`、`C1`（单趟无前缀）；取消不出现在导出单元格 | 订单 1 行；不把取消当有效 |
| EX-04 | 历史多趟（2 个有效 confirmed 趟：**V1/柜号 NULL、V2/柜号 NULL**；计划 C0） | 柜号 `—`（不显示 C0 作实发）；计划值在单据信息 | 车号 **`第1趟 V1；第2趟 V2`**；柜号 **`第1趟 —；第2趟 —`**（有效趟=1 时车号该值/柜号 `—`；无有效趟/仅取消趟回退计划值/`—`）；不出现 C0 作趟次柜号 | 订单 1 行；不猜测；全空多趟不合并成单个 `—` |
| EX-05 | 无有效趟；计划 V0/C0 | 显示计划 V0/C0 | 导出 V0/C0（空则 `—`） | 订单 1 行 |
| EX-06 | 1 有效 V1/空柜 | 柜号 `—` | 柜号 `—`（不用计划） | 订单 1 行 |
| EX-07 | 列设置隐藏柜号 | 列表无柜号列 | 导出无柜号列（沿用既有可见列导出行为） | 其余列/行集不变 |
| EX-08 | 导出中改趟次柜号 | — | 409 `EXPORT_VIEW_CHANGED`（不生成错误快照） | 提示刷新/重试；不静默换数据 |

- 同时验证入库导出（A-07）、`matched_lines` 固定字段、CSV/XLSX 一致、空值 `—`、表头/标签、无内部 ID；导出文件回读保存 `.local/evidence/p21-export/`。

---

## 8. 已有列设置/默认视图升级样本

| 样本 | 旧存储（升级前） | 预期 |
|---|---|---|
| UP-01 | 旧服务端列偏好：完整 order 0..n-1、含车号但无柜号 | 打开列表自动出现柜号列、位于车号后、可见、宽 160；其他列相对顺序/宽/固定/显隐保留；用户不重置；再次打开幂等 |
| UP-02 | 旧偏好：部分 order、仅保存宽度 | **仅对缺失 order 的 `containerNo` 按默认前驱（车号）插入并重编号 active 列**；其余缺省列（action/option、status/postingState 等）保持 legacy 相对顺序/位置；已有 `containerNo.order` 时整体原样 legacy（不再调整 action 等）；`hideInSetting` 不参与重编号；已保存宽度保留；新列插入正确；无重复/错位 |
| UP-03 | 旧偏好：用户重排/隐藏/固定车号 | 保留用户车号设置；柜号列仍按默认显示/不强制固定插入；不自动跟随车号固定/隐藏 |
| UP-04 | 旧 `b6b-list-views` 保存视图（旧列配置/旧筛选/车号条件） | 应用视图自动补柜号列、保留旧列设置与筛选；旧视图不被判失效；无需重建；可选重新保存新视图 |
| UP-05 | 旧 `b6b-list-default-view` 默认视图 | 进入页面默认仍生效；列自动补柜号；默认视图优先级/查找/清除/重命名/删除/失效自愈不回归；不自动改写默认存储；不写服务端偏好 |
| UP-06 | 保存含 `containerNo` 筛选的新视图/默认视图 | `KIND_KEYS` 接受；URL/刷新/重进恢复；chips 正确；旧 URL 无此参数仍正常 |
| UP-07 | 旧偏好/视图 + 无 `containerNo` 的旧 URL | 正常加载；不因新列/新参数失效；列自动补入 |
| UP-08 | 重置列设置/重置宽度 | 柜号列恢复默认（车号后、160、显示、不冻结）；其他列恢复既有默认；既有重置语义不回归 |

- 单测同时覆盖 `mergeColumns` 的显式/部分/无 order、**仅 `containerNo` 缺失 order 时按默认前驱（车号）插入并重编号 active 列、其余缺省列保持 legacy 相对顺序/位置、已有 `containerNo.order` 整体原样 legacy（不再调整 action 等）**、前驱隐藏/固定、`hideInSetting` 不参与重编号、幂等、空 saved、旧 key 缺失，以及 **`kind` 边界（仅 inbound/outbound 启用 containerNo 规则；audit/stock/6 报表保持原行为，D-10 回归）**；E2E 用 `addInitScript`/服务端 seed 预置旧偏好；记录浏览器 localStorage 与服务端偏好未自动改写。

---

## 9. L0/L1/L2/L3 计划与门禁（L3 未执行；L0/L1/L2 已执行）

### 9.1 分层

| 层级 | P21 计划 | 当前状态 |
|---|---|---|
| L0 静态预检 | 实现后 `npm run check:preflight`（typecheck + 文案扫描 + token + hover tooltip）；新增文案零禁用词/零裸值；迁移 OpenAPI 等按实际 | **已执行·通过**：T7 L2 `check:preflight` exit 0（`t7/l2/preflight.log`）；T3/T6R/T2 各轮 preflight 亦 exit 0；P21 最终日志含显式 `exit_code` |
| L1 影响 E2E | 按 `tests/e2e/impact-map.json` 与合同定向 spec 集；新增/改名 spec 先同步映射；无映射 fail closed；`contracts`/`pages`/`components` 映射 `all` 时使用用户确认的定向清单并记录，不把子批当 L3 | **已执行·通过**：T7 L2 受影响面 **43 spec / 209 tests 首跑通过**（`retries=0`、`workers=1`；A 57 / B1 48 / B2 40 / C 57 / D 7；`t7/l2/e2e-batch-*.log`）；23 个改动 spec 全部包含 |
| L2 批次收口/实现门禁 | `npm run build` + 定向 API/单测 + L1 受影响 E2E；迁移加 up/down/再 up、旧库首趟未传/空/null 不套计划默认、仅显式非空 409、历史空值/指纹/结构核对；视觉双宽截图与设计审计（非实现者）；验证/评审 findings 关闭 | **已执行·通过**：T7 L2 pass（t34；最终 HEAD `48397fd8`、产品/测试字节 `a557b326`；`preflight`/`build` exit 0；Web 单测 **112/112**；API **152/152**；E2E **209/209**；dist 163 files / 8,135,149 bytes / index `1a39dfbd…` / 聚合 `15dc8c88…`）；T9 视觉 t37 pass；T8 终审 t39 pass；无失败/无 flaky/无重试 |
| L3 合并门禁 | P20 未执行组级 L3 与 P21 L3 在 **P21 最终候选（P21-20）** 合并执行；候选 = `master@73dd6d86` + P20 累计代码 + P21 柜号实现/测试 + 全部 P20/P21 closeout docs；用户已提前授权 P21 完成后直接执行、无需再次询问；在候选 SHA 上完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别执行、分别记录、分别判定；`retries=0`、`workers=1`、独立临时库；清端口/`maozhi_test_*`）；通过条件/例外按治理与 P21-20，**不预写通过** | **未执行**（待 P20+P21 组合候选 L3，用户 2026-12-17 已提前授权直接跑；closeout docs 入候选后执行；结果只落 `.local/p21-test-ledger.md` 与用户报告；本文件不预写通过） |

### 9.2 发布单元与例外

- P21 的 A+B 纳入**同一个 P21 发布/验收单元**（用户确认书要求）；不按 A/B 各自合并/验收。
- **L3 安排（用户 2026-12-17 已确认并提前授权，P21-20）**：P20 未执行的组级 L3 与 P21 L3 **合并**，在 P21 最终候选 SHA（= `master@73dd6d86` + P20 累计代码 + P21 柜号实现/测试 + 全部 P20/P21 closeout docs）上统一执行一次完整 L3；**用户已提前授权 P21 完成后直接执行该组合 L3，无需再次询问；合并/推送/预览重建仍需用户另行明确批准**。资料与配置组/系统管理组未启动、不纳入本次组合候选；P20-33 原「P20+资料与配置组+系统管理组」组合范围按用户 2026-12-17 调整/延后，旧行保留并注明；P20 单独组级 L3 仍未执行。P21 不把 P20 的冻结状态/既有 FL 例外（如 FL-09）自动作为 P21 例外。
- **本次组合候选**（P20+P21）的构成、证据绑定（P20/P21 各自分支结论不互相替代）、P21 触及 P20 已验面的补验、FL 例外按 P21-20 与 `TEAM_TEST_GOVERNANCE` 执行；任何例外不得自动延续。
- 三个结论分离：L3 是否通过（SHA/命令/数字/分别判定）、FL 是否可归因/关闭（台账）、是否可合并（用户批准+验收+证据）；互不替代。合并/推送/预览需用户明确批准；不自行 merge/push/重建预览。
- **键盘验证边界（与 T7-F10/P20 口径一致）**：沿用 P20 T12-F-04 裁决②——P21 **不新增专门键盘 E2E**；由非实现者（T7/T9 或合同指定）以一次性只读 probe + 手动键盘步骤逐项记录 A1–A10 适用项并独立复验；既有键盘/焦点 E2E 保留回归；若实施/评审要求新增键盘 E2E，须用户/队长批准并登记原因。C-07/J-03 按此执行。

### 9.3 失败处理与测试纪律

- 失败先冻结 trace/error-context/截图/JSON 报告/API 日志到 `.local/evidence/p21-l3/<轮次>/`（不进 Git），分类 产品/测试/环境/共享状态；缩小到单 spec→单用例→`--repeat-each=5` 并记录通过数；`repeat5`/重试通过不覆盖首次失败，不得据此关闭 FL 或宣称通过。
- 产品/测试/环境修复都必须落新提交（新 SHA），在**新 SHA** 上重做完整（组级）L3，不只重跑失败 spec；同 SHA 同条件只允许一次常规 L3；每批默认最多 2 次、第 3 次须队长/用户批准并登记原因（若用户确认的发布单元规则另有规定，按其执行）。
- 测试代码修改先证明旧写法稳定失败或规格已变更；禁止删断言/加固定 sleep/retries/fixme/放宽阈值；旧能力/旧断言先保留并通过再补新断言；测试改动与产品改动同等评审/登记；首跑失败/重试通过登记 `E2E_FLAKE_LEDGER` P21 段（实现阶段）。`impact-map` 先行。

---

## 10. 入口、出口与停止条件

### 10.1 进入实现/验收的前置

- [x] 本规格与验收方案经 T7/T8 独立评审/round-2 复评与窄复核 pass（requirements 文档；见 `review-t7-r2.md`/`review-t8-r3.md`），无未关闭 blocker/high/medium
- [x] 用户确认 P21 方案、范围 A+B、迁移 061、D1–D7（全部按建议，2026-12-17，P21-19）与 C/计费不做边界
- [x] 用户明确 L3 发布单元/候选安排：P20 未执行 L3 与 P21 在 P21 最终候选合并执行；用户提前授权 P21 完成后直接执行（2026-12-17，P21-20）
- [x] 实现/验证/评审按派发合同执行：W1/W2 实现（T2/T3/T6R）、T7 L2（t34）、T9 视觉（t27→t35 修复→t37）、T8 各评审与终审（t39）；均已记录（§11）
- [x] 隔离库/数据/端口/证据路径与清理：仅一次性隔离库（`maozhi_test_*`/`maozhi_test_p21*`），T9 临时库已 DROP、端口已释放；证据只落 `.local/evidence/p21/`；未写常驻预览/开发/生产库

### 10.2 P21 通过的必要条件（均需证据，本文不预写结论）

1. A/B 验收矩阵、迁移专项、多趟/搜索/导出/列偏好/角色/回归/视觉/可访问性全部执行并留证；未关闭 findings 为 0（或经用户批准登记例外的明确残留）。
2. 迁移 061 只在隔离/候选环境按流程应用；列/零回填/守卫/旧库首趟未传/空/null 不套计划默认、仅显式非空 409、历史空值/指纹与结构核对通过；其他表/库存/流水不变。
3. 计数/迁移/路由/权限/写链/无新增依赖与范围不变量实测符合；无 C/计费实现。
4. L2 的 preflight/build/定向测试/L1/视觉与独立评审完成；若已执行 L3，其候选 SHA/命令/原始数字/主套件/目录套件分别记录且符合用户确认的通过条件；**不得以 L2 代替 L3，不得以 L3 代替独立评审/视觉/验收**。
5. 验收记录（实现阶段）如实写明代码/构建/测试/视觉/未验证项；未验证项不写成完成；历史验收不改写；合并/推送/预览另需用户批准。**截至 T10 closeout：第 1–4 项的实现/L0–L2/独立评审/视觉已执行并记录；完整 L3 未执行（§9 表），须在 P20+P21 组合候选上执行；未最终验收。**

### 10.3 停止/阻断条件

- 需要新增/修改迁移 061 之外的迁移/表/列/索引/写链/路由/侧栏/权限/角色/UI 库/字体/依赖/端侧能力；需要计费/费用快照/打印/完整更正机制；与用户确认书或本规格冲突无法裁定；需要降低覆盖/删断言/放宽阈值才能通过；旧库数据被回填/破坏；库存/流水/有效量/权限/历史只读被改变；需偏离已确认 D1–D7 而未获用户批准（含 D3 改阈值/缩字号/隐藏字段）。出现任一 → 停止实施，保留证据并报告队长/用户，不自行扩范围。

---

## 11. 证据与报告要求（实施/验证时）

- **P21 实现/验证/评审/视觉执行结果（2026-12-17 T10 closeout 归集）**：
  - **T7 L2（t34）pass**：报告 `.local/evidence/p21/t7/l2.md`，证据 `.local/evidence/p21/t7/l2/`；最终 HEAD `48397fd8`（L2 期间仅 docs-only 提交，产品/测试字节 = `a557b326`）；`check:preflight` exit 0；`build` exit 0；Web 单测 **112/112**；API 定向 5 批 **152/152**（P21 14 + affected 29 + migration 29 + trip-shipment 57 + extra 23）；E2E 受影响面 **43 spec / 209 tests 首跑通过**（A 57 / B1 48 / B2 40 / C 57 / D 7，`retries=0`、`workers=1`、0 failed/flaky）；`p21-container-w2` **11/11**；`inbound-list-toolbar` **3/3**；dist **163 files / 8,135,149 bytes / index `1a39dfbd…` / 聚合 `15dc8c88…`**。边界：真实 060 Web 由 T9 t37 证据；T7 L2 的真实 060 为 API fixture，Web 旧库用例 9/11 为受控 mock；未跑完整 test/完整 E2E/目录套件/L3。
  - **T9 视觉（t27 fail → T3 t35 修复 → t37 pass）**：报告 `.local/evidence/p21/t9/visual-audit.md`、`visual-recheck.md`，证据 `t9/`（t27 105 张截图 + t37 32 张）；F-01（1280 详情摘要 >90）与 F-02（旧库 409 迁移提示）**关闭**；1280/1440 入库 76/76、出库 90/90；真实 060 首趟空默认/空提交 200/显式非空 409 迁移原因/输入保留/重试/换车迁移 409；0 principle gap；无新增 medium+；low 残余 **R-01/R-02/R-03/F-03/F-04**（不阻断，见下）。
  - **T8 各评审与终审（t39）pass**：报告 `.local/evidence/p21/t8/final-review.md`、`review-t14/t15/t16/t17(Round 2)/t22/t31/t35.md`；无 open blocker/high/medium；范围/不变量/证据一致性/残余核对通过；可交 T10 closeout 并按 P21-20 在 closeout docs 入最终候选后执行组合 L3。
  - **实现/修复报告**：T2 `t2/backend.md`；T3 `t3/web-forms.md`、`t3/web-lists.md`、`t3/visual-fix.md`；T6R `t6r/columns-autoadd.md`、`preview-extra.md`、`a11y-escape-fix.md`；T1 `t1/container-registry.md`、`spec-shipment-entry.md`、`compact-facts.md`；FL-05 诊断/复验 `t7/fl05-diagnosis.md`、`t7/fl05-f03-recheck.md`。
  - **残余/边界（不写成已关闭/已通过）**：R-01 真实 060 显式非空 409 时全局 `ErrorNotifications` 仍弹通用「该单据已被修改，请刷新后重试」（模态内迁移原因正确；T9 t37 low）；R-02 出库详情「操作记录」仍显示「车牌」（`apps/api/src/features/audit/changes.ts:48` 共享审计映射；T8 t39 裁决按现有 D7 枚举范围作 low residual，不宣称所有页面零「车牌」，如需合并前解决须另立按动作上下文修复并复验）；R-03 1280 紧凑阈值 16 已由 T1 补记规格，1281–1439 未测边界；F-03（antd Modal Tab BODY 哨兵）/F-04（列表长值单元格省略，完整在 aria/Popover/导出）low；T8 t36 F-02（F-01 自动化未断言 1440 精确 76/90、ChangeVehicleDialog 迁移无独立 E2E）/F-03（`serverMessage /未应用\s*061/` 维护性）/F-04（T3 报告措辞）；T8 t29 R2-F-01 旧 052 Web 未验；T7-T33-O1 outbound 保存视图菜单 Esc 后焦点回触发偶发；T3/T7 low（`ContainerNoField` 失焦 trim 不触发草稿 `onValuesChange`、共享组件位于 `features/inbound`、无独立 PATCH 仅柜号 Web 入口、草稿 PATCH 不带 containerNo、无新增专门键盘 E2E）；P20 既有 F03-05/F03-09。**L3 未执行；061 未应用到任何常驻/预览/开发库**（常驻 `maozhi_preview_ee33f6c8441a55c0` 仍 060、无 `container_no`；061 仅测试临时库且已清理）；C（打印/计费/费用快照/按柜收费/完整更正留痕）不做；资料与配置组/系统管理组未启动；P20-32 不变。
  - **执行证据边界**：78 行状态依据 T7 L2/T9/T8/T2/T3/T6R 报告与日志（含 `exit_code`）；旧 052 Web、报表既有 spec 回归、P21 operator 专项 E2E、导出期间改柜号 409 注入 E2E、UI 64/65 单独断言为未单列/覆盖边界；1281–1439 未测；L3 主/目录数字与结论只落 `.local/p21-test-ledger.md` 与用户报告。
- 路径：`.local/evidence/p21-*/`（截图、量测、数据脚本、失败冻结、导出回读、迁移演练）与 `.local/p21-test-ledger.md`（已建立）；不进 Git。
- 验收记录（本文件即执行记录）：`docs/P21_ACCEPTANCE.md` §3 已按证据逐项更新，§11 归集执行结果/残余；本文不写最终验收/L3 通过。不得用「全部 pass」替代逐项证据。
- 设计理念审计：由非实现者在 L3 前/视觉验收前执行；逐页 `aligned`/`acceptable deviation`/`principle gap`；`principle gap` 阻断；截图/量测不替代功能/API/单测证据。
- 证据必须可复现：命令、SHA/分支、隔离库名/快照、浏览器版本、视口/DPR/zoom/字体、数据场景、结果/耗时/退出码；无法同数据的原型只作设计参考，不作为 P21 绑定验收证据。
- **命令日志须显式记录 `exit_code`（T8 t20 F-02）**：L0/L1/L2/L3、定向测试、迁移演练与评审/验证日志尾部或测试台账必须记录 `exit_code=0`/非 0；仅有 pass/fail 计数或报告声明不足以作为收口证据；失败日志与证据必须冻结保留。
- **残余/收口观察（T8 review-t35 F-03/F-04，low；T1 2026-12-17 登记，不改代码）**：**F-03** 061 迁移 409 的 Web 映射依赖 `serverMessage` 匹配 `/未应用\s*061/`，文案变化时可能退回通用提示（后续可同步映射或考虑同时识别 `SCHEMA_NOT_MIGRATED` 码）；真实 060 与换车迁移 409 已由 T9 t37 复验通过（F-02 关闭），此为维护性观察。**F-04** T3 报告“与既有 049/057 页面按 serverMessage 识别迁移口径一致”的措辞不精确；后续收口统一表述为“参照其展示中文迁移原因的目标；061 按 409 + serverMessage 识别”，本轮不改 T3 报告/代码。T9 t37 low residual R-01（全局通知仍显示通用冲突）/R-02（出库操作记录仍显示「车牌」）未在本轮处理、未关闭；R-03（1280 紧凑阈值 16）已补记到 §6.6/J-02。
- **列序残余/验证说明（T8 review-t42 T46-F-03 low；T1 2026-12-17 登记，不改代码）**：active 列重编号 `0..n-1` 与 `hideInSetting` 列保留默认 order 极端情况下可能同号（自 P21 t16 起存在；t42 未新增/未恶化）；ProTable 同号时按配置顺序稳定排序，当前可见相对顺序未变；若未来要求严格隔离编号另立规则/测试，不阻断。**验证口径**：T46-F-01 文档已按 t42 实现同步（§6.4/T-10/UP-02/L289）；T8 review-t42 已核对 t42 单测 11/11、b6b repro（`candidateTail=legacyTail`、action order 21）与 legacy 对照；最终 b6b/相关 E2E 实际列序与 L3 R2 由 T7/T10 按各自记录执行/判定，本文不预写通过。
- 历史验收记录（P18/P19/P20 等）不改写；P21 结论单独登记；任何对外报告区分「requirements 方案」「实现完成」「构建/定向测试」「L3」「视觉/可访问性」「用户验收」「合并/推送/预览」。

---

## 12. 不做的验收项（明确不纳入；不得据此判失败或声称完成）

- 计费模块、费用快照、按柜收费、计费预留字段/规则/页面/接口；打印模板；完整更正机制/柜号更正留痕（修改前/后、原因、人/时间等）；已生成费用单/已结算柜号处理（C 后续）。
- 新增路由（含隐藏）/侧栏/权限点/角色；新增写接口/写链；新增表/列（除 061）/索引/唯一约束；改库存/流水/有效量/状态机/确认口径/审计动作。
- 筛选控件拖动手柄/筛选宽度偏好保存；柜号排序键/按趟排序；强制冻结柜号列；行展开式趟次表；新增独立「趟次」列；按趟拆行导出；独立发货明细导出；`matched_lines` 叠柜号；导出字段多选面板。
- 新增出库复制入口；出库历史复制；PDA/小程序端侧功能/改造/验收；移动端 ≤767 验收（仅不破版）；历史单据迁移/补造柜号；报表/月单/对账/库存明细柜号口径改造（报表明细仍计划柜号；仅按 D7 改标签）。
- 资料与配置组/系统管理组改造；P20 库存筛选/报表整改重做；既有 FL 例外自动沿用；自动 merge/push/重建常驻预览；设计稿当验收证据；无证据/重试碰绿。
- 不新增专门键盘 E2E（沿用 P20 T12-F-04 裁决②，以一次性只读 probe + 手动步骤 + 独立复验替代；既有键盘 E2E 保留回归）；不按陈旧 P8「导出仍含完整字段」改变当前可见列导出行为或现有 `web-exports.spec.ts`；不将共享 `snapshotText`/`detailValue`/`text.missing` 改为只适配柜号（详情空柜号仅局部渲染 `—`）。
- **P21 实现/收口核对（T8 t39）**：以上不做项均未实现；无 C/计费/打印/完整更正；两组未启动；PDA/小程序零 diff；061 仅测试临时库、未应用常驻/预览库。

---

## 13. 修订记录

- 2026-12-16（T1，requirements/方案阶段，docs-only）：新建 P21 验收方案；依据用户确认书、T2/T3 方案与 `P21_SPEC`，建立 A/B 验收矩阵（字段/入库/多趟/表单/列表/预览/详情/搜索/导出/迁移/旧库/角色/回归/视觉/可访问性）、迁移专项、多趟样本、去重/导出/列偏好样本、L0–L3 计划、入口/停止条件与证据要求。**未执行任何验收/测试/迁移，未写通过结论；D1–D6 当时待用户确认（D7 在 round 1 追加）；L3 安排当时待用户确认；当前未开发（2026-12-17 已确认，见下条）。**
- 2026-12-16（T1，requirements 修订 round 1，docs-only）：按 T7/T8 findings 修订——旧库首趟不套计划默认（B-01/H-05/C-05 交叉）、导出可见列为既有行为/不按陈旧 P8 改现有测试（G-01/G-03/G-06/EX-07）、历史全空多趟导出 `第N趟 —` 唯一期望（G-04/EX-04）、`matchedTotals` 仅商品反查组合（F-04/SR-01/§6）、详情单据信息空柜号局部 `—` 不改共享 helper（E-03/E-04/E-07）、D1–D7 依赖行标注与验收分组前缀说明、审计 B-13、trip-summaries D-09、同车号换车与 PATCH-only UI 边界（B-05/C-06）、跨页列偏好 D-10、键盘边界（C-07/J-03/§9.2）、p61Ready 未 053 防抛错（H-06）。**仍未执行任何验收/测试/迁移，未写通过；D1–D7 当时待确认；未开发（2026-12-17 已确认，见下条）。**
- 2026-12-16（T1，requirements 修订 round 2 低风险收口 / T8 R2-F-01 + T7 R2 low，docs-only）：T8 R2-F-01 修复（P21-18 回到决策表内、无孤立 `+`）；T7R2-F01 补 `master-search-vehicle`/`master-option-columns` 漂移；T7R2-F02 旧库+同车号+`containerNo` 优先级（非空先 409 schema 优先 / `null`空 422 / 未携带旧 200；B-05/H-05/H-06/MT-19/MT-21）；T7R2-F03 D-06 证据改功能 E2E + 键盘 probe/手动步骤（不新增专门键盘 E2E）；T7R2-F04 EX-04/样例 D 收紧确定车号柜号导出；报告 `.local/evidence/p21-requirements/spec-revision-r2.md`。T7 round-1 findings 关闭（`review-t7-r2.md` 复评 pass）；T8 round-1 findings 关闭（`review-t8-r2.md` 仅格式 residue → 修复后 `review-t8-r3.md` 窄复核 pass）。**评审 pass 仅为 requirements 文档评审，不代表用户确认/验收通过；D1–D7 与 L3 当时待用户确认；仍未执行任何验收/测试/迁移，未开发（2026-12-17 已确认，见下条）。**
- 2026-12-17（T1，用户确认登记，docs-only）：用户确认 **D1–D7 全部按建议**（`DECISION_LOG` P21-19）；确认 **P20 未执行的组级 L3 与 P21 L3 在 P21 最终候选（`master@73dd6d86` + P20 累计代码 + P21 柜号实现/测试 + 全部 P20/P21 closeout docs）合并执行**，用户提前授权 P21 完成后直接执行、无需再次询问（P21-20）；资料与配置组/系统管理组未启动、不纳入本次组合候选；合并/推送/预览重建仍需用户另行明确批准。**验收条目仍全部「待执行」；未写验收/L3 通过；实现尚未完成；本轮未改产品/测试/迁移、未跑测试/构建；未 commit/push；报告 `.local/evidence/p21-requirements/confirmation-2026-12-17.md`。**
- 2026-12-17（T1，P21 实现期收口 / T8 t20 F-01+F-02，docs-only）：`P21_SPEC` §4.5/§4.6 补记 `containerReady` 只读能力标志（`TripList`/`ShipmentList` 顶层，新库 061 true、060 旧库 false、未 053 `/trips` 409/`/shipments` false、旧响应缺字段 default false；Web 用 `useTrips`/`useShipments` 的 `data.containerReady` 控制旧库首趟不预填）；B-01/B-12/C-05/H-05/H-06 补 true/false 与旧库首趟不预填交叉断言；§11 与 `TEAM_TEST_GOVERNANCE` §27.4 记录日志显式 `exit_code`（F-02）。**不改变旧库首趟不预填口径；验收条目仍全部「待执行」，未写通过；本轮未改产品/测试/迁移、未跑测试/构建；未 commit/push；报告 `.local/evidence/p21/t1/container-registry.md`。**
- 2026-12-17（T1，P21 实现期收口 / T25-F-03，docs-only）：澄清 §5.4 草稿保存 PATCH——Web 趟次草稿保存未编辑柜号时可不携带 `containerNo`（缺省=保持服务端当前值）；Web 确认提交始终携带 `containerNo`（trim/空→null），API 确认未传仍保持当前趟值；不新增 Web 仅改柜号入口；B-03/B-04/C-06 补对应验收（全部仍「待执行」）；未改产品/测试/迁移、未跑测试/构建、未 commit/push；报告 `.local/evidence/p21/t1/spec-shipment-entry.md`。
- 2026-12-17（T1，P21 实现期收口 / T8 review-t35 F-01 + F-03/F-04，docs-only）：`P21_SPEC` §6.6 补记详情顶部摘要紧凑策略（仅 ≤1280 媒体查询对 `FactValue` >16 字符用既有 `OverflowText`：单行省略+完整 Tooltip+Esc/aria；1440 仍 >40 用 `OverflowText`、≤40 完整换行；`object-facts` ≤90 不变、不缩字号/不隐藏字段/不改标签项数；按字符长度阈值、非可视宽度；1281–1439 未单独实测）；J-02/E-03/E-04 补双宽实测与边界（1280 入库 76/出库 90、1440 入库 76/出库 90；64 字符 76/76、空 `—` 76、长 CJK 90/90；1280 focus Tooltip 全文/Esc、1440 20/19 字符无 `.ellipsis`）；§11 记录 T8 review-t35 F-03（serverMessage 文案耦合为维护性观察）/F-04（T3 报告措辞观察）及 T9 t37 R-01/R-02 未关闭、R-03 已补记。**验收条目仍全部「待执行」，未写通过；未改产品/测试/迁移、未跑测试/构建、未 commit/push；报告 `.local/evidence/p21/t1/compact-facts.md`。**
- 2026-12-17（T10，最终 closeout，docs-only）：按 T7 L2（t34）、T9 视觉（t27/t37）、T8 终审（t39）与 T2/T3/T6R/T1 证据更新 §3 验收矩阵 **78 行**为实际执行结果（已执行·通过/已执行·部分）并逐项给证据指针/数字；顶部状态、§0、§1.2（计数/迁移/结构/路由/页面实测）、§9（L0/L1/L2 已执行·通过；**L3 未执行，待 P20+P21 组合候选 P21-20，用户 2026-12-17 已提前授权直接跑**）、§10.1/§10.2、§11（执行结果/残余/边界）、§12 与 §13 同步；记录 T7 L2 pass、T9 视觉 pass（F-01/F-02 关闭；R-01/R-02/R-03/F-03/F-04 low）、T8 终审 pass；**不写最终验收通过、不写 L3 通过、不写合并/推送/预览已批准**；未改产品/测试/迁移、未跑测试/构建/L3、未 commit/push；报告 `.local/evidence/p21/t10/closeout.md`、台账 `.local/p21-test-ledger.md`。
- 2026-12-17（T1，L3 前文档同步 / T8 review-t42 T46-F-01/F-03，docs-only）：`P21_SPEC` §0.8/§6.4/T-10 同步为「`mergeColumns` 仅对入出库缺失 order 的 `containerNo` 按默认前驱（车号）插入并重编号 active 列；其余缺省列（action/option、status/postingState 等）保持 legacy 相对顺序/位置；已有 `containerNo.order` 时整体原样 legacy；`hideInSetting` 不参与重编号」；`P21_ACCEPTANCE` UP-02/L289 同步，§11 记录 T46-F-03（active 与 hideInSetting 默认 order 可能同号的既有边界、不阻断）与 verification 说明（T8 review-t42 单测/repro；最终 E2E 列序与 L3 R2 由 T7/T10 按记录判定，不预写通过）；D-03/D-10/旧视图/默认视图 key/schema/优先级不变。**未改既有验收执行状态，未写 L3/验收通过；L3 仍按 P21-20；未改产品/测试/迁移、未跑测试/构建、未 commit/push；报告 `.local/evidence/p21/t1/l3-column-order-doc.md`。**
- 本文件与 `P21_SPEC` 同步修订；任何后续用户确认/评审修订在此追加，不删除历史。
