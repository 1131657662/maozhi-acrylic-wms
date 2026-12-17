# P21 入出库柜号功能优化 · 需求规格与实施方案（P21_SPEC）

> 状态：**实现/独立验证/评审/视觉完成：A+B 已实现（迁移 061、API/契约/Web）；T7 L2 pass（t34）、T9 视觉 pass（t37，F-01/F-02 关闭）、T8 终审 pass（t39）；**L3 R1 已执行·未通过（`d2c3340b`；P21-23）；修复 `36f7483b`（T8 t42–t45 pass、T7 t51 定向 pass、五项定向关闭）；完整 L3 R2 待新候选（用户 2026-12-17 已提前授权直接跑）**；FL-09/FL-20 保持 OPEN、例外须用户针对组合候选明确批准；未合并、未推送、未重建预览；未最终验收、不写验收/L3 通过。** 本轮 T10 R1 收口只改 docs 与 `.local` 报告/台账，未改产品代码/测试/迁移、未运行迁移/测试/构建/L3、未 commit/push；L3 数字/结论只落 `.local/p21-test-ledger.md` 与用户报告。
>
> 批次：**P21（入出库柜号功能优化）**。如用户另有批次编号，仅统一替换文件名与章节标题，不改变业务内容。
>
> 起点：P20 冻结分支 `47ca3862`；P21 分支 `codex/p21-container-number`（当前主工作区，requirements commit `1d32b800`）。P21 不改写 P20 的规格、验收与收口结论；按用户 2026-12-17 与 `DECISION_LOG` P21-20，P20 未执行的组级 L3 与 P21 L3 在 P21 最终候选合并执行；原 P20-33「P20+资料与配置组+系统管理组」组合范围相应调整，资料与配置组/系统管理组未启动、不纳入本次组合候选（P20-33 旧文保留并注明）。
>
> 依据：用户 2026-12-16《入出库柜号功能优化——业务需求确认书》（`.local/requirements/p21-inbound-outbound-container-number.md`）；T2《数据库/接口/契约/迁移方案》（`.local/evidence/p21-requirements/db-api-plan.md`）；T3《Web 页面布局/交互/影响范围方案》（`.local/evidence/p21-requirements/web-layout-plan.md`）。T2/T3 为方案输入，存在差异处在本文冻结；冻结结果见 §0、§4–§7、§11；T7/T8 评审/复评/窄复核 pass，用户 2026-12-17 已确认 D1–D7（P21-19）并提前授权 P20+P21 组合 L3（P21-20），实现按派发合同执行。
>
> 配套：[P21_ACCEPTANCE.md](P21_ACCEPTANCE.md)（验收方案与执行记录；78 行已按证据更新，L3 R1 未通过/修复 `36f7483b`/L3 R2 待新候选）、[DECISION_LOG.md](DECISION_LOG.md) P21 段、[IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) P21、[PRODUCT_MASTER.md](PRODUCT_MASTER.md) P21。
>
> 计数与迁移基线：保持 **40 path / 15 hideInMenu / 23 侧栏（2/2/6/7/3/3）/ 7 报表**；唯一迁移 **061**（`061_outbound_trip_container_no`，只加 `outbound_trips.container_no`），完成后迁移 **122 个文件 / 61 组 / 最新 061**；不新增路由、侧栏、权限点、角色、写接口或新 UI 库/字体。

---

## 0. 结论摘要

1. **柜号字段**：`containerNo`，界面上称「柜号」；选填、≤64 字符、自由输入、自动去首尾空格、不校验国际集装箱编号格式、允许重复、无唯一约束、不参与库存计算/库存键/流水/成本/计费。空值在界面与导出柜号单元格统一为 **`—`**；历史数据保持为空，不猜测、不补造。
2. **入库**：一张入库单一个柜号，落在既有 `inbound_receipts.container_no`（017），为单据表头级；无新增字段，无逐行/逐趟柜号。
3. **出库**：一张出库单可有多个趟次，**每趟独立一个柜号**，唯一落点为 `outbound_trips.container_no VARCHAR(64) NULL`（唯一迁移 061）。`outbound_orders.container_no` 保留为**计划柜号**；`outbound_shipments` 不加列（经既有 `trip_id` 1:1 读取趟次柜号）。
4. **多趟写入规则**：首趟创建时（仅 `p61Ready=true`）在未显式给值时带入当时计划柜号；**旧库 `p61Ready=false` 不套用计划默认**（缺省/空/null→NULL，仅请求显式非空值 409）；显式空值可覆盖为空；后续新增趟次默认空；每趟确认时保存该趟实际柜号；换车只影响新趟、旧趟保留原记录；同车号换车不创建新趟，携带 `containerNo` 时显式 422 而不静默丢弃；修改当前趟不覆盖已确认趟次；已确认/已取消趟次不可直接改；计划柜号修改不追溯已有趟次。已确认单据不开放柜号直接修改，完整更正留痕属 C 后续。
5. **表单**：入库/出库的柜号从「补充信息」移到车号旁常驻；补充信息删除重复柜号输入、摘要提示与自动展开触发；草稿/回填保留，新建空白与复制历史入库清空；出库确认弹窗与趟次/换车弹窗车号与柜号相邻，首趟/新趟默认值按 §5 规则；出库新建/编辑按确认书只保留「收货人」，移除 owner 侧重复的「送货人」输入（D2）。
6. **车号文案统一**：入库/出库单据的表单、列表、预览、详情、发货记录、趟次、筛选、导出与报表明细扩展列统一显示「车号」；内部字段 `vehicleNo` 不改名；车辆主数据档案页面仍称「车牌」（档案对象本身），不被本批改名。
7. **列表**：入库/出库各新增独立「柜号」列（键 `containerNo`，屏幕默认宽 160，紧随车号列（车号 140）之后；默认显示、不强制冻结；可调宽/调序/固定/显隐/偏好/导出）。出库车号与柜号单元格支持多趟摘要 + 完整查看：`tripVehicleSummary`/`tripContainerSummary` 由共享纯函数生成，悬停/聚焦/点击用 `trips[]` 展示逐趟对应（含状态），不配错、不只展示最后趟、不隐藏；摘要口径与空值规则见 §6（D1）。
8. **已有列设置/默认视图**：不改列 key、`WEB_LIST_VIEW_SCHEMA_VERSION`、`b6b-list-views`/`b6b-list-default-view`/`list-preferences` 结构；在 `mergeColumns` **仅对缺失 order 的 `containerNo` 按默认前驱（车号）插入并重编号 active 列**（已有 `containerNo.order` 时整体原样 legacy；其他缺省列保持 legacy 相对顺序/位置；`hideInSetting` 不参与重编号）自动补入柜号列并保留用户原有列宽/顺序/固定/显隐；旧保存视图与默认视图走同一合并，不要求用户重置（D1/D6 关联；实现细节 §6.4）。不新增/改变筛选控件拖动手柄或个人筛选宽度偏好保存。
9. **搜索与筛选（B）**：顶部 `keyword` 匹配单号 + 柜号；高级筛选新增独立 `containerNo`（包含匹配，完整/部分均可）；出库匹配计划柜号 OR **任意趟次**柜号（含已取消趟）。用 `EXISTS` 子查询，不 JOIN、不倍增；多趟命中同一单只出现一次，`total`/`summary`/`statusCounts`/导出不重复；`matchedTotals` 仅在商品反查组合（`productCodes` + `productMode`）响应中返回，普通 `keyword`/`containerNo` 查询不返回该字段。UI 补齐回填、chips、URL、保存视图/默认视图 `KIND_KEYS`。
10. **导出**：导出列沿用当前**可见列**（**基线实现已是可见列导出**，柜号列可见才导出，列设置隐藏即不导出；P8「导出仍含完整字段」为陈旧文本，本批仅做文档对齐，不改现有行为/测试；**D6 已确认（2026-12-17）：维持既有可见列导出 + 多趟完整文本/屏显差异**）。出库多趟仍**一张订单一行**，数量/重量只累计一次；车号/柜号单元格按**有效趟次**的趟次编号展开完整对应文本（例：`第1趟 浙B23456；第2趟 浙A11111`、`第1趟 TGHU7654321；第2趟 —`）；空值 `—`；历史多趟全空柜号也按各有效趟 `第N趟 —` 列出（单有效趟才为 `—`，无有效趟才回退计划值/`—`）；`matched_lines` 固定字段不变。
11. **本批范围 A+B 同批统一验收；C 后续**：打印模板、计费/费用快照/按柜收费、完整更正/留痕机制不做（计费预留用户未定，明确不设计、不实施）；**A+B 已实现（W1/W2，最终 HEAD `48397fd8`，产品/测试字节 `a557b326`）；C/计费/两组未做；未最终验收。**
12. **状态**：实现/独立验证/评审/视觉完成（T7 L2、T9 t37、T8 t39 报告见 §13 与 `.local/evidence/p21/`）；**L3 R1 已执行未通过（`d2c3340b`）；修复 `36f7483b`（T8 t42–t45 pass、T7 t51 定向 pass、五项定向关闭）；完整 L3 R2 待新候选**；FL-09/FL-20 保持 OPEN（例外须用户针对组合候选明确批准）；未合并/未推送/未重建预览；未最终验收；061 未应用任何常驻/预览/开发库；P20 未验收；资料与配置组/系统管理组未启动、不纳入本次组合候选。

---

## 1. 范围与边界

### 1.1 用户确认的阶段划分

| 阶段 | 范围 | 本批处置 |
|---|---|---|
| **A** | 数据库趟次柜号（061）、接口/契约、表单、列表、详情、快速预览、发货/趟次记录、导出 | **本批实现并验收** |
| **B** | 顶部综合搜索、高级筛选独立柜号、多趟次柜号查询（含去重与合计） | **本批一起实现并验收**（A+B 同一个 P21 发布/验收单元） |
| **C（后续专项）** | 打印模板、计费模块/费用快照/按柜收费规则、完整更正机制与柜号更正留痕 | **不在本批**；只登记为后续，不设计、不落库、不写占位 UI/路由/表/字段 |

> 用户 2026-12-16 明确：第十节「未来计费模块预留」本次不用管（未定）；A+B 可分期开发验证，但纳入同一个入出库优化批次统一验收。故本规格的「本批」= P21 的 A+B；C 与计费预留均不进入本批设计与验收。

### 1.2 本批范围清单（FR）

| 编号 | 范围 | 说明/落点 |
|---|---|---|
| FR-01 | 柜号字段规则 | 选填、≤64、trim、自由输入、不校验 ISO、可重复、不参与库存（§2） |
| FR-02 | 入库一单一个柜号 | 表头 `inbound_receipts.container_no`；表单/列表/预览/详情/搜索/导出（§2/§5–§7） |
| FR-03 | 出库每趟一个柜号 | 趟次 061 + 确认/换车/取消/计划隔离（§3/§4） |
| FR-04 | 出库表头计划柜号保留且独立 | `outbound_orders.container_no`；首趟创建初值；不追溯（§3/§4） |
| FR-05 | 车号术语统一 | 入出库业务界面/导出/报表明细扩展列表头；车辆档案保留「车牌」（§2.2） |
| FR-06 | 表单布局与柜号移动 | 柜号移至车号旁；补充信息删重复/摘要/自动展开触发；其他折叠/校验不变（§5） |
| FR-07 | 实际发货确认与趟次登记/换车 | 车号+柜号相邻；首趟/后续默认值；换车重填保留旧趟；防弹窗值残留（§5.4/§5.5） |
| FR-08 | 列表列与多趟摘要/完整查看 | 独立柜号列；已有偏好/默认视图自动补列；`trips[]` + 摘要 + Popover（§6） |
| FR-09 | 快速预览/详情/发货记录/趟次记录 | 车号旁柜号、多趟完整对应、顶部摘要常驻、空值 `—`（§6.5–§6.7） |
| FR-10 | 复制/草稿/回填 | 新建空白空、复制历史入库清空、草稿保留、编辑回填、新趟默认空（§8） |
| FR-11 | 搜索与筛选（B） | 顶部 keyword + 高级 `containerNo`；完整/部分/组合；EXISTS 任意趟；去重；UI 链路（§7） |
| FR-12 | 导出 | 可见列选择、柜号列、订单一行、按趟对应、数量重量不重复、空值 `—`（§7.4） |
| FR-13 | 旧库/旧数据/旧 URL/角色回归 | `p61Ready` 降级；历史空不回填；无新权限；旧能力/参数/列 key 保持（§4.3/§9/`P21_ACCEPTANCE`） |
| FR-14 | 修改与留痕边界 | 沿用现有权限/锁定；不开放已确认直接修改；完整更正/留痕 C 后续（§8） |

### 1.3 明确不做（P21 全批边界）

1. **计费相关全部不做**：计费模块、费用快照、按柜收费、按柜计费判断、计费预留字段/页面/接口/规则均不设计、不实现（用户未定）。
2. **C 后续不做**：打印模板；完整更正机制与柜号更正留痕字段（修改前后、所属单据/趟次、修改人/时间/原因）；已生成费用单/已完成结算的柜号处理（无计费模块，不设计）。已确认单据不开放柜号直接修改。
3. **不做新写链/新写接口**：不新增路由（含隐藏）/侧栏/权限点/角色；不新增表，不改 `outbound_shipments`/`outbound_orders`/`outbound_trip_vehicle_changes`/库存表/流水表结构；不新建 outbound 专用柜号历史表；不改库存计算、有效量、确认/撤销/更正/审计写入口径。
4. **不改筛选区拖动手柄/筛选宽度偏好**：沿用 P20-32 边界，不新增筛选控件拖动手柄、个人筛选宽度偏好保存/跨设备同步；**表格列的既有调宽/列偏好继续支持**（用户确认书 §4），二者不混淆。
5. **不强制冻结新列**：柜号列默认不固定；不改既有默认固定列（序号/单号/状态/操作等）。不做「柜号」排序键（`sortBy` 不新增 `containerNo`）。
6. **不新增 UI 库/字体/依赖**；不缩小字号、不隐藏必要字段/功能、不降低断言；不引入新图标库/绘图库。不重做列表信息架构（入库 A / 出库 B）。
7. **不新增/复制出库入口**：出库当前无复制历史单入口，本批不新增；入库复制模板保留其余字段规则，仅清空柜号。
8. **不改报表/月单/对账/库存明细的柜号口径**：`reports/normalize.ts` 仍取表头 `container_no`（出库为计划柜号）；P21 不改报表读模型/统计；仅按 §2.2 调整报表明细扩展列 `vehicleNo` 的显示标签（**D7 已确认（2026-12-17）：纳入本批；车辆主档案/`vehicles` 保留「车牌」**）。
9. **不扩端侧**：PDA、微信小程序不改动、不验收（只保证 Web + API 兼容不破坏既有报文；不新增端侧柜号能力）。
10. **不启动资料与配置组/系统管理组改造**；不改 P20 相关库存筛选/报表代码与 P20 历史结论；不改历史验收记录（`P18_ACCEPTANCE`/`P19_ACCEPTANCE`/`P20_ACCEPTANCE` 等）。
11. **不做**：按趟拆行导出、独立发货明细导出、`matched_lines` 导出叠柜号列、导出字段多选面板、按柜号统计/查询库龄/计费、移动端适配验收、历史单据迁移/补造柜号。
12. **不改变既有库存/单据边界**：柜号字段不在任何库存/成本/账期判断里；多货主/角色/权限/历史只读规则不变；无「供应商」、不展示货主编码。

### 1.4 必须守住的不变量

- 页面计数：**40 path / 15 hideInMenu / 23 侧栏（2/2/6/7/3/3）/ 7 报表**；`routes.ts`、侧栏、权限点相对 P20 冻结基线零 diff。
- 迁移：仅 061 一列；P21 后 **122 文件 / 61 组 / 最新 061**；up/down/旧库行为按 §4；历史零回填；不删除/修改任何既有迁移文件。
- 写链：无新增写接口/路由；库存、流水、桶、有效量、单据状态、短关/撤销/更正、审计动作集**零语义变化**；仅既有 trips/shipments 命令增加可选 `containerNo` 并在同事务/同幂等键内写入。
- 契约：`webOutboundRowSchema`/`webInboundQuerySchema`/`webOutboundQuerySchema` 仍为严格 schema；新增字段后端/前端/契约同一版本发布，旧字段/旧参数/旧列 key 不删除、不改语义；`WEB_LIST_VIEW_SCHEMA_VERSION` 不变。
- 列偏好/保存视图/默认视图：key、结构、schemaVersion 不变；旧偏好/旧视图自动补列并保留原设置；新列过期导出按既有 `viewToken`/`rowToken` 语义（柜号变化触发 `EXPORT_VIEW_CHANGED` 属正确行为）。
- 权限：admin/operator 权限与入口不变；operator 可查看/筛选/导出并在允许的单据上填写柜号；admin-only 动作不放开。
- 角色/文案：界面不显示内部 ID/UUID/库值；车辆字段在入出库业务范围内零「车牌」；空柜号界面/导出统一 `—`；不改变其他字段空值口径。

---

## 2. 术语、字段与通用业务规则

### 2.1 柜号字段规则（冻结）

| 编号 | 规则 |
|---|---|
| CN-01 | 字段业务名「柜号」，接口字段统一 `containerNo`（camelCase）；数据库列 `container_no`；不复用/不改名其他字段。 |
| CN-02 | 选填。表单不设必填星号；空/纯空白等价于未填写；保存为空时归一为 `null`，不得存空字符串。 |
| CN-03 | 最大长度 64 字符（按去除首尾空格后的值计），前端输入限制 `maxLength=64`，服务端 schema 校验 `trim().max(64)`；超过时前端不接收（或以既有校验提示），服务端 422 校验失败，不截断后保存。 |
| CN-04 | 自由输入，不强制国际集装箱编号（ISO 6346）格式，不做校验器/校验和/前缀白名单；输入非法格式的普通字符串也可保存。 |
| CN-05 | 自动去除首尾空格（frontend 提交前 trim，API 统一 trim）；中间空格保留；不折叠大小写、不做归一化唯一键。 |
| CN-06 | 允许重复：跨单/跨趟/同单多趟同柜号均可保存；无唯一约束/唯一索引。 |
| CN-07 | 不参与库存：不进入库存键、库存数量/重量、有效实发、桶、流水、成本、关账、计费判断；不因柜号产生库存写入或校验。 |
| CN-08 | 作为独立业务字段保留，供列表/详情/预览/导出/搜索/按趟追溯使用；本批不做按柜号统计/计费判断。 |
| CN-09 | 历史数据保持为空：061 不 UPDATE、不回填、不复制表头计划柜号到历史趟次；历史单据/历史发货记录的空柜号显示 `—`，不猜测、不补造。 |
| CN-10 | 空值展示：界面（表单只读态、列表、Popover、预览、详情、发货记录、趟次记录）统一 `—`；导出柜号相关单元格统一 `—`；不得出现空白、`null`、内部值或「历史未记录」；其他字段的既有空值展示不改。 |

### 2.2 术语与车号文案统一（D7 边界）

