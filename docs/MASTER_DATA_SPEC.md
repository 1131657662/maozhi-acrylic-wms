# 基础资料规范（MASTER_DATA_SPEC）

> 本文档中的状态、类型、结果等库值仅作实现标识；界面显示必须按 docs/UX_STANDARDS.md 映射为中文。
>
> 多货主目标态（2026-11-27 生效，代码未实现）：原「供应商」档案改称**货主**（来货方），客户为收货方；商品为货主内 SKU，增加批次/等级；货主编码 `S` + 4 位为内部标识、界面不展示。按 `MULTI_OWNER_SPEC` §18 分期落地：货主表/默认货主/联系人重建与引用列回填属 **P1-1（迁移 032）**，规格见 `P1_1_OWNER_BASE_SPEC.md`；商品 UUID/`external_code` 与批次属 **P2**；字段配置页签属 **P2**，不新增侧栏菜单。本文件已按阶段标注，未标注阶段的条款仍按现行实现。

## 0. 前提

- 本系统替代老系统，是主数据唯一来源；老系统仅作一次性历史导入。
- 本文件取代 B4a 的「商品只读」结论：商品由本系统维护。
- 界面来源：本地新建 / 历史导入。新增 `origin_kind=local|legacy|unknown` 与 `inventory_eligible`，不覆盖原 `source_kind/source_id/source_row_json`；sku-spec 仍仅属条码目录，不在库存商品选择器中。
- 与 B4a 的衔接：B4a 曾以 `PRODUCT_MASTER_READ_ONLY` 关闭商品写入；本规范放开商品维护，
  完成下述资格迁移、快照和统一守卫后，移除 `PRODUCT_MASTER_READ_ONLY` 前置校验，保留审计与停用校验，并验收「新建商品可立即用于入库」。只删403不算完成。

来源/库存资格迁移：已核验 `erp-product` 映射为 legacy + eligible；新建入口显式写 local + eligible；sku-spec 永不具备资格；存量 app 逐个检查所有库存行（包括零余额/软删行）和进行中引用：无库存行且无引用才赋 local + eligible；有任一项则 unknown + 非资格，逐项列报告等用户确认；未知来源保持 unknown + 非资格。erp-product 固定 legacy + eligible，sku-spec 永不具备资格，禁止用 CASE 猜来源。库存与历史报表可读范围按资格及来源证据确定，停用不隐藏已有库存；新建单/新增引用另要求 active。商品选择、入出库确认、调整、盘点、库存与报表同步使用统一资格规则，迁移前后逐来源/仓品包吨对账，不采用 `source_kind != sku-spec`。来源显示不能替代库存资格校验。契约新增scope=inventory表示资格集合；保留旧source=erp-product为历史ERP子集，两者互斥，旧调用不静默扩大来源。新Web切换到scope契约，导出/报表同scope；待确认app/未知仍排除。

## 1. 页面结构

基础资料 Tabs：商品 | 分类 | 仓库 | 客户 | 货主 | 车辆。（2026-11-27 多货主规格：原「供应商」页签**原位改名**为「货主」，不新增/移动侧栏与页签顺序；`MULTI_OWNER_SPEC` §18 C17。）
P2 起增加第 7 个页签「字段配置」（`/master-data?tab=custom-fields`，7 类对象自定义字段定义），不新增侧栏菜单、不建三级菜单；侧栏六组 15 项不变（`MULTI_OWNER_SPEC` §12.2、§18 C17）。
每个 Tab：列表 + 新增/编辑抽屉 + 启停。列表沿用 WEB_UX_SPEC 的工具栏、查询抽屉与列设置。

## 2. 商品

现行字段：code（手工、唯一、1–64、字母数字-_）、name、model、category_code、package_type、package_color、strap_color、status、memo。

**多货主目标态（P2 落地，`MULTI_OWNER_SPEC` §4.1/§18 C15）**：

