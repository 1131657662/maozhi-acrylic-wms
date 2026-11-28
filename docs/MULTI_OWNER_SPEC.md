# 多货主模式正式规格（MULTI_OWNER_SPEC）

> 状态：**用户已确认（2026-11-27），业务条款已合并（master）**。**P1-1 已实现并合并 master（merge `f1e78ff`，origin/master 同步 `f1e78ff`；代码 HEAD `747e36d`）、032 已启用**。实施按 §15 分批；P1 文档就绪与 P1-1 迁移 032 规格见 `docs/P1_1_OWNER_BASE_SPEC.md`，P1-2 货主过滤规格见 `docs/P1_2_OWNER_FILTER_SPEC.md`。
>
> 来源：`.local/multi-owner-requirements.md`（2026-11-27 第 1–19 轮）、`.local/multi-owner-flow.md`（v0.3）、`AGENTS.md`、`docs/DOMAIN_RULES.md`、`docs/MASTER_DATA_SPEC.md`、`docs/OUTBOUND_FACT_SPEC.md`、`docs/CUTOVER_PLAN.md`、`docs/UX_STANDARDS.md`、`docs/WEB_UX_SPEC.md`、`docs/DECISION_LOG.md` 与当前 `apps/api/migrations/001–032`、`apps/api/src/db/weight.ts`。
>
> 权威关系：本文已由用户 2026-11-27 确认；实施前按 §18 同步修订 `AGENTS.md`、`docs/DOMAIN_RULES.md`、`docs/README.md`、`docs/DECISION_LOG.md`、`docs/MASTER_DATA_SPEC.md`、`docs/OUTBOUND_FACT_SPEC.md`、`docs/STOCK_PAGE_SPEC.md`、`docs/PDA_SCAN_SPEC.md`、`docs/CATALOG_PAGE_SPEC.md`、`docs/STOCKTAKE_SPEC.md`、`docs/REPORT_SPEC.md`、`docs/REPORTS_PAGE_SPEC.md`、`docs/NUMBERING_SPEC.md`、`docs/PRINT_SPEC.md`、`docs/WEB_UX_SPEC.md`、`docs/UX_STANDARDS.md`、`docs/PAGE_REDESIGN_SPEC.md`、`docs/VISUAL_SPEC.md` 等被 §18 点名的文件。未列出的旧规则继续有效。
>
> 本文件按用户 2026-11-27 指示新增，已在 `docs/README.md` 登记；2026-11-27 第三稿按 t4 六条残余与用户 17 项决定定稿，用户已确认并已合并；P1 文档就绪批按 §18 同步了 `AGENTS.md`、`DOMAIN_RULES.md`、`MASTER_DATA_SPEC.md`、`NUMBERING_SPEC.md`、`README.md`、`DECISION_LOG.md`，旧的「待合并」状态表述不再生效（保留在修订记录作历史）。

## 0. 阅读约定

### 0.1 本文使用的关键标识

| 标识 | 含义 | 是否展示 |
|---|---|---|
| `owner_code` | 货主编码，系统生成（沿用 `S` + 4 位；界面不展示，见 §2.5） | 内部/审计 |
| `product_id` | 商品（SKU）内部 UUID，唯一身份；数据库物理列可为 `master_products.id` | 内部/审计 |
| `external_code` | 货主给的商品编码别名，可空、可改，货主内唯一 | 可展示（辅助） |
| `batch_id` / `batch_no` | 批次内部 UUID / 批号 | 批号展示 |
| `grade` | 等级，批次属性；空串表示「未分级」 | 展示 |
| `measure_mode` | `package_tonne`（按包/吨）或 `piece_weight`（按件重） | 映射为中文 |
| `inventory_layer` | `aggregate`（聚合层）或 `bucket`（件重桶层） | 映射为中文 |
| `piece_weight_tonnes` | 单件重量，`DECIMAL(12,4)` 吨；最小单位 100 克（0.0001 吨） | 展示为 kg |
| `pick_channel` | 出库拣货通道 `paper`（纸单）/`pda`（PDA），建单二选一 | 映射为中文 |

界面文案仍按 `docs/UX_STANDARDS.md` 映射，禁止直接显示库值、UUID、内部编码或英文枚举。

### 0.2 本文与现有规格的优先级

本文已由用户 2026-11-27 确认：

1. 业务规则冲突时，`AGENTS.md` 红线优先；本文 §18 列出的红线修订已随规格确认，实施前须同步落地到对应文档；
2. 本文未覆盖的更正、日期、分批发货、盘点、审计、导出、打印规则继续按 `DOMAIN_RULES.md` 与各专项规格执行；
3. 本文只增加多货主维度，不改变「Web 明确确认才动库存」「扫码不参与库存」「负库存禁止」「单用户」四项核心。

### 0.3 用户确认结果（2026-11-27）

用户已于 2026-11-27 确认以下各项（不再作为待确认清单）：

1. 货主=来货方、客户=收货方，界面不再出现「供应商」；
2. 计量模式按入库行/出库行选择，不按货主定死；
3. 入库「件重行」逐件录件重（对 `AGENTS.md` 现有「入库只录包数和总吨数」的修订单）；
4. 聚合层与件重桶层并存，老库存聚合层数值不动；
5. 订单行锚点=`行号 + 货主 + 商品 UUID + 批次/等级`，编码只是可空、可改的别名；
6. 条码按货主隔离、按货主整版导入、只作辅助、不产生库存、不做标签打印；
7. 通道互斥：建单二选一「纸单 / PDA」；纸单单不进 PDA，PDA 单不打印纸单；小程序只辅助纸单；
8. 独立拣货任务：生成→打印→勾选→提交；纸单由任务打印，勾选结果 Web 回录；PDA 单不生成纸单任务；
9. 通道只提交「选择/预填」；**唯一实发是 Web 逐桶/逐行录入并由操作员确认**；差异待复核后 Web 改选，再确认一次；
10. 件重精度统一为 100 克（0.1kg），沿用现有 `%100`、`DECIMAL(12,4)` 与 CHECK，不新增克列；不为精度新增迁移；
11. 旦数/孔数/光泽/色号、生产线/生产厂等质量与生产属性全部走自定义字段，不进核心；
12. 小程序批准有限写入：只对纸单提交发货选择，不确认、不扣库存；
13. 入库/出库字段清单（§9、§10）与信息字段边界；
14. 自定义字段 7 类对象、全局一套定义、JSON + 索引、停用保留历史、不参与库存；字段配置放「基础资料」页签，不新增侧栏菜单；
15. 老数据迁移：默认货主、聚合库存不动、历史单据补货主、条码目录按货主、`sku.txt` 继续兼容；
16. 切换运行手册（§14.11）与迁移验收门禁；停写窗口 2 小时、决策/签收人=用户、对账失败回滚；
17. 五阶段分批计划（§15，约 30 批）与每阶段出口条件；
18. 本文 §18 的旧规则修订清单；
19. 本文 §19 Q1–Q22 的结论（全部已关闭；实现方不得再自行假设）。

## 1. 范围、首版不做与后续里程碑

### 1.1 首版范围

首版只做「多货主仓储作业」：

- 货主档案、客户档案、商品（SKU）、批次/等级、条码目录按货主；
- 入库按行选择「按包/吨」或「按件重」，形成聚合层或件重桶层库存；
- 出库建单二选一「纸单 / PDA」；纸单由独立拣货任务生成/打印/勾选/提交，PDA 扫/选，小程序只辅助纸单；
- 纸单/PDA/小程序提交的是选择/预填；Web 逐桶/逐行录入实发并唯一确认扣库存；
- 出库差异待复核；
- 入库/出库/商品/批次/货主 7 类对象自定义字段；
- 库存、流水、报表、盘点、调整、看板全部按货主过滤，库存页显示双层；
- 老数据补默认货主；默认货主继续兼容 `sku.txt`；
- 切换/迁移演练、运行手册与回滚。

### 1.2 首版明确不做

| 不做 | 边界 |
|---|---|
| 仓储费/结算/发票/对账单 | 只保留单据类型与引用字段口子，不建表、不算价、不开票（§1.3） |
| 退货/RMA 流程 | 只保留单据类型与来源单引用，不做换货、退货入库流程、货物状态机（§1.3） |
| 仓库间调拨/货主间调拨 | 只保留类型与对方货主引用，不做在途、审批、调拨单（§1.3） |
| 借出/归还 | 只保留类型与对方货主/预计归还引用，不做押金、担保、归还流程（§1.3） |
| 库位/垛位管理 | 只作为信息字段记录，不建库位主数据、不做移库/移垛、不进入库存键（§9.3、§10.2） |
| 标签打印 | 不买打印机、不做标签模板、系统不生成条码/标签（§7.1） |
| 件级 CPBM/件级追溯 | 只到件重桶层与批次/等级；纸单不印内部件码（§11.1） |
| 纸单/PDA 同单并用 | 建单二选一后互斥：纸单单不进 PDA，PDA 单不打印纸单（§8.1） |
| 小程序确认/扣库存 | 小程序只辅助纸单提交选择；确认仍在 Web（§8.7） |
| 客户/货主登录、多租户、RBAC、多级审批 | 仍为单操作员；不做货主自助端（§2.1） |
| 库存预警、成本/金额、暗色模式、无限滚动、行内编辑单据 | 沿用现有不做清单 |
| 迁移老 ERP 历史单据、承接未完成单据 | 仍按 `CUTOVER_PLAN.md` 禁止；本文「历史单据补货主」只指本系统存量数据回填（§14.10） |

独立拣货任务**纳入首版**，见 §8.8；不是「不做」项。

### 1.3 后续里程碑：只留口子，不建表

后续要做计费、退货、调拨、借出，首版只在**主数据/单据类型/引用字段**留扩展位：

| 后续功能 | 首版只做 | 首版禁止 |
|---|---|---|
| 计费/结算/发票 | 货主档案保留备注与自定义字段能力；单据类型枚举预留 | 不建合同/费率/对账单/发票表，不算费、不出账单 |
| 退货 | 入库类型预留「退货入库」，出库类型预留「退货出库」；表头 `related_doc_no`、`related_owner_code` 可记来源单 | 不建退货单/RMA 表，不做退货原因/货物状态/重新入库流程 |
| 调拨 | 入库/出库类型预留「调拨入库/调拨出库」；`related_owner_code` 可记对方货主 | 不建调拨单/在途表，不做审批与双仓事务 |
| 借出 | 出库类型预留「借出出库」、入库类型预留「归还入库」；`related_owner_code`、备注可记借出方 | 不建借出单/押金/预计归还表，不做归还核销 |

规则：

- 首版启用：入库「采购入库 / 其他」；出库「销售出库 / 样品出库 / 其他」；
- 预留中文值：退货入库/退货出库、调拨入库/调拨出库、借出出库/归还入库；预留类型写入 `packages/contracts` 的枚举与中文映射，但首版服务端只接受已启用类型；提交预留类型返回 422 `BILL_TYPE_NOT_ENABLED`，不允许靠类型绕过流程；
- `related_doc_no` / `related_owner_code` 只是信息字段，不建外键、不参与库存计算、不产生自动核销；
- 后续里程碑实施时必须先新增迁移与本规格修订，不能直接复用首版字段「先跑起来」。

## 2. 货主化

### 2.1 角色

| 角色 | 定义 | 系统能力 |
|---|---|---|
| 操作员（一个人） | 系统唯一使用者 | 建单、录件重、提交选择、Web 确认、查库存、对账 |
| 货主 | 仓库内货物的来源方/货权方，即「来货方」；原供应商档案改称货主 | 不登录；作为主数据/单据/库存/条码的隔离维度 |
| 客户 | 货物发给谁，即「收货方」；与货主不是同一概念 | 不登录；出库单收货对象 |
| 仓库 | 实际存放地点 | 不变 |
| 系统 | Web、PDA、小程序、纸质单据 | 单用户；Web 为唯一库存确认点 |

### 2.2 供应商表的处理

- `master_suppliers` **改名为货主表** `master_owners`（仅该表）；`supplier_code` 列改名 `owner_code`；
- 联系人表 **不能直接把 `supplier_code` 改名为 `owner_code`**：012 已有生成列 `party_contacts.owner_code = COALESCE(customer_code, supplier_code)`，直接改名会撞列。正确做法见 §14.2：
  - 保留生成列名 `owner_code`，把物理关联列改为 `owner_ref_code`（原 `supplier_code` 回填），再重建生成表达式与 CHECK；
  - `party_contacts.party_type` 由 `('customer','supplier')` 改为 `('customer','owner')`，同步迁移行值；
  - 保持 `UNIQUE(id, party_type, owner_code)`（`party_contact_defaults` 的外键目标）与 `INDEX(party_type,owner_code,active,id)`；
  - `party_contact_defaults` 实际列是 `party_code`，**没有 `supplier_code`**；只迁 `party_type`，`party_code` 值沿用原编码，重建外键 `(contact_id,party_type,party_code) → party_contacts(id,party_type,owner_code)`；
- 界面、纸单、导出、错误提示、接口返回标签**一律只显示「货主」**，不显示「供应商」；旧中文不得作为同义词并存；
- 内部允许保留历史字段名/旧接口别名一个阶段（§2.5），阶段 5 删除；新建货主必须显式建档，不在单据里静默创建（沿用 `MASTER_DATA_SPEC` §8.1）。

### 2.3 货主档案字段

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `code` | VARCHAR(80) | 系统生成 | 沿用 `S` + 4 位；不可编辑；界面不展示（§2.5） |
| `name` | VARCHAR(200) | 是 | 货主名称；界面主显示 |
| 联系人/电话/地址 | `party_contacts` | 否 | 一个货主可多条，默认一条；送货人从默认联系人带出 |
| `default_customer_code` | VARCHAR(80) / FK | 否 | 出库客户默认值；停用客户不得再作为默认 |
| `preferred_measure_mode` | `package_tonne` / `piece_weight` / NULL | 否 | 仅新建行预选，任何时候可改；不参与校验与库存（§5.2） |
| `preferred_pick_mode` | `scan` / `manual` / NULL | 否 | 仅界面默认焦点，不是开关；不改变本单已选通道（§7.5） |
| `memo` | VARCHAR(500) | 否 | 备注 |
| 自定义字段 | JSON | 否 | 按 §12 配置 |
| `active`、`legacy_code`、`search_text`、时间戳 | — | — | 沿用现有主数据规则；`legacy_code` 是老 ERP 编码，不作为货主关联列 |

默认货主：

- 迁移时创建一条 `is_default=1` 的默认货主，承载全部存量库存、商品、单据、条码目录；
- 全系统恰好一条默认货主；不可停用、不可删除；名称可改并留审计、编码不变（用户 2026-11-27 确认）；
- **新单不预选默认货主**：默认货主只是存量承接者，新建入库/出库必须显式选择货主，避免误挂（用户 2026-11-27 确认，Q21 关闭）；
- 默认货主**不是只能聚合**：迁移后它同样可以按件重入库形成桶层；「不动」指存量聚合行数值不动（§14.4）。

### 2.4 货主必填、停用与退场

- 入库单、出库单、库存行、流水、条码目录、商品、批次、盘点单、调整单都必须能解析到唯一货主；数据库列最终 NOT NULL；
- 货主停用前必须同时满足：聚合库存包数/吨数均为 0、桶层件数为 0、无进行中入库/出库/盘点/出库选择/拣货任务、无未确认调整；任一不满足返回 422 并列出引用；
- 有库存货主不能停用；退场必须先清零/退仓（正常出库或库存调整，禁止负库存），再停用；
- 停用后新单选不到，历史单据仍显示名称快照；历史筛选仍可选停用货主，默认不含停用（用户 2026-11-27 确认，Q18 关闭）；不物理删除；
- 货主改名不回写历史单据；历史单据的显示口径见 §14.12（默认货主 + 历史名称），缺失快照显示「历史未记录」。

### 2.5 编码与接口命名