1. **柜号**：入出库单据、出库趟次、确认弹窗、发货记录、趟次记录、筛选/导出/预览/详情一律「柜号」。出库「表头计划柜号」在详情「单据信息」等易混处使用「计划柜号」标签，与各趟「柜号」语义分开；新建/编辑出库表单字段仍称「柜号（选填）」（按用户确认布局）。
2. **车号**：入库、出库业务范围内，车辆字段的标签、表头、提示、错误、筛选、导出、详情、预览、发货确认、发货记录、趟次记录统一为「车号」。归入本范围的文件/文案至少包括：
   - 入库/出库 copy 表与车号输入辅助文案（`将新建车牌` → `将新建车号` 等；主数据车辆档案除外）；
   - 出库列表列头、列表预览、详情对象、发货确认弹窗、发货记录、趟次当前/历史、换车弹窗、筛选标签与提示、空/错误提示；
   - `packages/contracts/src/list-display.ts` 出库 `vehicleNo` 标签、`report-fields.ts` 的 `report-details` 扩展列 `vehicleNo` 标签（仅显示标签；不改报表查询/数据/统计）。
3. **不统一为「车号」的地方**：车辆主数据档案页面（`/master-data?tab=vehicles`）、`masterCopy.plate`、`vehicles` schema、`VehicleInput` 默认 placeholder 等车辆档案自身仍称「车牌」；内部字段名 `vehicleNo`、数据库列 `vehicle_no` 不改；历史验收/历史规格中的旧表述不回写（新增 P21 取代指针）。
4. **「本次车号」**：出库实际发货确认弹窗可使用「本次车号」作为限定标签；其含义和字段仍是车号，不出现「本次车牌」。其他业务界面统一「车号」。
5. **导入/导出/模板**：入出库列表导出只改表头/字段标签；不修改车辆档案导入模板与字段配置中的「车牌」术语（主数据档案范围）。
6. **已确认（2026-12-17，D7）**：报表明细扩展列标签纳入本批（名称统一「车号」；车辆主档案/`vehicles` 保留「车牌」）。这项不影响 `report-details` 对出库柜号仍展示计划柜号的口径（§7.5）。

### 2.3 入库柜号（一单一个）

- 入库登记表头 `containerNo` 选填；创建入库 `POST /inbound` 既有 `containerNo` 字段与 `inbound_receipts.container_no` 落点不变（017 已有）；服务端 trim/空→null/≤64；无唯一约束。
- 一张入库单只有一个柜号，不随行、不随托盘/包/批次拆分；行级无柜号字段。
- 表单：从补充信息移到车号旁（§5.2）；草稿/回填保留；复制历史入库新单清空（§8）；空白新单不预填。
- 列表/预览/详情/导出/搜索/筛选：按表头柜号（§6–§7）；空显 `—`。
- 入库无服务端「编辑」接口（沿用现状）；草稿与表单编辑不改变现状；不新增入库编辑接口。

### 2.4 出库计划柜号与趟次柜号的关系（原则）

- `outbound_orders.container_no` 是单据表头的**计划柜号**，保留现有新建/编辑行为与语义；`outbound_trips.container_no` 是**每一趟的实际/当前柜号**。
- 两者独立：计划柜号只在「创建首趟且未显式给柜号」时作为初值带入一次（**且仅 `p61Ready=true`；旧库不套计划默认，见 §3.2/§4.3**）；之后修改计划柜号**不追溯**任何已创建/已确认趟次；趟次确认/修改也**不写回**计划柜号。
- 历史趟次（061 前，含 053 从历史发货记录铸出的已确认趟次）`container_no` 为 NULL；即使同一单据的计划柜号非空，也**不回填**。
- 同一张单允许不同趟不同车号/柜号，也允许部分趟有、部分趟无，允许重复；本批不设置「同单柜号唯一」。
- 出库表头计划柜号在列表行 `containerNo` 字段保留（兼容旧消费者）；新列表「柜号」列的**展示/导出值**按 §6/§7 从趟次派生，不直接等同计划柜号。详见 §6.2。

---

## 3. 多趟次出库规则

### 3.1 权威实体与趟次身份（沿用 053）

- `outbound_trips` 是出库实际发货趟次的权威实体；`outbound_shipments.trip_id` 与趟次 1:1（`p51_shipment_trip_once`）。本批不改变趟次身份、状态机（`loading` / `weight_pending` / `confirmed` / `cancelled`）、趟号递增、一单同时最多一个活动趟、锁定/幂等/事务。
- 柜号随趟次保存：对 `loading` / `weight_pending` 可保存/修改；`confirmed` 后不可改（既有 `TRIP_NOT_OPEN`）；`cancelled` 保留原值、不可改。柜号不引入新的趟次状态或状态转换。
- 发货记录 `outbound_shipments` 仍由既有 `trip_id` 关联读取趟次柜号；不在 `outbound_shipments` 复制柜号列；如未来 C 阶段需要独立快照再另评。

### 3.2 写入与默认值矩阵（冻结）

| 场景/命令 | 计划柜号 `outbound_orders.container_no` | 趟次柜号 `outbound_trips.container_no` | 说明/错误 |
|---|---|---|---|
| 新建/编辑出库单（`POST /outbound`、`PATCH /outbound/:id`、`PATCH /outbound/:id/plan`） | 按现有权限/校验写入；trim、≤64、空→null；`editShipmentPlan` 的空串归一为 null（R-08 修复） | 不创建、不修改任何趟次 | 计划修改不追溯已有趟次；已确认/终态按现有锁定；不开放已确认单据直接改 |
| 首趟创建（`trip_no=1`，无论显式 `POST /outbound/{id}/trips` 还是扫码/工作清单/确认时自动开趟） | 不变 | 若请求显式给 `containerNo`（含显式 `null`/空）→ 归一后使用；若**未传** → **仅在 `p61Ready=true` 时**取当时计划柜号（trim；空→null）；**旧库 `p61Ready=false` 时缺省即 NULL，不套计划默认** | 所有首趟创建路径一致；不因后续计划变化更新；**旧库：未传/`null`/空→NULL 成功、不 409；仅请求显式非空柜号→409**（§4.3） |
| 后续趟次创建（`trip_no>1`） | 不变 | 未传 → null；显式非空 → 使用；显式空 → null | 不继承上一趟或计划柜号 |
| 保存当前趟（`PATCH /outbound/{id}/trips/{tripId}`） | 不变 | 未传 `containerNo` → 保持；`null`/空 → null；非空 → trim 后保存；`lines` 可缺省（出现时仍 `min(1)`；§4.4） | 仅 `loading/weight_pending`；不影响其他趟；空保存（既无 lines 也无 containerNo）422；`status` 只可随 lines 提交 |
| 确认本趟（`POST /outbound/{id}/shipments` 或 `/confirm`） | 不变 | `containerNo` 未传 → 保持该趟当前值；`null`/空 → 清空该趟；非空 → 设为本趟实际柜号；同事务写入**本次确认的趟次** | 只更新本次趟；不覆盖其他已确认趟；`vehicleNo` 与趟次不一致仍 409；若本次自动创建首趟，`p61Ready=true` 时先按首趟默认再应用本次输入，**旧库不套计划默认** |
| 换车（`POST /outbound/{id}/trips/{tripId}/vehicle`） | 不变；既有车号回写单头规则不变 | 不同车号：旧趟置 `cancelled` 并保留原车号/原柜号；新趟用请求 `containerNo`，未传/空 → null。**同车号：不新建趟；请求未携带 `containerNo` → 保持既有 200 `unchanged`；携带 `containerNo`（含空/null）→ 422 且不写** | 仅空趟可换；新趟不继承旧柜号/计划柜号；换车弹窗拦截同车号并提示；同车号 + `containerNo` 返回 422 `TRIP_VEHICLE_UNCHANGED`「车号未变化，请直接修改当前趟柜号」、不静默丢弃、零写入；`outbound_trip_vehicle_changes` 不加列 |
| 取消空趟（`POST /outbound/{id}/trips/{tripId}/cancel`） | 不变 | 原值保留，不删除、不清空 | 既有空趟校验不变 |
| 重新开始新一趟（第一趟确认后） | 不变 | 默认 null；显式输入才写入 | 同「后续趟次」；确认后、下一趟前无活动趟时由确认/作业按既有机制创建 |
| 复制历史出库单（当前无入口） | 若未来支持：新单柜号清空 | 新单无趟次；不复制历史趟次/柜号 | 本批不新增复制入口 |
| 历史/旧库 | 历史计划柜号原值保留 | 061 前所有趟次 NULL；不复制计划值、不猜测 | 读取空显示 `—`；不要求回填 |

> **首趟默认的精确语义**：默认只发生在**趟次创建**这一刻；`containerNo` 请求缺省（`undefined`）且 `p61Ready=true` 时才取计划值；显式 `null`/空字符串表示「不要带入」，结果为空。已存在的首趟若其柜号已被清空，之后修改计划或重新打开弹窗不得自动补回（不得用计划值覆盖已保存的空值）。首趟之后所有新建趟次默认空。
>
> **旧库（`p61Ready=false`）例外（冻结）**：任何首趟创建路径（显式 `POST /trips`、扫码/工作清单隐式开趟、确认自动开趟）都**不应用计划默认**；请求未传/`null`/空 → 趟次柜号 NULL、按旧行为成功（不 409、不阻断既有业务）；只有请求**显式给出非空** `containerNo` 才在事务写入前 409 `SCHEMA_NOT_MIGRATED`。确认弹窗在旧库也默认空（§5.4），不得预填计划柜号导致误触发 409；旧库上计划柜号非空并不等于用户要写趟次柜号。**旧库 + 同车号换车同时命中时**：请求携带**非空** `containerNo` 先 409 `SCHEMA_NOT_MIGRATED`（schema 优先，即使同车号）；只有 `containerNo` 未传或为 `null`/空时才进入同车号 422/旧 200 分支（§4.4）。

### 3.3 多趟与确认/换车/取消/已确认保护

- **每趟确认保存实际车号+柜号**：确认只写入当前被确认的 `tripId`。若请求同时带 `tripId` 与 `containerNo`，必须只写该 `tripId`；不得写同单其他趟。
- **换车保留旧趟**：不同车号的空车换车将旧趟置 `cancelled` 并保留旧车号/旧柜号，同时创建新趟（默认空柜号，可显式填）；旧趟记录在详情「趟次记录」与列表完整查看中可按状态看到。
- **同车号换车**：不创建新趟；请求未携带 `containerNo` 时保持既有 200 `unchanged`（兼容旧客户端）；请求携带 `containerNo`（含 `null`/空）时返回 422 `TRIP_VEHICLE_UNCHANGED`、中文提示「车号未变化，请直接修改当前趟柜号」，零写入、不静默丢弃输入。Web 换车弹窗对同车号直接拦截并给同一提示；当前趟柜号编辑走确认弹窗（§5.4/§5.5）。
- **取消不丢**：手动取消空趟同样保留柜号；不将旧趟柜号用于新趟。
- **修改当前趟不覆盖历史**：`PATCH`/确认/换车均只作用于指定趟；任何操作都不得 UPDATE 其他趟的 `container_no`。对已确认/已取消趟的 `PATCH` 返回既有 409 `TRIP_NOT_OPEN`；确认命令不会改写已确认趟（`finishTrip` 仅更新 `loading/weight_pending` 的条件不变）。
- **计划柜号不追溯已有趟次**：修改计划柜号后，已存在的首趟/后续趟保持原值；只有之后新创建的首趟（若尚未存在，且 `p61Ready=true`）才使用新的计划值；旧库始终不套计划默认。已确认单据的编辑锁定规则不变。
- **已确认单据修改**：不开放柜号直接修改；不新增已确认单据柜号编辑权限；既有数量更正/业务日期更正/撤销不等同于柜号更正，不能借其修改柜号。完整更正留痕（修改前后、所属单据/趟次、人/时间/原因）与计费快照属 C 后续。
- **历史只读单**：历史来源单（`source_id` 等）继续不可开趟/编辑；仅可按既有规则读取；柜号空值显示 `—`。

### 3.4 后端口径：哪些地方绝不能读取柜号参与计算

`resolveActualLines`、`validateOverages`、`validateBucketActuals`、`shipmentStockChanges`、`postInventory`、`postOutboundBuckets`、`settleStatus`、`resolveConfirmTrip` 的车号校验、`assertShipmentOrder`/锁定规则、库存/流水/月单/对账计算均**不读取 `containerNo`**。柜号只写入 `outbound_trips.container_no` 并出现在读取/审计/列表/导出/搜索。

---

## 4. 数据库、接口、契约与迁移方案

### 4.1 数据模型（唯一推荐落点）

```
outbound_trips.container_no VARCHAR(64) NULL    -- 新增（061）
outbound_orders.container_no VARCHAR(64) NULL   -- 既有（017），保留为计划柜号
inbound_receipts.container_no VARCHAR(64) NULL  -- 既有（017），一单一个
```

- **唯一**需改结构：`outbound_trips` 增加一列 `container_no VARCHAR(64) NULL`。**不**给 `outbound_shipments` 加列（经既有 `trip_id` 1:1 join 读取），**不**建新表，**不**改 `outbound_orders`/`inbound_receipts`/`outbound_trip_vehicle_changes`/库存/流水表。
- 列约束：可空、无唯一、无索引、无 CHECK、不设默认值；与应用层 trim/≤64 一致，不依赖数据库截断；历史行 NULL。
- 不建索引的依据：现有 `p51_trip_order_status(order_id,status)`、`p51_trip_order_no(order_id,trip_no)` 足以支持按单批量取趟；柜号查询为 `%...%` 包含匹配，单列索引帮助有限；L2 用 EXPLAIN/耗时核对，若后续量级证明需要另立批；本批不加入 061。
- `outbound_shipments` 发货记录读取：`shipments/read.ts` 现有对 trips 的 `LEFT JOIN` 在 `p61Ready` 时增加 `t.container_no`，`items[]` 增加 `containerNo`；历史/旧库返回 null。`outbound_shipments.vehicle_no` 仍来自发货记录实际车号，不变。
- 相关表不改：`outbound_trip_vehicle_changes` 不加柜号（换车旧/新柜号由两趟记录本身承载）；`outbound_trip_date_corrections` 不扩柜号；`outbound_plan_changes*`/`outbound_pending_items`/`outbound_line_closures` 不变。

### 4.2 迁移 061：文件、登记、up/down 与守卫（方案，不落盘）

- 文件：`apps/api/migrations/061_outbound_trip_container_no.up.sql`、`061_outbound_trip_container_no.down.sql`。
- up SQL（草案）：`SET SESSION lock_wait_timeout=5; ALTER TABLE outbound_trips ADD COLUMN container_no VARCHAR(64) NULL;`。不改列顺序（不写 `AFTER`）；**不执行 UPDATE/INSERT/DELETE**；不建索引/约束；不回填历史。
- down SQL（草案）：`SET SESSION lock_wait_timeout=5; ALTER TABLE outbound_trips DROP COLUMN container_no;`。守卫在 `migrate.ts` 回退循环中、执行 down SQL **之前**内联：若 `SELECT id FROM outbound_trips WHERE container_no IS NOT NULL LIMIT 1` 有结果，抛错 `拒绝回退：出库趟次已有柜号数据，禁止删除`；包含 `cancelled` 趟次。不得用 `guardedTables`（此迁移没有新表；`outbound_trips` 行多寡不是 061 业务证据）。
- `migrate.ts`：`migrations` 数组登记 `061_outbound_trip_container_no`（`guardedTables: []`）；在 up 前增加轻量 preflight（若 `outbound_trips.container_no` 已存在则报 `拒绝迁移 061：outbound_trips.container_no 已存在，请检查迁移状态`，防手工半应用；最终函数名/位置由实现与评审确认，行为必须 fail closed）。不修改既有 053/054 等迁移文件。
- 幂等/状态机沿用 `schema_migrations` checksum；不在本批引入新迁移框架。
- 预计迁移计数：P21 后 **122 个 SQL 文件 / 61 组 / 最新 061**（起点 120/60/060）。验证为实施阶段动作，本 requirements 阶段不执行。

### 4.3 旧库兼容：`p61Ready`（未应用 061）

- 在 `apps/api/src/db/schema-support.ts` 新增独立 readiness（建议名 `p61Ready`，缓存风格沿用现有 readiness；**不并入 `p51Ready`**，负结果复查）。检测 `SHOW COLUMNS FROM outbound_trips LIKE 'container_no'`。**必须先判 `p51Ready`/确认 `outbound_trips` 表存在**；未 053 的旧库直接返回 false、不执行 `SHOW COLUMNS`（避免表不存在抛错/500）；任何 `p51Ready=false` 的调用点不得依赖 `p61Ready`；若仍执行列探测，必须把表/列不存在按 false 处理并缓存，不得 500。
- 行为矩阵：

| 能力 | 有 053、未 061（`p51Ready=true, p61Ready=false`） | 未 053（更旧） |
|---|---|---|
| `GET /outbound/{id}/trips`、`/{tripId}` | 正常；`containerNo: null`（SQL 不选该列） | 既有 409 `SCHEMA_NOT_MIGRATED`，不变 |
| `GET /web/lists/outbound` | 正常；`trips[]` 按趟返回且 `containerNo:null`；摘要：无有效趟=null，有有效趟=柜号 `—`；计划 `containerNo` 照旧 | 正常；`trips:[]`、摘要 null（不查 trips） |
| `GET /outbound/{id}/shipments` | 正常；item `containerNo:null` | 正常；item `containerNo:null`（现有分支） |
| 首趟创建（计划柜号非空）：请求未传/`null`/空 | **不应用计划默认**；趟次柜号 NULL；按旧行为成功；显式开趟/扫码/工作清单/确认自动全部同；不 409、不阻断既有业务 | 既有行为（无计划默认可套） |
| 开趟/保存/换车/确认：柜号为空（未传/空/null） | 正常，旧行为；不引用新列；**首趟未传不取计划柜号** | 既有行为；首趟未传亦不取计划 |
| 开趟/保存/换车/确认：请求显式非空柜号（含首趟、含同车号换车） | **409 `SCHEMA_NOT_MIGRATED`**，中文提示「当前数据库未应用 061，趟次柜号暂不可用；请先完成迁移」；在事务内任何写入前失败、零写入（**优先于同车号 422**） | 409 |
| 出库 `containerNo` 高级筛选 / `keyword` | 仅匹配表头计划柜号（不拼 EXISTS 子查询），结果完整不误导 | 同左（017 后） |
| 出库 `trips[]`/摘要/柜号列/导出 | 正常降级（null/`—`），不 500；列表「柜号」列按 §6 规则（有有效趟但柜号 null → `—`，无有效趟 → 计划值） | `trips:[]`；显示计划值/`—` |
| 旧数据（含 053 回填 confirmed 趟次） | 保持 NULL，不复制计划值，不猜测 | — |

- 读 SQL 必须按 `p61Ready` 分支拼列；`tripSelect`/`loadTrip`/`tripList`/`tripDetail`/`tripSummaries`/`shipments/read.ts`/`web-lists/outbound.ts` 全部覆盖；读路径不得因缺列 500。建议提供 `tripSelect(ready)`/统一 row→Trip 映射减少分支漂移，最终实现方式由评审确认。
- **发布顺序**：要求先应用 061 再启用柜号录入；旧库在未迁移时仍可继续既有业务：**不套首趟计划默认、缺省/空/null 写 NULL 成功、仅显式非空柜号 409、不静默丢弃**。Web/API/契约需同版本发布（`strictObject` 新字段同时上线；旧库兼容不是旧 Web 连新 API 的承诺）。