| 字段 | 说明 |
|---|---|
| `product_id` | 内部 UUID 身份（`CHAR(36)`），唯一、不可改；新建时 `master_products.code = product_id` 作为内部兼容键，不展示 |
| `owner_code` | 所属货主，必填；SKU 身份 = 货主 + 品名 + 规格（`UNIQUE(owner_code,name,model)`）；同名同规格可由不同货主分别建档 |
| `external_code` | 货主给的商品编码别名，**可空、可改**，非空时货主内唯一（`UNIQUE(owner_code,external_code)`）；编码变更留审计，历史单据显示保存时快照 |
| `name` / `model` | 品名 / 规格（如 `3.66dtex * 102mm`），均必填 |
| `code` | 保留为历史别名列（外键/URL/旧报表继续可用），首版不删；新逻辑以 `product_id` 为准 |

- **编码口径变更（C15）**：撤销「商品编码手工填写、外部有含义不可重编」的旧决定——编码不再是全局主键、不参与订单行锚点（锚点 = 行号 + 货主 + 商品 UUID + 批次/等级），`external_code` 只是货主内可空可改别名；历史编码快照保留，缺失显示「历史未记录」。
- **批次/等级（P2 落地，§4.2、§18 C4/C7）**：批次身份 = 货主 + SKU + 批号（`UNIQUE(owner_code,product_id,batch_no)`），批号必填（件重行必填、聚合行可空）；等级是批次属性（短文本 ≤32，空串 = 未分级），不进入 SKU 身份、不建等级主数据表；生产线/生产厂、旦数/孔数/光泽/色号、纤度/长度/回潮率/含油率/强度/伸长率/质检报告号**全部走自定义字段，不进核心**（C20/C21）。
- 商品仍只能显式新建或导入；入库行填写新批号时保存/确认前显式提示「将新建批次」，用户确认后创建并回填（§4.2/§4.4、Q11）。
- 存量迁移口径：存量商品全部归默认货主并回填 `product_id`；同货主内同名同规格重复商品**不自动合并**，列出清单交用户确认（§14.3、Q16）。

说明：本期**不做库存预警**，不保留 `min_alert_tonnes` / `max_alert_tonnes` 字段；以后要做再加，避免留一个没人用的字段。

规则：
1. 编码口径：旧规则「编码手工填写、不自动生成」**已被 C15 取代**（历史行保留）：改为内部 UUID 身份 + `external_code` 可空可改别名（P2 落地）；P2 之前仍按现行手工编码运行；
2. 不可物理删除，只能停用；停用后新单据选不到，历史单据仍显示名称快照；
3. 编辑不回写历史单据；
4. 停用前校验：无进行中入库单、出库单、盘点快照、未确认调整四类引用；检查与建单/调整统一先锁 app_meta.identity，再锁主数据/单据及库存，禁止检查后产生新引用。当前调整提交即入账，无持久化草稿；仍检查无流水的 stock.adjust 操作，事务内调整与停用互斥。拒绝返回422与 data.references（kind、documentNo），附 total/truncated。

## 3. 商品分类

单层，不建树：code、name、status。一个商品最多一个分类；删除前必须无引用。

## 4. 仓库

code、name、address、status、memo。编码由系统生成（`W` + 2 位流水，如 `W01`），见 docs/NUMBERING_SPEC.md；停用前要求库存为 0 且无进行中单据。

## 5. 客户

字段：code（系统生成，`C` + 5 位流水，如 `C00001`，见 docs/NUMBERING_SPEC.md，不可编辑）、name、default_contact、default_phone、default_address、status、memo。

收货档案（party_contacts，party_type=customer）：name、phone、address、status；is_default由默认关联表投影，客户default_contact/default_phone/default_address同样为投影，不维护两套可变默认值。
- 表字段（P1-1/032 后）：id、party_type、customer_code / owner_ref_code（恰有一个非空，分别为真实外键）、生成列 `owner_code=COALESCE(customer_code,owner_ref_code)`、name、phone、address、status、created_at/updated_at；按归属检查类型一致。`party_type` 只允许 `customer`/`owner`（原 `supplier` 已迁移，`MULTI_OWNER_SPEC` §14.2/§18 C30）。默认项由 `party_contact_defaults` 保存（`party_type`、`party_code`、`contact_id`，客户/货主互斥外键 + contact_id），每类往来单位唯一；设默认锁往来单位并校验同归属与启用，替换默认同事务审计，不能仅靠前端取消其他默认。重建顺序、生成列/CHECK/FK 名与回滚见 `P1_1_OWNER_BASE_SPEC.md` §4.2。
- 每客户最多一条默认；
- 设默认自动取消其他默认；
- 被单据引用过则只能停用，不能删除；
- 修改档案不影响历史单据。