- 货主编码沿用 `S` + 4 位系统生成：编码是内部标识，界面不展示；用户 2026-11-27 确认保留 `S`，不改 `O`（Q3 关闭）；
- 新接口 `GET/POST/PUT /api/v1/master/owners`；旧 `/api/v1/master/suppliers` 在阶段 1 保留为**已废弃别名**（读写同 owner），阶段 5 删除；Web 不调用旧别名；
- 数据库/代码里的 `supplier` 只允许出现在「历史字段名、迁移脚本、废弃别名、`legacy_supplier_code`」中；界面文案、纸单、导出、错误提示零出现；
- **同名货主（用户 2026-11-28 确认，P1_2 §11 Q11）**：允许 `name` 重复（编码唯一即可）；因编码不展示，列表/选择器/详情以「名称 + 默认联系人（姓名/电话）+ 地址/默认客户 + 状态」区分，候选不得回退显示编码；缺字段显示「—」/「历史未记录」，引导维护联系人/地址而不是新增编码列（落点 `MASTER_DATA_SPEC` §6/§11/§12、`WEB_UX_SPEC` §14.4、`P1_2` Q11）；
- 单据类型、状态、渠道等界面仍按中文映射，不因改名暴露 `owner` 等库值。

### 2.6 客户必填规则

客户 = 收货方，出库单必填字段，但采用「货主默认 + 单据可改 + 空值提示后允许保存」：

1. 新建出库单时，若货主有 `default_customer_code`，自动带出；无默认则空；
2. 单据上可临时改选客户；客户必须启用；
3. 客户为空时，保存前弹出提示「未填写客户，是否继续保存？」，确认后允许保存；
4. 空客户保存成功但返回警告 `CUSTOMER_MISSING`，并写审计；再次打开仍显示「未填写客户」；
5. 界面、详情、纸单、导出统一显示「未填写客户」，不显示空白、`null` 或内部码；这是 `UX_STANDARDS` 空值通用规则「—」的唯一专项例外；
6. 数据库 `customer_code`、`customer_name` 允许 NULL；一旦填了客户，仍保留客户名称快照；
7. 客户在首次生成发货记录后不可改（沿用现有计划编辑限制）；空客户不是「无客户单」，统计与导出单列「未填写客户」；
8. 客户停用不影响历史单据；停用客户不能被选为默认或新单客户。

## 3. 核心不变量（实现必须一直成立）

1. **库存只由 Web 明确确认变更**：入库确认、出库确认、盘点回写、库存调整；纸单/PDA/小程序/Web 的「选择」都不写库存；
2. **唯一实发是 Web 人工录入**：出库实发由操作员在 Web 按当前单据行模式逐桶/逐行录入并在确认弹窗确认；通道选择只作预填与差异比较，**通道件数不等于实发**；
3. **扫码不参与库存**：条码只用于查找/带出候选与扫码记录；扣减数量取 Web 人工确认的实发；
4. **负库存禁止**：聚合层包数/吨数、桶层件数任何一项不得为负；不提供绕过开关；
5. **入库不扫码**：件重行逐件录的是人工重量，不由条码或统一件重推算总重量；
6. **同事务**：Web 确认在同一事务内写库存、流水、审计、发货记录与选择/复核状态；失败整单回滚；
7. **通道互斥**：出库单建单二选一 `paper`/`pda`；纸单单不进 PDA，PDA 单不打印纸单；小程序只辅助纸单；
8. **拣货任务不扣库存**：任务状态只到生成/打印/勾选/提交，提交是 Web 回录选择；库存仍只由 Web 确认发货扣减；
9. **一条出库行只有一种计量模式**：同一商品两种库存都有时必须拆成两行；行模式在生成首个选择/发货记录后锁定；
10. **订单行锚点唯一**：`订单行 + 货主 + 商品 UUID + 批次/等级` 确定一行；编码只是别名，不作主键；纸单一行一批次/等级，跨批次拆行（§8.6，用户 2026-11-27 确认）；
11. **条码搜索只在当前行内**：不跨行、不跨货主自动匹配；同一出库单内同一条码只能计入一次；
12. **两级库存并存**：同一商品可同时有聚合行与桶行，合计=折吨相加；库存页必须显示两层并可下钻；
13. **自定义字段不参与库存**：不参与库存键、数量、金额、负库存、盘点差异与任何校验分支；
14. **重量精度 100 克**：件重、发货重量、桶总量均以 100g（0.0001 吨）为最小单位；现有 `weight_grams` 必须为 100 的倍数，吨数列 `DECIMAL(12,4)`；不新增整数克/克列/迁移；
15. **单据不可变事实**：扫码记录 UUID/正文不可变；发货记录不可改；更正/撤销只追加记录；
16. **单用户**：不建多租户/RBAC；操作人、owner 字段从会话取，不硬编码；
17. **历史兼容**：`frozen` 仅兼容历史，不新增写入；老 ERP 历史单据仍不迁移、不承接。

## 4. 商品（SKU）、批次与主数据

### 4.1 SKU 身份

- **SKU 身份 = 货主 + 品名 + 规格/型号**；`UNIQUE(owner_code, name, model)`；
- 内部主键为 `product_id CHAR(36)`（UUID）；数据库物理列可暂为 `master_products.id`，业务身份与唯一键用该 UUID。新建 SKU 时 `master_products.code = product_id`（系统内部兼容键，不展示）；
- 用户所说的「编码」是 `external_code`：**可空、可改**、货主内唯一（非空时 `UNIQUE(owner_code, external_code)`）；编码不是全局主键，不参与订单行锚点；
- 编码变更必须留审计；历史单据显示保存时的名称/编码快照，缺失显示「历史未记录」；当前编码唯一不等于历史编码不可重复；
- 商品名称/规格必填；规格沿用现有 `model` 字段（如 `3.66dtex * 102mm`）；
- 同一 SKU 可被多个货主分别建档，名称/规格相同互不影响；
- 兼容策略：存量 `master_products.code` 保留为内部别名，历史外键/URL/报表继续可用；新逻辑以 `product_id` 为准；首版不删除旧 `code` 列（§14.1）。
- 本条修订「商品编码手工填写、外部有含义不可重编」的旧决定（`DECISION_LOG` §3、`NUMBERING_SPEC` §5），列入 §18 C15，已随本规格用户确认（2026-11-27）。

### 4.2 批次与等级

- 批次身份 = 货主 + SKU + 批号；`UNIQUE(owner_code, product_id, batch_no)`；
- 批号必填（件重行必填；聚合行可空）；批号在「货主 + 名称 + 规格」内唯一；
- **等级是批次属性**：同一批次可有多个等级；等级不进入 SKU 身份，不建等级主数据表，按短文本（≤32）录入，空=未分级；
- 批次核心字段：`batch_no`、生产日期、产地、备注、状态；**生产线/生产厂按用户 2026-11-27 决定全部走自定义字段**（与第 16 轮「核心」口径冲突，见 §18 C20）；
- 件重桶库存键包含批次与等级；聚合层库存不区分批次/等级（§5.3）；
- 入库行填写新批号时，保存/确认前显式提示「将新建批次」，用户确认后创建并回填；不静默建档；商品仍只能显式新建或导入。

### 4.3 商品/SKU 字段

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `product_id` | CHAR(36) | 系统 | 内部 UUID 身份 |
| `owner_code` | VARCHAR(80) FK | 是 | 所属货主 |
| `name` | VARCHAR(200) | 是 | 品名 |
| `model` | VARCHAR(200) | 是 | 规格/型号 |
| `external_code` | VARCHAR(80) | 否 | 货主内编码别名，可空、可改、货主内唯一 |
| `category_code` | VARCHAR(80) | 否 | 沿用单层分类，全局 |
| `package_type` / `package_color` | VARCHAR(100) | 否 | 包装类型/颜色 |
| `unit` | VARCHAR(16) | 否 | 默认 KG 或 件；只影响展示 |
| `memo`、状态、来源、库存资格 | — | — | 沿用现有商品规则 |
| 自定义字段 | JSON | 否 | 按 §12 |

> 旦数/孔数/光泽/色号按用户 2026-11-27 决定**全部自定义字段，不进核心**；纤度/长度/回潮率/含油率/强度/伸长率/质检报告号同样自定义。

### 4.4 商品目录维护

- 手工新建/编辑 + Excel 导入；用户 2026-11-27 确认允许按「品名 + 规格 + 批号 + 等级」自动创建商品/批次，但必须先预览确认（Q11 关闭）；
- 导入行错误逐行报告：货主不存在、名称/规格为空、批次重复、编码冲突、重量非法；
- 商品停用：无进行中引用才可停用；停用后新单选不到，历史单据显示快照；
- 改名/改规格不回写历史单据；快照沿用现有字段，缺失显示「历史未记录」。

## 5. 计量模式与双层库存

### 5.1 两种计量模式与精度

| 模式 | 入库行怎么录 | 出库行怎么选 | 形成的库存 |
|---|---|---|---|
| **按包/吨** `package_tonne` | 包数（整数）+ 本次总重量（吨，4 位小数） | Web 填包数 + 吨数 | 聚合层 |
| **按件重** `piece_weight` | 逐件录单件重量（kg，界面 1 位小数 = 0.1kg），件数自动统计，合计重量对纸单 | Web 选件重桶 + 逐桶录实发件数 | 件重桶层 |

- **精度统一 100 克（0.1kg）**：单件重量用 `piece_weight_tonnes DECIMAL(12,4)` 表达（0.0001 吨 = 100g）；`DECIMAL(12,4)` 末位本身就是 100g，无需新增克列或额外 CHECK；界面按 kg 显示 1 位小数；不引入整数克、毫微克或新的克列；
- 现有重量链路：`apps/api/src/db/weight.ts` 的 `gramsToDecimal` 强制 `grams % 100 === 0`；`outbound_shipment_lines.weight_grams` 有 `MOD(weight_grams,100)=0` CHECK（016）；`stocktake_discovery_lines.weight_grams` 同样（025）；吨数列 `DECIMAL(12,4)`；本规格完全沿用，**不为精度新增迁移**（实施仍按 §15 的 032+ 迁移推进）；
- 入库件重行仍**不扫码**；条码只作辅助核对，不由条码推出总重量；
- 出库件重行的重量 = Σ(单件吨 × 件数)，按 100g 精度计算；不得用「总吨数 ÷ 件数」反推单件重量。

### 5.2 模式按行选择

- 计量模式在**入库明细行**、**出库明细行**上选择，不在货主或商品上定死；
- 同一货主、同一商品、甚至同一张单的不同行可以混用两种模式；
- 出库一行只能一种模式；同一商品两种库存都有时拆成两行，分别计划/实发；
- 货主可设 `preferred_measure_mode` 只作新建行默认预选，随时可改，不校验、不阻断；
- 模式锁定：入库确认后不可改；出库在生成首个选择/发货记录后不可改，改模式必须删行重录（未入账/未选择前允许）。

### 5.3 聚合层

- 表：`stock_aggregate`（原 `stock` 改名）；
- 键：`(warehouse_code, owner_code, product_id, source_del_flag)`；`product_code` 保留为历史别名列；
- 与 v0.3「仓库 + 商品」相比增加货主维度：否则新货主按包/吨无法与默认货主隔离；存量行补默认货主，数值不动（§14.4）；
- 数量：`packages INT >= 0`、`weight_tonnes DECIMAL(12,4) >= 0`，两者独立校验、独立扣减；
- **不记录批次/等级/单件重量**；入库/出库行上的批次/等级只是单据信息，不进入库存键；
- 位置信息字段：`last_location_code`、`last_stack_code`、`last_inbound_at` 只记录最近一次入库位置，仅展示、不校验、不进库存键；不做移库/移垛；
- 聚合层适用于：老库存、没有件重数据的货、以及按包/吨作业的新入库。

### 5.4 件重桶层

- 表：`stock_buckets`；
- 键：`(warehouse_code, owner_code, product_id, batch_id, grade, piece_weight_tonnes)`；`grade` 空串表示未分级；
- 数量：`pieces INT >= 0`；重量不单独存，按 `pieces × piece_weight_tonnes` 计算，吨数显示 4 位小数；
- 桶必须属于一个批次；等级可空；同一批次不同等级形成不同桶；
- 位置信息字段：`last_location_code`、`last_stack_code`、`last_inbound_at` 只记录最近一次入库位置，仅展示、不校验、不进库存键；不做移库/移垛；
- 同一商品可同时有多个桶，桶之间不合并、不自动 FIFO；出库选项由人工选择；
- 库存页显示件数、单件重量、折吨；9,018 件样本约 123 种件重，桶数量可控（§17 R13）。

### 5.5 两层并存与合计

- 同一商品可同时有聚合行与桶行；合计吨 = 聚合吨 + Σ桶(件数×单件吨)，按 `DECIMAL(12,4)` 吨汇总后显示 4 位小数；
- 「总包数」口径 = 聚合层包数 + 桶层件数（1 件 = 1 包），但页面必须分层展示，不能把两种数量混成一列而不标注；
- 库存页默认「全部货主」，可切单货主/单仓；提供「全部层/聚合层/桶层」视图；筛选支持品名、规格简写、批号、等级、件重、货主；
- 查询必须由统一 `StockBalance` 服务提供，页面不得散落 `if legacy` 分支；读模型负责把两层合成合计并保留分层明细。

### 5.6 库存流水

- `stock_journal` 增加：`owner_code`、`product_id`、`inventory_layer`、`batch_id`、`grade`、`piece_weight_tonnes`；保留 `product_code` 历史别名；
- 聚合行：`packages_delta`、`tonnes_delta`、`packages_before/after`、`tonnes_before/after`；
- 桶行：`packages_delta` 表示件数增减（1 件=1 包）、`tonnes_delta` 为对应吨（4 位小数，100g 粒度）；`packages_before/after`、`tonnes_before/after` 表示该桶的前后值；
- 每笔库存写入必须带 `operation_id`、`source_line_id`（已有）与审计；流水不可改；
- 现有「同一单据同一商品唯一流水」约束已在 003 删除，本规格继续保持允许同商品多行/多桶多流水；
- 报表、库存页、对账以流水与当前余额交叉核对；更正/撤销追加反向流水，不删除原流水；
- `journal_posting_values` 与 `gramsToDecimal` 既有精度约束不放宽：写库前统一按 100g 校验，禁止以浮点或细于 0.0001 吨的数值入库。

### 5.7 负库存、更正、撤销、盘点、调整

- 任何确认/更正/撤销/盘点回写/调整后，聚合层包数或吨数为负、桶层件数为负一律拒绝，整单回滚；
- 数量更正仍只改数量：不得改货主、商品、批次、等级、件重桶身份、单据类型、客户；聚合行改包/吨，桶行改件数（同桶），改完不得负库存；
- 撤销按全部有效发货记录反向；桶行按原桶、原件数恢复；不允许把桶库存恢复成聚合库存；
- 盘点按货主隔离：一张盘点单只盘一个货主；聚合层盘包/吨，桶层盘件数；差异回写分别作用于两层；锁仓口径见 §13.3 与 §19 Q9；
- 库存调整必须指定货主与层；聚合层调整包/吨，桶层调整件数；原因必填；不产生「层间互转」；
- 纠错转移单不改货主、不改层；改货主/改层一律走撤销重录（调拨属后续里程碑，首版不做）。

### 5.8 统一库存服务边界

`StockBalance` 服务至少提供：

- `getAggregate(warehouse, owner, product)`；
- `getBuckets(warehouse, owner, product, batch?, grade?, pieceWeightTonnes?)`；
- `available(warehouse, owner, product, layer, bucketKey?)`：**只读参考，不做预占**（§13.1）；
- `applyInbound(...)`、`applyOutbound(...)`、`applyAdjust(...)`、`applyStocktake(...)`、`reverse(...)`；
- `totalTonnes(...)`、`totalPackages(...)`（含两层合计口径）。

页面、报表、盘点、调整只能调用该服务/其只读查询，不得直接拼库存 SQL 或根据货主模式分支。

## 6. 订单行锚点

### 6.1 锚点定义

- **内部键**：`outbound_line_id` + `owner_code` + `product_id` + `batch_id` + `grade`（+ `measure_mode`）；
- **人读键**：行号 `01/02` + 货主名称 + 品名/规格 + 批次/等级；
- **编码**：`external_code` 只是货主内别名，可空，不作全局主键，不参与锚点拼接；
- **条码**：`货主 + 条码`，只作辅助；导入多少条码都不影响库存；
- 行号存储为整数，显示至少两位（01、02…；超过 99 按实际位数显示，不截断）；行号在单据内唯一、删除后不重排、不复用；
- 同一单据同一商品允许出现多行；行内字段（批次/等级/模式/备注）决定它是独立一行；
- **纸单一一行一批次/等级**：件重行每行绑定一个批次/等级；同一商品有多个批次时拆成多行，纸单/任务逐行列出，不允许一行跨批次（用户 2026-11-27 确认，Q20 关闭）；