### 4.4 写接口（全部既有路由，无新增）

| 路由/命令 | 新增/变更输入 | 写入与归一 | 错误/边界 |
|---|---|---|---|
| `POST /api/v1/outbound/{id}/trips`（`startTrip`） | 可选 `containerNo: string \| null`（trim ≤64；`undefined` 缺省语义见 §3.2） | 既有 INSERT 增加 `container_no`（`p61Ready` 时）；`p61Ready=true` 时首趟缺省取计划、旧库不套计划默认（缺省→NULL）；后续缺省 null；审计 `outbound.trip.open` after 加 `containerNo` | 已有活动趟/修订/幂等语义不变；**旧库仅请求显式非空 409，未传/null/空成功**；显式空值按空处理 |
| `PATCH /api/v1/outbound/{id}/trips/{tripId}`（`saveTrip`） | 可选 `containerNo: string \| null`；**`lines` 放宽为可选**（出现时仍 `min(1)`；`status` 仅在提供 lines 时允许） | 若 lines 存在→原四态校验/upsert/状态更新；**若 lines 存在但未传 containerNo→保持该趟当前柜号（不更改、不清空）**；若只给 containerNo→仅更新该趟柜号+审计；审计 `outbound.trip.draft` before/after 加 `containerNo` | `lines`、`containerNo` 全缺→422（保持空保存无意义）；仅 `containerNo` 合法；已确认/取消→409 `TRIP_NOT_OPEN`；旧库非空 409 |
| `POST /api/v1/outbound/{id}/trips/{tripId}/vehicle`（`changeTripVehicle`） | 可选 `containerNo: string \| null` | 不同车号：旧趟 cancelled 保留原值；新趟 INSERT 带新柜号（未传/空→null）；既有车号回写/变更记录不变；审计 `outbound.trip.vehicle-change` 增 `oldContainerNo`/`containerNo`。**同车号：不建新趟；未携带 containerNo → 保持既有 200 `unchanged`（兼容旧客户端）；携带 containerNo（含空/null）→ 422 `TRIP_VEHICLE_UNCHANGED`、零写入、不静默丢弃** | 仅空趟可换；新趟不继承旧/计划柜号；旧库非空 409；同车号 + `containerNo` 的 422 提示「车号未变化，请直接修改当前趟柜号」 |
| `POST /api/v1/outbound/{id}/shipments`（`confirmShipment`，及 `/confirm` 别名） | 可选 `containerNo: string \| null` | `payloadFor` 幂等白名单**必须加入 `containerNo`**；`finishTrip` 在同一事务把柜号写入本次确认趟；审计 `outbound.confirm` after 增 **`tripContainerNo`**（不与 after 继承的 `containerNo`=计划柜号冲突） | 仅本次趟；`vehicleNo` 与趟次不一致仍 409；未传保持当前趟值，null/空清空；已确认趟不可再确认；旧库非空 409 |
| `POST /api/v1/outbound/{id}/trips/{tripId}/cancel` | 无 | 不动柜号（原值保留） | 既有空趟校验 |
| `POST /api/v1/outbound`、`PATCH /api/v1/outbound/:id`、`PATCH /api/v1/outbound/:id/plan` | 无新增（计划 `containerNo` 已有） | 计划柜号 trim/空→null；建议同时修 `editShipmentPlan` 空串归一（R-08）；`outbound_orders.container_no` 不写趟次 | 已确认/终态按既有锁定；不修改任何趟次 |
| `POST /api/v1/inbound` | 无变化（已有 `containerNo`） | 既有 trim/≤64/空→null；写入 `inbound_receipts.container_no` | 不变 |
| `GET /api/v1/web/lists/*`、`POST /api/v1/web/exports`、`GET /api/v1/outbound/{id}/trips`、`/shipments` | 读接口增量（§4.5） | 只读 | 旧库按 §4.3 降级 |

- **无新增写链**：库存/流水/桶/确认/状态机函数不改；不修改 `routes.ts`、权限中间件、审计动作集。
- **幂等**：`startTrip`/`saveTrip`/`changeTripVehicle` 的命令 payload 自动包含新增输入（`{orderId,...input}`）；`confirm` 的 `payloadFor` 为手工白名单，必须显式包含 `containerNo`；重试同键同 payload 返回首次结果，同键不同柜号按既有幂等冲突规则处理。
- **并发/锁**：沿用既有 `lockPlan`/`loadTrip(lock)`/`checkRevision`/`saveCommand` 事务；柜号跟随趟次行锁/版本校验；不新增锁；不得出现更新其他趟的 SQL。
- **同车号换车（冻结）**：如果 `input.vehicleNo === current.vehicleNo`：①请求**未携带** `containerNo`（`undefined`）→ 保持既有 200 `unchanged`（兼容旧客户端，不创建新趟、不写）；②请求**携带** `containerNo`（含 `null`/空字符串）→ **422 `TRIP_VEHICLE_UNCHANGED`**，中文提示「车号未变化，请直接修改当前趟柜号」，零写入、不静默丢弃输入、不创建新趟。Web 换车弹窗同车号直接拦截并显示同样提示；修改当前趟柜号走确认弹窗（§5.4/§5.5）。
- **旧库与同车号换车的错误优先级（T7R2-F02 冻结）**：`p61Ready=false` 且请求携带**非空** `containerNo` 时，**先按 schema 409 `SCHEMA_NOT_MIGRATED`** fail closed（即使 `vehicleNo` 与当前趟相同），零写入；只有当 `containerNo` 未传、或为 `null`/空（无待写非空值）时，才进入同车号业务分支——携带字段（含 `null`/空）→ 422 `TRIP_VEHICLE_UNCHANGED`、零写入；未携带 → 200 `unchanged`。`p61Ready=true` 时同车号 + 任一显式 `containerNo` → 422、零写入。该优先级不改变「旧库未传/空/null 成功、仅显式非空 409」的既有兼容承诺。
- **`PATCH` 仅柜号的 UI 边界（冻结）**：`PATCH` 仅 `containerNo` 是 API 契约能力（空趟/API 调用/未来入口），**P21 Web 不新增独立的当前趟柜号保存按钮或第二个主操作**；确认弹窗是当前趟柜号的主要编辑入口，`ShipmentEntry`/当前趟卡片可显示只读上下文；验收仅覆盖 API 契约，不要求 Web 专项入口；若用户后续要求趟次登记页独立编辑，另立交互/批次并复用该契约。

### 4.5 读接口增量

| 接口 | 增量 | 说明 |
|---|---|---|
| `GET /api/v1/web/lists/inbound` | 行 `containerNo` 已有（017），无结构变化 | 新增查询参数 `containerNo`（§7）；keyword 扩展 |
| `GET /api/v1/web/lists/outbound` | 行新增 `trips[]`、`tripVehicleSummary`、`tripContainerSummary`；行 `containerNo`、`vehicleNo` 仍为表头计划/当前值（兼容旧消费者） | `trips[]` 为**该单全部趟次**（按 `tripNo` 升序，含 `loading/weight_pending/confirmed/cancelled`），每项结构化对象 `{tripNo, status, vehicleNo, containerNo}`；不用平行数组、不只取最后一趟；按页批量查询，禁止 N+1；`p51Ready` 为门，`p61Ready` 决定选不选柜号 |
| `GET /api/v1/outbound/{id}/trips`（列表） | **顶层新增只读 `containerReady: boolean`（default false）**；`items[]` 的 `tripSchema` 增 `containerNo: string \| null`（旧/旧库缺省 null） | `containerReady` = `p61Ready(db)`：新库 061 true、旧库 060 false；未 053 仍既有 409；旧响应缺字段 default false；只读能力标志，不代表写权限 |
| `GET /api/v1/outbound/{id}/trips/{tripId}` | `tripSchema` 增 `containerNo: string \| null`（旧/旧库缺省 null） | 趟次当前/历史直接可显示；`current` 同 schema；`containerReady` 仅在列表顶层返回，不在此单趟响应 |
| `GET /api/v1/outbound/{id}/shipments` | `items[]` 增 `containerNo`（该趟实际柜号，来自 trips join）；**顶层新增只读 `containerReady: boolean`（default false）** | `containerReady` = `tripReady && p61Ready`：新库 061 true；旧库 060/未 053 false；旧响应缺字段 default false；历史/旧库 `containerNo` null；`items[].vehicleNo` 仍为发货记录实际车号；只读能力标志，其他顶层字段语义不变 |
| `GET /api/v1/outbound/trip-summaries` | **不扩展、不依赖** | 仍只提供 `currentTrip/lastTrip/tripCount/nextTripNo` 给状态 chip；不得用作多趟柜号/完整查看来源（R-15） |
| `GET /api/v1/outbound/{id}/trips/vehicle-changes` | 不变（只车号） | 旧趟完整信息由 `/trips` 读取 |
| `GET /api/v1/outbound/:id` | 无结构变化（`containerNo` 仍计划柜号） | 多趟由 Web 调 `/outbound/{id}/trips`（已有） |
| 报表明细/月单/工作清单/库存/看板 | **不改** | 报表明细仍映射表头 `container_no`（出库=计划柜号）；R-13 仅登记，不扩范围 |

**`containerReady` 只读能力标志（T8 t20 F-01；T2 t14 增补）**：`TripList.containerReady`（`GET /outbound/{id}/trips` 顶层）与 `ShipmentList.containerReady`（`GET /outbound/{id}/shipments` 顶层）为只读布尔；新库 061 true；060 旧库两者均 false；未 053 `/trips` 仍既有 409、`/shipments` false；旧响应缺字段由 Zod `default(false)` 解析。**不是可写能力或权限标志，不参与筛选/排序/导出/审计/库存，不新增路由/写链。** Web 消费点：确认弹窗/`ShipmentEntry` 使用 `useShipments` 的 `data.containerReady`（当前趟/历史相关使用 `useTrips` 的 `data.containerReady`）；为 false 时首趟不预填计划柜号、默认空、空提交成功，显式非空仍由服务端 409 `SCHEMA_NOT_MIGRATED`；为 true 时按 §3.2/§5.4 首趟默认。**不改变 §5.4/C-05 旧库首趟不预填口径。**

**`trips[]` 的组装**：`listWebOutbound` 在 `readPage` 后按页内单据 id 批量取一趟（`ORDER BY order_id,trip_no`），按 `order_id` 分桶附加到行；不通过 JOIN 趟次表扩展主查询（避免行倍增/错配）；快照分页/`rowToken`/`viewToken` 机制不变，`trips[]` 参与行内容/令牌。`trips[]` 返回该单全部趟次，不因 `containerNo` 搜索命中某趟而被裁剪（摘要/完整查看仍展示全单）。

### 4.6 契约增量（`packages/contracts`）

| 文件 | 增量 | 说明 |
|---|---|---|
| `src/outbound-trips.ts` | 新增/复用 `containerNo` 字段（`z.string().trim().max(64).nullable().optional()`）；`tripStartInputSchema`、`tripSaveInputSchema`、`tripVehicleInputSchema` 各加可选 `containerNo`；`tripSaveInputSchema` 的 `lines` 改可缺省（出现时仍 `min(1)`）并 refine 至少 lines/containerNo 之一，`status` 需同时有 lines；`tripSchema` 加 `containerNo: z.string().nullable().default(null)`；**`tripListSchema` 顶层加 `containerReady: z.boolean().default(false)`（只读能力标志；旧响应缺字段兼容 false）**；新增 `outboundTripBriefSchema = z.strictObject({ tripNo, status, vehicleNo, containerNo })` 及类型；共享摘要/导出格式化 helper（见下） | `tripStartInputSchema` 首趟缺省语义由服务端按 §3.2；`tripSchema.default(null)` 让旧响应/旧库解析安全；`containerReady` 只读、不进入写输入/权限/筛选/排序/导出/审计。命名最终以实现/评审为准，字段语义以本表为准 |
| `src/outbound-shipments.ts` | `shipmentInputSchema` 加可选 `containerNo`；`shipmentSchema` 加 `containerNo: z.string().nullable().default(null)`（来自 trips join）；**`shipmentListSchema` 顶层加 `containerReady: z.boolean().default(false)`** | `shipmentPlanSchema.plan.containerNo` 已有，保持；**更正（T8 t20 F-01）：原「`shipmentListSchema` 顶层不变」不再成立——新增只读 `containerReady`（旧响应缺字段兼容 false）；需求原文保留，以本表为准** |
| `src/web-list-query.ts` | `webInboundQuerySchema`、`webOutboundQuerySchema` 各加可选 `containerNo: text`（`z.string().trim().max(200).default('')`，沿用现有 `text`） | 旧参数/旧默认不变；strict 仍拒绝未知参数 |
| `src/web-list.ts` | `webOutboundRowSchema`（strict）加 `trips: z.array(outboundTripBriefSchema).default([])`、`tripVehicleSummary: z.string().nullable().default(null)`、`tripContainerSummary: z.string().nullable().default(null)`；`containerNo` 仍为计划值 | 新字段必须同时加 strict schema；旧 mock/旧响应缺字段时可按默认兼容解析（真实新服务端必须返回）；API/Web/契约同版本发布 |
| `src/list-display.ts` | `listFields.inbound` 在 `vehicleNo` 后加 `containerNo`（标签`柜号`，Excel 列宽用现有默认约 24，**不写 160**）；`listFields.outbound` 的 `vehicleNo` 标签改`车号`，其后加 `containerNo`；`listCellText` 对 `containerNo` 空值返回 `—`（其他字段仍按既有 `-`）；出库多趟/柜号/车号显示文本由共享 helper 提供 | `ListField.width` 是 Excel 列宽，不是屏幕 px；屏幕列宽 140/160 在页面列定义，不混用。标签/顺序/字段 key 冻结 |
| `src/report-fields.ts` | `report-details` 的 `vehicleNo` 标签 `车牌`→`车号`（D7 已确认纳入） | 不改报表查询/数据/统计口径 |
| `src/audit-registry.ts` | `outbound.plan.create/update`、`outbound.trip.open/draft/vehicle-change` 的 fields 增 `containerNo`/`oldContainerNo`；`outbound.confirm` 增 `tripContainerNo` | 只影响审计摘要展示；不新增动作；`confirm` 的 `after.containerNo` 仍为计划柜号 |
| `src/document-types.ts` | 无变化（`DOCUMENT_EXTRA_LIMITS.containerNo=64`、文案已有） | — |

**共享纯函数（必须唯一，不允许列表/预览/详情/导出各写一份）**：

- `summarizeOutboundTrips(trips)`（建议名；可放 `outbound-trips.ts` 或 `list-display.ts`，由契约导出）：基于 `{tripNo,status,vehicleNo,containerNo}` 数组，返回 `{ hasEffectiveTrips, vehicleSummary, containerSummary }` 或等价结构；规则见 §6.3。
- `outboundTripFieldText(row)` / 等价多趟导出格式化（建议同处导出）：按 §7.4 生成车号/柜号完整对应文本。服务端 `exportCellText` 使用；Web 如需要可复用，不得复制口径。
- 这两个 helper 是 API 行摘要、Web 列/Popover、详情/预览、导出一致性的单一算法来源；T2 的 `tripVehicleSummary`/`tripContainerSummary` 由同一 helper 填入。

### 4.7 审计

- 不新增审计动作，不改变动作危险级别/权限；沿用 `operation_log` 的 before/after 与 `audit-registry` 摘要字段。
- 计划柜号：`outbound.plan.create/update` 的 before/after 已有计划 `containerNo`，registry fields 增列展示。
- 趟次：`outbound.trip.open` after 显式 `containerNo`；`outbound.trip.draft` before/after 增 `containerNo`；`outbound.trip.vehicle-change` before 增 `oldContainerNo`、after 增 `containerNo`（新趟）。
- 确认：`outbound.confirm` after 增 `tripContainerNo`（**不能**用 `containerNo`，以免与继承的计划柜号冲突/覆盖）；before/after 其它字段不变。
- `outbound.trip.cancel` 的 before 已有车号，可增 `containerNo`（可选；不改变动作级别）。完整更正留痕（修改前后/原因/人/时间）不属本批。

### 4.8 权限、路由、写链不变量

- 路由/方法/路径集合不变；`requireChannel('web')`/`requireRole('admin')` 挂载不变；不新增权限点/角色/侧栏项。
- 新增查询参数与读响应字段不改写权限；新旧 URL 均可访问；不改变 404/403 语义。
- 不新增数据库写入表；唯一结构变化为 `outbound_trips.container_no`；写入仍限于既有 trips/shipments 事务与审计；库存/流水/桶/状态机零 diff。

### 4.9 迁移链测试影响（实施阶段必须处理）

`migrateDown` 一次只退一个迁移，因此既有的「从最新库逐级 down 到 060/更早」测试需在每处 060 down 前补一次 061 down。已知文件（T2 核对；实施前重新确认当前行号）：

- `apps/api/tests/custom-fields.test.ts`（约 157）
- `apps/api/tests/line-batch-grade-migration.test.ts`（约 115、177）
- `apps/api/tests/master-config-migration.test.ts`（约 126）
- `apps/api/tests/migration-chain.test.ts`（约 51；并建议将 061 纳入链断言/至少补 down 步）
- `apps/api/tests/p12-1-migration.test.ts`（约 82、98）
- `apps/api/tests/p18-display-scheme.test.ts`（必须改：约 131 的 060 回退前先退 061；约 153 的「已有显示方案版本时拒绝回退」前确保 061 已退，或改用 `060_display_scheme` fixture 只验证 060）
- `apps/api/tests/p5-2-migration.test.ts`（约 242、259）
- `apps/api/tests/p5-3-migration.test.ts`（约 97、128）
- `apps/api/tests/p6-2-migration.test.ts`（约 118）

`rewindP53Migrations`、`rewindTo` 及按 `fixture('05x')` 只应用到指定迁移的旧库用例动态兼容，无需因 061 改动；实施时仍要跑相关链验证。新增测试建议见 `P21_ACCEPTANCE` §4。

### 4.10 OpenAPI / ENDPOINTS（实施阶段）

- 实现阶段运行 `npm run openapi` 重新生成 `docs/api/openapi.json` 与 `docs/api/ENDPOINTS.md`；二者必须随实现提交进入 diff。
- 相关 feature 描述（`web-lists`、`trips`、`shipments` openapi）同步增加柜号/多趟说明；schema 来自 contracts 自动进入。
- `openapi-schemas.test.ts` 既有断言保持；补充 P21 schema 断言（trip/shipment 柜号、列表行 `trips[]`/摘要、查询参数 `containerNo`、`tripSaveInputSchema` 仅 containerNo 合法与空保存 422）。本 requirements 阶段**未运行** openapi 生成，不修改生成物。

---

## 5. 表单与页面布局方案

> 本节为页面布局/交互合同。T3 的 D2/D3/D5 取舍按 §11 已确认口径（2026-12-17）；已实现并以 1440×960 与 1280×800 真实构建截图/几何实测复核（T9 t27/t37；`P21_ACCEPTANCE` J-01/J-02；F-01/F-02 已关闭）；未最终验收、L3 未执行。