## 6. 货主（原「供应商」，P1-1/032 改名）

货主 = 来货方/货权方。字段与客户对称：`code`、`name`、`active`、`memo`、`legacy_code`（老 ERP 编码）、`search_text`、时间戳；编码由系统生成（`S` + 4 位流水，如 `S0001`，不可编辑），送货联系人共用 `party_contacts`（`party_type=owner`）。

多货主新增字段与规则（`MULTI_OWNER_SPEC` §2.3/§2.4，P1-1/032 建列，P1-3 界面）：

| 字段 | 规则 |
|---|---|
| `is_default` | 全系统恰好一条默认货主；迁移时创建，承载全部存量库存/商品/单据/条码目录；不可停用、不可删除；可改名并留审计，编码不变（Q12） |
| `default_customer_code` | 出库客户默认值（FK，可空）；停用客户不得作为默认 |
| `preferred_measure_mode` | `package_tonne` / `piece_weight` / NULL；只作新建行预选，随时可改，不参与校验与库存（§5.2） |
| `preferred_pick_mode` | `scan` / `manual` / NULL；只作界面默认焦点，不改变本单已选通道（§7.5） |

- 编码口径：`S` + 4 位**保留不变**、语义由供应商改为货主（不改 `O`，Q3）；编码是内部标识，**界面不展示、不提供复制按钮**——这是 `NUMBERING_SPEC` §3.2「名称优先、编码辅助」对货主的专项例外，客户/仓库仍按名称 + 编码辅助展示（`MULTI_OWNER_SPEC` §2.5）。
- 界面、纸单、导出、错误提示一律只显示「货主」，零「供应商」；数据库/代码里的 `supplier` 只允许出现在历史字段名、迁移脚本、废弃别名与 `legacy_supplier_code`（§2.5）。
- 新单不预选默认货主：新建入库/出库必须显式选择货主（Q21）；货主停用前必须聚合库存与桶层零、无进行中单据/选择/任务/未确认调整，任一不满足 422 并列出引用；有库存不能停用；停用后新单选不到，历史单据仍显示名称快照，历史筛选默认不含停用（Q18）。
- 迁移口径：存量供应商档案整体转为货主档案（保留编码/名称/联系人/`legacy_code`），另建一条默认货主；存量入库单原 `supplier_code` 存 `legacy_supplier_code`、`owner_code` 改为默认货主、`supplier_name_snapshot` 改名 `owner_name_snapshot` 并保留原值（`MULTI_OWNER_SPEC` §14.3、§14.5、§14.12）。
- 接口：`/api/v1/master/owners`；旧 `/api/v1/master/suppliers` 在阶段 1 保留为**已废弃别名**（读写同 owner），阶段 5 删除，Web 不调用旧别名（§2.5、§10）。
- **同名货主（用户 2026-11-28 确认，P1_2 §11 Q11）**：**允许重名**——`name` 不唯一、`code` 唯一；编码 `S`+4 位是内部标识，界面不展示、不提供复制按钮、候选不得回退显示编码。列表/选择器/详情以「名称 + 默认联系人（姓名/电话）+ 地址/默认客户 + 状态」区分同名货主，字段缺失时显示「—」或「历史未记录」，不得用编码"救场"；只显示名称无法区分时，引导用户维护联系人/地址而不是加编码列。历史单据仍显示名称快照，重名不改变快照口径。
- **条码目录阶段（用户 2026-11-28 确认，P1_2 §11 Q8）**：P1 条码目录**保持单目录**（默认货主遗留目录），货主页签不出现货主切换、`catalog_*` 不加 owner 维度；P4-6 再按货主整版导入（`CATALOG_PAGE_SPEC` §1/§13、`MULTI_OWNER_SPEC` §7.2）。