### 6.2 行号与行身份

- `outbound_lines.line_position` 改为行号来源（现有列），新增/编辑时按顺序分配；`inbound_lines` 新增 `line_position`；
- **一次性回填**：存量 `outbound_lines.line_position=0` 的行，按单据内 `id` 升序赋 1..n；已非 0 保留；`inbound_lines` 新增列后按同法回填；历史已打印纸单不重印，详情/导出显示回填后的系统行号；迁移门禁要求零行号/重复行号为 0（§14.8）；
- 删除未生成选择/发货记录的中间行后，后续行号不重排；打印和详情以行号为锚点；
- 行被删除后，其历史选择/发货记录不得存在；存在则禁止删除；
- 行号不是数据库主键；UUID `id` 仍是内部主键。

### 6.3 条码搜索只搜当前行

- Web 出库面板先选订单行，再在右侧面板搜条码/选桶；
- 条码搜索、候选列表、PDA 扫码归属校验全部以当前行为边界；
- 扫到其他行/其他货主的条码：明确提示「该条码不属于当前行/当前货主」并拒绝，不自动换行；
- 同一出库单内同一条码只能计入一次；重复提示「已在第 N 行」，不静默合并；
- 条码目录缺失/无批号/无等级时，按 §7.5 的候选规则处理；不得自动 FIFO、不得自动跨行；
- 图片不进系统：仓库用微信发图、操作员对照选择；系统不提供上传、附件、图片存储（§8.1.1）。

### 6.4 出库行的计划与实发

| 行模式 | 计划 | 唯一实发（库存依据） |
|---|---|---|
| 按包/吨 | 计划包数 + 计划吨数（>0） | **Web 逐行录入实发包数/吨数**，确认时写发货记录 |
| 按件重 | 计划件数 + 计划吨数（建单时填，可超/少提示） | **Web 在确认前逐桶录入实发件数**（按 100g 桶），确认时写发货记录/扣桶 |

- 通道（纸单/PDA/小程序）只提交选择/预填；**通道件数不等于实发，不得直接成为发货记录或扣减依据**；
- Web 实发在确认前是表单草稿，确认时落 `outbound_shipment_lines`；`outbound_pick_selections` 只保存通道建议与差异证据；
- 实发由 `outbound_shipment_lines` 汇总得出，不单独落列；件重行实发=Σ桶件数/Σ桶吨；
- 扫码汇总 `scan_packages/scan_weight_grams` 只作追溯快照，可选、不参与扣减；
- 计划编辑、短装/溢装、待发/溢发、短关、完成、撤销、更正继续沿用 `DOMAIN_RULES` §5 与 `B5C_SPEC`，但数量口径按行模式分别计算；
- 件重行溢发必须填原因（沿用现有规则）；欠发保留待发或短关，不静默消失。

## 7. 条码目录

### 7.1 定位

- 条码只是**辅助查找键**：帮助找到商品/批次/等级/件重候选；
- 条码不产生库存、不扣库存、不要求入库扫码；没有条码也能正常入库/出库；
- 系统不做标签打印、不生成条码、不提供标签模板；「一包一码」只表示货上已有码可导入/可扫；
- 条码目录中移出/删除一条条码不等于出库，不影响库存。

### 7.2 按货主隔离

- 条码身份 = `owner_code + barcode`；同一货主内唯一，不同货主可重号；
- 扫码/搜索必须先确定货主（由订单行决定）；扫到别家条码明确拒绝；
- 条码目录按货主整版快照；每个货主一个当前版本；`catalog_head` 主键改为 `owner_code`；
- **阶段口径（用户 2026-11-28 确认，P1_2 §11 Q8）**：本节目标态由 **P4-6** 落地；**P1 保持单目录**——目录仍属默认货主的遗留目录，页面无货主选择器、`catalog_*` 不加 `owner_code`、不做按货主切换/归属校验，P1 验收不得按多目录断言；P4-6 再按货主整版导入（`CATALOG_PAGE_SPEC` §1/§13、§15.1 P4-6）；
- 历史版本保留可查；用户 2026-11-27 确认不允许回滚旧版改变当前目录，旧版只查；新版发布前可放弃候选（Q14 关闭）；

### 7.3 导入（可选）

新货主接入步骤：

1. 建货主（显式）；
2. 可选上传 Excel/CSV；不上传也能入库；
3. 映射列（条码、件重、品名、规格、批号、等级、编码等）；
4. 预览：新商品、新批次、重复条码、非法重量、错误行；
5. 提交整版快照：该货主条码目录以这次为准，自动对比新增/消失/变更；
6. 完成；PDA/纸单/库存自动按货主隔离。

规则：

- 支持 xlsx/csv；列映射按货主保存（`catalog_import_profiles`），下次复用；
- 条码 + 件重必填；品名/规格必填；批号/等级可空；编码可空；
- 每行一件；文件哈希、行数、错误、版本、操作人留档；
- 整版快照：新版本发布前旧版本仍可查；失败不改变当前版本；
- 重复条码、非法重量、货主不存在、同一行重复列映射分别报错；
- 允许自动创建商品/批次，但必须先预览确认；不允许自动创建货主；
- 默认货主继续兼容 `sku.txt`（规格/条码/重量）作为遗留模板；导入后批号/等级为空，**只用于聚合层商品/重量核对，不强行形成桶层**（§7.5）。

### 7.4 标准列（可映射）

| 标准字段 | 必填 | 说明 |
|---|---|---|
| 条码 | 是 | 不透明字符串，不解析含义 |
| 件重(kg) | 是 | 界面 0.1kg；落库 `piece_weight_tonnes`（4 位小数，100g 粒度） |
| 品名 | 是 | 映射到 SKU.name |
| 规格/型号 | 是 | 映射到 SKU.model |
| 批号 | 否 | 有则精确到批次；无则按商品+件重找候选桶 |
| 等级 | 否 | 有则精确到桶；无则候选 |
| 产品编码 | 否 | 映射到 `external_code`，仅别名 |
| 生产日期/产地 | 否 | 可回填批次信息（以预览确认） |
| 备注 | 否 | 只作信息 |

> CPBM、入库日期等列：用户 2026-11-27 确认首版忽略并提示，不建件级身份；导入表里的 CPBM 不作为件码使用（Q10 关闭）。

### 7.5 扫码、手搜、手选与聚合层

- 有条码：可扫码、可手动搜条码、可从候选列表选；
- 没条码/不想扫：直接手选件重桶 + 件数，或填包/吨；
- 三种方式可混用，结果归到同一笔出库选择；
- 货主/操作员可设默认偏好（扫码或手选），不是开关，任何时候可切；
- **聚合行扫码**：条码只带出品名/规格/条码重量参考并提示「聚合层按包/吨，请手工填包数/吨数」；不生成候选桶、不自动按条码定包、不扣库存；
- **件重行扫码**：有批号/等级 → 精确到桶；无批号/等级 → 按商品 + `piece_weight_tonnes` 找候选桶；唯一候选可直接选中，多桶必须人工选；没有候选桶（只有聚合库存）→ 提示「该货主只有聚合库存，不能按件重出库」；
- 默认货主 `sku.txt` 遗留条码没有批号/等级：只参与聚合层核对，不自动建桶（R6）；
- 扫码记录 UUID 与正文不可变；离线/冲突记录不静默丢弃（沿用红线）。

### 7.6 PDA 与离线

- 只有 `pick_channel=pda` 的出库单允许 PDA 扫码/手选；纸单不进 PDA（§8.1）；
- PDA 选订单后，订单自带货主与仓库；扫到的条码必须属于该货主且匹配当前行/候选；
- PDA 离线目录按货主同步，队列记录带 `owner_code`、目录版本、客户端标识；扫描上下文扩展到货主/批次/等级/桶（§14.7）；
- 「结束扫码」不是出库，不扣库存；PDA 只提交扫码记录/选择；
- 离线补传晚于订单确认时：记录保留为「确认后到达」异常，不自动改库存，不静默删除；由操作员核对并另开单处理（§8.2）；
- PDA 不支持确认/撤销/调整/盘点回写，也不支持纸单任务/打印。

### 7.7 与取样、样品的衔接

- 取样规则已定（`DOMAIN_RULES` §6）但 **`sample_marks` 表当前不存在**：代码与迁移均无该表，B5c 才计划实现；本规格不把它当作既有表扩列，也不回填不存在的行；
- B5c 建 `sample_marks` 时必须带 `owner_code`（条码按货主隔离后的口径），并把取样提示改为按 `owner_code + barcode` 查；若 B5c 晚于本里程碑，取样不纳入本里程碑验收；
- 样品出库仍是正常出库单，按 Web 人工实发扣库存；样品/取样不因多货主改变边界。

## 8. 出库通道、拣货任务与 Web 唯一确认

### 8.1 通道互斥（建单二选一）

出库单新增 `pick_channel`，建单时二选一，保存后固定；要改通道只能在未生成任务/选择/扫码前**作废重开**，不能在编辑计划中改该字段：

| 通道 | 能做什么 | 不能做什么 |
|---|---|---|
| 纸单 `paper` | 生成拣货任务 → 打印 → 仓库勾选/正字 → Web 回录提交；小程序可辅助提交选择 | 不进 PDA；不生成 PDA 扫码任务 |
| PDA `pda` | PDA 扫码记录、手选件重、提交选择 | 不生成纸单任务、不打印纸单、不使用小程序辅助 |
| 小程序 `miniapp` | 仅对纸单订单提交发货选择（§8.7） | 不确认、不扣库存；PDA 单不可用 |
| Web `web` | 建单、计划、纸单勾选结果回录、查看通道建议、**逐行/逐桶录入实发**、差异复核、唯一确认 | 无例外 |

- 同一出库单不存在「纸单/PDA 并用」；用户决定 2026-11-27：纸单/PDA 二选一 + 小程序辅助纸单；小程序不是 `pick_channel` 枚举值，只是纸单订单的辅助入口；
- 纸单订单的纸单由独立拣货任务打印（§8.8）；PDA 订单不生成任务、不打印纸单；
- `pick_channel` 写入单据后不可在编辑计划时改动；要改通道只能作废重开（未入账前，按现有撤销/编辑规则）；历史单据 `pick_channel=NULL`，界面显示「历史未记录」，不得猜测回填。

#### 8.1.1 Web 出库面板（已确认细节）

| 区域 | 内容 |
|---|---|
| 订单行列表（左/上） | 行号、货主、品名/规格、批次/等级、计量模式、计划、渠道建议（已选）、Web 实发（已录）、操作 |
| 右侧发货面板 | 当前行的条码搜索（只搜当前行）、候选桶列表、每桶件数 `+/-`、合计件数/吨；聚合行显示包数/吨数输入 |
| 交互 | 点行切换当前行；条码/手选只产生选择/预填；实发必须在 Web 逐桶/逐行录入；差异提示单独列出 |
| 图片 | **不进系统**：仓库用微信发图，操作员对照选择；系统不上传/不存附件/不存图片 |
| 主操作 | 每页最多一个「确认出库」主按钮；确认前展示差异与实发合计 |

### 8.2 选择与确认分离

- 任何**拣货通道**（纸单/PDA/小程序）提交的都是「选择」（期望发哪些桶/多少件、哪些包/吨），写入 `outbound_pick_selections`；字段至少含：`order_id`、`order_line_id`、`pick_channel`、`channel_source`（paper_task/pda_scan/pda_manual/miniapp/manual）、`inventory_layer`、`batch_id`、`grade`、`piece_weight_tonnes`、`packages`、`tonnes`、`pieces`、`status`（`proposed`/`submitted`/`superseded`/`confirmed`）、`client_key`、`recorded_by`、`recorded_at`、`idempotency_key`、`payload_hash`；**Web 不提交拣货选择（不作为拣货通道）**；Web 回录纸单勾选写入 `outbound_pick_selections(channel_source=paper_task)`，仍属 paper_task 选择，不是 Web 实发；Web 实发独立录入；
- `superseded` 只用于操作员**手工换选/作废**（留审计）；系统不自动覆盖后到选择；后到选择保留并进入复核（Q19 已关闭：只预填、不自动覆盖）；
- 选择不写 `stock_aggregate`/`stock_buckets`/`stock_journal`，不动单据实发；
- **唯一实发 = Web 人工录入**：Web 确认时按当前行模式录入实发/逐桶件数；选择只作预填、差异比较和审计；
- Web 是唯一确认点：`POST /outbound/:id/confirm` 只有 `channel=web` 的已登录会话可调用；PDA/小程序会话调用返回 403 `WEB_CONFIRM_ONLY`；
- 选择状态 `confirmed` 只表示该建议已归档/已比对，**不代表其数量成为实发**；`outbound_shipment_lines` 的数量只取 Web 实发；
- 确认成功后选择状态变 `confirmed`，发货记录生成；确认后新到的选择返回 409 `ORDER_ALREADY_CONFIRMED` 并留审计，不改库存/单据；离线晚到记录保留异常清单，不静默丢弃；
- 重复选择、确认竞态、晚到选择都留审计；同一条码同单只能计入一次，重复选择标「重复」不自动合并。

### 8.3 差异待复核

1. 各通道选择按行汇总（渠道建议）；Web 实发是独立录入的工作副本；
2. 渠道建议与 Web 实发不一致 → 该行标记「待复核」，出库单显示差异条（来源、件数/包数、吨数）；
3. 仓库人工核对实物（纸单/现场/PDA）；
4. 操作员在 Web 改实发/改选，或核对后确认「按实物一致」；
5. 每行写一条 `outbound_selection_reviews`（结论 `matched` 或 `adjusted`、渠道快照哈希、Web 实发快照、人、时间、备注）；
6. 所有待复核行处理完后，Web 点一次「确认出库」，库存只扣一次；
7. 留痕：谁确认、改了哪行、改前改后、来源通道。

规则：

- 未处理完待复核行时，确认返回 409 `SELECTION_DIFF_UNREVIEWED`；
- **选择锁定/追加规则（Q19 已关闭）**：通道选择只作预填；Web 实发独立；后到选择追加并进入复核，**不自动覆盖**；只有操作员手工换选才可把旧选择标 `superseded`；确认后新到选择按 §8.2 处理；
- 重复选择/确认竞态：确认使用订单版本与幂等键；确认中到达的选择按 Q19 追加复核，不得形成第二次扣减；
- 「直接改实发」也算改选：保存 Web 实发时写差异与审计，不单独再弹一次确认；
- 差异复核不是多用户审批，仍是单操作员确认；**必须处理完待复核行才能确认，不允许强制确认**（Q17 关闭）。

### 8.4 Web 确认事务

确认顺序（同一事务）：

1. 校验会话 `channel=web`、`pick_channel` 允许（纸单/PDA 订单都只能由 Web 确认，但通道仍互斥）、订单状态允许（`open`/`partially_shipped`）、盘点锁仓窗口、幂等键；
2. 锁订单行与相关库存行（按 `warehouse, owner, product_id, batch_id, grade, piece_weight_tonnes` 固定排序，避免死锁）；
3. 逐行校验 Web 实发：聚合行包/吨非负、至少一行非全零；桶行件数非负、桶存在、可用量足够；空客户只警告不阻断；
4. 校验待复核行全部处理；校验同一条码未重复计入；
5. 生成发货记录（`outbound_shipments` + `outbound_shipment_lines`，聚合行/桶行按层落；桶行 `weight_grams = 件数 × 单件吨 × 1e6`，必须为 100 的倍数）；
6. 扣减聚合层包/吨、桶层件数，写 `stock_journal`（含 before/after、层、批次、等级、件重吨）；
7. 写 `inventory_operations`、审计、选择状态、复核状态、拣货任务确认引用（不改变 `submitted` 语义）、订单状态（发满自动 `confirmed`，否则 `partially_shipped`）；
8. 提交；任一失败整单回滚，不产生部分库存。