### 5.1 通用（三张表单 + 确认/趟次弹窗）

- 柜号输入组件（共享 `ContainerNoField` 或等价）统一：`name="containerNo"`；标签 `柜号（选填）`；`maxLength=64`；无必填星号；placeholder `选填，输入柜号`；无格式/重复校验；失焦/提交 trim；空串提交为 `null`/`undefined`（服务端归一 null）。入库/出库/出库确认/换车复用同一文案与校验，避免漂移。
- 车号字段：入库 `车号（选填）`；出库 `车号`（必填星号）；确认弹窗 `本次车号`（必填）；提示/校验/占位文案统一「车号/搜索或输入车号/将新建车号」等，零「车牌」（主数据车辆档案页面除外）。
- 布局：1440 三列 / 1280 两列；页面零横滚；表单首行商品输入 top≤520px、bottom≤700px（1280×800）；吸底栏内容可用高度≥720px（栏高≤80px）；不缩字号，不隐藏字段。新增排布可能改变首行商品输入位置，必须实测（D3）；若超阈值，先通过既有 token 调整间距/布局；不得以缩小字号/隐藏字段规避；确需改阈值须先改规格并获用户批准。
- 键盘/焦点：柜号输入 Tab 顺序位于车号之后（同一行）；错误定位仍走既有 422/行内校验；`Enter` 不误提交（沿用既有表单行为）；Popover/弹窗焦点按 §6/§5.4。

### 5.2 入库登记 `/inbound/new`

目标排布（首屏）：

```
1440（三列）: [货主*]        [仓库*]        [送货人]
              [车号（选填）] [柜号（选填）]   (第三格留空)
1280（两列）: [货主*]        [仓库*]
              [送货人（跨两列）]
              [车号（选填）] [柜号（选填）]
```

- DOM 顺序：货主 → 仓库 → 送货人 → 车号 → 柜号。实现上可将 `PartyFields` 拆为仅下拉的 `PartySelect` + 联系人/送货人的 `PartyContact`，保留 `contactId` 消费/清空/禁用占位逻辑。
- 删除补充信息中的 `containerNo` 输入、`Form.useWatch('containerNo')` 引用、补充信息摘要中的柜号、`supplementFields` 中的 `containerNo`；因此「填写柜号触发补充信息自动展开」自然消失，不做特判抑制。补充信息剩余字段（业务日期、单据类型、随货单号、备注、自定义字段）的折叠/展开/摘要/错误定位**不变**；默认业务日期仍不算已填值。
- `supplementHint` 改为不含柜号（如 `业务日期、单据类型、随货单号、备注`）；删除 `summaryContainer`；文案集中到 copy 表。
- 草稿/回填：字段名仍为 `containerNo`，既有草稿结构/恢复逻辑保留；编辑/回填保留；新建空白为空；复制历史入库由 `receipt-template.ts` 移除 `containerNo`，其余模板字段不变（§8）。
- 校验与错误：柜号选填、≤64、自由输入、不校验格式/重复；提交时 trim；错误时保持在原位置（车号旁）并显示中文提示；服务端 422 定位沿用输入字段；补充信息不再承载柜号错误。
- 禁用/权限：货主/仓库必填、不预选默认货主、送货人随货主联动等现有规则不变；历史只读/ operator 权限规则不变。

### 5.3 新建/编辑出库单 `/outbound/new`、`/outbound/:id/edit`

目标排布：

```
1440（三列）: [货主*]   [客户*]   [仓库*]
              [收货人]  [车号*]   [柜号（选填）]
1280（两列）: [货主*]   [客户*]
              [仓库*]   [收货人]
              [车号*]   [柜号（选填）]
```

- DOM 顺序：货主 → 客户 → 仓库 → 收货人 → 车号 → 柜号。新建态客户快照联系人仅用客户联系人；**移除 owner 侧重复的「送货人」输入**（现状 owner `PartyFields` 内嵌送货人且与收货人共用 `contactId`；本批按确认书只保留收货人，D2）。未选客户时收货人显示禁用占位，不造成行/列跳动；切客户/货主清 `contactId` 规则保留。
- 编辑态：保留 owner/customer/receiver/warehouse 只读快照（按现有布局），车号+柜号仍可编辑（按 `edit-policy` 允许字段）；柜号初始回填 `order.containerNo`；锁定规则不变，锁定字段不搬入补充信息。
- 删除补充信息中的 `containerNo`、摘要提示、自动展开条件（同入库）；`PlanSupplement` 剩余字段规则不变；`supplementHint` 改为不含柜号（如 `业务日期、单据类型、备注`）。
- 柜号字段与车号相邻常驻；必填星号只在车号；`柜号（选填）`；保存/提交 trim；新建空白为空；草稿自动保存/恢复保留（字段名不变）；编辑回填保留；出库当前无复制入口，不新增。
- 布局/几何/错误/权限同 §5.1；编辑态“部分发货”字段锁定/下限规则不变。其余字段（客户必填、货主必选等）按现有生效规则，不在本批变更。

### 5.4 出库实际发货确认（本次发货）

- 在 `ActualConfirmContent` 的合计/差异区域后，把单一车号字段改为**车号 + 柜号相邻的一行**（两列；使用既有 spacing/token；不引入新库）。车号仍必填、既有白名单/停用/新建校验与 `VehicleField` 行为保留，标签 `本次车号`（或经确认改成「车号」；不得出现「车牌」）；柜号字段同 §5.1，选填。
- 默认值（按 §3.2 精确口径；下面前 4 行适用于 `p61Ready=true`，旧库见末行）：

| 打开弹窗时的情形 | 柜号初值 |
|---|---|
| 当前活动趟已存在（`loading/weight_pending`） | 取该趟 `containerNo`；为空则空（**不**用计划柜号补回，即使这是第 1 趟） |
| 当前无活动趟、该单尚无任何趟次（下一次为第 1 趟），且尚无已确认发货 | 带入计划柜号 `order.containerNo`（可编辑/清空；确认时若未创建趟会先按首趟默认创建，再以本次输入覆盖） |
| 当前无活动趟，下一趟为第 2 趟及以后 | 空 |
| 当前无活动趟且已有已确认趟次 | 空（不继承上一趟/计划） |
| 旧库（`p61Ready=false`），无论是否已有趟次/计划柜号是否非空 | **不应用计划默认；默认空**；可空保存/确认成功（趟次柜号 NULL）；仅显式输入非空柜号时返回 409 迁移提示（不静默丢、不预填计划值） |

- 防残留：确认弹窗/表单可能被复用（Modal 未 `destroyOnHidden`、`initialValues` 只在首次挂载生效）；必须在打开、切换 `tripId`/趟次/关闭重开时重置/重挂载表单，确保第 2 趟以后不残留第 1 趟柜号，取消/409 保留本次输入。具体实现（key reset 或显式 setFieldsValue）由实现/评审决定，行为必须满足。
- **旧库弹窗**：`p61Ready=false` 时首趟也不预填计划柜号；默认空，允许空提交；不得因为计划柜号非空而显示会被 409 拒绝的预填值。**Web 以 `useShipments`/`useTrips` 的 `data.containerReady=false` 判定旧库（§4.5）；`containerReady=true` 才按首趟默认预填。若用户显式输入非空则确认返回 409 并保留输入、提示迁移原因。**
- 提交：`ShipmentInput` 增加 `containerNo`（trim/空→null）；**Web 确认提交始终携带 `containerNo`（trim/空→null，按首趟默认/当前值/空规则）；API 确认未传仍保持当前趟值（§4.4/B-04）**；**Web 趟次草稿保存（`ShipmentEntry` 的 `outbound.trip.draft` PATCH）在未编辑柜号时可不携带 `containerNo`（缺省即保持服务端当前值；草稿表单无柜号输入，P21 不新增 Web 仅改柜号入口；见 §4.4/T-17）**；若产品以后要求草稿保存也写柜号，须另立需求/交互并评审（当前无输入入口，不得擅自要求携带或置空）；`tripId` 仍按既有显式/活动/自动规则传递；提交锁、同键重试、409 刷新保留、失败保留输入、不可遮罩关闭等既有规则不变。`confirm` 失败（含 `TRIP_VEHICLE_MISMATCH`、旧库 409、422）不得静默丢柜号输入；提示中文错误。
- 确认前上下文：可在既有标题/摘要区显示本次车号/柜号只读上下文（如已有空间；不新增主操作、不改变 840px 确认弹窗结构；若加宽需实测 1280 不溢出）；不得遮挡逐行实发表/差异。
- 权限：operator/admin 按既有确认权限；无新增权限门槛。

### 5.5 趟次登记/当前趟、历史与换车（`p5-1`）

- `Trip`/`TripDetail` 增 `containerNo`；当前趟卡片在「车号」后新增「柜号」；空值 `—`。当前趟在确认前未记录柜号时显示 `—`，**不把计划柜号当作已记录**。当前趟卡片/历史为**只读展示**；P21 Web 不为「`PATCH` 仅柜号」新增独立保存按钮；**确认弹窗是当前趟柜号的主要编辑入口**（`ShipmentEntry` 可显示只读上下文并把当前趟柜号传给确认弹窗）；换车弹窗只在新车号时可填新趟柜号。
- `TripHistory` 表在「车号」后新增「柜号」列（空 `—`）；保留各状态趟次；`P51_UI.tableWidth` 按新增列重定（建议 ≥1120，最终按实际列宽与 1280 实测），表内横滚，1280 页面零横滚、操作列可见。
- `ChangeVehicleDialog`：在「新车号」旁新增「柜号（选填）」，默认**留空**，不继承原趟/计划柜号；提交新趟 `containerNo`（空→null）；原趟以空车取消保留原车号/原柜号与既有换车记录；审计 before 旧柜号/after 新柜号；换车原因字段与校验不变。提示说明原趟记录保留。**同车号拦截**：新车号与当前趟相同即在前端拦截并提示「车号未变化，请直接修改当前趟柜号」（不提交；改柜号走确认弹窗）；服务端同规则：未携带 `containerNo` 保留旧 200 `unchanged`，携带 `containerNo` 返回 422 `TRIP_VEHICLE_UNCHANGED`、不静默丢弃（§4.4）。
- 取消空趟：保留原柜号；不重新带入计划值；不修改其他趟。
- 趟次页空/错误/加载：沿用既有；柜号列空显示 `—`；只读状态不出现可编辑控件；operator 可编辑当前趟的规则不变；历史只读不开放。

### 5.6 草稿、回填、复制与重置

| 场景 | 入库 | 出库 |
|---|---|---|
| 新建空白 | 柜号空 | 计划柜号空 |
| 保存草稿 | 保留输入（字段名 `containerNo` 不变） | 保留输入 |
| 恢复草稿 | 保留草稿中的柜号（若用户复制新单后又主动恢复自己的复制草稿，按草稿内容保留，属用户显式恢复；不把复制模板值带回） | 保留 |
| 编辑原单回填 | 保留并回填 | 保留并回填计划柜号；趟次柜号从趟次记录回填各自值 |
| 复制历史入库新建 | **清空柜号**（`receipt-template.ts` 移除 `containerNo`；其他复制字段按现有规则） | — |
| 复制历史出库新建（如未来支持） | — | 无入口，不新增；若未来新增，必须清空计划柜号且不复制趟次/柜号 |
| 现趟/新趟默认 | — | 首趟按 §3.2（`p61Ready=true` 才带入计划；旧库不套）；后续/换车新趟空（§5.4/§5.5） |
| 表单重置/清空 | 柜号空 | 计划柜号空；既有趟次不受影响 |
| 提交后再次新建 | 空（不沿用上次输入；草稿槽按既有规则清除） | 空 |

> 草稿结构/键不因 P21 改变；新增柜号输入移动位置不影响草稿字段名。出库确认弹窗的「上次输入残留」问题按 §5.4 处理，不属于草稿。

### 5.7 空、错误、禁用、权限、键盘与双宽（表单/弹窗汇总）

- **空**：输入框未填为空白（不显示内部值/`null`）；只读展示空柜号 `—`；不把空画成 0 或占位符。
- **错误**：前端输入超长/不合法（仅长度校验）给出既有行内中文提示；服务端 422/409 保留输入并在对应字段/错误区展示；旧库非空写 409 明确迁移提示；不得静默丢弃用户输入。
- **禁用**：客户未选前收货人禁用占位；历史只读单/无权限字段禁用或隐藏按现有规则；已确认趟次字段禁用/不可编辑；不把禁用控件做成可 Tab 的假禁用。
- **权限**：admin/operator 不新增门槛；operator 可在允许单据上填柜号；危险/撤销/更正等 admin 边界不变；历史只读单不开放。
- **键盘**：柜号紧随车号在 Tab 顺序中；输入不触发意外提交；确认/换车弹窗焦点陷阱/Esc/回焦沿用既有；错误焦点定位保持；Popover 触发器键盘可达（§6.3）。
- **1440/1280**：见 §5.1；表单几何、详情摘要、列表、确认弹窗、趟次表均要双宽截图；不要求移动端验收（≤767 不破版即可，不作为本批验收）。
- **禁用/只读提示与文案**：柜号空值只显示 `—`；不显示「历史未记录」「null」；车号相关禁用/错误文案统一「车号」。

---

## 6. 列表、快速预览、详情与记录方案

### 6.1 列表列定义（入库/出库）

| 页面 | 新列/变化 | 默认列宽（屏幕） | 默认显示 | 默认固定 | 备注 |
|---|---|---|---|---|---|
| 入库 `/inbound` | `vehicleNo` 后新增 `containerNo`，表头「柜号」 | 车号 140（既有）；柜号 160 | 是 | 否（不强制冻结） | 默认顺序紧随车号；其余列序不变；`containerNo` 不设 sorter |
| 出库 `/outbound` | `vehicleNo` 列头「车牌」→「车号」；其后新增 `containerNo`「柜号」；两列展示值支持多趟摘要/Popover | 车号 140；柜号 160 | 是 | 否 | 保留 `vehicleNo` 既有 sorter（按表头车号；D4）；`containerNo` 不设 sorter；不建议/不新增按柜号/趟次排序 |

- 支持调宽、调顺序、固定列（左右）、显隐、个人列偏好保存、保存视图/默认视图、导出（§6.4/§7.4）；不强制冻结。列头/单元格空值按 §2.1 CN-10。
- 出库自定义 render 必须保留（不能被执行 `listCellText` 覆盖）；`displayColumn` 的 `preserve` 需覆盖出库 `vehicleNo`/`containerNo`（或等价机制），确保多趟摘要/Popover 不被通用文本覆盖；入库柜号可直接复用 `listCellText` 的 `—` 特判。
- 服务端 `listFields` 同时新增柜号字段供导出/列设置；出库 `vehicleNo` 标签改「车号」；`ListField.width` 为 Excel 列宽（默认约 24），屏幕 140/160 只在页面列定义。
- 出库 `vehicleNo` 行字段仍为表头计划/当前车号（兼容旧消费者/排序/筛选 `vehicle`）；屏幕上两列显示派生值（§6.2/§6.3）。`containerNo` 行字段仍为计划柜号；屏幕柜号列显示派生值。这个「行字段 ≠ 展示值」的差异必须在契约注释/规格/测试中明确，不让旧消费者误以为行 `containerNo` 是实际趟次汇总。

### 6.2 出库多趟数据契约与摘要口径（D1）

**行数据 `trips[]`**（`outboundTripBriefSchema`）：

```ts
{ tripNo: number; status: 'loading'|'weight_pending'|'confirmed'|'cancelled';
  vehicleNo: string; containerNo: string | null }
```

- 返回**该单全部趟次**，按 `tripNo` 升序；含取消趟和当前趟；同一订单一个数组，逐趟对象配对；禁止平行数组、只取最后一趟、或只返回命中筛选的趟。
- 兼容/旧库：`p51Ready=false` → `[]`；未 061 → 趟存在但 `containerNo:null`；旧响应无 `trips` → 默认 `[]`、无摘要字段 → 默认 null（前端按无有效趟回退计划值；真实新服务端必须返回字段）。
- **有效趟次**定义（**D1 已确认（2026-12-17 按建议）**）：`status !== 'cancelled'`，即包含 `loading/weight_pending/confirmed`；取消趟不参与摘要与导出对应文本，但在完整查看与历史记录中保留。实现须按此唯一口径，不得两处各定一套。
- **摘要 helper** `summarizeOutboundTrips(trips)`（API 行摘要与 Web 详情/预览共用）：
  1. `effective = trips.filter(status !== 'cancelled')`。
  2. 车号 distinct 非空值：按 `tripNo` 升序取首次出现；0 个 → 若 `effective` 为空则 `vehicleSummary=null`，否则 `"—"`；1 个 → 该值；>1 个 → `${first} 等${N}辆`（N=去重后的不同值个数，不按趟数）。
  3. 柜号 distinct 非空值：同上；0 个 → 若 `effective` 为空则 `containerSummary=null`，否则 `"—"`；1 个 → 该值；>1 个 → `${first} 等${N}个`。
  4. 示例：3 趟有效柜号分别为 `A、B、A` → `A 等2个`；3 趟均 `A` → `A`；2 趟有效+1 趟取消 → 仅按 2 趟计算，取消趟在 Popover 显示；有效趟均未填柜号 → `—`（不回退计划柜号）；无有效趟（无趟或仅取消趟）→ null → 页面回退表头计划柜号（空则 `—`）。
- **回退与历史**：列表/详情/预览柜号列 = `summary !== null ? summary : (plan containerNo || '—')`（车号同理回退表头车号）。无有效趟时使用计划值；**存在有效趟但无柜号时显示 `—`，不得把计划柜号冒充实发/趟次值**；061 前的历史多趟（confirmed 趟次、container null）显示 `—`，即使表头有计划柜号也不回填。计划柜号保留在详情「单据信息/计划柜号」与列表行的 `containerNo` 字段。
- **搜索范围**：`keyword`/`containerNo` 匹配**全部趟次**（含取消趟）；命中只决定订单是否出现，行 `trips[]` 仍返回全单全部趟次，摘要仍按有效趟次计算。搜索结果若因取消趟命中，摘要可能不显示该柜号，Popover/趟次记录按状态标示该趟。
- **`trip-summaries` 不参与**：现有 `/outbound/trip-summaries`（current/last/chip）不用于上述两列；不得以 `lastTrip` 生成摘要或完整查看。

### 6.3 多趟列表交互：摘要 + 完整查看（Popover）