## 7. 车辆

字段：`master_vehicles` 的 id、plate_original、plate_normalized（去空白、转大写、去特殊符号，保留中文与字母数字；唯一；1–100字符）、driver、phone、status、source（manual/auto）、use_count、last_used_at、memo。归一化后为空拒绝。

规则：
- 车辆是唯一允许隐式建档的对象。入库登记可不填车号；填入时与出库保存/允许状态下改选使用同一归一化唯一键，复用或自动建档（source=auto）。建档、单据快照、审计与幂等在同一事务内。联想按归一化车牌模糊搜索，已有/新车提示按包含停用档案的精确匹配判断。
- vehicle_document_uses 的(vehicle_id,document_id)唯一；首次关联才累计次数和最近使用时间，重放不更新。
- 入库以独立的 `inbound_vehicle_uses(vehicle_id, receipt_id)` 关联；空车号不关联，不为历史单据回填，使用次数只在首次关联时增加。030 回退必须确认入库车号两列均无非空值且关联表为空。
- 停用车牌要求显式启用，不静默接受。车辆页支持维护、停用。
- 本批不建车辆别名表、不做合并；出现实际同车多写法证据后另议。

## 8. 交互

### 8.1 不允许隐式建档

商品、客户、货主、仓库、分类只能显式新增；货主不隐式建档（单据里不静默创建货主）。表单里提供「+ 新建」入口，抽屉保存后回填，不丢失当前表单内容。批次可由入库行新建，但必须显式提示并确认（§2、`MULTI_OWNER_SPEC` §4.2）。

### 8.2 收货/送货档案抽屉（淘宝式）

入口：出库单「收货人」右侧「管理」、入库单「送货人」右侧「管理」。

- 列表：姓名、电话、地址，左侧单选圈表示默认；
- 点圈立即设为默认，无保存按钮；
- 每行 [编辑] [停用/删除]；
- 底部 [+ 新增] 与 [完成]；
- 完成后回填当前单据。

默认值顺序：客户默认档案 → 最近使用 → 留空。

### 8.3 单据快照

出库单保存 ship_to_name / ship_to_phone / ship_to_address；入库单保存 delivery_name / delivery_phone。
档案变更不影响历史单据；详情提供「存为收货档案」。

新增头表快照：warehouse_name_snapshot、customer_name_snapshot / `owner_name_snapshot`（原 `supplier_name_snapshot` 改名，P1-1/032）、contact_id、vehicle_id、vehicle_no_snapshot；行表：product_code（原键）、product_name_snapshot、product_model_snapshot、package_type_snapshot。出库已有客户/商品快照字段复用；入库改读快照，禁止详情继续 JOIN 当前名称当历史名称。快照另记 snapshot_origin（created/source/migration/unknown）及 captured_at；本批不猜补历史快照：已有客户/商品名称保留，所有新增历史快照字段NULL；缺失快照在详情、列表、导出统一显示「历史未记录」。改名只影响后续新单；单据允许编辑时明确重选才更新未入账快照，历史/legacy-open 不可修改。商品有进行中引用禁止停用，仓库还须包吨均为零；联系人默认项停用须同事务清除默认，引用记录只可停用。

多货主历史单据快照口径（P1-1/032，`MULTI_OWNER_SPEC` §14.12）：存量单据 `owner_code=默认货主`；入库历史单 `owner_name_snapshot` 保留原供应商名称、原编码存 `legacy_supplier_code`，详情显示「货主（默认货主）+ 历史名称：X」；出库历史单原本没有供应商字段，032 只回填迁移时的默认货主名称作为快照（不写「原供应商」）。列表/筛选/报表按 `owner_code` 分组，历史名称只作说明，不参与库存、对账与筛选。

## 9. 出入库字段追加

出库单主表：bill_type（默认销售出库）、container_no（柜号）、ship_to_name、ship_to_phone、ship_to_address；business_date 复用011。
出库明细：product_model、contract_no、memo。
入库单主表：bill_type（默认采购入库）、delivery_name、delivery_phone；business_date 复用011。
入库明细：product_model、memo。