### 8.5 与分批发货、短关、完成、撤销、更正

- 一次确认一条发货记录，按单计不按车计；记录不可修改；
- 短装/溢装允许，按 Web 实发扣库存；溢发填原因；件重行超计划件数/重量同样填原因；
- 待发 = max(计划 − 已发, 0)，包/吨/件分别计算；分批发货、短关、完成、整单撤销沿用现有规则；
- 更正作用于发货记录行；聚合行改包/吨，桶行改件数（同桶），不得改层/货主/批次/等级/件重；
- 撤销按全部有效发货记录反向，恢复聚合/桶库存；不允许负库存；纸单任务已提交/关闭的，撤销后任务保持历史、不重开打印。

### 8.6 纸单与多批次

- 纸单由**独立拣货任务**生成并打印（§8.8），不另建第二套单据；
- 列：客户（空白显示「未填写客户」）、行号、货主、品名/规格、批次/等级、仓库、件重分组、计划件数、勾选/正字、合计；
- **一行一批次/等级**：件重行每行一个批次/等级；同一商品有多个批次时，出库单拆成多行，纸单/任务逐行列出；纸单不把多个批次合成一行（用户 2026-11-27 确认，Q20 关闭）；
- 不印内部件码/CPBM、不印 UUID、不印供应商；
- 打印依赖 B9 积木报表接入；未接入前允许浏览器 A4 降级打印并标注「非套打」；不宣称打印已完成；
- 纸单勾选结果由 Web 回录为 `channel_source=paper_task` 选择（仍属纸单选择，不是 Web 实发），与 PDA/小程序同一套选择模型；纸单本身不扣库存；Web 实发仍按 §8.4 独立录入。

### 8.7 小程序有限写入

- 用户 2026-11-27 批准有限写入：**只对纸单订单**提交发货选择，不确认、不扣库存；
- 小程序流程：选货主/仓库 → 选纸单订单 → 按件重桶 `+/-` 件数或按包/吨填写 → 提交选择；不得确认、不得改单据、不得生成/打印纸单；
- PDA 订单不可使用小程序；小程序提交仍只是选择/预填，Web 实发独立；
- 未批准的更广写入（确认、改计划、改客户等）仍不做。

### 8.8 独立拣货任务（用户决定：要）

**只对 `pick_channel=paper` 的订单生成**；PDA 订单不生成任务、不打印纸单。

表：

- `pick_tasks`：`id`、`task_no`（全局编号，具体前缀/位宽由 P4 开工时在 `NUMBERING_SPEC` 登记，不在本规格猜定）、`order_id`、`owner_code`、`status`、`revision`、`generated_by/at`、`printed_by/at`、`checked_by/at`、`submitted_by/at`、`memo`、`snapshot_hash`；
- `pick_task_lines`：`task_id`、`order_line_id`、`inventory_layer`、`batch_id`、`grade`、`piece_weight_tonnes`、`planned_packages`/`planned_tonnes` 或 `planned_pieces`、`checked_packages`/`checked_tonnes` 或 `checked_pieces`、`sort_order`、`memo`。

状态机（固定）：

`generated`（生成） → `printed`（打印） → `checked`（勾选/正字完成） → `submitted`（Web 回录提交）；任一步在 `submitted` 前可 `cancelled`。Web 确认只更新任务为已提交/关闭引用，不改变任务状态语义。

规则：

- 生成：从纸单订单行/桶生成任务行；同一商品多批次按多行（§8.6）；任务行与订单行/桶绑定；
- 打印：走 B9 或浏览器降级；打印成功/操作员确认后进入 `printed`；补打按现有打印规则，任务版本/原因留痕；
- 勾选：仓库在纸单上勾选/正字；操作员在 Web 回录勾选结果（件数/包数/吨），任务进入 `checked`；
- 提交：Web 提交回录结果，写入 `outbound_pick_selections`（`channel_source=paper_task`；仍属纸单选择，不是 Web 实发），任务进入 `submitted`；**提交不扣库存**；
- 任务不允许 PDA 扫码/修改；PDA 订单没有任务；
- 任务行不改变计划/实发；Web 实发仍按 §8.4 独立录入；
- 任务/行全部操作留审计；作废任务保留历史，不删除；已确认订单的任务不可重开；
- 纸单打印不替代 Web 确认，不宣称纸单=出库。

## 9. 入库流程与字段

### 9.1 流程

1. 建入库单，填主表（货主、仓库、日期、车号、柜号、来货单号、封号、地磅等）；
2. 加明细行，选择计量模式；
3. 按包/吨：填包数、总吨数；
4. 按件重：选商品/批次/等级 → 点「录件重」→ 小键盘逐件录，Enter 加一件，显示已录件数/合计；计划件数可填，超/少提示不阻断；
5. 核对纸单 → 保存为待确认入库单；
6. Web 确认入账 → 聚合层或桶层库存增加，同一事务写流水与审计；
7. 确认后不可改；纠错走更正/撤销/库存调整。

### 9.2 入库主表字段

| 字段 | 键 | 类型 | 必填 | 归属 | 说明 |
|---|---|---|---|---|---|
| 货主 | `owner_code` | FK | 是 | 核心 | 原 `supplier_code` 改名；界面只叫货主 |
| 送货人/电话/地址 | `delivery_name/phone/address` | VARCHAR | 否 | 核心 | 沿用现有；从货主联系人默认带出 |
| 仓库 | `warehouse_code` | FK | 是 | 核心 | 不变 |
| 业务日期 | `business_date` | DATE | 是 | 核心 | 沿用 `DOMAIN_RULES` §2 日期规则 |
| 单据类型 | `bill_type` | VARCHAR | 是 | 核心 | 首版可选采购入库/其他；退货入库保留但禁用 |
| 车号 | `vehicle_no` + `vehicle_id` | — | 否 | 核心 | 沿用车辆隐式建档 |
| 柜号 | `container_no` | VARCHAR | 否 | 核心 | 不变 |
| 来货单号 | `delivery_no` | VARCHAR(100) | 否 | 核心 | 原随货单号改中文名 |
| 封号 | `seal_no` | VARCHAR(64) | 否 | 核心 | 新增 |
| 地磅单号/毛重/皮重/净重 | `weighbridge_no`、`gross_weight_kg`、`tare_weight_kg`、`net_weight_kg` | VARCHAR/BIGINT | 否 | 核心 | 有地磅才用；净重只作信息，不参与库存；与明细合计不一致只提示；公斤按现有重量链路校验 |
| 收货人/电话 | — | — | 否 | 自定义 | 入库侧不设核心字段；用自定义字段 |
| 合同号/来源单号 | — | — | 否 | 自定义 | 不硬编码 |
| 单据备注 | `memo` | VARCHAR(500) | 否 | 核心 | 不变 |
| 关联单据/对方货主 | `related_doc_no`、`related_owner_code` | VARCHAR | 否 | 预留 | 只信息，不建外键、不参与库存 |
| 货主/仓库名称快照 | `owner_name_snapshot`、`warehouse_name_snapshot` | VARCHAR | — | 快照 | 改名/停用不回写 |
| 自定义字段 | `custom_fields` | JSON | 否 | 扩展 | 按 §12 |
| 单号/状态/确认信息/审计 | — | — | — | 系统 | 沿用现有 |

### 9.3 入库明细字段

| 字段 | 键 | 类型 | 必填 | 说明 |
|---|---|---|---|---|
| 行号 | `line_position` | INT | 系统 | 01、02…；新增 |
| 商品 | `product_id` + `product_code` 别名 | FK | 是 | 显示品名/规格，编码只辅助 |
| 批次 | `batch_id` | FK | 件重行必填；聚合行可空 | 新批号需显式确认创建 |
| 等级 | `grade` | VARCHAR(32) | 否 | 件重行可空；空=未分级 |
| 计量模式 | `measure_mode` | ENUM | 是 | 行级；入库按包/吨或按件重 |
| 包数/件数 | `packages` | INT | 是 | 聚合行是包数；件重行是件数（自动统计，1 件=1 包） |
| 本次总重量 | `weight_tonnes` | DECIMAL(12,4) | 是 | 聚合行手填；件重行由件重合计（100g 粒度） |
| 件重明细 | `piece_weights_json` | JSON | 件重行是 | 4 位小数吨字符串数组（100g 粒度）；仅用于确认归桶与留证，不形成件级身份 |
| 库位/垛位 | `location_code`、`stack_code` | VARCHAR | 否 | 信息字段；不校验、不进库存键、不做移库/移垛 |
| 行备注 | `memo` | VARCHAR(500) | 否 | 不变 |
| 商品快照 | `product_name_snapshot` 等 | — | — | 沿用现有 |
| 自定义字段 | `custom_fields` | JSON | 否 | 按 §12 |

### 9.4 件重录入

- 弹窗小键盘逐件录；Enter 加一件、退格撤销上一件、支持粘贴多行；
- 输入单位 kg，界面 1 位小数（0.1kg）；保存为 `piece_weights_json` 的 4 位小数吨（如 `0.3020`），服务端校验必须为 100g 的整数倍；
- 件数自动统计；计划件数可填，已录超/少于计划只提示，不阻断保存；
- 合计重量 = Σ单件吨，按 `DECIMAL(12,4)` 显示 4 位；纸单核对；
- 确认时按「单件吨」分组成桶（相同吨数合并件数）；
- 每件重量必须在合理范围（>0，上限常量，建议 2,000 kg，具体常量表定）；非法值拒绝并定位行/件；
- 入库不扫码；条码目录重量只作核对，不参与件重合计。

### 9.5 确认入账

- 聚合行：`stock_aggregate` 增加包数/吨数；写聚合层流水；
- 件重行：按单件吨分组生成/累加 `stock_buckets`；写桶层流水；件数 = 录入件数；
- 同一单据可同时写两层；同一商品多行分别处理；
- 确认事务失败整单回滚；重复确认幂等；
- 确认后行模式、批次、等级、件重明细、数量均不可改；纠错走更正/撤销。

## 10. 出库字段

### 10.1 出库主表字段

| 字段 | 键 | 类型 | 必填 | 归属 | 说明 |
|---|---|---|---|---|---|
| 货主 | `owner_code` | FK | 是 | 核心 | 新增；原单货主补默认 |
| 客户 | `customer_code` + `customer_name` | FK/VARCHAR | 是（空值提示后允许） | 核心 | 货主默认 + 单据可改；空显示「未填写客户」 |
| 仓库 | `warehouse_code` | FK | 是 | 核心 | 不变 |
| 业务日期 | `business_date` | DATE | 是 | 核心 | 不变 |
| 单据类型 | `bill_type` | VARCHAR | 是 | 核心 | 销售出库/样品出库/其他；退货/调拨/借出保留禁用 |
| 拣货通道 | `pick_channel` | ENUM | 新单必填；历史可空（NULL 显示历史未记录） | 核心 | `paper` / `pda`；建单二选一，互斥；历史 NULL 不得猜测回填；§8.1/§14.3.1 |
| 车号/柜号/封号 | `vehicle_no`、`container_no`、`seal_no` | VARCHAR | 否 | 核心 | 封号新增 |
| 收货人/电话/地址 | `ship_to_name`、`ship_to_phone`、`ship_to_address` | VARCHAR | 否 | 核心 | 沿用/补全；从客户收货档案带出 |
| 承运商/司机/电话 | `carrier_name`、`driver_name`、`driver_phone` | VARCHAR | 否 | 核心 | 新增；不建承运商主数据 |
| 发运日期 | `ship_date` | DATE | 否 | 核心 | 新增 |
| 签收人/签收时间/回单号 | `signed_by`、`signed_at`、`receipt_no` | VARCHAR/DATETIME | 否 | 核心 | 新增；只作信息，不影响库存 |
| 备注 | `memo` | VARCHAR(500) | 否 | 核心 | 不变 |
| 关联单据/对方货主 | `related_doc_no`、`related_owner_code` | VARCHAR | 否 | 预留 | 只信息 |
| 名称快照 | `owner_name_snapshot`、`customer_name_snapshot`、`warehouse_name_snapshot` | VARCHAR | — | 快照 | 改名不回写 |
| 自定义字段 | `custom_fields` | JSON | 否 | 扩展 | 按 §12 |
| 单号/状态/计划与实发合计 | — | — | — | 系统 | 沿用现有 |

### 10.2 出库明细字段

| 字段 | 键 | 类型 | 必填 | 说明 |
|---|---|---|---|---|
| 行号 | `line_position` | INT | 系统 | 01、02…；现有列改为行号来源 |
| 商品 | `product_id` + 别名 | FK | 是 | 品名/规格为主显示 |
| 批次 | `batch_id` | FK | 件重行必填；聚合行可空 | 纸单多批次按行拆（§8.6） |
| 等级 | `grade` | VARCHAR(32) | 否 | 件重行可空 |
| 计量模式 | `measure_mode` | ENUM | 是 | 一行一种 |
| 计划包数/吨数 | `planned_packages`、`planned_weight_tonnes` | INT/DECIMAL | 是 | 件重行表示计划件数/计划吨 |
| 实发包数/吨数 | 由发货记录汇总 | — | 读模型 | 件重行实发=Σ桶件数/Σ桶吨；**只由 Web 录入产生** |
| 扫码汇总 | `scan_packages`、`scan_weight_grams` | INT/BIGINT | 否 | 只作追溯快照；重量按 100g 约束 |
| 库位/垛位 | `location_code`、`stack_code` | VARCHAR | 否 | 信息字段；不进库存键 |
| 行备注/合同号 | `memo`、`contract_no` | VARCHAR | 否 | 合同号沿用现有行字段 |
| 自定义字段 | `custom_fields` | JSON | 否 | 按 §12 |

### 10.3 发货记录行

`outbound_shipment_lines` 增加/调整：

| 字段 | 说明 |
|---|---|
| `inventory_layer` | `aggregate` 或 `bucket` |
| `batch_id`、`grade`、`piece_weight_tonnes` | 桶行必填；聚合行为空 |
| `pieces` | 桶行件数；聚合行为 0 |
| `packages` | 聚合行包数；桶行为 0 |
| `weight_grams` | 本次重量（现有列）；桶行=件数×单件吨×1e6，必须 `MOD(weight_grams,100)=0`；聚合行=吨换算克 |
| `overage_reason` | 溢发/超计划原因 |

- 同一发货记录同一行允许多条桶行（不同件重桶）；用生成列/应用校验保证「同一发货+同一行+同一桶」唯一；
- 聚合行仍一条；发货记录不可改；**发货记录只由 Web 确认事务写入**。

### 10.4 签收与回单

- 签收人/签收时间/回单号记录在出库主表，只作信息；未填不阻断出库；
- 补录签收信息不回写库存、不改确认时间；修改留审计；
- 回单图片/附件首版不做（不新增文件存储）。

## 11. 一包一码、包装与标签

### 11.1 一包一码的数据边界

- 「一包一码」只保留**条码数据**：每个条码一行，携带件重、品名、规格、批号、等级、编码等（§7.4）；
- 不建立件级库存行、不建 CPBM、不做件级追溯；库存粒度为批次+等级+件重桶；
- 条码不是库存键；条码重复/缺失/移出都不改变库存；
- 同一条码在同一出库单只能用一次；跨单可再次使用（实物是否同一包由现场核对，系统不做件级唯一核销）。

### 11.2 包装件数与净重

- 入库/出库明细记录包数/件数与总净重：入库用 `packages` + `weight_tonnes`，出库用发货记录 `packages/pieces` + `weight_grams`；不另设重复的「净重」列；
- 入库主表可另记地磅净重（信息字段，不参与库存）；
- 包装件数、净重用于纸单核对、报表与客户对账；不据此推算单件重量（除非用户明确按平均件重操作，见 §19 Q1，已关闭为 100g 件重）；
- 包装类型/颜色/打包带颜色沿用商品字段。

### 11.3 标签

- 不买打印机、不做标签模板、不生成条码/标签、不提供标签补打；
- 货上已有码就导入/扫；没有就手选件重或填包/吨；
- 以后真需要标签打印，单独立项并依赖打印专项 B9。

## 12. 自定义字段

### 12.1 对象与作用域