- 车号、柜号两列单元格：文本显示上述摘要/回退值；当 `trips.length > 0`（含仅取消趟/单趟）时提供完整查看触发器（antd `Popover` 或既有成熟组件；不引入新库）。`trips.length === 0` 时不显示空 Popover。
- Trigger：hover、focus、click 均可打开（至少键盘 focus/Enter/Space 可打开；`trigger={['hover','focus','click']}` 或等效）；children 为可聚焦元素，带完整中文 `aria-label`（例如 `第1趟 浙B23456 柜号 TGHU7654321；第2趟 …`）；不依赖原生 `title` 作为唯一名称；不在列内叠加与 Popover 冲突的原生 tooltip。点击/双击/键盘触发不得误触行预览/选择/打开详情（阻止冒泡/合理处理行级事件）；Esc 关闭并归还焦点；触发器焦点环可见。
- Popover 内容：标题「趟次车号与柜号」（或等价）；按 `tripNo` 升序逐行展示每趟：`第N趟 · 车号 {vehicleNo} · 柜号 {containerNo || '—'} · {状态中文}`；状态用既有中文映射（已确认/装车中/待补重量/已取消等），不显示库值/内部 ID。单趟也保留同样结构；空柜号 `—`。全部趟次都显示，不裁剪、不隐藏、不只展示最后趟。行数多时 Popover 内部滚动，不撑破页面；1280 下不遮挡关键操作/固定列，位置自动调整（最终按组件能力）。
- 不做：行 `expandable` 展开（与商品反查行展开冲突、改变行高/批量位移）、新增独立「趟次」列、只显示最后一趟、分别对车号数组和柜号数组排序配对、前端另拼计划值代替摘要。完整查看使用服务端 `trips[]` 同一数组，绝不错配。
- 可访问性：Popover 内容可读；触发元素有可读名称；键盘可打开/关闭；焦点归还；与既有 `hover-tooltip` 检查兼容。

### 6.4 已有列设置/默认视图自动补入（冻结规则）

1. **不改**：列 key 格式、既有列 key（`vehicleNo` 等）、`listPreferenceColumnsSchema`、`WEB_LIST_VIEW_SCHEMA_VERSION`、`b6b-list-views:${identity}:${kind}:v1`、`b6b-list-default-view:${identity}:${kind}:v1`、服务端 `list-preferences` 表/结构/存储规则、`serverColumns` 只发 `listFields` 内 key 的规则。新列 key 为 `containerNo`；`serverColumns`/`knownColumns` 随 `listFields` 自动接受。
2. **显式列定义**：入库/出库页面列定义必须显式包含新 `containerNo` 列（`completeColumns` 只自动补 `defaultHidden` 缺列，不能依赖它）。新列默认：`show: true`、`fixed: undefined`（不强制冻结）、`width: 160`、默认顺序在 `vehicleNo` 之后。
3. **合并算法**（**仅 `kind === 'inbound' || kind === 'outbound'` 启用**；`audit`/`stock`/6 张报表等其他 kind 保持现有 `mergeColumns` 行为不变；纯函数实现并可单测）：
   - 范围：仅入/出库 kind 应用下述规则（仅 `containerNo` 自动插入，其他缺省列保持 legacy）；`kind` 边界必须有单测；其他 kind 的旧偏好（完整 order/部分 order/仅宽度）列序/宽度/固定/显隐必须与改动前一致（跨页回归见 `P21_ACCEPTANCE` D-10）。不得为入/出库方便改动其他页面默认列序。
   - **仅 `containerNo` 自动插入（T46-F-01；t42 冻结）**：若 saved 中**已有显式 `containerNo.order`（数字）**→ 直接返回 legacy 合并原样（**不再调整 action/status/postingState 等任何其他列**，也不重编号）；否则仅对缺失 order 的 `containerNo` 执行下述插入/重编号。
   - 取默认顺序（**不含 `hideInSetting` 列**）确定 `containerNo` 的**默认前驱**（当前入/出库为 `vehicleNo`；无前驱按默认首/末处理）；用 `saved.order ?? 默认 index` 以 `(order, index)` 稳定排序还原旧/legacy 相对序列，去掉 `containerNo` 后将其插入到该序列中默认前驱之后（找不到前驱按默认首/末处理）；**其余缺省列（action/option、status/postingState 等）不做前驱插入，保持 legacy 相对顺序与位置**。
   - 仅对 active 列（非 `hideInSetting`）统一重编号 `order = 0..n-1`；`hideInSetting` 列不参与重编号、仍按现有规则忽略 saved 并保持默认状态/默认 order；只改变内部整数，不改变用户可见的既有列相对顺序、列宽、固定、显隐；不修改传入的 `saved` 对象；输出幂等（首次输出已含 `containerNo.order`，再次合并走 legacy）。
   - 旧 saved 含已删除 key 不进入序列；新列默认 visible、不强制冻结、宽 160；如果用户此前把前驱列隐藏/固定/改宽，`containerNo` 仍按默认插入（不自动跟随前驱显隐/固定）；用户之后可自行调整并保存。
   - 旧 saved 有完整 order 0..n-1 时，仅插入 `containerNo` 并重编号 active 列；其他列相对顺序不变、数值可能整体后移（用户不可见）；单测以相对顺序断言，不要求旧绝对数字不变。既有边界（T46-F-03）：active 列重编号 `0..n-1` 与 `hideInSetting` 列保留默认 order 极端情况下可能同号（自 P21 t16 起存在，t42 未新增/未恶化）；ProTable 同号时按配置顺序稳定排序，当前可见相对顺序未变；若未来要求严格隔离编号另立规则/测试，不阻断本批。
4. **应用路径**：入/出库 kind 的服务端偏好读取、保存视图 `applyColumns`、默认视图 overlay、`resetWidth/resetWidths/resetAll` 均走同一 `mergeColumns`（仅 `containerNo` 自动插入规则在该 kind 内生效）；其他 kind 继续原逻辑。旧保存视图/默认视图无需重置即可看到柜号列且保留列宽/顺序/固定/显隐；不修改本地旧视图存储内容（除非用户主动保存）。不自动写服务端偏好；下一次用户改列/保存才持久化。
5. **默认视图/保存视图接受条件**：`view-entry.ts` 的 `KIND_KEYS.inbound/outbound` 加入 `containerNo`（否则保存/默认视图含柜号筛选会被判失效）；列设置合并按上面规则；不改 `viewToken`/schema。
6. **默认视图失效规则不变**：旧视图缺新列不视为失效；应用后自动补入；`containerNo` 新筛选键被接受；未知参数仍按既有规则处理。旧 URL 无 `containerNo` 正常。

### 6.5 快速预览

- **入库 `InboundPreview`**：facts 在「车号」后新增「柜号」；值取 `receipt.containerNo || '—'`；其余 facts、明细、footer、写请求边界不变。
- **出库 `OutboundPreview`**：
  - facts「车牌」改「车号」，其后新增「柜号」；值以 §6.2 摘要 helper/行摘要 + 回退规则；空 `—`；
  - 在 facts 与商品明细之间新增「趟次」/「发货趟次」区块（`ListPreviewDrawer` 允许可选 extra 或等价），按 `tripNo` 升序展示该单全部趟次（与列表完整查看同源 `trips[]`），每行 `第N趟 / 车号 / 柜号 / 状态`；空柜号 `—`；不合并/不隐藏；表内紧凑布局，不撑破抽屉；
  - 预览只读、不写库存/不确认/不发货；footer 导航与 `listReturn` 语义不变；滚动/焦点/Esc 回原行沿用既有；
  - 数据时效：确认/换车后打开预览必须看到最新趟次（沿用/补充缓存失效；不得显示过期值误导；如 `outboundKeys` 失效规则不足，应在实现中补齐并在验收中覆盖「确认后立即打开预览」）。
  - 预览查询失败/加载：保留既有错误/重试，不把未知画成 0/空或计划值；趟次区失败显示不可核验而不是隐藏错误。
- 预览抽屉 720px（1280 92%）；1280 下新增区块/长柜号不造成页面横滚；长柜号走既有换行/`OverflowText`。

### 6.6 详情（入库/出库）

- **入库详情顶部摘要**：在「车号」后常驻新增「柜号」；即使为空也显示 `—`（`—` 不属于缺失过滤掉的 `missing`）；**1440 档**长柜号 >40 字符沿用 `OverflowText` 悬停/键盘完整查看，≤40 可换行；原「单据信息」中既有柜号保留（与车号同样摘要+完整字段双处，允许；如后续去重另定，本批不删）。摘要项数增加会影响 `object-facts` 几何/首屏，实施后按既有阈值复测（§10/`P21_ACCEPTANCE`）；**≤1280 档紧凑策略见下**。
- **出库详情顶部摘要**：在「车号」后常驻新增「柜号」；车号标签统一「车号」（`objectCopy`）；值按 §6.2 摘要 helper（优先当前趟/全部趟次数据；无有效趟回退表头计划柜号，有效趟但无柜号显示 `—`，不把计划值当实际）；多趟时展示摘要，完整对应在「趟次记录」（页面已有）或同一 helper 的完整查看（不新增页面/不新增写操作）；空 `—`。`object-sections` 的「单据信息」保留完整字段，并把计划柜号标签明确为「计划柜号」；各趟柜号在「趟次记录」按趟显示。
- **详情「单据信息」空柜号定向渲染 `—`（不改共享 helper）**：入库 `detail-information.tsx` 对 `containerNo` 字段绕过 `detailValue`，渲染 `value || '—'`；出库 `object-sections.tsx` 对 `containerNo`（标签「计划柜号」）的 `dd` 渲染 `value || '—'`；其他字段继续走 `detailValue`/`text.missing`。**不修改共享 `snapshotText`/`detailValue`/`text.missing`**；`apps/api/tests/document-extra-fields-display.test.ts:63` 的 `snapshotText(containerNo)='历史未记录'` 保留（默认不改为共享行为；若实现确需改共享 helper，须单独评审并同步该测试与所有调用方，不能静默变更）。
- 详情不新增写操作；唯一吸底主操作、危险动作「更多」分层、只读/终态规则不变；加载/错误状态不得显示假值。
- 顶部摘要项数增加（入库约 6→7 项、出库 7 项含柜号）须复核 1440/1280 长名称换行、摘要高度/首屏阈值（`object-facts` ≤90、`OUTBOUND_OBJECT` foot/actions 等）；不缩字号、不隐藏字段；如超阈值优先 token 间距/换行/布局微调，不改验收阈值（D3）。
- **顶部摘要紧凑策略（≤1280；T8 review-t35 F-01 / T9 t37 接受）**：`FactValue`（入库 `inbound/detail-facts.tsx`、出库 `outbound/shipment-metrics.tsx`；`useCompactFacts` 仅按 `(max-width: 1280px)` 媒体查询切换）在 **≤1280 档对值长度 >16 字符**使用既有 `OverflowText`（单行省略 + hover/键盘焦点完整 Tooltip + Esc 关闭 + aria-describedby）；**1440 档仍为 >40 字符使用 `OverflowText`、≤40 完整换行**。阈值按**字符长度**（非可视宽度）；**仅 ≤1280 媒体查询生效，1281–1439 档未单独实测**（T9 t37 R-03 边界观察，不写成已覆盖）。**`object-facts` ≤90 阈值不变；不缩字号、不隐藏字段、不改变字段标签/项数**；T9 t37 实测 1280/1440 入库 76/76px、出库 90/90px（64 字符 76/76、空 `—` 76、长 CJK 90/90）；1280 省略项 focus Tooltip 全文/Esc/aria、1440 20/19 字符无 `.ellipsis`。

### 6.7 发货记录与趟次记录

- **出库发货记录**（`shipment-records.tsx`）：主表在「车号」后新增「柜号」列（空 `—`）；展开行 meta 同步加柜号；表头文案「车号」；一条 shipment（对应一趟）独立显示该趟实际车号+柜号，不合并多趟；`SHIPMENT_UI.recordWidth` 按列宽和重定（建议增加约 160），表内横滚、1280 页面零横滚；每条记录仍来自 `/shipments` items（`containerNo` 为 join 的趟次值）；历史为空 `—`。
- **出库趟次记录**：`TripHistory` 在「车号」后新增「柜号」；`CurrentTripCard` 同样；每趟独立显示，空 `—`；取消/换车旧趟保留自己的值；不做「只显示最后趟」；`TripHistory` 表宽调整（§5.5）；加载/失败沿用既有。
- **入库/出库列表预览**：见 §6.5；空值与完整对应一致。
- 这些区域显示的是各趟实际/当前记录；不把计划柜号填入趟次柜号；计划柜号在详情「单据信息」按「计划柜号」区分。

### 6.8 列表空/加载/错误/禁用/权限与双宽

- **空**：无结果空态/清筛选动作沿用；柜号/多趟列无值 `—`；无有效趟但有计划值时显示计划值（按 §6.2）；无 Popover 时不显示空浮层。
- **加载/错误**：列表加载骨架、翻页保留旧行、聚合失败 `—` + 原因等既有规则不变；`trips[]` 查询失败不能让整页静默显示成「无趟」或错误摘要——本方案要求 API 同页查询 trips 失败按行/请求失败降级并给出可重试错误，不得伪造空摘要为最终态；具体错误态在实现/验收确认。导出依赖同一读模型，失败不产生不完整文件。
- **禁用/只读**：历史只读、已短关/撤销/作废行按既有规则；不因新增 popover 引入可写操作；列表/预览不确认、不发货、不写库存。
- **权限**：admin/operator 均可查看列表/柜号/Popover/预览/导出；不新增权限限制；批量撤销等 admin-only 不变；行选择/批量栏语义不变。
- **1440/1280**：两宽柜号列默认出现、位于车号后、宽 160；表格可内部横滚，页面零横滚，固定列/操作列不被挤出；列头不截断（完整 tooltip/aria）；摘要不因 1280 被隐藏或压缩到不可读；不缩字号；不改变默认固定列；验证两宽截图与 Popover 键盘/焦点。

### 6.9 不做/边界

- 不新增列表排序（`containerNo` 不排序；`vehicleNo` 既有排序按表头值保留，D4）。
- 不新增列表「趟次」列/行展开；采用 Popover。
- 不改导出 `matched_lines`；不做按趟拆行；不做按柜号/趟次汇总 KPI。
- 不改库存/报表/月单读模型（报表仍计划柜号，R-13）。

---

## 7. 搜索、筛选与导出（B）

### 7.1 顶部综合搜索（keyword）与高级筛选（containerNo）

- `keyword` 参数名不变。入库：`receipt_no` OR `container_no`（表头柜号）；出库：`order_no` OR `outbound_orders.container_no`（计划柜号）OR `EXISTS` 任意趟次 `outbound_trips.container_no`。保留原单号/部分单号搜索；支持完整/部分柜号；LIKE 通配由现有 `textFilter`/`ESCAPE '!'` 处理，值参数绑定。
- 高级筛选新增 `containerNo`（入/出各一；独立于 `keyword`）：入库只匹配 `r.container_no`；出库匹配计划柜号 OR `EXISTS` 任意趟次柜号；**包含匹配**（不是前缀；不要沿用入库 `vehicleNo` 的前缀模式）；完整/部分均可。
- 查询参数契约：`containerNo` 可选、trim、max 200、默认 `''`（沿用 `text` 模式）；前端高级筛选输入 `maxLength=64`；不写库。`keyword` 原有长度/参数校验不变。
- 组合：与货主/客户/仓库/日期/状态/单据类型/车号/商品反查/自定义字段等现有条件 AND；不改变现有参数语义/默认；未知参数仍 422；旧 URL 无 `containerNo` 正常。
- 出库 `containerNo`/`keyword` 在 `p61Ready=false` 时只拼计划柜号匹配，不拼 EXISTS；不报错、不 500；结果完整不误导（061 前不存在趟次柜号）。
- 搜索范围含**全部趟次（含 cancelled）**；只在 `p51Ready` 时拼 trips EXISTS（旧于 053 的库也没有趟次数据，只查表头/计划）；无新索引（§4.1）。
- 匹配不改变行内容：单子 `trips[]` 仍返回全部趟次/摘要仍按有效趟次；不裁剪为只命中趟。
- **排序/计数**：`total`（COUNT 单 id）、`summary`（`COUNT(DISTINCT 单 id)`）、`statusCounts`、分页、导出全部由同一 predicate 派生；`EXISTS` 不产生行倍增；不得用 JOIN 造成重复计数。**`matchedTotals` 仅在商品反查组合（`productCodes` + `productMode`）时返回**，普通 `keyword`/`containerNo` 查询响应不含此字段属正常，不得把缺失当缺陷；与 `productCodes` 组合时再断言 `matchedTotals.documentCount`/匹配行不重复。`summary.ts` 的字符串替换注入方式仍需与 `outboundPredicate` 配合正确，实施后以多趟命中样本验证。

### 7.2 UI 链路与可访问性

- 顶部搜索标签/提示（D5 建议）：
  - 入库：标签由「入库单号」改「单号 / 柜号」；`keywordHint` 为「支持部分单号或柜号」；aria-label 同步「搜索入库单或柜号」；
  - 出库：保留标签「关键字」；`keywordHint` 为「支持部分单号或柜号」；aria-label 同步覆盖单号/柜号。
  - 如用户选择其他措辞，只改文案/aria 同步，参数与语义不变。
- 高级筛选 `containerNo` 字段：入库/出库筛选抽屉中新增，label「柜号」；placeholder「支持部分柜号」；`maxLength=64`；`ProFormText` 复用既有样式；出库放在「其他」组车号后（或现有布局合理位置）；顶部快捷条件布局不变（不新增第五个常驻快捷条件；P20 筛选区宽度不动）。
- 联动（缺一不可）：`filters.tsx` `filterValues` 加 `containerNo`（回填/刷新/重开抽屉）；`filter-text.ts` `fields.containerNo='柜号'`；`document-conditions.tsx` 的 inbound/outbound keys 加 `containerNo`（chips 显示/移除/清空）；`view-entry.ts` 的 `KIND_KEYS.inbound/outbound` 加 `containerNo`（保存/默认视图接受）；URL `toParams` 自动写入 trim 后字符串；`use-list-state` 视为显式业务条件；默认视图/保存视图/旧 URL 兼容。
- `keyword` 的 chips 标签/说明同步改（如「关键字/单号或柜号」），保留移除/清空；查询/重置/高级筛选按钮既有行为不变。
- 键盘/焦点：新增输入可 Tab 到；抽屉/高级筛选关闭焦点归还；chips 移除可键盘操作；aria 名称含「柜号」；不改变既有筛选布局/按钮大小/宽度（P20 V03 边界）。

### 7.3 去重与统计验收口径

- 同一出库单多趟柜号命中（如 `4567` 命中 3 趟）：列表只返回 1 行；`total`/`summary.documents`/`statusCounts` 只计 1；数量/重量合计不重复；导出行数 1。**普通 `keyword`/`containerNo` 查询不返回 `matchedTotals`（字段缺失正常）；仅当与 `productCodes`（`productMode=any|all`）组合时，追加断言 `matchedTotals.documentCount=1` 且匹配行/数量不重复。**
- 入/出库 `keyword` 与 `containerNo` 可同时存在（AND）；同一单号/柜号同时命中仍 1 行。
- 搜索含取消趟：命中取消趟柜号时单据出现 1 次；摘要按有效趟次（可能不显示取消趟）；Popover/趟次记录显示已取消状态；`total` 仍只计 1。
- 计划柜号命中（无趟次/有趟次）：出库 `containerNo` 过滤匹配计划柜号 OR 任意趟次柜号；列表/摘要规则与命中路径无关；不把计划命中当作趟次已填柜号。
- 旧库 `p61Ready=false`：`containerNo` 只匹配计划柜号；无 EXISTS；旧结果完整；不因缺列报错。
- 导出与列表同查询：相同筛选/排序列/记录集合；导出不重复数量/重量；`matched_lines` 固定字段不变。