本阶段单据类型：入库 采购入库/退货入库/其他；出库 销售出库/样品出库/退货出库/其他。退货类**只作分类**，退货/RMA 换货流程后置，不能用「其他」绕过；样品出库是整包/整批实际离仓，按出库确认扣库存并计出库量；取样是独立 sample_marks 标记、不扣库存，不能通过 bill_type 混入；移库用纠错转移单；编号统一 RK/CK。

011 已有业务日期列，禁止重复 ADD COLUMN。默认上海当天、不得未来、超过3个日历月需确认并留审计；未入账修改复用专用 PATCH，限本地待确认入库/open出库，frozen已锁定，历史NULL保留。入账后日期更正另属B5d的追加式日期历史；数量更正不带日期、不改原日期。

## 10. 接口

正式接口 /api/v1/master/{products,categories,warehouses,customers,owners,vehicles} 与 /api/v1/master/contacts（静态路由先于 :catalog）；兼容旧 /api/v1/master-data 路径。
多货主阶段 1（P1-2）：新增 `GET/POST/PUT /api/v1/master/owners`；旧 `/api/v1/master/suppliers` 保留为**已废弃别名**（读写同 owner，响应字段与 `owner_code` 对齐），阶段 5 删除；Web 不调用旧别名（`MULTI_OWNER_SPEC` §2.5）。接口响应/错误文案一律用「货主」，不返回 `supplier` 措辞。
GET/POST /api/v1/master/contacts?partyType=&partyCode=
PATCH/DELETE /api/v1/master/contacts/:id（删除仅未引用且非默认）
PUT /api/v1/master/contacts/:id/default
写接口使用严格字段白名单；分页与筛选参数遵循 WEB_UX_SPEC。

B6a已实现本轮批准范围的主数据、联系人/默认、车辆和保存快照接口；验收见 B6A_ACCEPTANCE。§9 的单据类型、柜号、合同行备注及详情“存为档案”等扩展不计入 B6a，统一由 **B4e 单据字段扩展** 实施（前置：B4d 手工实发）。`M-MASTER` 增加资格/分类/联系人/默认/车辆/使用关联，`M-DOCUMENT-SNAPSHOTS` 增加头行快照与联系字段；对应B6a，合并为012_master_data_snapshots，依赖已应用011。up保留原列与来源指纹，down在新增字段或表已有业务值时拒绝；不覆盖001–011。

## 11. 边界

| 情况 | 处理 |
|---|---|
| 编码重复 | 422 MASTER_CODE_EXISTS |
| 停用被引用 | 422，返回引用单号 |
| 商品停用后历史单 | 显示名称快照 |
| 车牌格式非法 | 422 |
| 并发新增同一车辆 | 唯一索引，冲突复用 |
| 编辑 legacy 数据 | 允许，审计标记「修改历史导入资料」 |
| 货主有库存/进行中引用时停用 | 422，列出引用；必须清零后停用（`MULTI_OWNER_SPEC` §2.4） |
| 非默认货主与默认货主重名 | **允许**（名称不唯一、`code` 唯一）；以「名称 + 默认联系人（姓名/电话）+ 地址/默认客户 + 状态」区分，不得新增货主编码列或回退显示编码（用户 2026-11-28，P1_2 Q11） |
| 存量同名同规格商品 | 不自动合并，输出清单等用户确认（`MULTI_OWNER_SPEC` §14.3/Q16） |
| P1 想看某货主的条码目录 | **不做**：P1 单目录（默认货主遗留），P4-6 按货主整版导入后再提供（用户 2026-11-28，P1_2 Q8） |

## 12. 验收

1. 新增商品后立刻可选；
2. 停用商品后选不到，历史单据仍显示；
3. 同一客户 3 个收货人：设默认、切换、停用各一次，出库单默认带出正确；
4. 保存后改默认，历史单据字段不变；
5. 输入新车牌保存出库单，车辆表自动新增 source=auto；
6. 再次输入可模糊匹配；
7. 停用车牌出现启用提示；
8. 三类错误均 422 且库不变；
9. 1440/1280 截图（列表、编辑抽屉、收货/送货档案抽屉）。