固定 7 类对象：

1. 入库主表；2. 入库明细；3. 出库主表；4. 出库明细；5. 商品/SKU；6. 批次；7. 货主。

- **全局一套字段定义**，不按货主各配；同一对象内字段 key 唯一；
- 每个对象只显示自己的字段；不同对象可以各有一个「合同号」，值互不影响；
- 不扩展到客户、仓库、车辆、联系人等对象（首版不做）。

### 12.2 字段定义与入口

| 属性 | 说明 |
|---|---|
| `object_type` | 7 类之一 |
| `field_key` | 机器键，创建后不可改；`UNIQUE(object_type, field_key)` |
| `label` | 中文标签，可改 |
| `data_type` | 文本/数字/日期/下拉/布尔；创建后不可改类型 |
| `required` | 仅对该对象的新建/编辑生效 |
| `searchable` | 标记后进索引，可筛选 |
| `exportable` | 标记后可进导出列 |
| `options_json` | 下拉选项 |
| `sort_order`、`active` | 排序、启用/停用 |
| 审计 | 每次定义变更写操作日志 |

- **入口不新增侧栏菜单**：放「资料与配置 → 基础资料」页的「字段配置」页签（与商品/分类/仓库/客户/货主/车辆同级），路由 `/master-data?tab=custom-fields`，不建三级菜单；侧栏六组 15 项不变；若以后要独立菜单，须另走侧栏 IA 决策（不属本规格）；
- 停用字段：新单/新表单不显示，历史值保留可查；默认不参与筛选/导出，可在审计或「包含停用字段」时导出；
- 不允许物理删除字段定义；不允许改 `field_key`/类型；改名/改选项不影响历史值；
- 后台「字段配置」页维护：加字段、停用、排序、必填、可搜索、可导出。

### 12.3 存储与索引

- 每个对象表增加 `custom_fields JSON NULL`，值按 `{field_key: value}` 保存；保存时服务端校验字段启用、类型、必填、选项；
- 标记 `searchable` 的字段写入 `custom_field_index`：`(object_type, object_id, field_id)` 主键，`value_text`、`value_number`、`value_date` 分列并建索引；
- 业务写入与索引写入同一事务；对象删除/作废不删索引（历史可查），由查询按对象有效性过滤；
- 启用「可搜索」时一次性回填索引：复用维护任务框架，显示进度；回填完成前该字段不参与筛选；失败可重试；
- JSON 只存信息，不进库存键、不参与库存计算、不参与负库存/盘点差异/对账等式。

### 12.4 表单、查询、导出

- 表单按字段定义动态渲染，顺序按 `sort_order`；必填校验前后端一致；
- 查询抽屉按对象显示可搜索字段；服务端只接受 `active + searchable` 字段，参数化查询，不拼 SQL；
- 导出列按 `exportable` 与当前列设置；导出中文标签，不导出内部 key/UUID；
- 详情按对象展示全部启用字段；停用字段在「历史字段」区域只读展示；
- 纸单默认只打印核心字段；需要时按字段配置勾选（用户 2026-11-27 确认，Q13 关闭）。

### 12.5 审计与预算

- 字段定义每次增改/停用都写审计，记录前值/后值；
- 字段配置作为基础资料页签实施，纳入 P2，不塞进当前 Web 优化批；新增页签/表格需按 `PAGE_REDESIGN_SPEC`、`VISUAL_SPEC`、`WEB_UX_SPEC` 补验收（Token、导航、截图）。

## 13. 库存、报表、盘点、看板

### 13.1 库存页

- 默认「全部货主」，可切单货主；仓库筛选保留（用户 2026-11-27 确认，Q8 关闭）；
- 货主筛选默认不含停用货主；历史查询可手动勾选停用货主（用户 2026-11-27 确认，Q18 关闭）；
- 显示两层：聚合层（包数/吨数）与桶层（批次/等级/件重/件数/折吨）；默认合并展示合计，展开看分层明细；
- 汇总口径：总包数=聚合包数+桶件数（1 件=1 包）；总吨=聚合吨+桶（件数×单件吨），按 `DECIMAL(12,4)` 汇总；
- **桶层「可发」只作提示，不做预占**：首版不新增 reservation 表，不按单锁定桶；确认时锁实时桶余额并校验不足拒绝；待发/可发仍在单据/商品层按计划−已发计算；不进入负库存与对账等式（R19）；
- 筛选支持货主、品名、规格简写、批号、等级、件重、库位/垛位（信息字段）、零库存开关；
- 负库存顶部红条告警；允许「可发为负」表示计划缺口，不代表实际负库存；
- 条码目录商品不出现；打印按钮保持占位，不宣称已实现。

### 13.2 报表

- 入库明细、出库明细、收发存、台账、在库、库龄、批次去向全部增加货主过滤，默认全部；
- 明细增加行号、计量模式、批次、等级、件重桶、层；汇总按货主分组；
- 收发存等式按层分别核对：`期初 + 入库 − 出库 ± 调整 = 期末`，聚合层用包/吨、桶层用件/吨（4 位、100g 粒度）；合计时按 `DECIMAL(12,4)` 汇总；
- 月报仍按入账日归月；业务日期与重述视图规则不变；
- 未知/未填写客户、未知货主、历史缺失字段按现有「未识别/历史未记录/未填写客户」口径，不猜补；**客户为空时，报表/对账单列「未填写客户」**（用户 2026-11-27 确认，Q7 关闭）。

### 13.3 盘点

- 一张盘点单必须选一个货主；快照仅该货主的库存，包含聚合行与桶行；
- 聚合层盘包/吨；桶层盘件数（按批次/等级/件重）；明盘/盲盘、差异预览、回写、作废沿用现有流程；
- **整仓锁 + 同仓串行**：保留 009 `stocktake_windows.active_warehouse` 唯一键，每仓同一时间只允许一个进行中盘点；多货主盘点按货主顺序排队，不并行；不同仓库可并行；锁整仓（用户 2026-11-27 确认，Q9 关闭；不改成按货主锁）；
- 桶层快照/读数键：`(stocktake_id, owner_code, product_id, inventory_layer, batch_id, grade, piece_weight_tonnes)`；聚合层批次/等级/件重为空；回写按快照版本与差异校验，同事务写流水与审计；
- 回写分别作用于两层，不得把桶差异写成聚合调整；
- 调整单按货主+层；原因必填；不产生层间互转。

### 13.4 看板与工作台

- 关键指标（在库吨、包数、待办、待发、库龄）按货主拆分可下钻；默认全部；
- 图表数据不足显示空态，不画无依据趋势；
- 周转率/库龄复用现有口径，桶层与聚合层分别计算后再合计，不能把两层混成单一库龄。

## 14. 数据模型与迁移

### 14.1 目标表清单（新增/改名/改键）

| 表 | 处理 | 关键变化 |
|---|---|---|
| `master_suppliers` → `master_owners` | 改名 | `supplier_code`→`owner_code`；新增 `default_customer_code`、`preferred_measure_mode`、`preferred_pick_mode`、`is_default`；保留原 `legacy_code`（老 ERP 编码） |
| `party_contacts` | 改约束/重建生成列 | **不能直接把 `supplier_code` 改名 `owner_code`**（已存在生成列 `owner_code`）：新增 `owner_ref_code` 回填原 `supplier_code`，重建 `owner_code=COALESCE(customer_code,owner_ref_code)` STORED；CHECK 改为 `('customer','owner')`；重建 `UNIQUE(id,party_type,owner_code)`、索引与 FK；`party_type` 行值 `supplier`→`owner` |
| `party_contact_defaults` | 改列值/重建 FK | 实际列是 `party_code`（**无 `supplier_code`**）；`party_type` 行值 `supplier`→`owner`；FK `(contact_id,party_type,party_code) → party_contacts(id,party_type,owner_code)` 重建；PK 仍保证每货主一个默认联系人 |
| `master_products` | 扩列 | 新增 `id CHAR(36)`、`owner_code`、`external_code`；`UNIQUE(owner,name,model)`、`UNIQUE(owner,external_code)`；保留 `code` 内部别名 |
| `product_batches` | 新建 | `id`、`owner_code`、`product_id`、`batch_no`、生产日期/产地、备注、状态；`UNIQUE(owner,product,batch_no)` |
| `stock` → `stock_aggregate` | 改名+改键 | 增加 `owner_code`、`product_id`；键 `(warehouse,owner,product_id,source_del_flag)`；保留 `product_code` |
| `stock_buckets` | 新建 | 键 `(warehouse,owner,product_id,batch_id,grade,piece_weight_tonnes)`；`pieces`；位置信息快照 |
| `stock_journal` | 扩列 | 增加 `owner_code`、`product_id`、`inventory_layer`（存量 `aggregate`）、`batch_id`、`grade`、`piece_weight_tonnes`；保留 `product_code`；`tonnes_delta` 沿用 `DECIMAL(12,4)` |
| `inbound_receipts` | 改名/扩列 | `supplier_code`→`owner_code`；`supplier_name_snapshot`→`owner_name_snapshot`；新增 `seal_no`、`weighbridge_no`、`gross/tare/net_weight_kg`、`related_doc_no`、`related_owner_code`、`custom_fields`、`legacy_supplier_code` |
| `inbound_lines` | 扩列 | `line_position`、`product_id`、`batch_id`、`grade`、`measure_mode`（存量 `package_tonne`）、`piece_weights_json`、`location_code`、`stack_code`、`custom_fields` |
| `outbound_orders` | 扩列 | `owner_code`、`owner_name_snapshot`、`pick_channel`（历史可空，新单必填）；`customer_code/customer_name` 允许 NULL；新增 `seal_no`、`carrier_name`、`driver_name`、`driver_phone`、`ship_date`、`signed_by`、`signed_at`、`receipt_no`、`related_doc_no`、`related_owner_code`、`custom_fields` |
| `outbound_lines` | 扩列 | `product_id`、`batch_id`、`grade`、`measure_mode`（存量 `package_tonne`）、`location_code`、`stack_code`、`custom_fields`；`line_position` 作为行号 |
| `outbound_shipment_lines` | 扩列/改唯一 | 增加 `inventory_layer`（存量 `aggregate`）、`batch_id`、`grade`、`piece_weight_tonnes`、`pieces`；`weight_grams` 保持 100g CHECK；同一发货同一行允许多桶行 |
| `outbound_pick_selections` | 新建 | 通道选择/预填；不写库存；字段见 §8.2 |
| `outbound_selection_reviews` | 新建 | 差异复核留痕 |
| `pick_tasks` / `pick_task_lines` | 新建 | 纸单任务；状态机/任务行；PDA 单无任务；见 §8.8 |
| `catalog_versions` / `catalog_entries` / `catalog_head` | 改键/扩列 | 增加 `owner_code`；`catalog_head` 每货主一条；条目增加品名/规格/批号/等级/编码/件重（`piece_weight_tonnes` 或 `weight_tonnes`）/原始行 |
| `catalog_import_profiles` | 新建 | 每货主列映射/模板 |
| `scan_facts` | 扩列/改唯一 | 增加 `owner_code`；同一单内按 `(plan_id,owner_code,barcode)` 防重 |
| `scan_fact_context` | 扩列/回填 | 增加 `owner_code`、`product_id`、`inventory_layer`、`batch_id`、`grade`、`piece_weight_tonnes`；保留 `erp_product_code`/`source_spec`；历史按订单行回填 |
| `scan_submissions` | 不扩列 | 按 `plan_id` 校验归属货主；不改语义 |
| `catalog_client_activity` | 不扩列 | PDA 客户端按订单货主获取目录；不改主键 |
| `scan_catalog_v1_archive` / `scan_catalog` 视图 | 视图扩列 | 归档只读；视图暴露 `owner_code`；历史条目归默认货主 |
| `custom_field_defs` | 新建 | 7 类对象字段定义 |
| `custom_field_index` | 新建 | 可搜索字段索引 |
| `stocktakes` / 快照 / 读数 | 扩列 | 增加 `owner_code`、`inventory_layer`、`batch_id`、`grade`、`piece_weight_tonnes`；盘点单一个货主、同仓串行 |
| `stocktake_windows` | 不改唯一键 | 保留 `active_warehouse` 唯一（整仓锁 + 同仓串行，用户 2026-11-27 确认）；不并行 |
| `sample_marks` | **未建/不在本批** | 当前不存在；B5c 建表时带 `owner_code`；本规格不扩列/不回填（§7.7） |
| `document_correction_lines` | 扩列 | 桶行更正增加 `pieces`/`piece_weight_tonnes`/层信息 |
| `owner`、`sessions`、`operation_log`、`idempotent_commands` | 不改 | 仍单用户 |

### 14.2 联系人迁移（对照 012，R4）

012 事实：`party_contacts` 已有生成列 `owner_code=COALESCE(customer_code,supplier_code)`、CHECK `party_type IN ('customer','supplier')`、`UNIQUE(id,party_type,owner_code)`（`party_contact_defaults` 的外键目标）；`party_contact_defaults` 实际列为 `party_type`、`party_code`、`contact_id`，**没有 `supplier_code`**。

安全顺序（不得撞列/破 CHECK）：

1. `RENAME TABLE master_suppliers TO master_owners`（MySQL 自动更新现有 FK 目标）；
2. 先删除 `party_contact_defaults` 的 FK（临时）；
3. `party_contacts` 新增 `owner_ref_code VARCHAR(80) NULL`，从 `supplier_code` 回填；
4. 删除 `party_contacts` 的旧 CHECK `contact_owner`、`UNIQUE contact_owner_key`、索引 `contact_owner_list`、生成列 `owner_code`（依赖列）；删除 `supplier_code` 的 FK 与列；
5. 新增 `owner_ref_code` FK → `master_owners(code)`；
6. 重建 `owner_code` STORED 生成列：`COALESCE(customer_code, owner_ref_code)`；
7. **先更新行值**：`party_contacts.party_type='supplier'`→`'owner'`；`party_contact_defaults.party_type` 同步改为 `'owner'`（此时旧 CHECK 已删、默认表 FK 已临时删除，不会校验失败）；
8. **再加 CHECK**：`customer` 时 `customer_code` 非空且 `owner_ref_code` 空；`owner` 时 `owner_ref_code` 非空且 `customer_code` 空；CHECK 在存量行已全部为合法 `customer`/`owner` 后建立（不得先加 CHECK 再改行值，MySQL 8 会校验存量 supplier 行而失败）；
9. 重建 `UNIQUE(id,party_type,owner_code)` 与 `INDEX(party_type,owner_code,active,id)`；
10. 重建 `party_contact_defaults` FK：`(contact_id,party_type,party_code) → party_contacts(id,party_type,owner_code)`；`party_code` 值沿用原供应商编码（编码未变，无需映射）；
11. 校验：联系人/默认联系人无孤儿、每货主默认唯一、送货档案 `party_type='owner'`；
12. down：若已存在 `party_type='owner'` 的联系人/默认项，先拒绝（不能直接回退为 supplier）；否则逆序恢复。

### 14.3 默认货主迁移步骤

1. 备份 + 指纹 + 在克隆库演练；
2. 建默认货主（`is_default=1`，名称「默认货主」，编码系统分配）；
3. 存量供应商档案转为货主档案（保留编码/名称/联系人与 `legacy_code`），默认货主单独一条；存量库存无法按原供应商拆分，统一归默认货主，其余货主初始无库存；
4. 存量商品全部归默认货主；`product_id` 回填；同货主内同名同规格重复的商品**不自动合并**，列出清单交用户定（用户 2026-11-27 确认，Q16 关闭）；
5. 存量入库/出库/流水/库存/盘点/调整/条码/扫码记录补 `owner_code=默认货主`；
6. 存量入库单的 `supplier_code` 原值存 `legacy_supplier_code`，`owner_code` 改默认货主；历史供应商名称快照保留；
7. 存量客户/车辆/联系人数量与引用不变；联系人按 §14.2 重建；
8. 存量行号回填：`outbound_lines.line_position=0` 按单据内 `id` 升序赋 1..n，`inbound_lines` 新列同法；历史纸单不重印，详情/导出显示系统行号；
9. 校验后切换为新结构；任一项不满足停止。

#### 14.3.1 新增列的存量回填规则（T4-2）