### 7.4 导出

1. **导出选择**：**基线实现已经是可见列导出**——`ListExportPanel` 以当前**可见列**（`columnPrefs.visible`）作为导出列；`ExportPanel` 请求 `columns`；`requestedFields` 按 `listFields` 校验；现有 E2E `tests/e2e/web-exports.spec.ts:148-171` 已覆盖隐藏列不导出/重排顺序。**P8 规格的「导出仍含完整字段」是与基线实现不符的陈旧文本**，本批只做文档口径对齐，**不改现有导出列选择行为/测试、不新增导出字段多选面板**。P21 新增的是柜号列随可见列进入导出、多趟完整对应文本与空值 `—`；**D6 已确认（2026-12-17 按建议）：维持既有可见列导出 + 多趟完整对应文本与屏幕摘要/Popover 的差异；不改变当前导出列选择行为。**
2. **字段清单**：入库 `listFields` 在 `vehicleNo` 后加 `containerNo`（标签「柜号」）；出库 `vehicleNo` 标签「车号」后加 `containerNo`；字段类型 text，Excel 列宽用默认/约 24，不照搬屏幕 140/160。
3. **入库**：柜号列直接输出 `row.containerNo`；空为 `—`；其他字段空值规则不变（仍按既有 `-`）。
4. **出库单元格（车号/柜号）**：
   - 取 `effectiveTrips = trips.filter(status !== 'cancelled')`（与摘要一致；D1 若改口径则同步）。
   - `effectiveTrips.length === 0` → 表头回退值：车号 `row.vehicleNo`（空 `—`）、柜号 `row.containerNo`（空 `—`）。
   - 长度 1 → 该趟的车号/柜号值（空 `—`），不加「第N趟」前缀。
   - 长度 >1 → 按 `tripNo` 升序、逐趟以 `；` 连接：`第1趟 <车号>；第2趟 <车号>`、`第1趟 <柜号>；第2趟 —`；**即使多个趟次同车号/同柜号也逐趟列出**（保持对应关系；屏幕摘要按不同值计数，导出按趟次完整对应，二者是同一 `trips[]` 的不同呈现）；**历史多趟各趟柜号全为 NULL 时同样逐趟列出 `第1趟 —；第2趟 —`（不得合并成单个 `—`）**。取消趟不进入导出完整文本，但在列表 Popover/趟次记录保留。
   - 不对车号/柜号数组分别排序拼接；必须使用同一趟对象/同一 helper；不得错配。
   - 多趟的序与 `tripNo` 升序一致；缺失柜号显示 `—`；不省略该趟、不把其他趟值错配。
5. **订单一行、数量/重量不重复**：`appendPage` 仍只在 `matched_lines` 才按命中行拆行；普通出库订单导出每单一行；数量/重量合计只按订单行/字段累计一次，不按趟数放大；`matched_line` 模式字段固定不变（单号/商品编码/名称/包数/重量；不叠柜号）。
6. **一致性与令牌**：导出读模型复用 `listWebInbound/listWebOutbound` 与同一 predicate；筛选（含 `containerNo`）、排序、分页/范围（page/selected/all）、当前可见列顺序与列表一致；`rowToken`/`viewToken` 包含 `trips[]`；导出期间趟次柜号变化触发既有 409 `EXPORT_VIEW_CHANGED`（正确行为，不视为缺陷）；`requestedFields` 校验仍拒绝未知字段/含身份列要求。
7. **空值**：柜号相关单元格（入库/出库/计划回退/趟次缺失）统一 `—`；不使用 `-`/空白/`null`/「历史未记录」；其他非柜号字段既有空值规则不改。
8. **屏幕 vs 导出**：屏幕列表显示短摘要（`首值 等N辆/个`）+ Popover 完整对应；导出显示有效趟次的完整对应文本（单趟无前缀、多趟带 `第N趟`）；两者**记录集合、数量/重量、趟次对应关系一致**，但单元格文本不要求逐字相同。此差异是 D6 的明确设计，不按缺陷处理。
9. **样本**（用于验收，见 `P21_ACCEPTANCE` §7）：
   - 订单 A：2 趟有效：V1/C1、V2/空 → 屏幕 车号 `V1 等2辆`、柜号 `C1`；导出 车号 `第1趟 V1；第2趟 V2`、柜号 `第1趟 C1；第2趟 —`。
   - 订单 B：3 趟有效同为 V1/C1 → 屏幕 `V1`、`C1`；导出 车号 `第1趟 V1；第2趟 V1；第3趟 V1`、柜号 `第1趟 C1；第2趟 C1；第3趟 C1`；合计不随趟数增加。
   - 订单 C：1 趟有效、1 趟取消（V1/C1 有效，V2/C2 取消）→ 屏幕摘要仅 V1/C1，Popover 显示两趟含已取消，导出仅有效趟 `V1`/`C1`（无前缀）。
   - 订单 D：历史多趟（2 个 confirmed 有效趟 **V1/柜号 null、V2/柜号 null**，计划柜号 C0）→ 屏幕/预览/详情柜号 `—`（不显示 C0 作趟次/实发）；计划柜号在「单据信息」；导出车号 **`第1趟 V1；第2趟 V2`**、柜号 **`第1趟 —；第2趟 —`**（若仅 1 个有效趟则车号该值/柜号 `—`；若无有效趟/仅取消趟则回退计划 C0 或 `—`）；列表行 `containerNo` 字段仍为 C0。
10. **不做**：按趟拆行导出、独立发货明细导出、导出自定义字段柜号（除非字段配置本来就支持；本批不新增）、按柜号列新排序。

### 7.5 报表与其它读模型（边界）

- `report-details` 出库明细继续映射表头 `container_no`（计划柜号），不体现趟次柜号；月单/对账/库存流水/库龄等不含柜号；不因 P21 改变任何报表筛选/统计/导出字段值。`report-fields.ts` 仅 `vehicleNo` 显示标签按 §2.2（D7）。
- 工作清单/扫码等只使用趟次默认柜号/读取（通过既有 trips 命令/读模型），不新增端侧字段；PDA/小程序报文不改、不验收。
- `GET /outbound/trip-summaries` 保持旧语义（仅 chip）；不改变既有调用。

---

## 8. 复制、草稿、修改与留痕

### 8.1 复制与草稿

- 新建空白入库/出库：柜号默认空；不把上一次输入/其他单计划值带入。
- 复制历史入库：其余字段按现有模板规则复制；柜号清空。实现：`receipt-template.ts` 删除 `containerNo` 赋值（不是前端隐藏残留）；模板 URL/入口行为不变。
- 复制历史出库：当前无入口，本批不新增；如将来支持，必须清空计划柜号并不复制趟次/柜号（记入后续）。
- 草稿：`useDocumentDraft`/`useFormDraft` 不改键/结构；`containerNo` 作为普通表单字段保存/恢复；复制新单后主动恢复自己旧草稿导致出现柜号时，属用户主动恢复草稿（按草稿内容保留），不是模板带入。
- 编辑回填：入库/出库表单从原单回填柜号（计划柜号）保留；出库趟次各自从 trip 记录回填；新趟/确认弹窗默认按 §3.2/§5.4；不把旧单实际柜号带入新单（首趟按计划初值规则，仅 `p61Ready=true`；旧库不套）。

### 8.2 修改权限与锁定

- 尚未确认的可编辑单据/当前趟：按现有编辑权限、状态机与 revision/幂等规则允许填写/修改；不新增权限点。
- 已确认/已取消趟次：不可直接改柜号（既有 `TRIP_NOT_OPEN`）；已确认单据锁定/更正规则不变；不新开已确认单据直接修改。
- 计划柜号编辑：按现有 `editOutboundPlan`（仅 open）与 `editShipmentPlan`（open/partially_shipped）规则；只改计划，不追溯趟次；空串归一 null（R-08）。
- 操作审计：按 §4.7；审计详情/摘要可见柜号（计划用 `containerNo`；确认用 `tripContainerNo`；换车旧/新柜号）；审计动作集/危险级别不变。
- 失败写入零写入；不静默丢弃非空柜号；旧库/权限/版本冲突按既有错误码与中文提示。

### 8.3 留痕与 C（后续）

- 本批柜号历史留痕以「趟次记录 + 操作审计 before/after」为限；换车旧趟记录保留原柜号；不建立独立柜号更正历史表/字段。
- C 后续（不本批）：修改前柜号、修改后柜号、所属单据及趟次、修改人/时间/原因；已确认后通过更正功能修改并保留记录；已生成费用单不改费用；已完成结算保留原始结算、通过费用更正；计费/费用快照/按柜收费；打印模板。用户未定计费预留，本批不设计。

---

## 9. 影响范围与实施计划（方案）

### 9.1 预计改动文件（实施阶段，非本 requirements 阶段改动）

**契约/生成物**

- `packages/contracts/src/outbound-trips.ts`、`outbound-shipments.ts`、`web-list-query.ts`、`web-list.ts`、`list-display.ts`、`report-fields.ts`（标签）、`audit-registry.ts`；如共享 helper 放 `outbound-trips.ts`/新模块，由评审确认。
- 生成物：`docs/api/openapi.json`、`docs/api/ENDPOINTS.md`（实施阶段 `npm run openapi` 产生）。

**数据库/API**

- `apps/api/migrations/061_outbound_trip_container_no.up.sql` / `.down.sql`（新增）。
- `apps/api/src/db/migrate.ts`（登记 + up preflight + down 守卫）。
- `apps/api/src/db/schema-support.ts`（`p61Ready`）。
- `apps/api/src/features/trips/policy.ts`（tripSelect/映射、首趟默认、`finishTrip` 柜号、`resolveConfirmTrip` 透传、旧库检查）、`service.ts`（start/save/vehicle）、`read.ts`（list/detail、旧库降级）、`openapi.ts`（说明）。
- `apps/api/src/features/shipments/create.ts`（confirm 柜号、`payloadFor`、审计）、`read.ts`（join/items 柜号）、`plan.ts`（空串归一）、`openapi.ts`。
- `apps/api/src/features/web-lists/inbound.ts`、`outbound.ts`、`query.ts`（如需 EXISTS/参数化）；`openapi.ts`。
- `apps/api/src/features/web-exports/export-cells.ts`（多趟文本）、`generate.ts`/`read.ts`（如需复用 helper/token）；`writer.ts` 预计不改。
- `apps/api/src/features/list-preferences/service.ts` 预计不改（knownColumns 自动随 listFields 接受 `containerNo`；需测试确认）。
- 不改：库存/报表/扫描/工作清单写链、`routes.ts`、侧栏/权限模块、任何 053–060 迁移文件。

**Web**

- 公共：`features/master-data/party-fields.tsx`（拆/胜出 PartySelect/PartyContact，或仅调两处）；`features/master-data/vehicle-field.tsx`（label/placeholder 可覆盖，主数据默认仍车牌）；共享柜号字段（建议 `features/document-fields/container-field.tsx` 或等价）；`components/BusinessList/column-config.ts`（`mergeColumns` **仅入/出库 kind** 自动补列归一化、`displayColumn` preserve；其他 kind 不改行为）、`filters.tsx`、`filter-text.ts`、`document-conditions.tsx`、`view-entry.ts`、`preview-drawer.tsx`（可选 extra）、`use-list-columns.tsx`（如需）、`list-export.tsx`/`features/web-exports/panel.tsx`/`scope.tsx`（**无需改导出列选择逻辑**，保留现有可见列导出；核对文案/字段说明随 listFields 生效）；新共享多趟显示组件/helper（如 `features/outbound/trip-summary.tsx` 或等价，纯 helper 优先放 contracts）。
- 入库：`features/inbound/editor-fields.tsx`、`editor-copy.ts`、`editor-vehicle.tsx`、`editor.tsx`、`receipt-template.ts`、`editor.css`、`list-columns.tsx`、`list.tsx`、`list-filters.tsx`、`list-copy.ts`、`detail-facts.tsx`、`detail-information.tsx`（**柜号空值定向渲染 `—`；共享 helper 不改**）、`object-page.css`（几何复核）。
- 出库：`features/outbound/editor-information.tsx`、`editor-copy.ts`、`editor-vehicle.tsx`、`editor.tsx`、`editor.css`、`list-columns.tsx`、`list-copy.ts`、`list.tsx`、`list-filters.tsx`、`object-copy.ts`、`shipment-copy.ts`、`shipment-metrics.tsx`、`object-sections.tsx`（**单据信息 `containerNo`/计划柜号分支空值定向渲染 `—`；共享 helper 不改**）、`shipment-records.tsx`、`actual-confirm-content.tsx`、`shipment-dialog.tsx`、`shipment-entry.tsx`、`confirm.tsx`、`p5-1/trip-current.tsx`、`trip-history.tsx`、`trip-dialogs.tsx`、`p5-1/use-trips.ts`、`p5-1/copy.ts`。
- 测试：`apps/api/tests/**`、`apps/web/tests/**`、`tests/e2e/**`（新增/同步），`tests/e2e/impact-map.json`。
- 具体以实施 diff 为准；不得越界改无关页面/组件；共享文件由任务合同明确单一修改者，避免并行覆盖。

### 9.2 测试/E2E 影响清单（实施阶段）

- **迁移链（9 文件）**：见 §4.9；`p18-display-scheme.test.ts` 必改；`rewindP53Migrations`/`rewindTo` 自动兼容；新增 P21 迁移测试（up/down/再 up、零回填、旧库 409、down 守卫、既有数据指纹）；**旧库 060 首趟未传/空/null 成功且不套计划默认、显式非空 409 零写入**；**未 053 旧库调用 `p61Ready` 相关读路径不抛错/不 500（p61Ready 先判 p51Ready/表存在）**。
- **API/契约**：新增/扩展 `p21-*`（trip container、迁移、列表/筛选/合计、导出、契约/OpenAPI、审计、幂等、旧库三档）；同步 `list-column-settings`/`list-preferences`（`list-column-settings.test.ts:18` 精确 order 深比较按新合并算法改为相对顺序/合并后预期，不删除字段覆盖；覆盖 inbound/outbound 新算法与其他 kind 不变的 `kind` 边界单测；其他 kind 旧偏好列序回归）、`document-list-filters`、`web-lists`/`web-list-sort`/`p8-list-facets`/`outbound-list-quantities`、`p5-1-*`/`multi-shipment*`/`shipment-*`/`document-extra-fields*`、`b6b-export*`/`web-exports*`、`date-display`/`document-extra-fields-display`/`master-snapshots`、`openapi-schemas` 等按实际断言同步；不删有效旧断言。
  - **审计**：`p5-3-audit-registry.test.ts` 等核对 plan create/update、trip open/draft/vehicle-change、confirm 的 before/after/registry 展示；确认字段名（`containerNo`/`oldContainerNo`/`tripContainerNo`）与动作集/危险级别不变；新增 `P21` 审计场景断言（见 `P21_ACCEPTANCE` B-13）。
  - **trip-summaries**：`p5-1-trip-summary.test.ts` 保持通过；`/outbound/trip-summaries` 结构/语义不变，不被列表/Popover/预览/详情用作多趟摘要来源（见 `P21_ACCEPTANCE` D-09）。
  - **共享快照 helper**：`document-extra-fields-display.test.ts:61-65` 现有 `snapshotText(containerNo)='历史未记录'` 在「仅 UI 定向渲染 `—`」方案下保留；若实现选择改共享 helper，必须单独评审并同步该测试与全部调用方，默认不改。
- **Web/E2E（按 impact-map 与合同定向集）**：入出库表单/模板/补充信息/编辑一致性、详情、列表/列/偏好/默认视图、筛选/chips/回填、预览、导出、确认/发货记录/趟次、样式/可访问性/悬浮提示、壳/计数回归等；T3 报告 §4.3 已列候选清单（`inbound-form`、`inbound-vehicle`、`outbound-form`、`inbound-template`、`document-extra-fields`、`outbound-editor-consistency`、`inbound-detail*`、`outbound-detail*`、`outbound-object`、`inbound-list*`、`outbound-list`、`list-*`、`web-list-preferences`、`document-list-filters`、`list-preview`、`web-lists`、`web-exports`、`outbound-shipping-confirm`、`shipment-ui`、`shipment-layout`、`p5-1-trips-plan`、`hover-tooltip` 等）。新增 spec 必须同步 `impact-map`；`packages/contracts`/`pages`/`components` 触发 `all` 时按用户确认的定向 spec 集执行并记录，全量只留 L3。
  - **既有 E2E 标签/旧行为漂移清单（评审时行号，实施前核对；只更新定位器/期望，保留等价或更强断言，不删断言/不放宽）**：
    - `车牌`→`车号`/`将新建车牌`→`将新建车号`：`boundary.spec.ts:65`、`custom-field-values.spec.ts:230`、`document-extra-fields.spec.ts:104`、`inbound-vehicle.spec.ts:27,164`、`line-batch-grade.spec.ts:207`、`outbound-editor-c.spec.ts:32`、`outbound-editor-consistency.spec.ts:25,29,95`、`outbound-form.spec.ts:45,73,126`、`outbound.spec.ts:177,186`、`owner-filter.spec.ts:236`、`web-list-preferences.spec.ts:20,24,27`、`web-ux-b-drafts.spec.ts:46`。
    - 车辆主数据目录/搜索相关标签（T7R2-F01）：`tests/e2e/master-search-vehicle.spec.ts:26,59`（`/outbound/new` `getByLabel('车牌')` → `车号`）；`tests/e2e/master-option-columns.spec.ts:13,44`（`/outbound/new` vehicles 目录「车牌」label → `车号`）；**同文件 `:111` 的「复制车牌」属主数据页/车辆档案保留，不改「车号」**；只更新定位器/期望，不删覆盖。
    - `柜号`→`柜号（选填）`/新位置/补充信息断言：`document-extra-fields.spec.ts:106,129` 的 `getByLabel('柜号',{exact:true})`，`outbound-editor-consistency.spec.ts:25,88` 的 `^柜号$`/补充信息隐藏断言，`inbound-form.spec.ts:69` 旧 label 顺序；`inbound-template.spec.ts` 增加「复制历史入库后柜号为空且补充信息不因柜号展开」断言（保留既有行复用/指纹断言）。
    - `inbound-vehicle`/`outbound-form`/`outbound-editor-consistency` 等旧 label/错误/提交锁断言改为新排布与「车号」文案，不删字段/校验覆盖；`owner-filter` 顶部快捷条件不含车号、仅高级筛选的语义保持。
    - **既有导出可见列行为保留**：`web-exports.spec.ts:148-171`（隐藏列不导出/重排顺序跟随文件）必须继续通过；新增柜号列/多趟文本/空值 `—` 断言，不按陈旧 P8 文本改成全字段导出。
    - 列表/列相关 spec（`inbound-list*`、`outbound-list`、`b6b-resizable-columns`、`list-column-fixing`、`list-default-view`、`list-row-number`、`list-ux-a-*`、`list-preview`、`web-lists`、`web-list-states`）同步新列/多趟展示/旧偏好 seed（D-03/D-04/UP）；`web-list-preferences` 改「车号」并补旧偏好自动补列；`list-column-settings.test.ts:18` 改相对顺序。