多货主验收（P1 阶段）：
10. 基础资料页签仍是 6 个、顺序不变，原「供应商」位置显示「货主」；全站旧词「供应商」命中 0（P1-3 验收）；
11. 新建/编辑货主不含编码字段（编码内部生成、不展示、不可编辑）；列表不出现货主编码列；
12. 默认货主唯一、不可停用、不可删除；改名后审计可见且编码不变；
13. 货主有库存或进行中单据时停用返回 422 并列出引用；清零后可停用；历史单据仍显示名称快照；
14. 货主停用后历史筛选默认不含、手动可勾选；新建单据选不到停用货主且不预选默认货主；
15. 联系人：送货档案 `party_type=owner` 可用、每货主默认唯一、无孤儿，迁移前后联系人/默认项计数不变（`P1_1_OWNER_BASE_SPEC.md` §7）；
16. 只改文档或文案的批次不要求 1440/1280 截图；页面改造批次按 `VISUAL_SPEC` 出双宽截图；
17. 同名货主：允许新建同名档案；列表/选择器以名称+默认联系人（姓名/电话）+地址/默认客户+状态区分，不显示编码；缺字段显示「—」或「历史未记录」；
18. P1 条码目录保持单目录：货主页签/目录页无货主切换，`catalog_*` 无 `owner_code`；按货主整版导入只在 P4-6 验收。

修订记录：2026-11-28 按用户确认（P1_2 §11 Q11/Q8）落定：①**同名货主允许**（`name` 不唯一、`code` 唯一且内部不展示），以名称+联系人/电话+地址/默认客户+状态区分，候选不得回退编码；②**P1 条码目录保持单目录**，P4-6 再按货主整版导入，P1 不给 `catalog_*` 加 owner 维度。旧条款不删；代码、迁移与页面未实现。

修订记录：C01 补来源与库存资格映射、统一守卫及移除PRODUCT_MASTER_READ_ONLY前置条件。
修订记录：C03 补联系人真实外键/默认唯一、车辆规范键/别名/使用关联和事务幂等。
修订记录：C04 复用011，区分冻结日期锁定与入账后日期更正。
修订记录：C05 补头行名称/联系/车辆快照及停用守卫；样品出库与取样分开，退货后置。
修订记录：C16 沿用master-data路由及公共查询契约，新增迁移与接口标为待实现。

修订记录：B6a 用户补充固定逐商品资格映射与报告、四类引用及统一锁序、取消车辆别名、缺失快照三处统一「历史未记录」；012不重复添加日期列。

修订记录：B6a 实现联系人默认值投影；沿用本地原单创建后仅车号/备注可改的约束，不开放客户/仓库/商品/联系人重选。仓库非零库存禁止停用；联系人停用清默认且保留历史快照。

修订记录：2026-11-27 按 `MULTI_OWNER_SPEC` §18 C3/C4/C7/C11/C15/C16/C20/C21/C30 修订：①「供应商」页签与档案原位改为「货主」，`party_contacts.party_type` 改 `owner`、物理关联列改 `owner_ref_code`（P1-1/032）；②商品改为货主内 SKU（UUID 身份、`external_code` 可空可改、旧 `code` 保留别名），旧「编码手工不可重编」标为被取代（P2）；③批次/等级纳入首版，质量与生产属性全部自定义（P2）；④补默认货主、货主必填/停用/退场、编码内部不展示专项例外、迁移口径与历史名称显示；⑤接口增 `/master/owners` 与废弃别名；⑥补多货主验收 10–16 条。旧行保留；代码、迁移（032 未启用）与页面均未实现，本次只改文档。

## 13. B6j-3 主数据展示外壳

仅将基础资料页头、六个页签的搜索/工具条和外层容器接入共享 PageShell、Toolbar、Card、SectionTitle。保留全部六页签、现有 ProTable 引擎、列、搜索和分页参数、默认值、数据请求、编辑及启停/联系人业务；不改详情/编辑抽屉内部。新增入口仍为每页唯一主操作。样式遵循 VISUAL_SPEC §15，不调整全局样式，不扩大为主数据功能重建。