| 列 | 存量值 | 新单/新行 | 说明 |
|---|---|---|---|
| `outbound_orders.pick_channel` | `NULL`（legacy/历史未记录通道） | 必填 `paper`/`pda` | 列可空；历史单据界面显示「历史未记录」；不得猜测回填 |
| `inbound_lines.measure_mode` | `package_tonne` | 必填 | 老入库都是包/吨聚合，统一回填；不回填为件重 |
| `outbound_lines.measure_mode` | `package_tonne` | 必填 | 老出库都是包/吨聚合；不回填为件重 |
| `outbound_shipment_lines.inventory_layer` | `aggregate` | 必填 `aggregate`/`bucket` | 老发货行全部聚合层；新桶行才写 `bucket` |
| `stock_journal.inventory_layer` | `aggregate` | 必填 `aggregate`/`bucket` | 老流水全部聚合层；不把历史流水改写成桶 |
| `outbound_lines.line_position` | 0 → 按单据内 `id` 升序 1..n | 必填 | 见 §14.3 第 8 步 |
| `inbound_lines.line_position` | 新增列，按同法回填 | 必填 | 历史纸单不重印 |

- 上述列的回填与新增列在同一迁移批次完成；`pick_channel` 保持可空以承载历史单据，应用层只对新单强制必填；
- 回填后校验：非历史单据 `pick_channel` 不得为空；`measure_mode`/`inventory_layer` 不得为空且值域合法；历史 `pick_channel` NULL 数量与历史单据数一致。

### 14.4 聚合库存不动

- 存量 `stock` 的包数、吨数、`source_del_flag` 原值保留；
- 仅增加 `owner_code=默认货主`、`product_id` 映射，不改数量；
- 迁移前后逐仓逐品（含零余额行与软删行）核对包数/吨数差为 0；
- 默认货主新业务同样可以按件重形成桶层；「聚合不动」不是禁止默认货主新增桶库存。

### 14.5 历史单据补货主

- 本系统存量入库/出库、发货记录、更正、流水、盘点、调整、条码、扫码记录补默认货主；
- 单据编号、业务日期、状态、数量、客户、商品、供应商名称快照均不改；
- 不导入老 ERP 的 115 张入库/415 张出库等历史单据（`CUTOVER_PLAN` 继续生效）；
- 历史单据仍拒绝更正/撤销的规则不变（`source_id` 非空等）。

### 14.6 条码目录按货主

- 当前 `catalog_versions/entries/head` 全量归默认货主，成为其遗留版本；
- `sku.txt` 继续作为默认货主的遗留模板（规格/条码/重量），导入后批号/等级为空，只用于聚合层核对；
- 其他货主首次导入生成自己的版本与当前 head；不共享、不串码；
- 条码内容哈希、条码数、重量换算前后一致；条码总数与逐条重量核对差 0（重量按 100g 校验）；
- PDA 目录同步按货主/订单获取，不把其他货主目录下发给无关订单。

### 14.7 扫码记录/取样/盘点回填

- `scan_facts` 的货主由所属出库单推导回填；无法解析的列出清单人工处理，不猜；
- `scan_fact_context` 新增字段回填：`owner_code`/`product_id` 从 `outbound_line_id`→`outbound_lines` 取得；`inventory_layer`/`batch_id`/`grade`/`piece_weight_tonnes` 能唯一解析才回填，不能解析列清单，不猜；`erp_product_code`/`source_spec`/`weight_tonnes` 保留历史；
- 历史扫码上下文重量沿用 `weight_tonnes DECIMAL(12,4)`；如需克值，走既有 `gramsToDecimal`/100g 链路，不新增克列；
- `sample_marks` 当前不存在：**不做回填**；B5c 建表时带 `owner_code`（§7.7）；
- 盘点历史快照补默认货主与聚合层；历史盘点不补造桶层；
- 未确认调整/草稿按现有规则迁移或阻断，不静默丢弃。

### 14.8 迁移验收门禁

- 备份、指纹、演练库、回滚脚本齐备；
- 逐仓逐品包数/吨数差 0；单据/行数差 0；商品/客户/仓库/车辆/联系人计数不变，货主计数 = 原供应商数 + 1 条默认货主（或用户确认的差异清单被接受）；
- 每条单据 `owner_code` 非空；每个商品 `owner_code` 非空且唯一约束通过；
- 联系人无孤儿；`party_type` 仅 `customer`/`owner`；每货主默认联系人唯一；
- 条码数/重量/内容哈希一致；重量均为 100g 整倍；`sku.txt` 条码逐条可查；
- 扫码记录归属可解析 100% 或用户确认清单；`scan_fact_context` 不可解析清单逐条列明；
- 行号零/重复 = 0；历史纸单不重印；
- 新增列回填：非历史单据 `pick_channel` 非空；`inbound_lines/outbound_lines.measure_mode`、`outbound_shipment_lines/stock_journal.inventory_layer` 非空且值域合法；历史 `pick_channel=NULL` 与历史单据数一致；
- 主数据编码/名称/联系人抽样核对；
- **迁移标记与 down 已接受差异（用户 2026-11-28 选 A）**：032 把迁移来源货主（014 后新建、`legacy_code` 为空者）的 `legacy_code` 回填为自身 `code` 作为迁移来源标记；该回填只影响内部标记，库存/单据/流水/金额/客户/日期/状态不变。down 不回退该列，登记为**已接受差异第 4 项**（前 3 项：`S` 计数器 +1、`customer_name` NULL→`''`、FK/索引物理名）；演练报告只写回填行数、不逐行，其余数据必须逐项一致。详见 [P1_1_OWNER_BASE_SPEC.md](P1_1_OWNER_BASE_SPEC.md) §5.4/§7.7/§9.3；
- 全部通过才允许应用到开发库；生产切换另按 §14.11、B10 与 `CUTOVER_PLAN` 执行并演练。

### 14.9 迁移编号

- 本规格不创建迁移；实施从当前最高 `031` 之后顺延（下一号 `032` 起）；
- 精度沿用现有 100g/`DECIMAL(12,4)`/CHECK 链路，**不为精度新增迁移**；
- 每批开工前按 `AGENTS.md` 只读核对实际最高号与批次表，不复用、不跳号；
- 一个阶段内允许拆多个迁移，但每个迁移必须有 up/down 与数据回填/校验说明。

### 14.10 与「不迁移历史单据」红线的关系

- 老 ERP 历史单据、未完成单据**仍不迁移、不承接**；
- 本文的「历史单据补货主」只针对本系统已存在的数据（开发/样本/演练库）；
- 期初库存仍只导仓库×商品×包数×吨数；多货主后追加「货主」维度（默认货主），不改变 T0 锚点语义。

### 14.11 切换运行手册（R10）

本手册适用于本系统多货主结构切换/演练；老 ERP 切换仍按 `CUTOVER_PLAN.md` 与 B10，不导入历史单据。

| 阶段 | 内容 | 门禁/产出 |
|---|---|---|
| T-7 | 规格确认、备份、指纹、克隆库演练第 1 次；PDA 队列清零 | 备份/指纹/演练记录 |
| T-1 | 停止新建/确认/盘点；PDA 补传清零；老系统/当前系统只读；再备份 | 四项清零、停写记录 |
| T 日 主数据 | 货主→商品/批次→客户/联系人/车辆→自定义字段定义 | 计数/抽样/无孤儿 |
| T 日 库存 | 聚合库存补默认货主、建桶表（如启用）；期初/存量核对 | 逐仓逐品差 0 |
| T 日 单据 | 存量入库/出库/发货/更正/流水补货主；行号回填 | 单据/行/流水计数一致 |
| T 日 目录 | 条码目录归默认货主、PDA 目录同步 | 条码数/哈希/重量一致 |
| T 日 扫码/盘点 | scan_facts/context 回填；历史盘点补聚合层；异常清单 | 可解析率 100% 或清单接受 |
| T 日 收口 | 冒烟：新货主入库、纸单/PDA 出库、Web 确认、报表 | 冒烟通过 |
| T+1～T+7 | 每日按货主/层对账；差异登记；用户签收 | 7 日对账记录/签字 |

- **停写与并行**：停写窗口 **2 小时**；窗口内老系统只读、本系统停写，不并行写入；决策/签收人=用户（用户 2026-11-27 确认，Q22 关闭）；
- **回滚触发**：任一仓品包吨差≠0、`owner_code` 空值>0、联系人/默认联系人孤儿>0、条码哈希/重量不一致、单据/行计数不一致、冒烟失败，或对账失败；由用户决定回滚；
- **回滚方式**：停写→保全证据→恢复备份→执行 down（有 owner/任务/桶数据时 down 拒绝）→核对指纹；若已有新账，按 `CUTOVER_PLAN` §9 前向修复，不盲目回滚；
- **签收**：用户确认切换记录、校验报告、回滚演练结果；未签收不得声称切换完成；
- **与现有关系**：`CUTOVER_PLAN` §8 四项清零继续适用；本手册只补多货主维度的顺序与门禁。

### 14.12 历史单据的货主与名称快照（R11）

- 历史单据 `owner_code=默认货主`；`owner_name_snapshot` 保留原供应商名称（历史证据）；
- 界面/详情显示：货主列显示「默认货主」；详情可另显示「历史名称：X」（历史单据专用，措辞不出现「供应商」）；列表/筛选/报表按 `owner_code` 分组，不按历史名称拆货主；
- 导出：标准货主列 + 可选「历史名称」列；默认导出不含历史名称，避免把历史名称误当现行货主；
- 默认货主改名不影响历史单据快照；快照缺失显示「历史未记录」；审计原始数据按既有例外处理；
- 历史名称只作说明，不参与库存、对账、筛货主条件。

## 15. 五阶段分批计划

> 批次数量为规划估算（合计约 30 批，符合需求访谈 20–30 批），实施时允许合并小批，但不得颠倒阶段顺序或跳过出口条件。每批仍走 `AGENTS.md` 的只读核对、本批理解、验证与验收流程。

### 15.1 阶段 P1：货主化底座（约 5 批）

| 批次 | 内容 | 主要产出 |
|---|---|---|
| P1-1 | 规格/台账/红线修订；迁移 032 建货主表、默认货主、联系人重建、单据/库存/流水货主列回填（含 `outbound_orders.customer_name` 放宽 NULL）；`apps/api/src` 45 个 stock/stock_journal 读写与写入路径文件的最小适配；**G0 服务端限制：P1-1/P1-2 新入库/出库只接受默认货主（其他 422），直到 P1-3 上线 G1**，见 [P1_1_OWNER_BASE_SPEC.md](P1_1_OWNER_BASE_SPEC.md) §2.3/§3.6 | 迁移与回填报告、45 文件适配清单、G0 负向用例 |
| P1-2 | API/契约：`master/owners`、旧别名；所有响应/错误文案改货主；契约 8 文件与 P1-2 过滤参数（见 P1_1 §2.4、P1_2） | 契约与 API 测试 |
| P1-3 | Web 基础资料「货主」页签替换供应商；全站文案/纸单/导出去供应商；**迁移 033 收紧 `outbound_orders.owner_code NOT NULL` 并删除过渡期默认货主回退**（Q21 自此在服务端强制）；**首次允许非默认货主建单前必须上线 §15.7 G1 盘点歧义守卫**，否则本批只允许默认货主入库/出库 | 页面与文案检查、033 迁移、G1 守卫 |
| P1-4 | 入库/出库/库存/报表/看板货主过滤默认全部；快照改货主名称。**盘点不加货主过滤**：`stocktakes.owner_code` 与按货主盘点留 P5-2，P1-4 不动盘点列表/回写 | 查询与页面 |
| P1-5 | 回归与迁移验收：单货主行为不变、聚合库存差 0、联系人约束通过；确认 033 已应用、`outbound_orders.owner_code` 空值 0 | 验收记录 |

出口：无「供应商」中文；所有单据/库存有货主（`outbound_orders.owner_code` 在 033 后 NOT NULL）；聚合库存逐仓逐品差 0；联系人无孤儿/默认唯一；盘点仍按 P5-2 前的仓级口径运行且多货主歧义被拒绝；现有单测/构建/相关 E2E 通过。

### 15.2 阶段 P2：SKU/批次/自定义字段底座（约 6 批）

| 批次 | 内容 | 主要产出 |
|---|---|---|
| P2-1 | `master_products` 增 UUID/owner/external_code；存量回填与重复清单 | 迁移与重复报告 |
| P2-2 | `product_batches` 建表、批次创建/选择、快照 | 批次主数据 |
| P2-3 | `custom_field_defs` 建表 + 基础资料「字段配置」页签（不新增侧栏菜单） | 字段配置 |
| P2-4 | 7 类对象动态表单、服务端校验、`custom_fields` 落库 | 动态表单 |
| P2-5 | `custom_field_index` + 可搜索筛选 + 导出 + 回填任务 | 搜索/导出 |
| P2-6 | 商品/批次 Excel 导入、自动创建预览、验收 | 导入与验收 |

出口：货主内同名同规格唯一；重复商品清单被处理；批次可选可建；自定义字段增改停用、搜索导出可用；库存零变化；字段配置在基础资料页签可达，侧栏不变。

### 15.3 阶段 P3：双层库存与入库计量（约 6 批）

| 批次 | 内容 | 主要产出 |
|---|---|---|
| P3-1 | `stock`→`stock_aggregate` 加 owner/product 键；读模型兼容 | 聚合层迁移 |
| P3-2 | `stock_buckets` 建表 + `StockBalance` 服务 + 库存页两层 | 双层读 |
| P3-3 | 入库行模式/批次/等级/件重 JSON 落库（100g） | 入库模型 |
| P3-4 | 入库件重录入弹窗、计划件数、校验、草稿 | 录入交互 |
| P3-5 | 入库确认写双层 + 流水 + 撤销/更正/盘点守卫 | 库存写链 |
| P3-6 | 调整/盘点聚合层适配、库存页筛选、验收 | 库存闭环 |

出口：聚合库存迁移差 0；件重入库生成正确桶；确认/撤销/更正零漂移；负库存阻断；库存页两层合计准确；100g 校验通过；相关 E2E 通过。

### 15.4 阶段 P4：出库锚点/通道/任务/确认/条码（约 8 批）

| 批次 | 内容 | 主要产出 |
|---|---|---|
| P4-1 | 出库行号/商品 UUID/批次/等级/模式；`pick_channel` 二选一；计划编辑器 | 行锚点/通道 |
| P4-2 | `outbound_pick_selections`、复核表、选择 API；Web 实发草稿（不落发货记录） | 选择底座 |
| P4-3 | Web 出库面板：行列表、当前行条码搜索、逐桶实发、包吨输入、合计、图片边界 | 发货面板 |
| P4-4 | Web 确认事务（双层扣减、渠道校验、幂等、审计、Web 唯一实发） | 唯一确认 |
| P4-5 | 差异待复核 UI/审计、短溢/待发/短关/完成/撤销/更正衔接 | 差异闭环 |
| P4-6 | 条码目录按货主建表、列映射、整版快照/预览/版本、默认货主遗留条码规则（**P1 保持单目录，不在 P1 提前建 owner 维度；用户 2026-11-28，P1_2 Q8**） | 目录导入 |
| P4-7 | PDA 货主感知扫码、离线队列、手选件重（仅 PDA 单） | PDA |
| P4-8 | 纸单拣货任务状态机/打印、小程序纸单辅助、验收 | 任务/纸单/小程序 |

出口：纸单/PDA 互斥可走通；纸单单不进 PDA、PDA 单不打印；任务状态机完整；Web 唯一实发且只扣一次；差异复核；跨货主同码不串；小程序只辅助纸单；9,018 件样本回归。

### 15.5 阶段 P5：报表/盘点/迁移切换（约 5 批）

| 批次 | 内容 | 主要产出 |
|---|---|---|
| P5-1 | 报表/看板按货主与层重构、筛选与导出 | 报表 |
| P5-2 | 盘点按货主/桶层、同仓串行/锁整仓、调整与差异回写 | 盘点 |
| P5-3 | 库龄/周转/对账等式、性能与索引、10 货主隔离样本 | 性能与对账 |
| P5-4 | 迁移校验工具、默认货主数据审计、§14.11 切换运行手册演练、文档收口 | 迁移报告 |
| P5-5 | 切换/回滚演练两次、总验收 | 演练与验收记录 |