- **视觉**：1440×960/1280×800 真实构建截图；表单（三张）、列表（两页 + Popover）、预览、详情、确认弹窗、发货记录、趟次历史、筛选/导出关键态；存 `.local/evidence/p21-*/`，不进 Git。
- **键盘验证边界**：沿用 P20 T12-F-04 裁决②（`DECISION_LOG` P20-35 / `P20_ACCEPTANCE` T12-F-04）——**P21 不新增专门键盘 E2E**；由非实现者（T7/T9 或合同指定）用一次性只读 probe + 手动键盘步骤逐项记录 A1–A10 适用项；既有键盘/焦点 E2E 保留回归；若实施/评审要求新增键盘 E2E，须用户/队长批准并登记原因。
- **证据日志退出码（T8 t20 F-02）**：L0/L1/L2/L3、定向测试、迁移演练与评审/验证日志必须显式记录 `exit_code`（0/非 0）；仅有 pass/fail 计数、报告声明或工具输出不足以作为收口证据；失败日志必须冻结并保留。
- **不跑**：本 requirements 阶段不运行任何测试/构建/迁移；不得写「已通过」。

### 9.3 建议实施波次（P21 已确认；按派发合同执行）

| 波次 | 内容 | 预计责任（按项目惯例，待派发） | 验证 |
|---|---|---|---|
| W0 | requirements/规格/台账/验收方案（已完成；2026-12-17 用户确认） | T1 | T7/T8 评审/复评/窄复核 pass；用户确认 D1–D7 与 P21-20 组合 L3；不改代码/迁移 |
| W1 | 061 + `migrate.ts` + `schema-support` + trips/shipments 写读 + 契约/OpenAPI + API 单测 | 后端实现 | L0/L2 定向；迁移 up/down/旧库；旧库 409 |
| W2 | Web 表单/列表/预览/详情/确认/趟次/导出 + 列合并 + 测试 | Web 实现 | L0/L2 + L1 受影响 E2E + 双宽截图 |
| W3 | 契约/E2E/迁移链测试同步、边界回归、独立验证/评审、设计理念审计 | 独立验证/评审 | T7 功能、T8 代码、T9/指定非实现者视觉；不预写通过 |
| W4 | 验收记录/台账/closeout、候选冻结、P20+P21 组合 L3（用户 2026-12-17 提前授权，P21 完成后直接执行） | 文档/收口 | 见 `P21_ACCEPTANCE` §9/§10；L3 按 P21-20 |

- A/B 可在 W1/W2 分期实现验证，但同一 P21 发布/验收单元；不得把 B 拆成未验收的后续。
- 预计提交数：方案估算 **9–11 个提交（范围 8–12，不含 merge commit）**：requirements docs 1；迁移/后端/契约 2–3；Web 2–3；测试同步/影响映射 1–2；修复 1；closeout docs 1。最终以派发合同/实际 diff 为准；成员不自行提交，合并/推送/预览需用户明确批准。
- **按用户 2026-12-17 与 P21-20**：P20 未执行的组级 L3 与 P21 L3 在 **P21 最终候选 SHA（= `master@73dd6d86` + P20 累计代码 + P21 柜号实现/测试 + 全部 P20/P21 closeout docs）** 合并执行；**用户已提前授权 P21 完成后直接执行，无需再次询问**；资料与配置组/系统管理组未启动、不纳入本次组合候选；合并/推送/预览重建仍需用户另行明确批准；不自动沿用既有 FL 例外。详见 `TEAM_TEST_GOVERNANCE` §26（2026-12-17 范围调整注记）与 §27（已生效）。

### 9.4 当前状态

- **实现完成（2026-12-17）**：W1/W2 实现（T2 后端/契约/061/OpenAPI；T3 W1/W2 Web + 测试；T6R BusinessList 列自动补列/共享配套/a11y 修复）与修复轮（T25-F-01 t28；T3 t35 视觉修复）已提交；提交链（P21 相关，起点 `47ca3862`）：`65db1de5`（Web W1）→ `f67367d8`（后端/061/契约）→ `9509e1d0`（BusinessList 共享）→ `60e34b88`/`db5b06eb`（docs）→ `3e979bb2`（W2）→ `e61a92e7`（P20 a11y 修复 t31）→ `a557b326`（T3 t35 视觉修复）→ `48397fd8`（T1 docs）；最终 HEAD `48397fd8`，产品/测试字节 = `a557b326`。统计：47ca3862..HEAD **129 files（+5976/−636）**；迁移 **122 文件/61 组/最新 061**；**40/15/23/7 不变**（routes/侧栏/权限零 diff，以 diff 核对）；无新写接口/路由/权限/角色/UI 库/字体/依赖。
- **独立验证/评审/视觉**：T7 L2 pass（t34；preflight/build exit 0、Web 112/112、API 152/152、E2E 43 spec/209 首跑通过、`p21-container-w2` 11/11、`inbound-list-toolbar` 3/3；dist 163 files/8,135,149 bytes/index `1a39dfbd…`/聚合 `15dc8c88…`）；T9 视觉 pass（t27 fail → t35 修复 → t37 pass；F-01/F-02 关闭；0 principle gap；low R-01/R-02/R-03/F-03/F-04）；T8 各评审与终审 pass（t39 无 open blocker/high/medium；可交 T10 closeout 并按 P21-20 跑组合 L3）。
- **L3 R1 已执行·未通过**（`d2c3340b`：完整 `npm run test` 1149/1147 pass/2 fail/exit 1；完整 `npm run test:e2e -- --retries=0 --workers=1` 主 711/6 fail/exit 1 + 目录 22/22/exit 0、总 exit 1；8 失败=产品 2（E3 P21 列序/E6 P20 报表历史）+ 测试 3 项（U1/U2/E1+E2）+ FL-09/FL-20；原始数字/分类见 P21-23 与 `.local/evidence/p21/t10/l3-result.md`）。同 SHA 不重跑。
- **修复 `36f7483b`**（10 files +289/−52）：T6R t42 列顺序仅 containerNo 自动插入、T5 t43 归一化写回 replace、T2 t44 月范围单测、T3 t45 header 4→5 + impact-map 显式引用、T1 t50 文档口径；T8 t42–t45 pass；T7 t51 定向复验 pass（五项定向关闭；FL-09 仍 2/10、FL-20 12/12 未复现，保持 OPEN）。
- **L3 R2 待新候选**：closeout docs 入新候选 SHA 后执行一次完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别、`retries=0`、`workers=1`、独立临时库、清端口/`maozhi_test_*`）；用户 2026-12-17 已提前授权直接跑；失败冻结/分类/新 SHA 完整重做；FL 例外须用户针对组合候选明确批准；数字/结论只落 `.local/p21-test-ledger.md` 与用户报告；**不预写通过**。
- **未合并/未推送/未重建预览**；061 未应用任何常驻/预览/开发库（常驻 `maozhi_preview_ee33f6c8441a55c0` 仍 060、无 `container_no`）；P20 分支/冻结结论未修改；P20-33 组合范围按 P21-20 调整为 P20+P21；资料与配置组/系统管理组未启动、不纳入；计费未设计；C（打印/计费/费用快照/按柜收费/完整更正留痕）未做。
- 文档同步清单见 §12。

---

## 10. 验收与测试计划（摘要，详见 P21_ACCEPTANCE）

- 验收矩阵按 A/B 分项覆盖：字段规则、入库、出库多趟/换车/取消/历史/复制/草稿/重复/部分空、列表列/摘要/Popover/旧偏好/默认视图、预览/详情/记录、搜索/筛选（含去重/统计/旧库）、导出（一行一单/对应/不重复/空值/令牌）、角色/权限/旧 URL/旧能力、迁移 up/down/旧库/指纹。
- **迁移**：up/down/再 up、列可空/无唯一/无索引、零回填、down 守卫（有柜号拒绝）、旧库读写/筛选降级/非空写 409、**旧库首趟未传/空/null 不套计划默认且成功、仅显式非空 409、未 053 库不 500**；既有数据指纹（其它列、shipments、库存、流水、桶）不变。
- **正常+负向**：正向业务流 + 非法长度/trims/非 ISO/重复/空值/全空/多趟命中/取消趟/历史空/旧库/无权限/只读/导出快照变化等。
- **角色/回归**：admin/operator 既有权限；旧 URL/旧参数/列 key/保存视图/默认视图/`viewToken`/导出三范围/旧能力回归；不改 P20 报表/库存筛选回归；R05 报表 spec 回归（只要求未受影响，不把 P21 归为其修复）；P20 历史证据/结论不改写。
- **视觉/可访问性**：1440×960/1280×800 截图；表单几何/首屏；列表 1280 无页面横滚；Popover 键盘/焦点/aria；空/错/加载/禁用/权限；A1–A10 适用项逐项记录（P20_SPEC §2.8 定义；A7/A8 若页面无 KPI/图表记 N/A，不伪造适用结论）。**键盘验证按 §9.2 边界：不新增专门键盘 E2E，一次性只读 probe + 手动步骤 + 独立复验；既有键盘 E2E 回归。**
- **L0/L1/L2/L3**：W1/W2 子批 L0 `check:preflight` + 定向 API/单测 + L1 受影响 E2E；L2 `build` + 定向 + 受影响 E2E；迁移相关加 up/down/再 up 与指纹；**P20 未执行 L3 与 P21 L3 在 P21 最终候选（P21-20）合并执行；用户 2026-12-17 已提前授权 P21 完成后直接执行、无需再次询问；完整 `npm run test` + 完整 `npm run test:e2e` 主/目录分别执行/记录/判定（`retries=0`、`workers=1`、独立临时库、先清端口与 `maozhi_test_*`）；不预写通过、不自动沿用既有 FL 例外；失败冻结/分类/隔离/新 SHA 完整重做；通过 ≠ FL 关闭 ≠ 可合并**；数字与证据只落 `.local/`。本轮 docs 确认未运行任何层级。

---

## 11. 已确认项（D1–D7，2026-12-17 按建议）与 T7/T8 评审关注点

> 用户 2026-12-17 明确确认 **D1–D7 全部按建议**（`DECISION_LOG` P21-19）。以下口径已冻结，可进入实现；验收待实现后按 `P21_ACCEPTANCE` 执行（不预写通过）。T7/T8 评审不是用户确认。若实现需偏离已确认 D1–D7，须先修订本规格与台账并经用户确认。

| 编号 | 已确认事项 | 确认口径（2026-12-17 按建议） | 边界/说明 |
|---|---|---|---|
| **D1** | 多趟摘要/完整查看范围、取消趟、历史空值回退、搜索范围 | 摘要与导出用**有效趟次 = 非取消趟**（含当前 loading/weight_pending/confirmed）；`trips[]`/Popover/趟次记录含**全部趟次**（含取消，标状态）；无有效趟才回退表头计划值；有有效趟但无柜号显示 `—`、不回退计划；061 前历史 confirmed 趟次 null 显示 `—`；搜索匹配**全部趟次（含取消）**；计数按去重不同值（`首值 等N辆/个`），不按趟数 | 若只用已确认趟次：当前趟柜号不在摘要；若搜索排除取消趟：取消历史柜号不可搜；若允许历史回退计划值：会把计划冒充实发；若按趟数计数：重复柜号虚增 |
| **D2** | 出库是否保留 owner 侧重复的「送货人」字段 | 按用户确认书新建/编辑出库只保留「收货人」；移除 owner 侧重复「送货人」输入（现状两字段共用 `contactId` 且后端快照只用客户联系人） | 若保留：需另排第三行/字段并重新设计 1440/1280 几何，且与确认书布局不一致 |
| **D3** | 入库 1280/1440 表单几何（送货人跨两列、柜号移到车号旁增加的行高） | 入库 1440：货主/仓库/送货人 + 车号/柜号；1280：货主/仓库、送货人跨两列、车号/柜号；按 P15 阈值（top≤520/bottom≤700/吸底≤80）真实构建后复测；超阈值优先 token/间距/换行，不缩字号/不隐藏字段；确需改阈值先改规格并获批 | 若几何不达标且不接受布局取舍：需要用户批准新的排布/阈值，或暂缓入库重排 |
| **D4** | 出库车号列是否保留既有排序 | 保留 `sortBy=vehicleNo`（按表头计划/当前车号排序，排序语义已在规格标注）；不新增柜号/趟次排序；摘要显示的是有效趟次值，排序仍按表头值 | 若要求按趟次车号排序：需新增排序键与后端排序设计，超出本批「无新排序」边界；若取消排序：旧能力回归失败 |
| **D5** | 顶部综合搜索标签/aria 与 chips 文案 | 入库「单号 / 柜号」、出库保留「关键字」；两处提示「支持部分单号或柜号」；aria/chips 同步；参数/语义不变 | 若统一为其他文案：只改文案/aria/测试，需保持「单号+柜号」可达名 |
| **D6** | 导出列口径（维持既有可见列行为）+ 多趟导出展示文本与屏幕摘要差异 | **基线实现已经是可见列导出（`list-export.tsx:27-34`、`web-exports.spec.ts:148-171`）；P8「导出仍含完整字段」是陈旧文本，本批仅做文档对齐，不改现有可见列导出行为/测试**。P21 新增：柜号列默认可见时进入导出；出库多趟一行一单，车号/柜号按有效趟次完整对应文本（单趟无前缀、多趟带第N趟/全空逐趟 `第N趟 —`）；屏幕摘要/Popover 与导出不是逐字相同，但记录集/数量/重量/趟次关系一致；不做导出字段多选面板/按趟拆行 | 若用户明确要求改变当前可见列行为或按陈旧 P8 实现全字段导出：属额外变更，需另立变更并评估现有 `web-exports.spec.ts` 等；若要求屏幕/导出逐字一致：需增加仅导出列或改屏幕摘要，另设计；若按趟拆行：会重复数量/重量，违背确认书建议 |
| **D7** | 车号文案统一范围（报表明细扩展列标签、主数据车辆档案） | 入出库全部业务界面/导出 + 报表明细扩展列 `vehicleNo` 标签「车号」；车辆主数据档案页面与 `vehicles`/`masterCopy.plate` 保持「车牌」；内部 `vehicleNo` 不改 | 若不纳入报表明细标签：仅回退该标签，不影响数据；若要求主数据也改：超出本批范围、影响车辆档案/导入/测试，需另议 |

**已冻结、不再作为用户待决（但 T7/T8 可提出 finding）的技术/业务点**：

- T-01 `PATCH /outbound/{id}/trips/{tripId}` 允许 `lines` 可缺省（出现时仍 `min(1)`）并 refine「lines 或 containerNo 至少一个」，`status` 必须伴随 lines；不新增专用柜号端点。理由：空趟无法单独改柜号，且避免新增路由/写链（T2 R-06）。
- T-02 出库列表行 `trips[]` 包含全部状态（结构逐趟配对）+ 服务端 `tripVehicleSummary`/`tripContainerSummary` + 共享 helper；不采用 T3 的 `shipmentTrips` 名称/仅已确认范围（**D1 已确认（2026-12-17）：有效趟次=非取消；helper 按此口径实现**；字段名/结构冻结为 `trips[]`）。
- T-03 列表「柜号」列 key 用 `containerNo`（入库/出库同 key；出库行字段仍计划柜号、展示由 helper 派生）；不使用 `tripContainerNo` 作为列 key。`ListField.width` 为 Excel 列宽，屏幕宽 140/160 在页面列定义；不得把 160 写进 `listFields`（纠正 T2 该处表述）。
- T-04 确认审计字段用 `tripContainerNo`，避免与 `after.containerNo`（计划柜号）冲突（T2 R-16）。
- T-05 迁移 061 up preflight + down 守卫；`p61Ready` 独立且先判 `p51Ready`/表存在（未 053 不执行 `SHOW COLUMNS`、不 500）；旧库读降级/仅显式非空写 409、未传/空/null 旧行为成功；不建索引/唯一/回填。
- T-06 首趟默认覆盖所有创建路径（显式/扫码/工作清单/确认自动）；仅创建时取计划初值，计划修改不追溯；显式 null/空不取计划；**旧库 `p61Ready=false` 不套计划默认（未传/空/null→NULL 成功，仅显式非空 409）**。
- T-07 确认弹窗可编辑本趟柜号（undefined 保持、null/空清空、非空覆盖）；车号仍必须与趟次一致，换车走既有换车；这是「每趟确认发货时保存实际车号/柜号」的落点（T2 R-07）。**当前趟柜号的主要 UI 编辑入口统一为确认弹窗；P21 不为 `PATCH` 仅柜号新增独立按钮/主操作；`PATCH` 仅柜号保留为 API 契约能力（不要求 Web 调用）；见 T-17。**
- T-08 空值口径：柜号界面/导出 `—`（`listCellText` 特判），其他字段既有 `-`/「历史未记录」不改；T2 R-11。
- T-09 **保持基线已有的可见列导出**（`list-export.tsx:27-34`、`web-exports.spec.ts:148-171`；P8 文本陈旧仅文档对齐，非本批行为变更）+ 复用同一读模型/`trips[]`/共享 helper；`matched_lines` 不变；`rowToken`/`viewToken` 柜号变化触发 409 属正确行为（T2 R-17）。
- T-10 列自动补入算法按 §6.4：**仅 `containerNo` 缺失 order 时按默认前驱（车号）插入并重编号 active 列**；其他缺省列（action/option、status/postingState 等）保持 legacy 相对顺序/位置；已有 `containerNo.order` 时整体原样 legacy（不再调整 action 等）；`hideInSetting` 不参与重编号；**仅 `kind === 'inbound' || kind === 'outbound'` 启用**；其他 kind 不改行为，须做跨页旧偏好回归；不改 key/schemaVersion/`list-preferences` 结构；`completeColumns` 不依赖；旧偏好/旧查看视图必须测试；不自动写服务端偏好。
- T-11 本轮不改报表/对账/月单的柜号取值（出库报表仍计划柜号）；不改库存写链/权限/角色/路由/端侧；不新增 UI 库/字体。
- T-12 `trip-summaries` 保持旧语义，不用于多趟柜号；完整查看只依赖 `trips[]`。
- T-13 搜索含取消趟、使用 `EXISTS`（不 JOIN）只匹配、`p61Ready` 为门；`total`/`summary`/`statusCounts`/导出不重复；`matchedTotals` 仅 `productCodes`（+`productMode`）组合时返回并断言，普通查询不返回该字段属正常。
- T-14 迁移链 9 文件补 061 down，`p18-display-scheme.test.ts` 必须改；其余动态 fixture 兼容；新增 P21 迁移测试。
- T-15 无新路由/权限/角色/写链；admin/operator 权限不变；历史只读单不开放；P20 与既有 FL 例外不自动延续。
- T-16 **共享 `mergeColumns` 归一化仅入/出库 kind**；audit/stock/6 报表等其他 kind 保持原行为；验收加跨页旧偏好（完整 order/部分 order/仅宽度）列序不变回归（`P21_ACCEPTANCE` D-10）；不改共享列偏好 key/schemaVersion；单位测试覆盖 `kind` 边界。
- T-17 **同车号换车**：不建新趟；未携带 `containerNo` 保持旧 200 `unchanged`；携带 `containerNo`（含 `null`/空）→ 422 `TRIP_VEHICLE_UNCHANGED`「车号未变化，请直接修改当前趟柜号」，零写入、不静默丢弃；Web 弹窗同车号拦截并提示。**旧库 `p61Ready=false` 且携带非空 `containerNo` 先 409 `SCHEMA_NOT_MIGRATED`（schema 优先，即使同车号）；`null`/空才进入 422/旧 200 分支**。**`PATCH` 仅柜号 UI 边界**：API 契约能力（空趟/API/未来入口），P21 Web 不新增独立保存按钮，确认弹窗是当前趟柜号主要编辑入口；验收仅 API 契约，不要求 Web 专项入口。