出口：所有页面可按货主过滤；报表按层对上账；盘点可盘桶；迁移演练两次差 0；回滚演练通过；文档（台账/AGENTS/README）同步；取样仍依赖 B5c（不在本里程碑）；不声称生产/实体设备验收。

### 15.6 依赖与并行

- P1 是所有阶段前置；P2 的字段配置是 P3/P4 表单前置；P3 的双层库存是 P4 出库前置；P4 的条码按货主是 PDA 前置；P5 依赖 P1–P4；
- 拣货任务/纸单在 P4 内依赖打印 B9；未接入 B9 前只能用浏览器降级 A4，不声称打印完成；
- 小程序写选择已批准但仅限纸单；PDA 单不可用；
- 取样依赖 B5c；B5c 未完成时不在本里程碑实施，不造 `sample_marks`。

### 15.7 过渡守卫：非默认货主库存 vs 盘点/报表（P1-3～P5-2）

032 后到 P5-2 前，库存已按货主但盘点快照与按货主报表尚未适配，必须按下列顺序与守卫执行，不得跳过（详版见 [P1_1_OWNER_BASE_SPEC.md](P1_1_OWNER_BASE_SPEC.md) §3.6）：

1. **P1-1/P1-2**：**G0 服务端限制**——新入库/出库只接受默认货主，其他货主返回 422（中文原因），不靠前端置灰；因此非默认货主 `stock` 行数必须为 0（验收断言），新货主只建主数据、不建单。
2. **P1-3 首次允许非默认货主建单前**：必须先上线「盘点歧义守卫」——该仓任一商品存在 ≥2 个有库存货主时，创建盘点、继续录入、回写均返回 422 `STOCKTAKE_OWNER_AMBIGUOUS`；**G1 上线与放开 G0（默认货主限制）的顺序在同一派发合同里固定：先 G1，后放开，再执行 033**；守卫未上线则该批只允许默认货主入库/出库。
   - **P1-3 实现口径（2026-11-28，生效）**：守卫按「仓 + 商品」判定，不按整仓合计；创建盘点只检查本单范围商品（指定商品或整仓），继续录入只检查该行商品，预览/回写检查「快照 + 发现行」商品。除「>1 个有库存货主」外，**多个货主库存行全部为零（无法唯一确定盘点货主）也返回同一 422**，避免回写时猜货主；422 中文消息与 `data.products` 列出受影响商品与货主（最多 3 个，其余给总数）。盘点快照、账面差异核对与回写改为**按商品解析唯一货主**（有库存货主优先，否则唯一库存行货主，否则默认货主），不再取整仓单一 owner。
3. **P1-3～P1-4**：列表/报表/导出/看板默认「全部货主」合计，不得静默挑一个货主或声称按货主拆分；P1-4 加 `owner` 过滤后才提供按货主查询。
4. **P1-4**：货主过滤默认全部；盘点列表/回写不加货主过滤，留 P5-2。
5. **P5-2**：盘点加 `stocktakes.owner_code` 与快照/读数货主主键，按货主隔离、同仓串行；**G1 守卫必须在 P5-2 迁移同批移除**，不得提前删。
6. 验收：G0 期间必须有「新单选非默认货主 → 422」负向用例且非默认 `stock` 行数=0；G1 期间必须有「同仓同商品两货主 → 盘点 422」负向用例；G2 期间必须有「全货主合计 = 各货主之和」对账用例；未做不得宣称多货主盘点/报表可用。

## 16. 验收口径

### 16.1 每批通用

- `npm run test` 全绿；`npm run build` 严格类型检查与 Web 构建通过；涉及契约时 `npm run openapi` 同步且无未审阅差异；
- 相关 E2E 专项通过；涉及主流程时跑主套件/目录套件，失败逐项定性，不把性能抖动写成通过；
- 纯文案/样式批：旧词「供应商」命中数为 0 + 单测 + 构建；版式/视觉变化给 1440 与 1280 截图；截图只存 `.local/evidence/`；
- 迁移批：up/down 在克隆库演练，回滚拒绝条件验证；应用开发库前备份 + 指纹；
- 设计 Token 新增 0（除经批准的新组件）；不引入新 UI 库/字体；
- 文档：DECISION_LOG、AGENTS、README 与相关规格同步；验收记录单独成文。

### 16.2 数据/迁移验收

- 逐仓逐品包数/吨数差 0（含零余额/软删行）；
- 单据、行、发货记录、更正、流水、盘点、调整数量不变；
- `owner_code` 空值 0；商品 `owner_code` 空值 0；同名同规格重复清单为 0 或用户确认；
- 联系人：无孤儿；`party_type` 仅 `customer`/`owner`；每货主默认联系人唯一；送货档案可用；
- 条码数/重量/内容哈希一致；重量均为 100g 整倍；`sku.txt` 条码逐条可查；
- 扫码记录/取样归属可解析 100% 或用户确认清单；`scan_fact_context` 不可解析清单逐条列明；`sample_marks` 不存在时不回填；
- 行号零/重复 = 0；历史纸单不重印；
- 新增列回填同 §14.8：`pick_channel`（历史可空）、`measure_mode=package_tonne`、`inventory_layer=aggregate`、非历史必填列非空；
- 迁移前后客户/仓库/车辆/联系人计数与抽样名称一致；货主计数 = 原供应商数 + 1 条默认货主；
- 回滚后结构/数据回到迁移前，指纹一致或差异逐项说明。

### 16.3 功能场景（必须逐条演示/自动化）

1. 新货主建档 → 不导条码也能入库（按包/吨）；
2. 同货主同商品：一批按包/吨、一批按件重，库存两层并存，合计正确；
3. 入库件重行逐件录入、计划件数超/少提示不阻断、合计对纸单；120g 等非 100g 倍数值被拒；
4. 出库同一商品两种库存拆两行，分别按包/吨与按件重发货；
5. 行号 01/02 与货主/商品/批次/等级锚点稳定，删除行不重排；存量行号回填后无 0/重复；
6. 条码搜索只命中当前行；跨行/跨货主条码被拒；同码重复计入被拒；
7. **纸单订单**：生成→打印→勾选→提交任务；纸单订单不进 PDA；PDA 单不打印纸单；
8. **Web 唯一实发**：通道选择只预填，Web 逐桶/逐行录入并确认；通道件数不等于实发；差异待复核→改选→只扣一次；
9. Web 确认被 PDA/小程序会话调用 → 403；
10. 客户留空 → 提示 → 允许保存 → 界面/纸单显示「未填写客户」；
11. 自定义字段 7 类对象增改停用、搜索、导出；停用字段历史可查、不参与库存；字段配置在基础资料页签；
12. 跨货主同条码不串；默认货主 `sku.txt` 继续可用；聚合行扫码只提示手工包吨；
13. 货主有库存不能停用；清零后可停用；历史单据显示默认货主 + 历史名称；
14. 负库存（聚合包/吨、桶件数）全部阻断；撤销/更正后不出现负库存；
15. 非 Web 通道无任何扣库存路径（查 API/代码/审计证据）；
16. 小程序只对纸单提交选择，不能确认/扣库存；PDA 单不可用；
17. Web 面板包含行号/货主/品名规格/批次等级/计划/渠道建议/Web 实发/操作；图片不进系统。

### 16.4 不变量/安全验收

- 确认/撤销/更正/盘点/调整同一事务写库存、流水、审计；故障注入回滚；
- 扫码记录 UUID/正文不可变；重复提交幂等；离线/晚到记录不静默丢弃；
- 渠道校验：confirm 路由仅 `channel=web`；非 Web 通道无 confirm 权限；
- 权限/会话仍单用户；审计原始数据例外不变；
- 自定义字段无 SQL 拼接注入；查询参数白名单；
- 条码/货主/UUID 不出现在普通界面与普通导出；
- 100g 校验：任何重量写入不得出现小于 0.0001 吨或非 100g 整倍的值。

### 16.5 性能口径（隔离样本，不污染开发样本库）

| 场景 | 目标 |
|---|---|
| 库存页/列表 p95 | < 800 ms |
| 条码精确查询（货主+条码）p95 | < 50 ms |
| 当前行候选搜索 | < 200 ms |
| 出库确认（≤50 行 / ≤1,000 桶） | ≤ 2 s |
| 条码整版导入预览（9,018 行） | ≤ 10 s |
| 整版提交 | ≤ 30 s |
| 自定义字段筛选 p95 | < 800 ms |
| 报表（10 货主规模）p95 | < 2 s |

- 10 货主样本：使用独立临时 MySQL（库名须匹配 `apps/api/src/db/config.ts` 的 `maozhi_test_[a-f0-9]+`，如 `maozhi_test_9c1e4b`）或独立测试夹具生成 10 货主/9,018 件合成数据，测试结束清理；**不得写入 `maozhi_dev_sample` 或常驻预览库**；如需向开发样本库写入，按 `AGENTS.md` 先说明并获批准；
- 若隔离样本不可行，退化为「单货主多批次/多桶」压测并在报告注明代表性差异，不得冒充 10 货主；
- 未实测不得写「通过」；性能抖动与超阈值项单列。

### 16.6 文档验收

- `DECISION_LOG` 新增/修订行标明「生效/已废弃/待确认」，不删除历史；
- `AGENTS.md` 红线按 §18 修订并写修订记录；
- `docs/README.md` 登记本文与相关术语/不做清单修订；
- 各专项规格同步改引用，不重复定义规则；
- 验收记录区分「代码完成/构建通过/模拟器验证/实体设备验收/生产验收」。

## 17. 风险与缓解

| # | 风险 | 影响 | 缓解 | 触发/停线条件 |
|---|---|---|---|---|
| R1 | 商品 UUID、库存主键、外键大改 | 数据错挂/回滚困难 | 分阶段影子列+回填+双读；每阶段指纹；down 有业务值时拒绝 | 任一仓品包吨差≠0 或外键孤儿>0 |
| R2 | 双层库存漂移 | 库存不准 | 统一 `StockBalance` 服务；流水 before/after；确认/撤销/更正同事务；日对账 | 聚合或桶余额与流水推导差≠0 |
| R3 | 行锚点串行/误扫 | 扣错货主/行 | 当前行搜索、同单条码唯一、行锁、跨货主拒绝、E2E | 跨行/跨货主命中或重复计入 |
| R4 | 通道互斥/任务状态机 | 纸单/PDA 串用、重复扣 | `pick_channel` 固定；纸单任务只对纸单；Web 唯一实发；审计 | 发现 PDA 单生成纸单/纸单进 PDA |
| R5 | Web 唯一实发被通道预填替代 | 库存被选择值扣 | 选择表不写库存；发货记录只在 confirm 事务；代码/API 审计 | 非 Web 写入发货记录或扣库存 |
| R6 | 条码按货主导入/离线 | 串码、丢记录 | 每货主 head、列映射、整版快照、PDA 队列带 owner、晚到异常 | 跨货主扫码成功或离线记录丢失 |
| R7 | 联系人迁移撞生成列/CHECK/FK | 迁移失败/联系人丢失 | §14.2 重建顺序；克隆演练；孤儿/默认唯一门禁 | 迁移报错或联系人孤儿>0 |
| R8 | 100g 精度不统一 | 吨数/克数错位 | 沿用 `weight.ts`/016/025/`DECIMAL(12,4)`；不新建克列；统一校验 | 出现非 100g 整倍或新克列 |
| R9 | 拣货任务/纸单多批次 | 任务与订单行错位 | 一行一批次/等级、按行拆；Q20 已确认；任务行绑定订单行/桶 | 纸单跨批次合并或任务行无绑定 |
| R10 | 迁移/切换不可逆 | 无法回退 | 备份/指纹/克隆演练/§14.11 运行手册/down 守门 | 演练差≠0 或回滚失败 |
| R11 | 自定义字段动态表单/索引不一致 | 查询漏/错 | 同事务写 JSON+索引；类型不可改；回填任务；测试 | 索引与对象值不一致>0 |
| R12 | 历史单据货主/名称歧义 | 报表/纸单对不上 | §14.12 显示口径；按 owner_code 分组；历史名称可选 | 历史名称被当作现行货主筛选 |
| R13 | 桶爆炸/查询变慢 | 页面超时 | 索引、键集分页、隔离 10 货主样本、慢查询复核 | 超 §16.5 阈值且未定性 |
| R14 | 范围蔓延（计费/退货/调拨/借出/标签） | 工期失控/污染主体 | 只留类型/引用；服务端禁用；范围冻结 | 新建相关表或流程 |

## 18. 与现行规则的冲突与必须修订项

本规格已由用户 2026-11-27 确认；以下旧规则需在实现前同步修订（文档/代码未实现的仍以本规格为准）：

影响文档清单（与页首一致，按变更类型）：业务/领域 `AGENTS.md`、`DOMAIN_RULES.md`；主数据/编码 `MASTER_DATA_SPEC.md`、`NUMBERING_SPEC.md`；单据/出库 `OUTBOUND_FACT_SPEC.md`、`PDA_SCAN_SPEC.md`、`PRINT_SPEC.md`；库存/盘点/报表 `STOCK_PAGE_SPEC.md`、`STOCKTAKE_SPEC.md`、`REPORT_SPEC.md`、`REPORTS_PAGE_SPEC.md`；条码 `CATALOG_PAGE_SPEC.md`；界面 `WEB_UX_SPEC.md`、`UX_STANDARDS.md`、`PAGE_REDESIGN_SPEC.md`、`VISUAL_SPEC.md`；切换 `CUTOVER_PLAN.md`、B10 验收。字段配置页签涉及 `WEB_UX_SPEC`/`PAGE_REDESIGN_SPEC`/`VISUAL_SPEC`/`UX_STANDARDS`；商品编码涉及 `NUMBERING_SPEC`；切换运行手册涉及 `CUTOVER_PLAN`。