> T7/T8 评审/后续实现若需变更**已确认 D1–D7** 或 T-01…T-17，须先修订本规格与台账并经用户确认；若需扩大范围（新路由/表/字段/权限/UI 库/计费/报表口径等），立即停止并报队长/用户，不自行实现。D1–D7 已于 2026-12-17 全部按建议确认（P21-19），不再以「待确认」为由阻断实现。

---

## 12. 文档同步与历史保留

**本批新增/更新（requirements 阶段）**

- 新增：`docs/P21_SPEC.md`（本文件）、`docs/P21_ACCEPTANCE.md`（验收方案，未执行）。
- `docs/DECISION_LOG.md`：顶部 P21 段 P21-1…P21-20（新增 P21-19 用户 2026-12-17 确认 D1–D7 按建议、P21-20 P20+P21 组合 L3 提前授权）；保留 P20/P18/P17… 全部历史行；P15-2、P8L-1 等被 P21 部分取代的旧行已自 2026-12-17 用户确认 P21 起标为「部分已废弃/更正（生效）」并保留历史原文；P20-33 旧行保留并加范围调整注记（组合候选由「P20+资料与配置组+系统管理组」调整为「P20+P21」）；引用 P20-32/33/34/35 但不改其内容/结论。
- `docs/IMPLEMENTATION_PLAN.md`：顶部 P21 段更新为 requirements 已确认（2026-12-17；D1–D7 按建议、P20+P21 组合 L3 提前授权）、实现待开始；范围/前置/波次/不做/测试/预计提交/当前状态；P20 段 L3 状态同步为「未执行 L3 与 P21 合并在 P20+P21 组合候选执行（P21-20）」。
- `docs/PRODUCT_MASTER.md`：顶部 P21 状态入口、§6.2 最新确认/待实施行（P21 requirements 已确认、实现待开始）、§7 当前路线、§10 文档索引、§9 P21 确认记录；P20 当前状态同步 P20+P21 组合 L3（P21-20）。
- `docs/P15_SPEC.md`：新增 P21 修订节（柜号移出补充信息、车号文案、顶部摘要加柜号、几何复测），旧 P15 文本保留并标 P21 指针；§10 新节。
- `docs/WEB_UX_SPEC.md`：新增 §14.19 P21 跨页契约；在 §14.13/§14.15/§14.18 加 P21 修订指针；修订记录追加。
- `docs/PAGE_REDESIGN_SPEC.md`：新增「入出库柜号优化 P21」段；P8 列表/导出与 P15 表单相关旧句加 P21 修订指针；P8/P15 历史保留。
- `docs/P5_1_SPEC.md`：追加 P21 趟次柜号修订节（每趟柜号、首趟带入/后续空、换车保留、确认保存、不改写链/更正视界）；旧 §2/§3 文本保留。
- `docs/LIST_DEFAULT_VIEW_SPEC.md`：追加 P21 新列自动补入与旧视图兼容节；不改 P10 的 key/结构/默认视图规则，旧验收保留。
- `docs/MASTER_DATA_SPEC.md`：车辆档案节追加「车辆档案仍称车牌，入出库字段统一车号」的 P21 边界注（不改车辆档案字段/页面/接口）。
- `docs/INBOUND_OUTBOUND_LIST_REDESIGN.md`：顶部加 P21 指针（历史文档不重写旧正文）；标志旧柜号/车牌段按 P21 仅作历史参考。

**T10 closeout 文档同步（2026-12-17，docs-only；不改写以上 requirements 阶段历史记录）**

- `P21_SPEC.md`：顶部状态、§0 第 11/12 条、§5 说明、§9.4 当前状态、§13 当前状态/实现确认（containerReady、1280 紧凑策略、F-02 迁移提示、D7 审计范围裁决、残余 R-01/R-02/R-03/F-03/F-04、FL-05、L3 待组合候选）同步；历史 requirements 记录保留。
- `P21_ACCEPTANCE.md`：§3 矩阵 78 行按 T7 L2/T9/T8/T2/T3/T6R 证据更新为「已执行·通过/部分」；§1.2 实测；§9 L3 未执行；§10/§11/§13 同步；不写最终验收/L3/合并通过。
- `DECISION_LOG.md`：新增 P21-21（实现/验证/评审/视觉收口记录、残余、FL-05、L3 待组合候选）与 P21-22（R-01/R-02/R-03 等残余裁决/接受记录，按 T8 t39）；规则行同步；P21-1…P21-20 保留。
- `E2E_FLAKE_LEDGER.md`：FL-05 追加 P21 诊断/修复/关闭记录（历史行保留）；新增 P21 段（L2/L3 状态、FL-05、T3 首轮新 spec 断言调试、inbound-detail-c 漂移、其他非新增项）。
- `AUDIT_FINDINGS.md`：新增 P21 段（T25-F-01、T9 F-01/F-02 关闭；R-01/R-02/R-03/F-03/F-04、T36、T29 R2-F-01、T7-T33-O1、T3/T7 low 保留）；P20 段追加 P21 补记（`e61a92e7`/FL-05）；不改写 P20/P18 历史结论。
- `TEAM_TEST_GOVERNANCE.md`：§26 组合候选状态、§27 状态/§27.4 清单同步（L3 未执行；closeout docs 入候选后由 T10 执行；L3 后不追加提交；合并/push/preview 待批准）。
- `IMPLEMENTATION_PLAN.md`：P21 段状态/验证/提交链/待办/残余同步；P20 段 L3 现状保持（组合候选）。
- `PRODUCT_MASTER.md`：顶部 P21/P20 状态、状态矩阵 P21 影响、§7 当前、§10 文档索引同步（P21 实现/评审完成、L3 未执行、未合并/未推送）。
- `P20_ACCEPTANCE.md`/`P20_SPEC.md`：追加 P21 补记（t31 `e61a92e7`、FL-05 证据、P20 触及面、组合 L3 现状）；P20 历史/结论不改写、P20 未验收、P20 单独 L3 未执行。
- `P15_SPEC`/`WEB_UX_SPEC`/`PAGE_REDESIGN_SPEC`/`LIST_DEFAULT_VIEW_SPEC`/`P5_1_SPEC`/`MASTER_DATA_SPEC`/`INBOUND_OUTBOUND_LIST_REDESIGN`：P21 状态指针由「实现待开始/未开发」更新为「实现/独立验证/评审/视觉完成；L3 未执行；未合并/未推送」；旧正文/历史保留。
- 新增 `.local/p21-test-ledger.md`（P21 测试/L3 计划，不进 Git）与 `.local/evidence/p21/t10/closeout.md`（本报告）；L3 数字/结论只落前者与用户报告。
- `docs/TEAM_TEST_GOVERNANCE.md`：§26 加 2026-12-17 用户调整注记（P20 组合范围调整为 P20+P21，资料与配置组/系统管理组不纳入）；§27「P21 发布单元」自 2026-12-17 生效（P21-20 组合 L3 与提前授权、主/目录分别、失败重跑、FL 例外、候选冻结、合并审批）；不改变既有 L0–L3 定义；不自动沿用 P20-33 原组合范围/既有 FL 例外。
- `.local/evidence/p21-requirements/`：T1 报告 `spec-report.md`、`spec-revision.md`（round 1）、`spec-revision-r2.md`（round 2 低风险收口）、`confirmation-2026-12-17.md`（本轮确认登记）；评审证据 `review-t7.md`、`review-t8.md`（round 1）、`review-t7-r2.md`、`review-t8-r2.md`、`review-t8-r3.md`（round 2/窄复核）。**`.local` 不进 Git；评审 pass 仅为 requirements 文档评审，不代表实现完成或验收/L3 通过；D1–D7 已于 2026-12-17 按建议确认；P20+P21 组合 L3 用户已提前授权；验收仍待实现后执行。**

- 实施期评审依据：`.local/evidence/p21/t8/review-t14.md`（T8 t20；F-01 `containerReady` 契约、F-02 日志 `exit_code`）；本文件 §4.5/§4.6/§9.2 已同步；不改变 §5.4/C-05 旧库首趟不预填口径。


**T10 L3 R1 收口文档同步（2026-12-17，docs-only；不改写以上 requirements/closeout 历史记录）**

- `DECISION_LOG.md`：新增 **P21-23**（L3 R1 原始数字/8 失败分类/修复 `36f7483b`/T8 t42–t45/T7 t51 定向/FL-09/FL-20 OPEN/L3 R2 待新候选/不写通过）；标题、规则行、R1 记录同步；P21-1…22 保留。
- `E2E_FLAKE_LEDGER.md`：FL-09/FL-20 行追加 P21 组合候选 R1/T7 r1fix 证据（保持 OPEN）；新增 P21 L3 R1 段（确定性 5 项已修复不登记 FL；FL-09 2/10、FL-20 12/12 未复现；FL-05 保持关闭；历史行不动）。
- `AUDIT_FINDINGS.md`：P21 段新增 AF-P21-10（L3 R1 产品 2 项已修复）、AF-P21-11（FL-09/FL-20 OPEN）、AF-P21-12（R1 收口口径）；P20 段追加 P20 回归修复补记（E6/U1，`36f7483b`）；不改写历史。
- `P21_ACCEPTANCE.md`：顶部、§0、§3 说明、J-05、§9（L3 R1 未通过/R2 待新候选）、§10.2、§11（R1 与修复段）、§13 同步；78 行执行状态保持既有（77 通过 + 1 部分）；不写 L3/验收通过。
- `P21_SPEC.md`：顶部、§0 第 12 条、§9.4、§13（当前状态/三个结论分离/新增 L3 R1 结果与修复）、§12 本块同步。
- `P20_ACCEPTANCE.md`/`P20_SPEC.md`：追加 P21 L3 R1 与 P20 回归（E6/U1）修复补记；P20 历史不改写、P20 未验收、P20 单独 L3 未执行。
- `IMPLEMENTATION_PLAN.md`、`PRODUCT_MASTER.md`、`TEAM_TEST_GOVERNANCE.md` §26/§27：R1 未通过→修复 `36f7483b`→R2 待新候选；FL 例外须用户针对组合候选批准；L3 通过前不合并；两组不纳入、计费不做、061 未应用；不改 L0–L3 定义。
- `.local/p21-test-ledger.md` 更新 R1 数字/8 项分类/5 项修复/T7 定向/FL/R2 计划；新增 `.local/evidence/p21/t10/l3-r1-closeout.md`。
**不改（历史结论）**：`P18_ACCEPTANCE`/`P19_ACCEPTANCE`/`P20_ACCEPTANCE` 历史验收结论、P20 已执行 L3/评审/视觉记录不改写；`P20_SPEC`/`P20_ACCEPTANCE` 仅按 P21-20 更新当前 L3/组合候选状态并保留 P20-33 原文与调整注记；`docs/api` 生成物（实施阶段再生成）；`DOMAIN_RULES`（如无冲突无需改；本批规则不改变总纲）；页面计数；P20 库存筛选/报表规格的现状；车辆档案/导入模板的「车牌」术语。

---

## 13. 当前状态与放行条件

1. **当前状态（2026-12-17 T10 L3 R1 收口）**：**实现/独立验证/评审/视觉完成；L3 R1 已执行未通过（`d2c3340b`）；修复 `36f7483b` 定向复验 pass；完整 L3 R2 待新候选；未合并/未推送；未最终验收**。A+B 实现完成（迁移 061、API/契约、Web 表单/列表/预览/详情/记录/搜索/导出、测试）；T7 L2 pass（t34）、T9 视觉 pass（t37）、T8 终审 pass（t39）；P21-19/P21-20 用户确认与组合 L3 提前授权维持；P20 未执行 L3 与 P21 合并；资料与配置组/系统管理组未启动、不纳入；本轮 T10 仅改 docs 与 `.local` 台账/报告，未改产品/测试/迁移、未跑测试/构建/L3、未 commit/push。
2. **实现前检查（用户确认已于 2026-12-17 完成；实现/验证/评审均已完成，均按派发合同/实现前核对）**：
   - 本规格与 `P21_ACCEPTANCE` 已经 T7/T8 独立评审/round 1–2 复评与窄复核 pass（仅 requirements 文档评审；证据见 `.local/evidence/p21-requirements/review-*`）；后续任何变更仍须评审；
   - 用户已于 2026-12-17 确认本方案与 D1–D7 全部按建议；确认结果已写入本规格/`P21_ACCEPTANCE`/`DECISION_LOG` P21-19；
   - 范围/计数/迁移 061/旧库/权限/不变量被实现成员明确接受；
   - L3 按 P21-20：P20 未执行 L3 与 P21 L3 在 P21 最终候选（`master@73dd6d86` + P20 累计代码 + P21 实现/测试 + 全部 P20/P21 closeout docs）合并执行；用户已提前授权 P21 完成后直接执行、无需再次询问；合并/推送/预览重建仍需用户另行明确批准；不自动沿用既有 FL 例外；
   - 实现合同明确「不改 P20/不启动两组改造/计费不做」等边界。
3. **实现阶段（已完成）**：按派发合同创建迁移 061、改产品代码/测试并完成修复轮；守卫了不变量、迁移链与验收方案；T8 t39 核对无范围外变化（无新路由/表/权限/UI 库/计费/报表口径变化）。
4. **三个结论分离**：本方案完成 ≠ 实现完成 ≠ 验收/L3 通过 ≠ 可合并；**当前实现/独立验证/评审/视觉完成、L3 R1 未通过（修复 `36f7483b` 定向复验 pass）、L3 R2 待新候选、未最终验收、未合并/未推送/未重建预览**；合并/推送/预览需用户另行明确批准。
5. **最终实现确认（T10 closeout 归集）**：①`containerReady` 只读能力标志（`TripList`/`ShipmentList` 顶层；新库 061 true、060 false、未 053 `/trips` 409/`/shipments` false、旧响应缺字段 default false；Web 用 `useTrips`/`useShipments` 控制旧库首趟不预填）已记录于 §4.5/§4.6 并实现/验证（T2 §7、T8 review-t14/t17、T9 t37 真实 060）。②**1280 摘要紧凑策略**（≤1280 对 >16 字符 `FactValue` 用既有 `OverflowText` 单行+完整 Tooltip+Esc/aria；1440 仍 >40；≤90 不变；1281–1439 未测）已记录于 §6.6/J-02（T1 t38），T9 t37 接受并实测 1280/1440 入库 76/76、出库 90/90。③**F-02 迁移提示**：仅 409 + `serverMessage /未应用\s*061/` 显示服务端中文迁移原因 +「当前输入已保留」，确认弹窗与换车弹窗接入；不吞其他 409/422；真实 060 由 T9 t37 关闭；残余 R-01（全局 `ErrorNotifications` 仍通用标题，low）与 T36-F-03（文案匹配维护性）记录。④**D7 审计范围裁决（T8 t39）**：出库详情「操作记录」仍显示「车牌」源于共享 `apps/api/src/features/audit/changes.ts:48`；按现有 D7 枚举范围作 low residual R-02，不阻断 closeout/L3；**不宣称所有页面零「车牌」**；如需合并前解决须另立按动作上下文修复并复验。⑤其它残余：R-03（1280 阈值已补记、1281–1439 未测）、F-03（antd Modal Tab BODY 哨兵）、F-04（列表长值省略，完整在 aria/Popover/导出）、T29 R2-F-01（旧 052 Web 未验）、T7-T33-O1、T3/T7 low；均 low/边界、不阻断。⑥**FL-05**：T7 t26 确定性诊断（非 P21 回归；P20 a11y 钩子 + helper 时序）→ T6R t31 修复 `e61a92e7` → T7 t33 整 spec 3/3 + repeat5 5/5 → T7 L2 首跑 3/3；台账关闭决定见 `E2E_FLAKE_LEDGER` P21 段。⑦**L3 待组合候选**：按 P21-20，候选 docs 入候选后执行；结果只落 `.local/p21-test-ledger.md` 与用户报告。
6. **确认后的台账收口动作（已执行；历史）**：用户 2026-12-17 已确认 D1–D7（P21-19）；`DECISION_LOG` 中 P15-2「补充信息收纳柜号/车辆称车牌」相关部分、P8L-1「不新增列 key/导出仍含完整字段」相应部分已标为「部分已废弃/更正（自 2026-12-17 用户确认 P21 起生效；被 P21-5/P21-6/P21-7/P21-11 取代/更正）」，`PAGE_REDESIGN_SPEC` P8/P15 相关旧句同口径标注并保留历史原文。本动作不删除历史、不改写 P18/P19/P20 历史验收。
7. **L3 R1 结果与修复（2026-12-17）**：①**R1 @ `d2c3340b` 未通过**：完整 `npm run test` 1149/1147 pass/2 fail/exit 1（4097.4s）；完整 `npm run test:e2e -- --retries=0 --workers=1` 主 711/6 fail/exit 1 + 目录 22/22/exit 0、总 exit 1（5497.8s，flaky 0）。②8 失败：产品 2（E3 P21 `autoAddOrders` 未持久化 `action` 错位；E6 P20 `useReportState` 归一化 push）、测试 3 项/6 条（U1 P20 单测 monthRange 漂移；U2 P21 impact-map 缺显式引用；E1+E2 P21 header helper 4→5）、FL-09/FL-20（环境/性能，保持 OPEN）。③修复 `36f7483b`：仅 containerNo 自动插入（T6R t42）、归一化写回 replace（T5 t43）、月范围单测（T2 t44）、header 4→5 + impact-map（T3 t45）、本文档列序口径（T1 t50）；T8 review-t42–t45 pass；T7 t51 定向 pass（五项定向关闭；FL-09 2/10、FL-20 12/12 未复现）。④**L3 R2 待新候选**；FL 例外须用户针对组合候选明确批准；**不写 L3/验收/合并通过**；未合并/未推送/未预览/061 未应用。

## P22 密度口径注记（2026-12-17；历史不改写）

- P22 不改变 P21 的表单/首屏几何、摘要紧凑策略、1280/1440 阈值（D3、J-02 等）与 P21 验收数字/结论。P22 的库存查询内边距调整仅作用于 `/stock/query`（`.stock-query-page .wms-page-shell` 4px→24px + 既有 token 小补偿），仍受 P19/P20 查询首屏门槛（1440×960 ≥7 行 / 1280×800 ≥5 行、首行 y ≤480/≤540）与“不缩字号/不隐藏/不改阈值”约束；P21 的 1280 紧凑策略与其它页面不受影响。详见 `P22_SPEC` §5、`P22_ACCEPTANCE` STK-01…STK-05。