| # | 现行规则 | 本规格 | 必须同步的文档 / 状态 |
|---|---|---|---|
| C1 | `AGENTS.md`：入库只录包数和总吨数，不扫码，不用统一件重推算总重量 | 入库行可分「按包/吨」或「按件重」；件重行逐件录人工重量；仍不扫码、不用统一件重推算 | `AGENTS.md` 红线、`DOMAIN_RULES` §1、`MASTER_DATA_SPEC`、入库规格；用户确认项 |
| C2 | `AGENTS.md`/`CUTOVER_PLAN`：不迁移历史单据 | 老 ERP 历史单据仍不迁移；仅本系统存量单据补默认货主 | `CUTOVER_PLAN` 增适用范围，红线不删 |
| C3 | `DECISION_LOG` §3/`MASTER_DATA_SPEC` §6：供应商档案/编码 | 供应商表改货主表；界面不显示供应商；编码沿用 S 前缀内部标识 | `DECISION_LOG` 旧行标「已废弃（由多货主规格取代）」并新增行；`MASTER_DATA_SPEC` |
| C4 | `docs/README.md` §4.1：批次/序列号管理不做 | 批次/等级纳入首版；序列号/件级仍不做 | `README` 不做清单修订 |
| C5 | 小程序定位只读 | 批准有限写入：只对纸单提交发货选择，Web 确认扣库存 | `README` 术语、小程序规格、`DECISION_LOG`；用户已决定 |
| C6 | 需求第 8 轮：独立「拣货任务/清单」状态机未定/曾拟不做 | **要做**：生成→打印→勾选→提交；纸单由任务打印；PDA 单无任务 | `DECISION_LOG` 新增/修订；`PRINT_SPEC`/出库规格；用户已决定 |
| C7 | 需求第 8 轮：商品唯一=名称+规格+批号+等级 | SKU 身份=名称+规格；批号/等级为批次属性 | `DECISION_LOG`/`MASTER_DATA_SPEC` 旧行标已废弃；§19 Q4 已关闭 |
| C8 | 需求第 11 轮：按货主保存「两套条码档案类型」 | 按货主保存列映射模板；遗留 `sku.txt` 只作默认货主模板；不按货主固定档案类型 | `CATALOG_PAGE_SPEC`、`DECISION_LOG` |
| C9 | 需求第 6 轮：PDA 仅限全有条码商品 | PDA 可手选件重/手搜；纸单/PDA 仍互斥；无条码也能 PDA 手选 | `PDA_SCAN_SPEC`、`DECISION_LOG` |
| C10 | 需求第 7 轮：一件一码、按件核销 | 条码目录是每包数据；不做件级唯一核销；跨单可复用 | `DOMAIN_RULES`/`CATALOG_PAGE_SPEC`/`DECISION_LOG` |
| C11 | 需求第 14 轮：批次「质检结论」核心 | 质检结论/质量指标自定义 | `MASTER_DATA_SPEC`/`DECISION_LOG`；§19 Q5 已关闭 |
| C12 | 需求第 18 轮：包装件数/净重核心 | 用现有 `packages`/`weight_tonnes`/`weight_grams` 表达，不另设重复列 | `MASTER_DATA_SPEC`/出库规格 |
| C13 | 生效决定：取样为条码级标记（`sample_marks`） | 表当前不存在；B5c 建表时带 `owner_code`；本规格不回填 | `DOMAIN_RULES` §6/`MASTER_DATA_SPEC`/B5c；§19 依赖 |
| C14 | `CUTOVER_PLAN` §5：期初库存五字段（仓/商品/包/吨/日期） | 增加货主维度（默认货主）；T0 锚点语义不变 | `CUTOVER_PLAN` §5/§6、B10 |
| C15 | `DECISION_LOG` §3/`NUMBERING_SPEC` §5：商品编码手工、外部有含义不可重编 | UUID 身份；`external_code` 可空可改别名；历史编码快照保留 | `DECISION_LOG`/`NUMBERING_SPEC` §5/商品页；用户 2026-11-27 确认 |
| C16 | 需求第 14 轮：批次唯一/等级核心等旧口径 | 按 C7/C11 修订；等级为批次属性；质量属性自定义 | `DECISION_LOG`/`MASTER_DATA_SPEC`；Q5 已关闭 |
| C17 | 侧栏固定六组 15 项（`DECISION_LOG:21`/`WEB_UX_SPEC` §1） | 不新增侧栏项；字段配置放「基础资料」页签；货主替换供应商页签不增项 | `WEB_UX_SPEC`/`PAGE_REDESIGN_SPEC`/`VISUAL_SPEC`/`UX_STANDARDS`；不新增菜单 |
| C18 | 历史单据改名不回写、快照缺失「历史未记录」 | 增加历史名称显示口径（§14.12）；按 owner_code 分组 | `MASTER_DATA_SPEC`/`OUTBOUND_FACT_SPEC`/报表规格 |
| C19 | 盘点单按仓/商品；`stocktake_windows.active_warehouse` 唯一 | 盘点单一个货主；整仓锁 + 同仓串行；桶层键扩展 | `STOCKTAKE_SPEC`/`DECISION_LOG`；Q9 已关闭 |
| C20 | 需求第 16/18 轮：生产线/生产厂核心 vs 自定义 | 全部自定义（用户 2026-11-27 确认） | `MASTER_DATA_SPEC`/`DECISION_LOG`；Q6 已关闭 |
| C21 | 需求第 17/18 轮：旦数/孔数/光泽/色号核心 | 全部自定义（用户 2026-11-27 确认） | `MASTER_DATA_SPEC`/`DECISION_LOG`；Q5 已关闭 |
| C22 | 需求第 12/13 轮取消「货主固定模式/扫码开关」 | 已取消项不再确认；计量模式按行、扫码可选 | `DECISION_LOG` 说明取代来源 |
| C23 | 100 克精度：`weight.ts` `%100`、016/025 CHECK、`DECIMAL(12,4)`、单格四位小数 | 件重 100g（0.1kg），沿用现有链路；不为精度新增迁移/克列/整数克 | `UX_STANDARDS`（kg 显示位数）、入库/出库规格；用户 2026-11-27 确认 |
| C24 | 切换方案只有演练/门禁 | 增加 §14.11 运行手册（2 小时停写/顺序/回滚/签收） | `CUTOVER_PLAN`/B10/验收记录；Q22 已关闭 |
| C25 | 通道同一单可多入口（v0.3 草案） | 纸单/PDA 二选一互斥；小程序只辅助纸单 | `DECISION_LOG`/`WEB_UX_SPEC`/`PDA_SCAN_SPEC`/`PRINT_SPEC`；用户 2026-11-27 确认 |
| C26 | 纸单/小程序/通道件数可作实发（草案） | 通道只提交选择；Web 逐桶/逐行录入并确认才是唯一实发 | `DOMAIN_RULES`/`OUTBOUND_FACT_SPEC`/`PDA_SCAN_SPEC`；用户 2026-11-27 确认 |
| C27 | 纸单单不进 PDA、PDA 单不打印纸单（需求第 8 轮） | 本规格恢复并写死 | `PDA_SCAN_SPEC`/`PRINT_SPEC`/`DECISION_LOG` |
| C28 | 需求第 5 轮纸单按计划商品列全部批次 | 一行一批次/等级，跨批次拆行，纸单逐行列多个批次 | `PRINT_SPEC`/出库规格/`DECISION_LOG`；Q20 已关闭 |
| C29 | 需求第 18 轮/行业字段：一包一码、包装件数、签收 | 条码数据保留、包装件数复用现有列、签收核心；不做标签/件级 | `MASTER_DATA_SPEC`/`PRINT_SPEC` |
| C30 | 历史「供应商」命名/联系人送货档案 | 货主命名；联系人类型 owner；送货档案不显示供应商 | `MASTER_DATA_SPEC`/`UX_STANDARDS` |

## 19. 用户决定、复核处理索引与关闭记录

### 19.1 t2 R1–R20 处理索引

| # | 处理结果 | 位置 |
|---|---|---|
| R1 | 已修：§6.4/§8.2/§8.4 写死 Web 逐桶/逐行录入并确认是唯一实发；删除通道件数=实发表述；§3 不变量同步 | §3、§6.4、§8.2、§8.4 |
| R2 | 已修：恢复纸单/PDA 二选一互斥；纸单不进 PDA、PDA 不打印；小程序只辅助纸单 | §8.1、§8.3、§8.6、§8.7、§16.3 |
| R3 | 已修：统一 100g（0.1kg）；沿用 `%100`/DECIMAL(12,4)/016/025 CHECK；不新增克列/整数克/迁移 | §5.1、§5.4、§5.6、§6.4、§18 C23 |
| R4 | 已修：按 012 事实重建 `party_contacts` 生成列/CHECK/UNIQUE/FK；`party_contact_defaults.party_code` 事实写清 | §2.2、§14.1、§14.2 |
| R5 | 已关闭：Q19 用户确认——通道只预填、Web 实发独立、后到选择追加复核、不自动覆盖；重复/竞态/晚到审计写清 | §8.2、§8.3、§19 Q19 |
| R6 | 已修：聚合行扫码只提示手工包吨、不产候选桶；默认货主遗留条码只作聚合核对 | §6.3、§7.1、§7.3、§7.5 |
| R7 | 已关闭：编码规则随规格确认（C15）——UUID 身份、`external_code` 可空可改别名 | §4.1、§18 C15 |
| R8 | 已修：8 条取代关系补入 §18 C7–C14/C20/C21/C28/C29；取消项注明 | §18 |
| R9 | 已关闭：Q20 用户确认——纸单一行一批次/等级，跨批次拆行 | §6.1、§8.6、§19 Q20 |
| R10 | 已修：新增 §14.11 切换运行手册（停写/顺序/回滚/签收/7日对账） | §14.11 |
| R11 | 已修：历史单据显示默认货主 + 历史名称；筛选/导出/审计口径 | §2.4、§14.12 |
| R12 | 已修：字段配置并入基础资料页签，不新增侧栏；补影响文档/验收 | §12.2、§12.5、§18 C17 |
| R13 | 已关闭：Q9 用户确认——整仓锁 + 同仓串行，保留 `active_warehouse` 唯一 | §13.3、§19 Q9 |
| R14 | 已修：补 `scan_fact_context`/`scan_submissions`/`catalog_client_activity`/归档视图；扫描上下文扩展与回填 | §14.1、§14.7、§14.8 |
| R15 | 已修：`sample_marks` 标注当前不存在；依赖 B5c 建表带 owner；不回填不造表 | §7.7、§14.1、§14.7、§18 C13 |
| R16 | 已修：存量 `line_position=0` 按 id 升序回填；历史纸单不重印；门禁零/重复=0 | §6.2、§14.3、§14.8 |
| R17 | 已修：拣货任务纳入首版；§1.2 删除“不做”；Q4 关闭 | §1.2、§8.8、§19 Q4 |
| R18 | 已关闭：Q21 用户确认——新单不预选默认货主，必须显式选择 | §2.3、§19 Q21 |
| R19 | 已修：桶层可发只提示、不预占；确认锁实时余额；不新增 reservation 表 | §5.8、§13.1 |
| R20 | 已修：面板列/图片边界写入 §8.1.1/§16.3；10 货主隔离样本方案写入 §16.5 | §8.1.1、§16.3、§16.5 |

### 19.2 用户确认结论（Q1–Q22 全部关闭）

| # | 问题 | 状态/结论（用户 2026-11-27 确认） | 处理位置/影响 |
|---|---|---|---|
| Q1 | 件重精度：100g / 10g / 1g | **已关闭**：100g（0.1kg），沿用 `%100`/DECIMAL(12,4)/CHECK，不新增克列；不为精度新增迁移 | §5.1、§18 C23 |
| Q2 | 首版单据类型枚举准确值/预留类型中文 | **已关闭**：首版入库采购入库/其他，出库销售出库/样品出库/其他；预留退货/调拨/借出中文值，首版禁用 | §1.3、§9.2、§10.1 |
| Q3 | 货主编码前缀 `S`→`O` | **已关闭**：保留 `S`（内部标识、界面不展示），不改 `O` | §2.5 |
| Q4 | 是否要独立拣货任务/清单 | **已关闭**：要；生成→打印→勾选→提交 | §8.8、§15 P4 |
| Q5 | 旦数/孔数/光泽/色号核心 vs 自定义 | **已关闭**：全部自定义，不进核心 | §4.3、§18 C21 |
| Q6 | 生产线/生产厂核心 vs 自定义 | **已关闭**：全部自定义 | §4.2、§18 C20 |
| Q7 | 客户空值在报表/对账如何汇总 | **已关闭**：报表/对账单列「未填写客户」 | §13.2 |
| Q8 | 库存/报表默认全部货主还是当前货主 | **已关闭**：默认全部货主，可切单货主 | §13.1/§13.2 |
| Q9 | 盘点锁仓整仓/按货主；同仓并行/串行 | **已关闭**：整仓锁 + 同仓串行；保留 `active_warehouse` 唯一；不同仓可并行 | §13.3 |
| Q10 | 条码导入是否支持 CPBM/入库日期列 | **已关闭**：首版忽略并提示，不建件级 | §7.4 |
| Q11 | 自动创建商品/批次范围 | **已关闭**：允许商品+批次自动创建，预览确认；货主不自动建 | §4.4 |
| Q12 | 默认货主是否允许改名 | **已关闭**：允许改名、留审计、编码不变 | §2.3 |
| Q13 | 纸单是否打印自定义字段/地磅/签收 | **已关闭**：默认只打核心字段，字段配置可勾选 | §12.4/§8.6 |
| Q14 | 条码目录是否允许回滚旧版本 | **已关闭**：不允许回滚旧版；旧版只查；可重新上传 | §7.2 |
| Q15 | 小程序写选择是否批准 | **已关闭**：批准有限写入，只对纸单提交选择，Web 确认扣库存 | §8.7、§18 C5 |
| Q16 | 同名同规格存量商品重复处理 | **已关闭**：不自动合并，出清单交用户定 | §14.3 |
| Q17 | 差异是否允许不处理直接确认 | **已关闭**：必须处理完待复核行才能确认，不允许强制确认 | §8.3 |
| Q18 | 停用货主历史单据是否仍可选筛选 | **已关闭**：历史可筛选，默认不含停用 | §2.4/§13.1 |
| Q19 | 通道首次提交是否锁定？后到选择追加/覆盖/拒绝？ | **已关闭**：选择只作预填；Web 实发独立；后到选择追加并复核，不自动覆盖；`superseded` 仅手工换选 | §8.2/§8.3、P4 |
| Q20 | 纸单是否允许单行跨批次，还是按批次拆行 | **已关闭**：一行一批次/等级，跨批次拆行 | §6.1/§8.6、P4 |
| Q21 | 新建入库/出库是否预选默认货主 | **已关闭**：不预选默认货主，必须显式选择 | §2.3、P1/P4 |
| Q22 | 切换窗口/停写时长/决策人/签收人 | **已关闭**：停写窗口 2 小时；决策/签收人=用户；对账失败回滚 | §14.11 |

> Q1–Q22 已全部由用户 2026-11-27 确认；实现方不得再自行假设。实现中发现新问题须另立台账并请用户确认，不得回退本规格。

## 20. 修订记录

- 2026-11-27：初版，汇总第 1–19 轮需求与 v0.3 流程，形成待确认正式规格。
- 2026-11-27 第二稿：按 t2 复核 R1–R20 与用户五项决定修订——通道纸单/PDA 二选一互斥、独立拣货任务状态机、100g 精度、质量/生产属性全自定义、小程序有限写入；修正 Web 唯一实发与通道选择关系、联系人 012 迁移、默认货主遗留条码、编码规则、纸单多批次、切换运行手册、历史名称、字段配置入口、盘点串行、扫描上下文、sample_marks 依赖、行号回填、桶层可占、面板/图片、10 货主样本；新增 Q19–Q22 与 R1–R20 处理索引。
- 2026-11-27 第三稿：按 t4 六条残余与用户 17 项决定定稿——§14.2 先改 `party_type` 行值再加 CHECK；新增列回填规则（`pick_channel` 历史可空、`measure_mode=package_tonne`、`inventory_layer=aggregate`）；统一 Web 回录 paper_task 选择与 Web 实发口径；精度表述改为「不为精度新增迁移」；测试库名改 `maozhi_test_<hex>`；`superseded` 仅手工换选；Q2/Q3/Q7/Q8/Q9/Q10/Q11/Q12/Q13/Q14/Q16/Q17/Q18/Q19/Q20/Q21/Q22 全部按建议关闭。规格状态改为「用户已确认（2026-11-27），待合并」。
- 2026-11-27 P1 文档就绪批：按 §18 同步修订 `AGENTS.md` 红线、`DOMAIN_RULES.md`、`MASTER_DATA_SPEC.md`、`NUMBERING_SPEC.md`、`README.md`、`DECISION_LOG.md`，新增 [P1_1_OWNER_BASE_SPEC.md](P1_1_OWNER_BASE_SPEC.md)（迁移 032 DDL/回填/回滚/验收）与 [P1_2_OWNER_FILTER_SPEC.md](P1_2_OWNER_FILTER_SPEC.md)（P1-2 过滤与契约）；本文件状态由「待合并」改为「已合并（master）、实现按 §15 分批」，不改任何业务条款。代码、接口、迁移与页面均未实现。
- 2026-11-28（用户选 A）：§14.8 登记 down 的第 4 项已接受差异——032 步骤 4a 把迁移来源货主（014 后新建、`legacy_code` 为空）的 `legacy_code` 回填为 `code`，只影响内部标记、业务数据不变；down 不回退该列，演练报告只写回填行数，其余数据逐项一致。明细见 `P1_1_OWNER_BASE_SPEC.md` §5.4/§7.7/§9.3；旧条款不删。
- 2026-11-28（用户确认 P1_2 Q8/Q11）：①**Q8 条码目录**——§7.2 增阶段口径：P1 保持单目录（默认货主遗留、无货主选择器、`catalog_*` 不加 owner 维度），P4-6 再按货主整版导入；§15.4 P4-6 行同步；②**Q11 同名货主**——§2.5 允许重名（`name` 不唯一、`code` 唯一且内部不展示），以名称+默认联系人/电话+地址/默认客户+状态区分、候选不得回退编码；业务细则落 `MASTER_DATA_SPEC` §6/§11/§12；界面落 `P1_2`/`WEB_UX_SPEC`（t13）。旧条款不删，未授权实现。