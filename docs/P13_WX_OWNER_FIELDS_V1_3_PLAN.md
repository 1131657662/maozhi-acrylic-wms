# 小程序货主字段全链路整合方案 v1.3
> **v1.6 修订注记（2026-12-23）**：本文 §1–§14 为历史候选/修订原文（保留追溯）；本轮按第三方 v1.5 复核与 t23 v1.6 纸面整改回填：**§15 为现行增量修订**。§4.1/§5.2/§11/§13.2/§14 中任何库存默认显示方案、`batch_id` 缺失归并、catalog order 通用规则、`cf:externalCode` 大写示例等旧表述均以 §15 + `V1_6_SCHEMAS.md` 为准（未独立配置/继承货主继承已保存通用 display plan；无批次只省 batch、product 保留；catalog order 对应自身 `customFields`；`cf:` 正向示例小写合法，`cf:externalCode` 仅负向/旧笔误）；用户 A/D4/W1/旧 Q1 四分类/性能/strict/OpenAPI 保持；用户仍未明确说「实现」→ 门 A 未满足、未实现/未派发。

> **v1.5 修订注记（2026-12-23）**：本文 §1–§13 为历史候选/修订原文（保留追溯）；本轮按第三方 v1.4 复核与 t21 v1.5 纸面整改回填：**§14 为现行 DTO/契约修订**。§4.1/§5.2/§5.3/§7.1/§8.3/§11/§13.2 中任何 `cf:` 用作 API 字段键、optional/default 混用、bucket schema 归属“二选一”、OpenAPI 草案等旧表述均以 §14 + `V1_5_SCHEMAS.md` 为准（API values/order/searchKeys/matched raw fieldKey；仅 `display.viewFields[]` 为 `cf:<key>`；响应必返字段 required 无 `.default()`；bucket miniapp schemas 定稿 `miniapp-custom-fields.ts`）；D4/W1/旧 Q1 四分类/性能/门 A/门 B 保持（§13.1/§13.3 有效）。用户仍未明确说「实现」→ 门 A 未满足、未实现/未派发。

> **v1.4 修订注记（2026-12-23）**：本文 §1–§12 为 v1.3 候选原文（保留历史）；用户已于 2026-12-23 选择 **A：保留 W1 在本批，正式以 v1.3 取代 D4 的“Web 另排期 / Phase 2a/2b 各自立项”**（记录 `.local/evidence/p13-wx/owner-fields-research/USER_DECISION_V13_W1.md`）；本轮并按第三方 v1.3 复核完成 v1.4 纸面整改（strict DTO、owner fallback 取代旧 Q1、W1 独立验收、性能验收）。**现行范围/口径以文末 §13 与 `P13_WX_SPEC` §24.12 / `P13_WX_ACCEPTANCE` §29.5 / `DECISION_LOG` P13WX-59 为准；本文中“待用户采纳/Web 另排期/Phase 2 另立项/旧 Q1”等旧表述均已历史化；用户仍未明确说「实现」→ 门 A 未满足、未实现/未派发。**


## 1. 状态与结论

产品为茂智云仓 · 腈纶仓储管理系统，简称茂智腈纶仓。

本文按用户要求整理为可交开发审阅的完整方案候选。用户已明确要求小程序消费 Web 已有货主商品字段显示和搜索配置，并要求覆盖全部相关页面与全链路。本文不代表已授权启动产品实现，也不签实现通过、独立复审通过、整套新增范围已采纳或门 B 通过。产品实现、测试数据写入、服务启动、合并和推送均未进行。

此前已复核的纸面基线为 `P13_WX_SPEC.md` §24.10、`P13_WX_ACCEPTANCE.md` §29.3 与 `DECISION_LOG.md` P13WX-57，提交为 `6c2f9511`。本轮 docs-only 候选新增 §24.11、§29.4 与 P13WX-58。P13WX-58 记录已明确的 owner effective 配置要求和 v1.3 建议范围，全部实现验收 OPEN。与既有 D1–D5 决策冲突时，正式 §24.11 说明优先口径。

既有 v1.2 的核心技术路线、R1、字段模型、搜索方向和隔离边界已经齐备。需要补齐的是统一交付范围、剩余展示取舍、阶段依赖、命中说明、库存内部定位兼容和逐项验收归属。此前将纸面基线齐备概括为全部实施细节定稿，容易混淆两者，本文予以展开。

用户进一步要求全面检查所有相关小程序页面，以及 Web 前后端、数据库、API 和配置必要性。本文据此把整批建议扩展为全链路方案，逐项说明需要改、复用和不改的原因。不能先以“Web 不改”或“某页面不改”过滤必要依赖。

建议一次批准覆盖 Phase 1A、1B、2a、2b 与必要 Web 配置链修补的实施合同，按顺序完成工作包，最终整体交付。批准整个范围后，常规包间切换由队长核对证据后继续。用户也可以明确只批准部分工作包，交付报告须如实注明剩余范围。

## 2. 只读核对与保护范围

| 项目 | 编制时核对结果 |
|---|---|
| 产品代码基线 | P13 `11f76478` |
| prototype | `codex/p13-wx-owner-fields`，编制起点 `6c2f9511`，编制前干净 |
| root | `master@6c74d988`，干净，仅读 |
| 主 P13 | `codex/P13-WX@11f76478`，仅既有 `apps/miniapp/project.config.json` 本地改动，保持不动 |
| 迁移目录 | P13 分支最新 065，root 已有 068，本批不申请或使用迁移编号 |
| 当前验收 | WX27 各实施验收项 OPEN，尚无本批代码、构建、模拟器、实体设备或生产通过结论 |
| 决策依据 | D1–D5、P13WX-55 至 P13WX-57、`DOMAIN_RULES.md`、`DEVICE_ENDPOINT_SPEC.md` 与 §24.10 |

所有产品实现只在经批准的 prototype 工作树执行。主 P13、暂停的 mine 工作树、root、`docs/references`、旧系统、4336 及原验收副本均不修改。当前文档编制预计提交数为 0，不自动创建团队或恢复 cancelled 任务。

## 3. 全链路核对与最终结果

### 3.1 配置到显示搜索的数据链

Web 管理员定义字段 → 管理员配置货主的商品字段能力 → Web 业务表单录值 → 后端按对象和能力校验 → 业务事务保存实际值并维护索引 → 小程序只读 API 读取有效定义、当前值和货主有效能力 → 所有适用页面显示 → 搜索使用同一字段资格 → Web 配置变更后刷新端侧呈现。

现有代码证据包括 `features/master-data/custom-fields/*`、`features/master-data/owner-capability/*`、Web `features/custom-fields/*`、商品/批次/货主和出入库表单、API `features/custom-fields/*`、`owner-capability/service.ts`、各对象写服务，以及迁移 036、037、038、055、056、060。以下结论均为源码和既有证据核对，本轮没有连库重测。

| 层 | 现有能力与实际缺口 | 本稿建议 |
|---|---|---|
| 数据库定义 | 036 的定义按 object_type+field_key 全局唯一，支持七类对象，未有 owner 作用域 | 沿用，不新增全局定义表或 owner 列 |
| 数据库值 | 037 已在七张对象表加入 custom_fields | 沿用实际值，不复制商品字段进单据行，不造历史字段值 |
| 搜索派生数据 | 038 已有 typed 索引和按字段回填任务，业务服务同事务维护 | 复用，新增读查询，不改索引写算法 |
| 货主配置 | 055/056 已有版本化商品能力，Web 可设可见、必填、可搜、可导出和顺序；P19 另有有效库存显示 `display.viewFields` | 复用配置入口。商品相关页面使用 effective visible/searchable/order。库存列表额外遵守 effective `display.viewFields`。必填继续由 Web 保存校验执行，导出规则不用于小程序只读显示 |
| Web 字段配置 | 已有定义维护、启停、回填进度和重试 | 保留入口，修补定义保存后的关联缓存失效，不另造一套手机配置 |
| Web 表单与详情 | 七类对象已有字段录值或显示能力，入库/出库头行分别有组件 | 复用，验证七对象完整往返、停用保留与 owner 商品字段限制 |
| Web 定义读取 | `features/custom-fields/queries.ts` 的共享 hook 固定只取 page=1/pageSize=200 | 补按 total 的完整分页、取消和失败状态，防止配置超过一页时 Web 录入与小程序显示不一致 |
| Web 查询缓存 | 管理列表 `customFieldDefs`、表单/详情 `customFieldValues`、索引状态和 owner capability effective 为不同 query key；定义 CRUD 只刷新部分 key | 定义 CRUD 刷新所有定义副本与相关 capability effective；回填 retry 另外刷新 index-status |
| Web 商品 owner 搜索 | `master-data/read.ts` 仅有显式 owner 才检查 product capability | 混合 owner 或未选择 owner 的 `cf.*` 按每行 owner 安全收紧，不要求用户新增配置 |
| Web 其他搜索 | 出入库、batch、owner 有既有显式字段筛选；stock 有 searchText 与商品属性查询。主商品关键词、batch/owner keyword 未统一扩展 CF，行级 list 过滤入口也有限 | 保持现有 Web 搜索入口；不宣称与 miniapp 搜索范围等同。跨 Web 增加通用字段关键词或行级筛选另立 Web UX/后端项目 |
| API 渠道 | master 全组 Web 守卫，小程序不能直接读定义或货主配置 | 增 R1 与 miniapp 专属字段上下文，保留 master 守卫 |
| API 投影 | 详情已有自身头行值，其他读模型缺自身或关联字段，目录映射和作业数据有各自身份 | 按页面矩阵补值、分组、有效字段顺序、库存显示字段和搜索资格，不靠小程序拼数据库关系 |
| 小程序 | 共 15 个登记页面，包含列表、详情、当前趟、单行作业、查码、历史和账号 | 逐页及库存内部子视图列出适用字段和搜索，保留明确排除项 |

### 3.2 是否新增配置或数据库迁移

在已确认 D2=A+B 下，目标是全局定义和各记录实际值，商品字段允许货主收紧。现有 DB 和 Web 配置能表达，建议不新增配置开关、不新增表、不做迁移。通过新增读投影和端侧适用规则消费既有配置。

若真实目标改成七类对象都按货主分别启用、隐藏、必填、搜索，或同一 key 在不同货主下有不同标签、类型、选项，则现有模型不能完整表达。那需要扩展 owner 配置契约与 Web 配置、后端值校验/有效定义/导入导出/索引回填；采用 owner 字段绑定表时还需 DB 迁移。版本化 JSON 扩展也需要同等全链路设计，不能声称零成本。本稿保留 D2=A+B，不擅自把该更大业务模型视为已经获批。

### 3.3 用户最终获得的结果

1. 发货详情和其他可达商品页面显示商品编码，例如 `002`、`003`，保留前导零。
2. 详情和作业页按启用定义显示记录的头、行字段，包含正确的标签、单位、小数位和布尔值。
3. 单据清单、出入库详情、当前趟和行作业上下文、库存及已映射查码结果获得其适用的商品、批次和货主关联字段，按对象分组展示。
4. 单据清单、库存和发货列表的服务端搜索匹配各自范围内的启用、可搜、回填成功字段，并显示命中字段名称和值。全局关键词范围沿用 D3A docs → stock → outbound。已加载的单据详情行过滤与选件重候选过滤可在完整返回的当前文档/候选集合内匹配启用且 searchable 的字段，不读取集合之外的 JSON。作业条码输入保持条码语义。
5. 未完成索引回填时给出业务中文提示。字段加载失败时基础单据和作业页仍可使用。
6. Web 已有字段定义、表单、详情和多类显式字段搜索保持原有交互。本稿仅补齐 Web 超 200 个定义时的完整读取和定义修改后的缓存失效；修复商品跨货主 `cf.*` 筛选没有按每行 owner 权限收紧的缺口。Web 不新增字段模板，也不把字段值默认加到所有 Web 列表。

“货主专属字段”在本批的准确含义是全局定义、记录实际值和商品字段按货主能力收紧。每货主独立字段模板、不同标签或类型继续属于 Phase 3，本文不纳入。

## 4. 固定范围与页面矩阵

本矩阵取代整合建议稿中的可选展示措辞。用户采纳本文后，实施者按本表执行，无需逐项再询问常规展示取舍。

| 页面 | 商品编码 | 动态字段与落点 | 搜索范围 |
|---|---|---|---|
| 发货详情 `detail` | 行标题区常显有效编码 | 1B 为 outbound header/line 自身字段；2a 增 owner/product/batch 字段。表头在头卡数量开关前，行在展开区 | 单据内逐行搜索匹配非 UUID 商品编码、outbound_line、effective 可搜 product 与可搜 batch 值。表头/owner 字段不伪装成行字段。全局关键词搜索通过 docs 清单 |
| 出库详情 `outbound-detail` | 品名、型号后 | 1B 为 outbound header/line 自身字段；2a 增 owner/product/batch 字段，行块在展开区末尾 | 单内逐行搜索匹配净化商品编码、outbound_line、effective 可搜 product 与可搜 batch 值。全局关键词搜索通过 docs 清单 |
| 入库详情 `inbound-detail` | 同上 | 1B 为 inbound header/line 自身字段；2a 增 owner/product/batch 字段，保持逐件重量展示 | 单内逐行搜索匹配净化商品编码、inbound_line、effective 可搜 product 与可搜 batch 值。全局关键词搜索通过 docs 清单 |
| 本趟记录 `review` | 原行分组标题内 | 1B 为 outbound header/line 自身字段；2a 增货主/product/batch 字段，不混入其他趟值 | 既有状态筛选保持，不新增任意关键词输入 |
| 本行记录 `line-record` | 当前行上下文中 | 当前 outbound_line 自身、关联 product/batch/owner 字段，位于上下文卡规格后 | 原记录筛选、撤回、换包和恢复语义保持 |
| 扫码 `scan` | 当前行上下文中 | 与当前行一致的自身及关联字段 | 输入仍按条码校验，不把自定义字段值当条码或自动归行 |
| 手输 `manual` | 同上 | 同上 | 原条码输入、校验、提交和切单语义保持 |
| 选件重 `bucket` | 当前行上下文显示 line/product/owner；候选桶行显示实际 candidate batch 字段，不把计划批次值套到通配候选 | 行上下文显示自身及关联字段；每个候选桶按 bucket-options 的实际 batchId 显示其批次字段 | 原标签、件重、批号、等级过滤保持；可附加匹配当前行 effective 可搜 product 字段和候选实际 batch 的启用可搜字段，只影响可见候选列表，不改变可选身份、件数或提交正文 |
| 条码资料 `catalog` | 映射成功且有效编码时显示，外部编码独立保留 | 2a/2b 增加 mapped 且同 owner 商品及 owner 字段；目录没有可信 batch 身份时不编造批次 | 原条码查询保持，任意字段关键词检索通过库存/单据搜索入口 |
| 单据清单 `docs` | 搜索命中行中单独显示 | 2a 卡片显示自身表头与 owner，命中行显示自身行及 product/batch 字段 | 2b 搜索头、行、product、batch、owner 字段，出入库各自对应 |
| 库存 `stock` | 五处副标题净化，内部编码保留 | 2a 商品卡中的 product 字段同时满足 owner effective visible 与 `display.viewFields`；显示顺序沿用该货主有效显示方案。owner/batch 关联字段按真实身份分组，标签结果携带适用字段 | 2b 搜索 product 字段、可见可搜外部编码和既有固定字段。搜索资格按 owner visible && searchable。搜索可匹配的字段不因此自动出现在非搜索态商品卡 |
| 发货列表 `outbound` | 列表无商品行，不新增商品行 | 1B 纳入常态 outbound_header 自身有值块；owner 关联值由 2a/2b 附加并标明对象 | 2b 仅搜索 outbound_header 自身字段和原固定字段。关联 owner 展示不扩展搜索范围 |
| 作业历史 `history` | 维持既有回执 | 只读审计覆盖，按 D3/D5 保持本次不改，不将当前字段伪装成历史快照 | 保持，后续纳入须先确定历史值来源 |
| 我的 `mine` | 账号和仓库概览 | 无单据或商品字段适用位置，既有批继续暂停 | 保持 |
| 登录 `login` | 无商品上下文 | 无业务字段适用位置 | 保持 |

### 4.1 展示取舍
> **v1.6 修正指针（2026-12-23）**：本节历史原文保留；库存显示方案继承（已保存通用 display plan 优先，仅无通用/060 缺才系统默认）、无批次只省略 batch（product/order/searchKeys.product/matchedFields/stock product fields 保留）、catalog 排序例外（order.product 对应自身 customFields）、`cf:` 正向示例小写（`cf:color`/`cf:external_code`；`cf:externalCode` 仅负向/旧笔误）等以 **§15 + `V1_6_SCHEMAS.md`** 为准；其余用户 A/D4/W1/Q1 四类/性能/strict/OpenAPI 保持。

> **v1.5 修正指针（2026-12-23）**：本节历史原文保留；其中 DTO 字段键/`cf:` 前缀、必返与 optional/default、bucket schema 归属、OpenAPI 变体等旧表述以 **§14 + `V1_5_SCHEMAS.md`** 为准（API `customFields`/`customFieldsByObject`/`matchedFields.fieldKey`/`matchedHeaderFields.fieldKey`/`customFieldOrderByObject`/`customFieldSearchKeysByObject` 用 raw fieldKey；仅 `display.viewFields[]` 用 `cf:<key>`；响应必返字段 required、无 `.default()`，仅 `searchNotice` 可选非 null；bucket miniapp schemas 定稿 `miniapp-custom-fields.ts`；OpenAPI `Operation.responseVariants` → 单 operation 统一信封 `anyOf`（web+pda legacy→miniapp）+ `x-response-variants[].schema`、重复 method/path 抛错）。


- 所有字段块仅在启用且有非空实际值时渲染。`false`、`0` 有效，停用、未定义、空白值不显示。
- 库存纳入货主与批次分组字段。商品卡不重复显示货主字段，批次字段只出现在对应批次块，聚合层无批次时不生成批次块。
- 同一货主和商品跨仓合并时，商品与货主字段按对象身份去重。批次值按真实批次身份保留，禁止取第一行的批次值代表整张商品卡。
- 库存条码资料 sheet 复用独立 catalog 的映射字段投影和格式化，补有效商品编码与适用字段，避免同一码两个入口信息不一致。
- 发货列表常态表头字段纳入本稿，位于订单原摘要后，仅有值渲染。它来自表头和货主，不能由不存在的列表商品行推断。商品字段仍通过进入详情查看。
- 字段值采用多行自然换行，不截断。仅使用既有主题 token 和组件，不增加主题、字体、路由、页面或依赖。
- 头、行、商品、批次、货主字段保持对象归属。同名标签可加“商品”“批次”“货主”等业务前缀，不直接展示 `objectType` 或 `fieldKey`。
- 商品字段按当前 owner effective `sortOrder` 排序。API 只返回有可显示实际值的可见 fieldKey 顺序列表，且与相同响应中的 product 值键取交集。未配置 owner 使用全局排序；batch/owner/header/line 继续全局定义排序。不返回隐藏字段键。
- 商品详情、单据行和作业上下文按 owner effective `visible` 与 `sortOrder`。库存列表商品字段另与 owner effective `display.viewFields` 取交集，显示次序按 viewFields，不将 `searchable` 自动等同于库存列可见。未配置 owner 按 owner capability 的默认有效配置处理。batch/owner/header/line 继续全局定义排序。不返回隐藏字段键。
- 本次只同步 Web owner capability 中与商品字段显示/搜索直接对应的 `product.fields.visible/searchable/sortOrder` 和库存 `display.viewFields`。`product.search.resultFields` 属 Web 商品选择器结果摘要，`required` 属表单校验，`exportable` 属导出；当前 miniapp 没有对应 selector/form/export 呈现。本次也不映射 stock `shareFields`、`groupMode`、`stockBasis`、`imageSplit`。
- Phase 1B 详情与作业页显示已有头/行自身字段；关联商品/批次/货主字段与 owner 顺序元数据由 Phase 2a context/读模型补齐。Phase 2a 完成后，页面表中对应块显示全部已定义且有值的适用对象字段。
- `pages/outbound` 发货卡片常态表头/货主字段纳入，空值不渲染。表头搜索命中但自定义字段本身为空时，命中数组为空且不造假的 label/value 行。
- 小程序的空值/停用显示遵循已确认的 D5，只显示当前启用且有非空实际值的字段。与 Web 字段详情的空值占位/停用历史展示存在端侧呈现差异。两端对商品字段的 owner effective visible、searchable 和 sortOrder，以及库存 `viewFields` 采用同一配置结果。

### 4.2 固定搜索提示

三张搜索页都把 `searchNotice.message` 放在搜索及已应用条件区下方、结果计数上方。搜索无结果时仍保留该提示，不弹 toast，不使用原始状态枚举拼文案。

固定提示为“部分自定义字段尚未完成索引，暂未参与搜索”。界面仅显示这句业务中文，不默认列出管理状态。接口里的 `unindexedFields` 用于验证和后续解释，仍按货主有效范围裁剪。

字段定义请求失败时详情基础内容保留，不展示技术诊断。分页超限或不完整时整类字段不渲染，诊断留在内存测试接口，不将部分定义渲染成完整结果。

### 4.3 Web / 后端 / 数据库结论

**数据库与写入链不需修改。** 036/037/038 已分别支持全局定义、七对象值存储及 typed 搜索索引。Web 的定义编辑、商品货主能力、七对象表单保存和 details 读值已存在。写入仍由既有 Web API 做事务校验和索引同步。本稿不引入新的 per-owner definition 表或 owner scope。

**小程序 API 和契约需要修改。** 需要 R1、两个详情字段上下文接口、catalog lookup 关联字段、docs/stock 字段投影、outbound miniapp 专属搜索分支以及对应严格 contracts/OpenAPI。权限只扩大指定 read-only miniapp paths，master Web 守卫和所有写路由不动。

**Web 前端需最小的定义链完整性修补。** 现有 `apps/web/src/features/custom-fields/queries.ts` 的共享业务 hook 对配置、商品编辑、货主设置、详情和导出面板固定读首 200 条。数据模型没有定义数硬上限，因此可能有超过 200 个合法字段。用 `total` 读取全部页，沿用 v1.2 的总上限 2000，超限/分页不完整时整类失败并显示可恢复错误，不能提交缺失必填字段的表单。

定义 CRUD 当前至少有两组 React Query keys：`master-data/custom-fields/use-custom-fields.ts` 的 `customFieldKeys` 与 `features/custom-fields/queries.ts` 的 `customFieldDefinitionKeys`。定义创建、改名、改类型元数据、启停后，需统一失效配置表、表单/详情定义、owner capability effective、商品表及搜索相关查询。回填 retry/状态转移还需失效 index-status 和字段搜索依赖。使用共享的自定义字段失效 helper，避免逐个调用端点重复管理，不改变现有写权限和缓存结果口径。

**Web 后端需修补一个 owner 搜索边界。** `features/master-data/read.ts` 在商品列表带 `cf.*` 但未指定货主时，`assertOwnerFiltersSearchable` 当前直接跳过 owner 检查。若某 owner 关闭了某字段，混合 owner 查询仍可能按该值筛出其商品。建议商品列表与同源商品导出按每行 owner 的有效 `visible && searchable` 收紧谓词，复用 §5.2 安全读取路径。多 owner 时逐 owner 资格过滤；不因无货主筛选而全局放宽，也不要求用户额外选一个 owner 才能搜索。新增同查询 A 可搜/B 关闭的列表与导出正负测试。Web 库存现有 owner capability 语义保持。

**Web 的其他既有搜索与展示语义保持。** Web 入出库表头 `cf.*`、商品/批次/货主显式字段筛选、库存 `searchText/searchField` 已有入口。本稿不把 miniapp 搜索改为 Web 全站自由关键词，也不新增 Web 行级字段筛选 UI 或七对象列表字段列。Web 现有详情对启用空值显示占位、展示停用历史值的口径也保留，不套用 miniapp D5 展示规则。

## 5. 技术架构与严格边界

### 5.1 R1 定义端点

新增 `GET /api/v1/miniapp/custom-fields`，复用 `miniappOnly`、`listCustomFields`、`customFieldListQuerySchema`、`customFieldPageSchema`。miniapp 的 admin 和 operator 可读，Web、PDA 拒绝，未登录按既有规则返回 401。不放宽 `/master*`，不新增写入或回填路径。

wire 响应仍保留既有定义 schema。客户端白名单仅保留 `objectType`、`fieldKey`、`label`、`dataType`、`unit`、`decimalPlaces`、`options`、`sortOrder`、`active`。定义元数据不进入字段展示块或日志。页面原有单据 `id` 属业务定位数据，不纳入“定义 id 不外显”的全页禁键扫描。

客户端定义读取按类型、total 驱动分页，单页 200，最多 2000，60 秒内存缓存，只缓存成功结果，在途按类型去重。非数或变化到无法验证完整性的 total、重复导致不足、短页不足、任一页失败或超限均返回该类空结果并记录诊断。参数与阈值使用命名常量。

可选定义请求显式使用 `skipRelogin` 与 `skipAuthRedirect`。401 仍执行既有清会话，不触发本次可选请求的重登或跳转。其他业务请求 401 不变。定义缓存与在途结果按当前会话代际隔离，切换账号或环境后不能复用上一次会话结果，不将 token 存入诊断或缓存键日志。

R1 的全局 label/type/options 内存缓存最长 60 秒，过期或手动刷新后重新获取。商品 owner effective visible/searchable/sortOrder 和库存 `viewFields` 每次对应 read API 请求计算并应用，不在不同账号间缓存。Web 保存配置后，小程序下一次详情/库存/列表 API 读取生效；definition metadata 的可见更新时间上限是缓存 TTL。

### 5.2 读模型
> **v1.6 修正指针（2026-12-23）**：本节历史原文保留；库存显示方案继承（已保存通用 display plan 优先，仅无通用/060 缺才系统默认）、无批次只省略 batch（product/order/searchKeys.product/matchedFields/stock product fields 保留）、catalog 排序例外（order.product 对应自身 customFields）、`cf:` 正向示例小写（`cf:color`/`cf:external_code`；`cf:externalCode` 仅负向/旧笔误）等以 **§15 + `V1_6_SCHEMAS.md`** 为准；其余用户 A/D4/W1/Q1 四类/性能/strict/OpenAPI 保持。

> **v1.5 修正指针（2026-12-23）**：本节历史原文保留；其中 DTO 字段键/`cf:` 前缀、必返与 optional/default、bucket schema 归属、OpenAPI 变体等旧表述以 **§14 + `V1_5_SCHEMAS.md`** 为准（API `customFields`/`customFieldsByObject`/`matchedFields.fieldKey`/`matchedHeaderFields.fieldKey`/`customFieldOrderByObject`/`customFieldSearchKeysByObject` 用 raw fieldKey；仅 `display.viewFields[]` 用 `cf:<key>`；响应必返字段 required、无 `.default()`，仅 `searchNotice` 可选非 null；bucket miniapp schemas 定稿 `miniapp-custom-fields.ts`；OpenAPI `Operation.responseVariants` → 单 operation 统一信封 `anyOf`（web+pda legacy→miniapp）+ `x-response-variants[].schema`、重复 method/path 抛错）。


单据自身字段使用 `customFields`。关联字段使用可选 `customFieldsByObject`，键限 `product`、`batch`、`owner`。空对象、无关联对象或对应值全空时省略关联键。空自身字段返回空 map。商品 owner 排序用 `customFieldOrderByObject.product` 单独表达，不靠 JSON map 键顺序。

关联使用已有 `product_id`、`batch_id`、`owner_code`。owner 对象索引身份是 `master_owners.code`，其余对象按既有索引表定义使用 id。仅有效行参与本批列表，历史缺关联按缺失处理，不伪造主数据、不搬迁历史单据。

商品值在服务端按每条记录的货主能力裁剪。使用现有安全能力读取路径，显示检查 `visible`，搜索、命中和未回填提示检查 `visible && searchable`。本稿建议新增 `loadMiniappFieldPresentationContext(db, ownerCodes)` 作为只读 shared helper：它内部复用 `loadFieldPermissions` 等现有路径，并在安全就绪后一次取得各 owner 的有效商品字段顺序；缺表/无配置沿用默认；明确可识别配置缺失时按默认；未知 DB 错误不能包装成成功或放宽隐藏字段。按每个 owner 的定义优先序、有效 owner 顺序和全局定义顺序作稳定排序，最后用 fieldKey 去重。

此 helper 必须避免为每行重复查询，也不能对同一 owner 先后重复调用 `effectiveOwnerCapability`。实施时可在 owner-field-access 的单次 owner 扫描中加性返回只读的 effective product order 与 stock `viewFields`，或新增同等批量 helper。数据库不含 P53 capability 结构时使用 schema-ready 检查后的 global defaults。表结构已就绪时，无 capability head 属有效未配置状态，使用 service 返回的 owner defaults。未知 owner/关联缺失不返回 product 字段。预期外数据库错误应向上抛出并让该只读请求失败，不能通过 defaults 回退扩大可见面。

API 显示过滤通过 JSON `customFieldsByObject.product` 只返回有效且该 owner 可见的 actual value。`customFieldOrderByObject.product` 只列同一值 map 中真实返回的 key，无值/隐藏键不发送。库存响应是例外，`customFields` 只返回该 owner effective `display.viewFields` 与 visible 的有序交集，以匹配 Web 库存显示方案。`customFieldSearchKeysByObject` 只列当前 owner 可见且可搜的 key，供已加载详情/候选集合本地过滤。未配置 owner 使用 service 计算的默认有效顺序和库存显示方案。`required` 只作为 Web 表单保存校验规则，不在 miniapp 读显示/API 执行必填校验。

`/outbound` 新搜索仅会话 channel 为 miniapp 时走 `features/outbound/miniapp-list.ts`。Web/PDA 的原查询、投影、计数、排序、分页和原始 schema 保持。表头命中从 `outbound_header` 索引解析，禁止搜索行或商品字段后伪装成表头命中。

Web 端当前已拥有定义 CRUD、owner product capability、七对象保存/校验、部分详情展示及若干 `cf.*` / stock `searchText` 查询。全局写入路径已按定义校验、在同一业务事务保存对象 JSON 与 searchable 索引，本稿不改该路径。Web 仍缺共享定义 hook 的完整分页和跨 hook cache invalidation。另有商品主列表 `cf.*` 在 owner 未显式传入时绕过 per-owner searchable 检查的风险；本稿建议加 owner-aware per-row predicate，列表、计数和商品导出复用同一限定谓词。Web 搜索不扩展为新自由关键词，且不增加 outbound/inbound 行级 Web 筛选。由此 Web 只做支持正确性和货主边界所需的最小修补，不更改既有页面视觉、筛选入口、表格展示或字段模板。

新 miniapp field-context API 如读到当前有效 owner 配置，应在同一只读 snapshot 中按 `owner_code` 返回每条记录所需的有效可见键顺序。没有自定义字段值时允许回空上下文。该 API 不返回 capability config、版本 id、owner code、不可见 fieldKey 或写入要求。它只供受限的 miniapp 页面使用，避免 Web/PDA 共享 schema 变化。

### 5.3 命中说明补齐
> **v1.5 修正指针（2026-12-23）**：本节历史原文保留；其中 DTO 字段键/`cf:` 前缀、必返与 optional/default、bucket schema 归属、OpenAPI 变体等旧表述以 **§14 + `V1_5_SCHEMAS.md`** 为准（API `customFields`/`customFieldsByObject`/`matchedFields.fieldKey`/`matchedHeaderFields.fieldKey`/`customFieldOrderByObject`/`customFieldSearchKeysByObject` 用 raw fieldKey；仅 `display.viewFields[]` 用 `cf:<key>`；响应必返字段 required、无 `.default()`，仅 `searchNotice` 可选非 null；bucket miniapp schemas 定稿 `miniapp-custom-fields.ts`；OpenAPI `Operation.responseVariants` → 单 operation 统一信封 `anyOf`（web+pda legacy→miniapp）+ `x-response-variants[].schema`、重复 method/path 抛错）。


共享命中项保留 `objectType`、`fieldKey`、`label`、`valueText` 四项。稳定去重身份使用对象类型与字段键组合，字段键只用于内部定位。

| 返回位置 | 类型范围 | 无命中时 |
|---|---|---|
| docs `items[].matchedHeaderFields` | 对应 inbound/outbound header 与 owner | 空数组 |
| docs `matchedLines[].matchedFields` | 对应 line、product、batch | 空数组 |
| outbound `items[].matchedHeaderFields` | 仅 outbound_header | 空数组 |
| stock 行 `matchedFields` | 仅 product | 空数组 |

docs 的表头命中项是对 v1.2 的加性补充，用于落实“命中展示标签和值”。表头命中但行无命中时，卡片显示 `matchedHeaderFields`，`matchedLines` 仍为空，不能制造命中行。固定字段命中不填自定义字段命中数组。

`searchNotice` 保持 v1.2 结构，`code` 和固定 `message` 用字面量约束，`unindexedFields` 至少一项，项含对象类型、业务标签与 pending/queued/running/failed 状态。无未回填项时省略根字段。非空搜索才计算提示，不能用已命中结果页的货主集合代表搜索前的完整适用范围。

### 5.4 商品编码净化与内部定位

界面、可见副标题、用户关键词匹配和高亮一律排除 UUID 形态商品编码。真实编码保留前导零和原大小写，不用数值转换。业务编码、外部编码保持独立语义。

库存选中商品后，现有页面使用 `ownerCode + productCode` 发起明细窄查询。`stock/index.js` 约 972–1053 行和 `miniappStockSnapshotQuerySchema` 明确把该参数用于身份定位。

因此建议修正 v1.2 的“stock `productCode` 精确入参 UUID 一律无命中”要求。原始 `productCode` 作为内部定位参数继续精确可用，不外显、不高亮、不新增供用户输入的 UUID 搜索控件。用户可输入的 `keyword` 与 `product` 中的商品编码分支仍排除 UUID。内部定位不会绕过 owner、warehouse、库存有效性、商品字段可见性或已应用关键词条件。

Phase 1A 不改 stock 页面 JS/WXML/WXSS，原始内部编码继续用于分组和定位。Phase 2a/2b 因字段渲染和搜索提示会修改这些页面文件，不能把 1A 的文件禁改约束延伸到整个批次。

本项为待采纳建议。v1.2 的对应精确查询负向验收在采纳前保持历史效力，不能在实施中静默改掉断言。采纳后用“UUID 关键词不命中 + UUID 商品从列表进入详情成功 + 定位仍受货主范围约束”替代。

## 6. 搜索实现规则

### 6.1 范围与状态

| 搜索入口 | 新增自定义字段范围 | 兼容约束 |
|---|---|---|
| docs 出库 | outbound_header、outbound_line、关联 product/batch/owner | 保留原单号、客户、合同、品名、型号、批号等匹配 |
| docs 入库 | inbound_header、inbound_line、关联 product/batch/owner | 保留原单号、送货单、仓库、商品等匹配 |
| stock legacy 与 snapshot | product | 外部编码仅此处按 owner 能力加入，batch/owner 字段可显示且本轮不参与关键词搜索 |
| outbound miniapp | outbound_header | 保留 `search` 综合表头搜索与 `keyword` 单号前缀条件 |
| detail、outbound-detail、inbound-detail 行内搜索 | 当前单据行自己的 inbound_line/outbound_line + 关联 product/batch | 非 UUID 商品编码；owner/header 级字段不作为单行命中条件 |
| bucket 候选过滤 | 当前行 product + 各候选实际 bucket 的 batch | 只过滤已完整返回的候选集合；批次字段按真实 candidate batchId 对应 |

docs、stock、outbound 的服务端全局关键词仅 active、searchable 且索引 job succeeded 的字段参与。无 job 视为 pending。停用、不可搜、未定义历史值不命中。服务端全局搜索只读 `custom_field_index`，不扫整个 JSON 作为宽匹配回退，不改变回填任务或索引写算法。

详情与 bucket 的本地搜索范围是一个已完整返回、数量有界的单据/候选集。它们可直接在当前对象的已投影字段值上过滤，但只允许当前定义 active+searchable 且 owner effective visible+searchable 的键。字段数据缺失/加载失败时退化为既有固定字段搜索，不保留旧响应的字段值到新上下文。该局部过滤不访问原始 JSON，不查询集合之外的对象，不触发搜索索引回填，也不影响选桶/库存。

### 6.2 SQL 与命中说明一致

- 统一归一化关键词，保留一份未作 SQL 转义的 needle 给内存匹配器。
- text/select 使用大小写归一后的包含匹配。SQL 为 `LOWER(value_text) LIKE ? ESCAPE '!'`，参数按 `!`、`%`、`_` 顺序转义后添加前后通配符。JS `includes` 使用原始 needle，不使用加了 SQL escape 字符的模式。
- number、date、boolean 按 v1.2 的合法输入规则精确绑定，日期使用日历校验，布尔接受 true/false、1/0、是/否。
- SQL 的 COUNT、页 id、行命中和命中 DTO 使用同一组定义、索引值和能力快照。匹配器不以格式化展示值代替 typed 索引值。
- 命中项的展示值按记录实际值与当前定义格式化。索引列只用于判断命中，避免 DATE、DECIMAL 驱动返回形状直接传给 UI。回填与值不一致的合成夹具须显式标注，不据此声称正常数据通过。
- 所有 EXISTS 子查询保留 object_type、field_key、object_id 条件，商品关联保留当前记录的 owner 身份，不能仅按字段键全局匹配。
- docs facets 保持全局筛选选项。outbound `withFacets.counts` 保持排除当前 taskState 的既有计数规则，应用新的 miniapp 搜索条件。

## 7. 快照、缓存与页面生命周期

库存的 total、summary、complete、items、labelMatch 都在过滤后的同一 DB readSnapshot 内计算。聚合层和实桶层各自汇总，禁止相加。任一层超限时仍按现有合同清空所有 items，不能返回截断数据。

保留现有 snapshotVersion 算法及规范输入 `complete`、`limits`、`aggregate`、`buckets`、`labelMatch`。新增的行字段与 matchedFields 位于这些对象内，参与哈希。根级 `asOf`、`snapshotVersion`、`searchNotice` 不进入该哈希。禁止把 SQL COUNT 前的整份数据与筛选后的行混合计算版本。

`utils/stock-snapshot.js` 与 `utils/stock-view.js` 的完整性、同集合及本地 scope 检查纳入测试。若现有检查只认固定列，会误删自定义字段命中的结果，须改为验证请求身份与服务端 matchedFields 的一致性，禁止用固定列本地过滤替代服务端搜索。

已有 gate 的页面沿用主 ticket。四作业页新增独立字段 token、context 身份检查与 onUnload 失效。token 在主数据刷新开始、切单开始、上下文变化和离页时失效。回调只更新字段视图，不覆盖提交中状态、扫码文本、选桶结果、进度或当前冻结身份。

定义缓存命中也必须走生命周期检查。异步缓存回调与新上下文交错、离页后主请求才完成、先前登录请求延迟返回均纳入定向竞态测试。

### 7.1 新增 API 端点与投影契约
> **v1.5 修正指针（2026-12-23）**：本节历史原文保留；其中 DTO 字段键/`cf:` 前缀、必返与 optional/default、bucket schema 归属、OpenAPI 变体等旧表述以 **§14 + `V1_5_SCHEMAS.md`** 为准（API `customFields`/`customFieldsByObject`/`matchedFields.fieldKey`/`matchedHeaderFields.fieldKey`/`customFieldOrderByObject`/`customFieldSearchKeysByObject` 用 raw fieldKey；仅 `display.viewFields[]` 用 `cf:<key>`；响应必返字段 required、无 `.default()`，仅 `searchNotice` 可选非 null；bucket miniapp schemas 定稿 `miniapp-custom-fields.ts`；OpenAPI `Operation.responseVariants` → 单 operation 统一信封 `anyOf`（web+pda legacy→miniapp）+ `x-response-variants[].schema`、重复 method/path 抛错）。


| Method/path | Channel | 用途及响应 |
|---|---|---|
| `GET /api/v1/miniapp/custom-fields` | miniapp only | 全局启用定义分页。仍按 v1.2 schema 返回，客户端白名单归一化 |
| `GET /api/v1/miniapp/docs/outbound/:id/fields` | miniapp only | 单一出库单头、当前有效行以及关联 owner/product/batch 的已裁剪值；按 lineId 返回行映射和排序 |
| `GET /api/v1/miniapp/docs/inbound/:id/fields` | miniapp only | 同结构的入库单字段上下文 |
| `GET /api/v1/outbound/:id/bucket-options` | 当前三端共享路径；miniapp channel 分支使用专用 response | 候选实桶附加当前候选真实 batch 与 product/owner 字段及本地过滤 key；Web/PDA 保持原 response 和选择语义 |
| `GET /api/v1/miniapp/catalog-lookup` | miniapp only，扩既有 query | mapped 且同 owner 的 product 与 owner 字段。无 batch id 时不返回 batch |
| 既有 `GET /api/v1/miniapp/docs/outbound|inbound` | miniapp only | 加列表 header/owner 值、命中行 line/product/batch 值与两类命中 DTO |
| 既有 `GET /api/v1/miniapp/stock` / `snapshot` | miniapp only | 两层商品值按 per-owner `display.viewFields` 裁剪、对象分组字段、命中 DTO、searchNotice |
| 既有 `GET /api/v1/outbound` | 现有 Web/PDA/miniapp 登录 | controller 仅 miniapp 分支扩展合同；Web/PDA 保持原响应 |

新增字段上下文响应示意如下。它只含当下有值且有效可见的字段，不复制原始 JSON，不返回 capability 版本、内部字段 id、货主编码、token 或写权限。

```json
{
  "documentId": "业务单据标识",
  "asOf": "2026-12-22T00:00:00.000Z",
  "header": { "customFields": {}, "customFieldsByObject": { "owner": { "trade_name": "客户货主名称" } } },
  "lines": [{
    "lineId": "当前单据已有行标识",
    "customFields": {},
    "customFieldsByObject": { "product": { "color": "本白" }, "batch": { "grade_note": "A 级" } },
    "customFieldOrderByObject": { "product": ["color"] },
    "customFieldSearchKeysByObject": { "outbound_line": ["urgent"], "product": ["color"], "batch": ["grade_note"] }
  }]
}
```

`customFieldSearchKeysByObject` 的 key 与值均为内部机器数据，不得绑定到可见文案。回包只列可见、可搜且当前对象有值的键。对单据详情/候选桶等完整已加载集合的本地过滤，该 key 列表是本次搜索白名单，不依赖 `custom_field_index` 回填。docs/stock/outbound 的服务器关键词搜索仍严格要求回填 succeeded，并按 `searchNotice` 提示未参与字段。

客户端将 header/line map 分别与当前页面已校验的同单数据合并。未找到一致 documentId 或 lineId 的行不显示。`customFieldSearchKeysByObject` 按对象类型区分，不能把同名 key 的值放到另一个对象 haystack。端侧字段值只做只读格式化，不进入作业正文、实发量、条码归行、库存计算或写入请求。

API/OpenAPI 测试须验证 admin/operator、Web/PDA、未认证、陌生 id、错误方法、定义过滤、owner capability 裁剪和 strict response schemas。两个字段上下文路由与 catalog lookup 均在 miniapp namespace 中登记，既有 `/outbound/:id`、`/inbound/:id`、`/work-list` 共用响应不增字段。

`bucket-options` 当前对 Web、PDA、小程序共用。实现时按 session channel 让 miniapp 使用加性专用 schema 与 read projection，原 Web/PDA response 逐字段保持。候选桶 `batchId` 是真实库存桶身份，必须以实际 batchId 读取 batch fields；计划行的 batchId 为空或通配时不得将某个批次字段复制到全部候选。候选字段只进显示和本地搜索，不改 bucket key、selectable、availablePieces、submit payload 或服务端扣减语义。对 `/outbound` 与 bucket-options 的 OpenAPI 同路径渠道差异，现有 generator 每个 method/path 只留最后一个 operation，需要修改 generator 或使用明确的 union response schema，使文档覆盖所有渠道结果并用 contract test 固定；仅添加重复 operation 会被覆盖。

## 8. 文件级实施合同

### 8.1 Phase 1A

新增 `apps/miniapp/utils/product-code.js`、`tests/product-code.test.cjs` 与 `tests/owner-fields-pages.test.cjs`。

修改 `utils/present.js`、`docs-view.js`、`ops-present.js`、`review-view.js`、`stock-view.js`。修改 detail、outbound-detail、inbound-detail、review、line-record、scan、manual、bucket 的 WXML/WXSS，docs/catalog 的 WXML。stock 页面文件不改。

展示投影白名单保留所有既有数量、行状态、展开和导航必需字段，只移除展示对象中的原始编码透传。`goodsCodeText` 独立显示，`businessCodeOf` 与既有业务编码排序不改。详情本地搜索的编码项用净化值。

### 8.2 Phase 1B

后端修改 `features/miniapp/read-router.ts`、`openapi.ts`，新增 `apps/api/tests/miniapp-custom-fields.test.ts` 和 `custom-field-format-parity.test.ts`。生成 OpenAPI 两份文档。

小程序新增 `utils/custom-definitions.js`、`custom-display.js` 与对应单测。修改 `utils/api.js` 和九个接入页面的 JS、WXML、WXSS（detail、outbound-detail、inbound-detail、review、line-record、scan、manual、bucket、outbound）。catalog、docs、stock 在 Phase 1A 与 2a/2b 各自修改。为会话代际隔离允许在 `utils/session.js` 增加缓存失效通知或只读会话代际接口，禁止改变原有认证语义。新增 `utils/owner-fields-copy.js` 与 `utils/owner-fields-constants.js` 集中放本批文案和阈值。

### 8.3 Phase 2a/2b
> **v1.5 修正指针（2026-12-23）**：本节历史原文保留；其中 DTO 字段键/`cf:` 前缀、必返与 optional/default、bucket schema 归属、OpenAPI 变体等旧表述以 **§14 + `V1_5_SCHEMAS.md`** 为准（API `customFields`/`customFieldsByObject`/`matchedFields.fieldKey`/`matchedHeaderFields.fieldKey`/`customFieldOrderByObject`/`customFieldSearchKeysByObject` 用 raw fieldKey；仅 `display.viewFields[]` 用 `cf:<key>`；响应必返字段 required、无 `.default()`，仅 `searchNotice` 可选非 null；bucket miniapp schemas 定稿 `miniapp-custom-fields.ts`；OpenAPI `Operation.responseVariants` → 单 operation 统一信封 `anyOf`（web+pda legacy→miniapp）+ `x-response-variants[].schema`、重复 method/path 抛错）。


后端修改 `features/miniapp/docs.ts`、`stock.ts`、`read-router.ts`、`openapi.ts`、`outbound/controller.ts`、`features/shipments/controller.ts`、`features/shipments/bucket-options.ts` 与 `features/catalog/query.ts`。新增 `features/miniapp/custom-field-projection.ts`、`custom-field-search.ts`、`features/outbound/miniapp-list.ts`、miniapp bucket-option read projection 和 miniapp-only detail field-context read helper。读投影、搜索、渠道隔离和详情关联分别负责，避免复制旧业务写逻辑。

契约修改 `packages/contracts/src/miniapp.ts` 和 `packages/contracts/src/outbound-buckets.ts` 的小程序专用 bucket-options schema，必要时仅为导出修改 `index.ts`。原 Web/PDA `listSchema`、`outboundBucketOptionsSchema` 和详情 schema 不改变。miniapp `/outbound` 与 bucket-options 使用 channel-specific 加性响应。更新 `apps/api/src/openapi.ts`、`features/shipments/openapi.ts` 与 `tests/openapi-schemas.test.ts`，让 generator 对同 method/path 渠道 variants 输出可校验的 union response。当前 generator 对同 method/path 后写 operation 会覆盖前一个，实施者需要修正生成方式并以生成物测试固定结果，不能靠重复声明两条 operation。

小程序修改 detail、outbound-detail、inbound-detail、review、line-record、scan、manual、bucket、outbound、docs、stock、catalog 页面 JS/WXML/WXSS 及 `utils/docs-view.js`、`stock-view.js`、`stock-snapshot.js`、`bucket-view.js`、`custom-definitions.js`、`custom-display.js`。三个详情页的本地行过滤新增启用 searchable 字段与关联 product/batch 的当前行匹配。bucket 的候选过滤新增当前 product effective searchable 字段和实际候选 bucket batch searchable 字段匹配。review 继续只使用现有状态筛选。scan/manual 条码输入和 catalog 精确条码查询保持各自语义。`docs-display.js`、`docs-subviews-display.js`、`stock-display.js` 保持既有纯数量显示职责，新增字段由外层投影保留，不为加字段改写数量格式化。

新增 API 定向测试覆盖 R1、detail field-context、bucket-options channel projection、catalog、docs projection/search、stock projection/search、outbound search、owner mixed-scope 和 channel isolation。新增 miniapp 字段分组、详情本地搜索、候选桶本地搜索/实际 batch 关联、页面命中、过期 context、保留库存定位定向用例。修改已有测试时保留语义覆盖，更新实际改动文件和 WXML 片段的 hash，新增断言独立证明增量。

### 8.4 Web 正确性补丁

- 修改 `apps/web/src/features/custom-fields/queries.ts`，将表单、详情、owner 配置和导出使用的 definitions hook 改为 total 驱动分页，pageSize=200，最多 2000。缺 total、重复后不足、短页不完整、超限、失败都整类失败，不交付部分 definitions。使用共享常量，避免各页面硬编码上限。
- 修改 `apps/web/src/features/master-data/custom-fields/use-custom-fields.ts`、`features/custom-fields/queries.ts` 及 `features/master-data/invalidation.ts`。创建、改名、更新、启停后刷新管理列表和跨对象 definitions/owner effective cache；回填重试刷新 index-status。缓存失效覆盖在开的表单和 owner capability drawer。
- 修改 `apps/api/src/features/master-data/read.ts`、`owner-fields.ts`、`export-catalog.ts`。商品列表与商品导出显式限定 `cf.*` 时，即使未选 owner，也按每行 owner effective `visible && searchable` 收紧。混合 owner 需按每个 owner 生成分组谓词，让 COUNT、分页、导出和 item 使用同一条件，禁止当前页后置过滤。能力表缺失复用 v1.2 安全回退，显式 owner 行为保持。
- Web 单测覆盖分页、缓存刷新、混合 owner A 开放/B 关闭的 product `cf.*` 筛选和导出。现有 Web 字段维护、owner 配置和页面 E2E 做定向兼容回归。
- 不扩展 Web 自由关键词、不增加出入库行级筛选、不增加所有列表的字段列，不改变既有表单/详情文案、停用历史与空值占位口径。不新增 DB schema 或 Web 角色权限。

### 8.5 其他固定不改项

`apps/pda`、数据库迁移、custom-fields 写入及回填实现、master 渠道守卫、库存写入和审计写链、角色权限模型、路由/tabBar、项目配置、主题、依赖、mine/history 均不改。除 §8.4 指明的 Web 定义一致性与商品 owner 搜索收紧外，Web 不做其它改造。`/stock/buckets` 与按货主独立字段模板不纳入。`/outbound/:id/bucket-options` 保持原实际候选和写入语义，仅 miniapp response 增加已校验的显示字段。允许 catalog lookup 只读响应增量投影；不增加 catalog 字段关键词搜索。

## 9. 工作包、组织与预计提交

| 工作包 | 完成条件 | 后续依赖 | 预计产品或测试提交 |
|---|---|---|---|
| 1A 编码与净化 | 有效编码全落点、UUID 可见文案净化、旧交互回归 | 无后端前置 | 1 |
| 1B R1 与已有字段 | 鉴权矩阵、定义完整读取、八个原详情/作业页面及 outbound 常态表头动态显示、降级和生命周期 | 1A 投影 | 2 |
| 2a 全面只读字段投影 | detail contexts、docs、stock、mapped catalog、outbound list 表头；能力裁剪、关联分组、排序元数据与快照 | R1、1B helper | 3 |
| 2b 搜索 | docs → stock → outbound，命中说明和提示全部落点 | 2a | 3 |
| W1 Web 配置/查询一致性 | 定义分页/缓存刷新及混合 owner product 搜索/导出安全收紧 | 可并行只读分析，代码按单独归属合入整批 | 2 |
| 独立验证与收口 | 问题修复、隔离运行、证据、独立复核、整批验收 | 1A+1B+2a+2b+W1 | 修复按发现单独提交 |

预计 11 个实现提交，修复和收口 docs 另记，不承诺为了凑数合并或拆分。粗估合计 12–18 人日，包含全端代码、定向验证和独立复核，不包含真机、平台登录材料或生产验收等待。估算无现成性能及 DevTools 运行证据支持，实施时按实际记录。

本轮不建团队、不复用旧 t3。用户采纳并授权实现后，新建该批团队，合同逐成员显式声明档位。队长 high，仅计划、核对、派发和汇总。后端与小程序实现成员各 high，独立 verifier、reviewer/designer 各 high，registrar low。角色可以分时占位，最多四个活动成员，同一时间仅一个重负载验证进程。成员工作树与文件归属由开工合同写明，禁止同时修改共享文件。

整批获批后，工作包间由队长核对定向证据继续，不因正常阶段切换反复要求批准。新增 DB 迁移、新库、Web 行为改变、业务冲突、库存正确性风险、保护对象操作或已确认测试预算例外仍按项目规则处理。

## 10. 验证与隔离运行

### 10.1 实现过程验证

实现者按显式文件清单先定向用例，再跑 `npm run check:preflight`。每包定向覆盖其改动，不跑完整 test/E2E 调试。整批 L2 跑 build、定向 API/miniapp/Web 测试和受影响 E2E。

impact 先用 `npm run test:e2e:impact -- --base=origin/master --dry-run` 审核路径映射。未知路径仍 fail closed，新增 spec 或目录同步 impact-map。v1.3 正式实施合同必须先更新 impact-map，把 miniapp contracts 路径映射到本方案受影响的现有 E2E 集，并审查映射覆盖。若治理仍将路径展开为 all，L2 不得直接跑全量 E2E，也不得私自绕过 impact-map；需在本批正式合同/TEAM_TEST_GOVERNANCE 中记明被批准的显式 spec 清单与原因。主套件、目录套件与最后 L3 分开记录，定向结果不能写成完整 E2E。

本批 Web 兼容回归候选为 `custom-fields.spec.ts`、`custom-field-values.spec.ts`、`custom-field-search.spec.ts`、`p24-stock-search.spec.ts`、`product-code-hidden.spec.ts`、`outbound-list.spec.ts`、`outbound-detail.spec.ts`、`inbound-detail.spec.ts`。最终清单按 impact-map dry-run、具体 diff 和正式合同定稿。均使用现有夹具与治理参数，不为截图改测试数据来源。

现有 API 回归至少覆盖 `miniapp.test.ts`、`custom-fields.test.ts`、`account-role-matrix.test.ts`、`p13-wx-backend.test.ts`、`p13-wx-s2-readmodel.test.ts`、`p13-wx-r5-list.test.ts` 与 `openapi-schemas.test.ts`。新增专项覆盖 miniapp field context、catalog、related fields、搜索三入口、Web 混合 owner 商品筛选/导出与 contracts/OpenAPI。

miniapp 回归覆盖 present、r5/r6、docs 及其子视图、stock、stock-snapshot、catalog、outbound、ops、结构、导航、恢复、PA/NAV；以开工合同列出的实际文件名执行，新增和旧 hash 更新均需独立评审。Web 定向测试需覆盖定义分页、缓存失效、owner capability 配置刷新、混合货主 product `cf.*` 过滤和导出。

### 10.2 运行态隔离

- API 仅监听 `127.0.0.1:4391`，独立 launcher 使用 `createTestDatabase()` 与分支现有 migrateUp。仅创建本次随机 `maozhi_test_<24hex>` 库，不运行全局临时库 sweep，不写共享 E2E 数据库指针。
- 启动准备、运行验证和清理分段记账。state 文件尽早记录库名和进程身份，记录端口、OS 进程 startTime、HEAD、基线健康状态及隔离目录，避免 seed 或监听失败后丢失清理目标。
- 复制原验收副本到独立证据目录，仅修改新副本 develop API base。将授权运行时文件按清单同步到副本，原验收目录和用户项目配置保持不动。
- DevTools 原有可用自动化能力优先复用。无法安全打开隔离副本时只完成可独立进行的 API/单测，明确留下模拟器未验收项，不伪造整体通过。
- 合成数据使用正常 API 或临时库夹具。覆盖两个以上货主、全部字段类型、停用、空值、零、false、回填状态、UUID 编码、真实形态编码、缺关联和 owner 缺配置，全部标 `SYNTHETIC`。受控状态注入标 `INJECTED`。
- 390×844 和 320×568 验证适用页面的有值、空值、失败、慢响应、搜索命中和无命中。记录截图、状态、网络和 console，模拟器通过不等于实体设备或生产验收。
- 验证 GET 前后核对定义、对象值、索引、库存及审计无业务写入。登录、夹具准备、原有作业操作与新只读请求分开统计，不能要求含写入拒绝负测的整段日志“没有任何非 GET”。
- 清理用 `dispose()`，只处理记录且核对过的精确库名和 PID，关闭本进程 HTTP。清理失败保留 state 与证据，不盲杀其他 node 进程，不删并发测试库。4336 健康、PID 和 startTime 前后一致。

### 10.3 L3、合并与发布

本方案内部工作包完成和门 B 复核记录按 L2/定向测试。完整 `npm run test` 与完整 `npm run test:e2e` 主/目录在经用户授权的最终候选 SHA 各跑一次，作为最终 L3 候选证据；不用于日常调试。完整 L3 是合并硬门禁，不能省略或用本批 L2 替代。执行后的合并、推送、发布仍另需用户批准。

合并前先将实际收口文档纳入候选 SHA，按当前 P13/团队治理冻结与运行。全量失败冻结证据、归因、隔离和修复新 SHA，不以同 SHA 反复全量碰绿。L3、flaky 状态、用户合并批准分别记录。

## 11. 整批验收矩阵
> **v1.6 修正指针（2026-12-23）**：本节历史原文保留；库存显示方案继承（已保存通用 display plan 优先，仅无通用/060 缺才系统默认）、无批次只省略 batch（product/order/searchKeys.product/matchedFields/stock product fields 保留）、catalog 排序例外（order.product 对应自身 customFields）、`cf:` 正向示例小写（`cf:color`/`cf:external_code`；`cf:externalCode` 仅负向/旧笔误）等以 **§15 + `V1_6_SCHEMAS.md`** 为准；其余用户 A/D4/W1/Q1 四类/性能/strict/OpenAPI 保持。

> **v1.5 修正指针（2026-12-23）**：本节历史原文保留；其中 DTO 字段键/`cf:` 前缀、必返与 optional/default、bucket schema 归属、OpenAPI 变体等旧表述以 **§14 + `V1_5_SCHEMAS.md`** 为准（API `customFields`/`customFieldsByObject`/`matchedFields.fieldKey`/`matchedHeaderFields.fieldKey`/`customFieldOrderByObject`/`customFieldSearchKeysByObject` 用 raw fieldKey；仅 `display.viewFields[]` 用 `cf:<key>`；响应必返字段 required、无 `.default()`，仅 `searchNotice` 可选非 null；bucket miniapp schemas 定稿 `miniapp-custom-fields.ts`；OpenAPI `Operation.responseVariants` → 单 operation 统一信封 `anyOf`（web+pda legacy→miniapp）+ `x-response-variants[].schema`、重复 method/path 抛错）。


本表定义整体完成条件。v1.2 的 139 项仍保留追溯，采用本文时由合同将受影响项明确映射到本表，不把计数或纸面审查当作功能通过。

| ID | 必须达到的结果 | 主要证据 |
|---|---|---|
| V13-01 | 所有范围内页面有效编码显示正确，前导零保留，UUID 不出现在可见编码文案 | 纯函数、页面投影、两视口 |
| V13-02 | R1 鉴权、只读、分页、非法参数和 master 原门禁全覆盖 | API 正负矩阵、OpenAPI、前后数据对照 |
| V13-03 | 八个原详情/作业页及 outbound 表头块显示启用有值字段，false/0、类型、单位、排序和长文一致 | 同输入表格式化 parity、页面用例 |
| V13-04 | 生命周期和会话代际阻断过期字段结果，原作业、输入、恢复和切单不变 | 离页、切单、刷新、换账号竞态 |
| V13-05 | detail field-context、实际 bucket-options、docs、stock、catalog 返回并显示正确对象字段，不混同名 key、不伪造缺关联、不把计划批次值当实际候选批次 | 关联夹具、页面映射、分组和重复仓库测试 |
| V13-06 | product 字段显示/搜索按记录 owner effective visible/searchable/sortOrder；stock product 列再按 effective display.viewFields。A/B 货主差异不泄漏；未知 owner/缺关联不返回 product fields；预期外 DB 错误不按 defaults 放宽 | A/B 货主四组合、不同 sortOrder/viewFields、合法无配置 owner、未知 owner、缺表旧库和错误注入 |
| V13-07 | docs 表头命中说明可见且 matchedLines 为空，真实行命中含标签和值 | API、卡片 UI、零假行断言 |
| V13-08 | stock 自定义字段和外部编码搜索可用，UUID 关键词排除，内部 UUID 商品可进入库存详情 | 同数据列表→详情、错 owner、特殊字符 |
| V13-09 | outbound 仅表头新搜索可用，Web/PDA 请求保持原行为及返回字段 | 三渠道同数据正负测试 |
| V13-10 | 未回填提示在三页固定位置可见，无隐藏字段泄漏，无 JSON 宽匹配 | job 状态矩阵、无结果提示 |
| V13-11 | COUNT、分页、摘要、两层库存、labelMatch、complete 和版本同口径 | 跨页、超限、同快照、独立哈希复算 |
| V13-12 | docs facets 与基线一致，outbound 计数应用新搜索且保留 taskState 语义 | 有无搜索、无命中、分页回归 |
| V13-13 | SQL 参数绑定正确，JS 用未转义 needle，typed 值与展示值匹配 | `! % _`、中文、大小写、数字/日期/布尔 |
| V13-14 | 0 定义旧库与可选请求失败不损害基础展示，分页不完整不显示部分定义 | 空库、401/403/404/5xx/超时、总数边界 |
| V13-15 | 数量、库存写链、角色、PDA、导航、PA/NAV、保护文件及 Web 除 W1 外行为保持 | 定向回归、L0、build、diff、独立审查 |
| V13-16 | 隔离流程无串库、无 4336 重启、无原副本污染，证据正确标注 | state、日志、哈希、前后对照、清理结果 |
| V13-17 | Web definitions hook 完整读取至 2000 条；CRUD 后 definitions/capability cache 刷新，回填后 index-status 更新 | 分页边界、缓存失效、配置页及表单定向测试 |
| V13-18 | Web 商品 `cf.*` 混合 owner 搜索/导出按每行 effective visible&&searchable 同一谓词收紧 | 两货主 A 开/B 关的列表、COUNT、导出正负测试 |
| V13-19 | miniapp field-context 与 catalog 只返回正确 document/line/mapped product 的关联字段 | route/auth/schema、错 id、切单、未映射/跨 owner 测试 |
| V13-20 | detail/outbound-detail/inbound-detail 本地行搜索与 bucket 完整候选过滤可匹配适用 searchable 字段。local 搜索不影响行身份、实际批次、可选数量或写入正文 | 本地过滤正负用例、候选实际 batchId、现有作业请求体深比较 |
| V13-21 | miniapp `/outbound` 与 `/outbound/:id/bucket-options` 增量 DTO 在 OpenAPI union/channel contract 中可见，Web/PDA response 与原渠道合同保持 | OpenAPI 生成快照、三渠道同查询 schema 与 payload 对照 |

门 B 要求上述适用项有真实证据、独立 verifier 与 reviewer/designer 结论、未关闭问题和未做项清单，用户采用另记。若缺模拟器或性能证据，交付明确标为部分验证，不写整体通过。

## 12. 与 v1.2 的取舍及用户一次决策范围
> **v1.4 注记（2026-12-23）**：下表“本文建议/待用户采纳”等状态以文末 §13 为准；整体范围（含 W1）用户已选 A 保留在本批、独立验收、整批交付，仍须用户明确说「实现」并满足门 A；W1 独立可验收、可并行、不前置 1A–2b 开始，但整批门 B 必须含 W1；旧 Web 另排期/Phase 2 另立项与旧 Q1 已分别被 v1.3 范围与 v1.4 owner 四分类取代（历史原文保留）。


| 项目 | 本文建议 | 是否已获用户采纳 |
|---|---|---|
| 整体范围 | 一份合同覆盖 1A+1B+2a+2b 与 W1 Web 完整性/owner 搜索安全补丁，按依赖顺序整体交付 | 本文建议，待用户采纳 |
| 页面展示 | 所有适用 miniapp 页面按矩阵覆盖；库存商品字段服从 `viewFields`，owner/batch 按关联对象展示；mapped catalog fields；outbound header 常态值；候选桶批次按实际 bucketId 显示 | 本文建议，待用户采纳 |
| 搜索范围 | 服务端 docs → stock → outbound；详情行内搜索与 bucket 候选过滤纳入完整已加载集合的本地 active/searchable 搜索 | 本文建议，需更新 §24/§29 |
| API 补充 | miniapp field-context 两端点、miniapp bucket-options 分支、catalog 关联值、docs header 命中 DTO、owner effective 商品顺序与库存 viewFields 元数据 | 本文建议，需更新 §24/§29/contracts/OpenAPI |
| Web 改动 | definitions 分页/cache invalidation；商品混合 owner `cf.*` 搜索和导出 per-row capability 收紧 | 本文建议，不重设计 Web UI |
| UUID 内部定位 | 保留 stock productCode 身份窄查询，用户关键词中的编码匹配继续排除 UUID | 本文建议，需替代 v1.2 精确查询负测 |
| 数据库与配置 | 复用 036/037/038/055/056；无迁移、无新 owner 模板设置 | 按 D2=A+B，不增加配置决定 |
| 阶段授权 | 用户可一次授权整套范围，内部工作包按定向证据继续 | 本文建议，仍须满足 §24.10 门 A |

本文提供可直接审阅并交接开发的完整建议版本。正式实施仍须按 §24.11 与项目 AGENTS.md 完成授权范围、只读开工核对、实施理解/合同和相应确认。本轮只整理 docs，没有创建代码任务或启动产品实现。


## 13. v1.4 修订（第三方 v1.3 复核 + 用户 W1/D4 决定，2026-12-23；纸面/OPEN/未实现）

> **状态**：本 §13 是 t20 按 t19 纸面整改（`.local/evidence/p13-wx/visual-design-research/solution_notes/V1_4_SCHEMAS.md` 398 行、`V1_4_DELTA.md` 125 行、`V1_4_ROUND_RESPONSE.md` 34 行）与用户决定记录回填的正式修订；**纸面/OPEN、未实现、未验证、未采用；用户尚未明确说「实现」→ 门 A 未满足、不派发/不启动实现；本修订 docs-only，不改产品/测试/配置/验收副本/DB、不跑测试/服务、不 commit 产品**。正式现行版本以 `P13_WX_SPEC` §24.12、`P13_WX_ACCEPTANCE` §29.5、`DECISION_LOG` P13WX-59、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`TEAM_TEST_GOVERNANCE` §31.48 与本 §13 为准；§1–§12 与旧 v1.2 文件为历史（原文保留）。

### 13.1 用户 A 决定与 D4 supersede（正式记录）

- **用户决定原文摘要**（`.local/evidence/p13-wx/owner-fields-research/USER_DECISION_V13_W1.md`，2026-12-23 ask_user_question）：**「A 保留 W1 在本批，正式以 v1.3 取代 D4 的 'Web 另排期 / Phase 2 分立项'（推荐，全链路一次交付）」**。
- **取代范围（精确）**：D4 中“Web 不在本批、另排期”与“Phase 2a/2b 各自另行立项/不立项、本轮不实现”两部分已被 v1.3 取代；现行范围 = **一份整批合同覆盖 1A + 1B + 2a + 2b + W1**，按依赖推进；**W1 保留在本批、作为独立可验收工作包、纳入整批交付/门 B**。D1/D2/D3/D5 与 D4 其余方向（miniapp 搜索/读模型后端与 contracts、无 DB 迁移、Web/PDA 旧路径/旧 schema 保持）继续有效；Web 只做 W1 最小安全/一致性补丁，不重设计 Web UI、不扩自由关键词/行级字段筛选/七类列表列。**不绕过门 A/用户明确「实现」授权**；历史 D4/旧表述原文保留。
- **W1 独立验收与整批交付**：W1 不是小程序读取 Web 配置的必要前置（R1 直接读 DB；1A/1B/2a/2b 不依赖 W1 代码），可与核心并行/在其后完成，**不阻塞 1A–2b 开始/独立验收**；**整批门 B 必须包含 W1 全部通过**，W1 未过则整批不得称完成/可合并/用户采用（除非用户另行明确缩小范围——当前未发生）。工作包/预计提交更新：核心 1A(1)+1B(2)+2a(3)+2b(3)+W1(2，W1-A/W1-B 各 1，独立测试/证据，可并行合入整批) ≈ 11 实现提交，粗估 12–18 人日（非承诺；无运行实绩，按实测为准）；原件为历史估算。

### 13.2 第三方 v1.3 复核与 v1.4 整改（5 项 must-fix）
> **v1.6 修正指针（2026-12-23）**：本节历史原文保留；库存显示方案继承（已保存通用 display plan 优先，仅无通用/060 缺才系统默认）、无批次只省略 batch（product/order/searchKeys.product/matchedFields/stock product fields 保留）、catalog 排序例外（order.product 对应自身 customFields）、`cf:` 正向示例小写（`cf:color`/`cf:external_code`；`cf:externalCode` 仅负向/旧笔误）等以 **§15 + `V1_6_SCHEMAS.md`** 为准；其余用户 A/D4/W1/Q1 四类/性能/strict/OpenAPI 保持。

> **v1.5 修正指针（2026-12-23）**：本节历史原文保留；其中 DTO 字段键/`cf:` 前缀、必返与 optional/default、bucket schema 归属、OpenAPI 变体等旧表述以 **§14 + `V1_5_SCHEMAS.md`** 为准（API `customFields`/`customFieldsByObject`/`matchedFields.fieldKey`/`matchedHeaderFields.fieldKey`/`customFieldOrderByObject`/`customFieldSearchKeysByObject` 用 raw fieldKey；仅 `display.viewFields[]` 用 `cf:<key>`；响应必返字段 required、无 `.default()`，仅 `searchNotice` 可选非 null；bucket miniapp schemas 定稿 `miniapp-custom-fields.ts`；OpenAPI `Operation.responseVariants` → 单 operation 统一信封 `anyOf`（web+pda legacy→miniapp）+ `x-response-variants[].schema`、重复 method/path 抛错）。


- **第三方 v1.3 复核结论**：**有条件同意方向；不能直接签最终实施基线/不能直接派发开发**；要求修订 5 项：① D4 冲突正式处理；② 新增 DTO strict schema；③ owner fallback 取代旧 Q1 + 四类测试；④ W1 独立可验收；⑤ 性能验收。t19 已全部纸面接受并整改为 v1.4（未改正式 docs/产品/测试/DB、未跑代码/测试/服务）；t20 已将 v1.4 回填正式 docs。第三方对 v1.4 的复核仍待后续（门 B/后续），本文件不自行宣布第三方通过/最终基线/门 B/采用。
- **严格 DTO/契约（必须落为 contracts 精确规范，不得留二义）**：详见 `V1_4_SCHEMAS.md`（398 行）与 `P13_WX_SPEC` §24.12.2；摘要：
  - 共享 strict schema（`miniappFieldKeySchema`/`miniappObjectFieldMapSchema`/`miniappCustomFieldsByObjectSchema`/`miniappMatchedFieldSchema`/`miniappSearchNoticeSchema`/`miniappProductOrderSchema`/`miniappLineSearchKeysSchema`/`miniappStockDisplaySchema`）；`customFields`/`customFieldsByObject` 必返（无值 `{}`）、键仅 product/batch/owner、隐藏/空值/缺关联省略键；`customFieldOrderByObject.product` 只列同响应真实返回且 visible 的 fieldKey（effective sortOrder 顺序）；`customFieldSearchKeysByObject` 仅本地过滤 key 白名单（active+searchable+有值；product owner effective visible&&searchable；line/batch 全局 searchable；owner/header 不进本地搜索；不依赖索引回填）；canonical `formatCustomFieldValue` 生成 `valueText`；不返回定义 id/updatedAt/description/required/searchable/exportable、capability version/config、ownerCode、token；全部新增加性+strict（重定义现有 schema 时须列全既有字段）。
  - **detail field-context 两端点**：`GET /api/v1/miniapp/docs/outbound/:id/fields`、`GET /api/v1/miniapp/docs/inbound/:id/fields`（miniappOnly、idSchema、严格空 query：多余 query 422；非法 id 422、不存在 404、无字段 200 空上下文、API 自身 DB 读取失败 5xx 不用空默认掩盖；只读 `db.readSnapshot`）；响应 `miniappOutboundDocFieldsSchema`/`miniappInboundDocFieldsSchema`：`documentType`（outbound/inbound）、`documentId`、`asOf`、`header {customFields, customFieldsByObject:{owner?}}`、`lines [{lineId, customFields, customFieldsByObject:{product?,batch?}, customFieldOrderByObject:{product:[...]}, customFieldSearchKeysByObject:{outbound_line|inbound_line:[...], product:[...], batch:[...]}}]`；未知 owner/缺关联不返回 product 字段、不回 capability/隐藏 key、不默认放宽；合法未配置 owner → 默认有效配置（见 13.3）；不改 `/outbound/:id`、`/inbound/:id`、`/work-list` 共用响应。
  - **docs `matchedHeaderFields`（出/入库）**：元素同 `miniappMatchedFieldSchema{objectType,fieldKey,label,valueText}`，`objectType` 限 `outbound_header`/`inbound_header`/`owner`；**默认 `[]` 必返**；表头固定字段命中或自定义字段无命中 → `[]`；表头命中不造 `matchedLines`（仍可为空）；UUID 行不因表头命中入 `matchedLines`；行 `matchedFields` 仅 line/product/batch；顺序/去重与 UI 只显示 `label`+`valueText`（不渲染 fieldKey/objectType）；与表头/行命中分别归属。
  - **bucket-options miniapp 候选投影**：同路径 `GET /api/v1/outbound/:id/bucket-options`，按 session channel 分支；miniapp 用 `miniappOutboundBucketOptionsSchema`（每候选 `customFieldsByObject:{product?,batch?,owner?}` + `customFieldOrderByObject:{product:[...]}` + `customFieldSearchKeysByObject:{product:[...],batch:[...]}` 均必返）；**batch 只用实际候选 `bucket.batchId`**（null/未知/软删省略、不套计划批次）；owner 只展示不参与搜索；Web/PDA 原 `outboundBucketOptionsSchema` 逐字段不变；候选身份/可选中/数量/digest/提交/服务端扣减不改。
  - **`/outbound` miniapp vs Web/PDA 严格渠道 schema**：运行时按 `session.channel` 选用不同 strict schema（不使用 payload discriminator 改变 Web/PDA wire）：Web/PDA legacy `listSchema`/`outboundListItemSchema`/counts 逐字不变；miniapp `miniappOutboundListItemSchema`（在既有字段上新增 `customFields`、`customFieldsByObject:{owner?}`、`matchedHeaderFields`（仅 `outbound_header`、默认 `[]`、固定字段命中为空））与 `miniappOutboundListSchema`（items/total/page/pageSize/counts?/searchNotice?；**不返回 `matchedLines`/不搜行/关联对象**）；OpenAPI 生成器增 `Operation.responseVariants` → 同一 method/path 单 operation 的统一信封 `anyOf` + `x-response-variants`（禁止后写覆盖/重复 operation；`shareSchemas` 遍历 anyOf；`/outbound` 与 bucket-options 同法；无 variants 的既有 operation 输出不变）。契约/渠道测试：同数据同查询三渠道，Web/PDA 无新字段且不因 header customFields 命中，miniapp 新行为生效且不依赖行。
  - **stock**：行内新增 `customFields`（仅 product 自定义字段且 `cf:<key>` ∈ owner effective `display.viewFields` ∩ `visible` ∩ active 有值）、`customFieldsByObject`（aggregate owner；bucket batch+owner）、`display:{viewFields:[cf:key…]}`（恰为本行实际返回的 product cf key，按 effective viewFields 顺序；无则 `[]`；默认方案通常 `[]`）、`matchedFields`（仅命中的 product 自定义字段；固定字段/外部编码命中不填）；根 `searchNotice?`；搜索可命中字段不在 viewFields 时只进 `matchedFields`（label+valueText），不自动进 `customFields`/`display.viewFields`；legacy `/miniapp/stock` 同 row schema；`/miniapp/stock/snapshot` 的 `snapshotVersion` 规范输入保持 `complete+limits+aggregate+buckets+labelMatch`，新增行字段参与哈希，根 `asOf/snapshotVersion/searchNotice` 不参与；`/stock/buckets` 不改/排除。
  - **catalog-lookup**：`miniappCatalogLookupSchema` 增 `customFields`（仅 found 且 mapped 同 owner 的 product，owner effective visible 有值）、`customFieldsByObject:{owner?}`、`customFieldOrderByObject:{product:[...]}`；无 batch 键、无 `customFieldSearchKeysByObject`；未映射/跨 owner/商品缺失 → 空对象/空数组；既有 `productCode` 服务端掩码保持；精确条码查询不扩自由关键词。
  - **owner effective order/search keys**：`customFieldOrderByObject.product` 用 effective owner sortOrder ∩ 返回 product keys；batch/owner/header/line 用全局定义顺序；stock 用 `display.viewFields` 作为动态字段顺序；`customFieldSearchKeysByObject` 只列当前返回且 visible&&searchable 的键（不返回隐藏键）；不靠 JSON map 键顺序。**最终文件归属**（如 miniapp bucket schema 放 `miniapp.ts` 或 `outbound-buckets.ts`；`responseVariants` 字段名）由实现前合同确认，但上述字段名/类型/默认/严格性/渠道隔离已定稿，不得再留“需确认”的技术口径；若尚未在 contracts 定义，实现前必须先落为 contracts 精确规范。
- **owner fallback 新规则（v1.4 取代旧 Q1；详见 `V1_4_SCHEMAS.md` §4 与 SPEC §24.12.3）**：旧 v1.2 Q1（`loadFieldPermissions` 的 `catch { continue }` + `permissionsForOwner(...) ?? defaults`，即未知 owner/读取异常→defaults）已被 v1.3 §24.11.4/v1.4 取代，历史保留，不得作为新读模型/W1 实现依据。**四分类**：① **合法未配置能力**（owner 存在、P53 ready、`effectiveOwnerCapability` 返回 `configured:false`）→ **默认有效配置**（product 字段默认 visible=true、searchable=definition.searchable、默认 sortOrder；库存 display 默认方案 viewFields）；② **未知 owner/关联缺失**（`loadOwnerPreferences` 返回 null / `OWNER_NOT_FOUND` / `product_id`/`batch_id` 空、对象缺失或软删）→ **不返回任何 product 字段**（不返回 product map/order/search keys/stock product customFields/display viewFields），行/单据仍 200，不默认放宽；③ **P53 能力表未就绪/旧库或白名单 `SCHEMA_NOT_MIGRATED`**（owner 已确认存在）→ **global defaults**（`productFieldDefaults` + active product definitions；display `defaultStockDisplayPlan().viewFields` 通常 `['externalCode']`）；无 owner 仍按未知；④ **预期外 DB/读取错误**（连接/SQL/超时/权限/意外解析等非白名单）→ **失败不放宽**（向上抛→只读请求 5xx 统一错误信封；不得 catch-all 后按 defaults 继续）。**新 helper** `loadMiniappFieldPresentationContext(db, ownerCodes)`（建议 `features/miniapp/owner-field-context.ts` 或加性导出；distinct owner 一次 `loadOwnerPreferences`；`p53CapabilityReady` false→legacy/global defaults；ready 时每 owner 调 `effectiveOwnerCapability(db, code)` 一次且只传 ownerCode；成功用 `eff.fields`/`eff.display.viewFields`/`configured`；仅白名单 `AppError('OWNER_NOT_FOUND')`→unknown、`AppError('SCHEMA_NOT_MIGRATED')`→legacy-defaults；其他错误原样上抛；不 catch-all；不改变旧 `loadFieldPermissions` 既有 Web/PDA 调用行为，旧 helper 不直接用于新读模型；显示按 visible，搜索/命中/searchNotice 按 visible&&searchable，externalCode 仅 stock 内置 capability；每请求加载一次/可复用 snapshot 缓存、不跨账号缓存、无逐行 N+1）。**四类运行态/隔离库测试**（V13-22）：合法未配置、未知/缺关联、P53 未就绪/缺表、意外 DB 错误注入（连接关闭/替换 db 抛错→5xx 无 defaults）；另 A/B 四组合、停用/空/false/0、旧 helper 回归。旧 `§24.10/Q1`、旧 §29.3 的 owner fallback 兼容表述已被取代（历史保留）。
- **W1 独立验收（用户 A 保留；与核心并行；整批目标含）**：
  - **W1-A Web definitions 完整读取 + 缓存失效**：`apps/web/src/features/custom-fields/queries.ts` 共享 hook（配置页/表单/详情/owner 配置/导出面板）由固定 page=1/pageSize=200 改为 **total 驱动分页**（pageSize=200、硬上限 2000；缺 total/重复导致不足/短页不完整/超限/任一页失败 → **整类失败并给出可恢复错误**，不交付部分 definitions；表单不得凭缺失必填定义提交）；统一失效 helper（定义创建/改名/类型元数据/启停 → 失效 `customFieldDefs` 管理列表、`customFieldValues` 表单/详情定义、owner capability effective、商品/搜索相关查询；回填 retry/状态转移另失效 index-status；在开的表单/owner drawer 同步）；不改变写权限/既有 UI 交互。
  - **W1-B Web 混合 owner product `cf.*` 搜索/导出收紧**：Web 商品列表/商品导出在显式 `cf.*` 且未选 owner（或混合多 owner）时，由 `features/master-data/read.ts` 跳过 owner 检查改为**按每行 owner effective `visible && searchable`** 收紧；按 owner 分组谓词（同 owner 合并条件），COUNT/分页/items/导出同一限定谓词（禁止当前页后置过滤）；A 货主可搜/B 关闭 → B 行不命中/不导出/不泄漏；不要求用户先选 owner；显式 owner 既有行为保持；capability 缺表/合法未配置/未知/异常回退规则与核心共用 v1.4 四分类；库存既有 owner 语义保持；不改 Web 搜索 UX。
  - **W1 验收编号映射（必须按 ACC，不重排旧号）**：计划 §11 **V13-17（W1-A definitions）≡ ACC 现有 `WX27-V13-14`**；计划 **V13-18（W1-B mixed owner）≡ ACC 现有 `WX27-V13-15`**；**ACC 的 `WX27-V13-17/18` 是其他内容（完整性/边界），不得误当 W1，不重排/不改写**。W1 独立验收/独立证据；可并行/不前置核心 1A–2b 开始；**整批门 B 必含 W1**（新增 `WX27-V13-27`）。W1 测试：Web 单测分页边界（>200 整类、2000 边界、缺 total/短页/失败）、缓存失效各 CRUD/retry keys、混合 owner 搜索/导出 A/B 正负、COUNT/分页/导出同谓词、旧 Web 回归；定向 E2E 候选（按 impact-map dry-run，最终清单由实施合同定）：`custom-fields.spec.ts`、`custom-field-values.spec.ts`、`custom-field-search.spec.ts`、`p24-stock-search.spec.ts`、`product-code-hidden.spec.ts`、`outbound-list.spec.ts`、`outbound-detail.spec.ts`、`inbound-detail.spec.ts`；W1 不扩 Web UI/自由关键词/行级筛选/七类列表列；无 DB 迁移/新配置。
- **性能验收（新增；全部 OPEN；当前无运行实据）**：`WX27-V13-23` 无逐行 N+1/查询预算（dedupe owner/对象类型批量；`custom_field_index` EXISTS 在主查询；matchedFields/关联/能力批量；查询次数不随行/候选线性增长；建议诊断预算 docs ≤15、outbound ≤12、stock ≤20、detail ≤10、catalog ≤8、bucket-options 字段关联 ≤8（+原有候选查询）；1→100 行查询次数 flat；SQL 计数/查询日志实测；W1 混合 owner 搜索/导出同测）；`WX27-V13-24` 隔离库 EXPLAIN/JSON/ANALYZE 计划证据（docs 搜索、stock legacy/snapshot、outbound miniapp、bucket-options IN 关联、capability/owner 加载、W1 混合 owner；记 key/possible_keys/access type/rows/Extra；大表不得意外全表扫描，小配置表例外说明）；`WX27-V13-25` 混合 owner 代表性延迟 + 边界（代表性合成数据集 ≥2 货主 A/B 能力不同、多类型字段、已回填/未回填/索引缺失；每端点/查询预热后 ≥30 次串行 p50/p95/max；大 pageSize/末页/大 total、超限 `complete=false`、未回填 `searchNotice`、缺索引表/缺 job 边界；本地隔离诊断基线 p95 建议 ≤500ms，实测校准，不预写通过；超基线报告/调优并重测；阈值实现前由 lead/用户确认或按基线+回归偏差解释）；`WX27-V13-26` 方法/环境/数据集/脚本/原始结果/EXPLAIN 存 `.local/evidence/p13-wx/owner-fields-perf/`（SYNTHETIC；隔离 API 127.0.0.1:4391 + 独立临时库 `maozhi_test_<24hex>`+migrateUp；不写业务/预览/原验收副本、不重启 4336；串行/预热；记录机器/OS/MySQL 版本/buffer pool、HEAD/migrations、数据规模/校验和、进程/端口、时段）；数据集建议 ≥2 货主、≥2 仓库、≥500 商品、≥2000 出库单/≥10000 出库行、≥2000 入库单/≥10000 入库行、≥5000 实桶/聚合行；七对象定义 counts 如 outbound_header 3/outbound_line 5/inbound_header 3/inbound_line 4/product 8/batch 3/owner 3（含各类型/部分 viewFields/至少 2 个 searchable+succeeded/另设 pending/failed/无 job 字段、旧库缺索引表边界）；命中/无命中/特殊字符 `%_!`/大小写/数字/日期/布尔/中文。**性能证据属门 B，不阻断门 A/开始实现；缺性能/模拟器证据交付须标“部分验证”，不得称整体通过；L3 不代替性能专项；当前无运行实据、全部 OPEN。**

### 13.3 阶段门与当前状态（v1.4）

- **门 A（实现开始前必须全部满足；当前未满足）**：① 用户明确说「实现」；② 用户/lead 授权具体范围/阶段（可一次授权完整 v1.3 整批含 1A+1B+2a+2b+W1，也可明确只批准部分；W1 独立可验收但不绕过门 A；不自动串未授权范围）；③ 正式合同/验收按当前规格修订（`P13_WX_SPEC` §24.12 / `P13_WX_ACCEPTANCE` §29.5 / 计划 §13 / P13WX-59 等；合同 inScope/验收完整）；④ lead 更新对应 inScope/验收完整（文件/测试/证据/隔离约束）。满足门 A 即可开始实现，不要求先完成实现后的验证/复核。
- **门 B（交付关闭，不阻断开始实现）**：实现后独立验证 + 第三方复核（含 v1.4 复核/关闭实现发现）+ 验收关闭；**整批必须含 W1 全部通过**；性能证据是门 B 证据的一部分；未过门 B 不得称完成/已验证/可合并/用户采用；仍不合并/不推送/不发布/不重建预览、等待用户采用。
- **当前状态**：用户仅决定 W1/D4 冲突（选 A），**尚未明确说「实现」→ 门 A 未满足**；t3 仍 cancelled、无实现代码/无测试/无服务/未连库；工作树 HEAD 仅 docs 提交链：代码基线 `11f76478` → `8c83b3eb` → `64cc16aa` → `47d7da33` → `6c2f9511` → `a9e1a3e7`（v1.3 plan/§24.11/§29.4/P13WX-58）→ 本次 t20 docs-only commit（父 `a9e1a3e7`）；不修改产品/测试/配置/验收副本/DB；不跑测试/E2E/preflight/build；不启动服务/不连库；不合并/推送/发布/预览重建。主 P13 仍 `11f76478` + 仅既有 ` M apps/miniapp/project.config.json`（SHA-256 `f4285f64…0ea35e`）；mine worktree 仍 `11f76478` + 仅未提交 docs WIP（备份 `mine-paused/contract-wip.patch`，无产品代码）不动（mine 批暂停、不计入本批完成、恢复待用户）；root `master@6c74d988` 外部并发不触碰。
- **未决（全部 OPEN；不写成已解决）**：第三方对 v1.4 的复核（t20 正式 docs 后由 lead 安排；属门 B/后续，不阻断门 A 后开始实现；本修订不自行宣布第三方通过/最终基线/门 B/采用）；性能证据 V13-23…26 当前无运行实据；DTO 最终命名/文件归属（miniapp bucket schema 放 `miniapp.ts` 或 `outbound-buckets.ts`、`responseVariants` 扩展字段名）在实现前合同确认，但字段名/类型/默认/严格性/渠道隔离已定稿不得留二义；W1 验收编号映射已定（计划 §11 V13-17/18 = ACC WX27-V13-14/15；ACC V13-17/18 为其他内容，不重排）；第三方对 v1.3/v1.4 复核、模拟器/性能/实现证据均无、全部 OPEN；用户明确说「实现」的授权与范围尚未发生（门 A 未满足），本文件不签实现/采用。

## 14. v1.5 修订（第三方 v1.4 复核整改，2026-12-23；纸面/OPEN/未实现）
> **v1.6 修正指针（2026-12-23）**：本节历史原文保留；库存显示方案继承（已保存通用 display plan 优先，仅无通用/060 缺才系统默认）、无批次只省略 batch（product/order/searchKeys.product/matchedFields/stock product fields 保留）、catalog 排序例外（order.product 对应自身 customFields）、`cf:` 正向示例小写（`cf:color`/`cf:external_code`；`cf:externalCode` 仅负向/旧笔误）等以 **§15 + `V1_6_SCHEMAS.md`** 为准；其余用户 A/D4/W1/Q1 四类/性能/strict/OpenAPI 保持。


> **性质与状态**：本章为 t22 按 t21 v1.5 纸面整改（`.local/evidence/p13-wx/visual-design-research/solution_notes/`：`V1_5_SCHEMAS.md` 718 行无占位完整 Zod 代码/真实 imports/raw-cf/必返矩阵/F1–F9 fixtures/OpenAPI variants 精确方案/验收 WX27-V13-28…30、`V1_5_DELTA.md` 61 行、`V1_5_ROUND_RESPONSE.md` 37 行；`V1_4_*` 三文件已加历史 banner 被 v1.5 取代）与第三方 v1.4 复核结论回填的正式修订；**纸面/OPEN、未实现、未验证、未采用；用户尚未明确说「实现」→ 门 A 未满足、不派发/不启动实现；本修订 docs-only，不改产品/测试/配置/验收副本/DB、不跑 contracts tsc/build/OpenAPI/tests/服务、不生成 contracts/OpenAPI 代码**。现行版本以 `P13_WX_SPEC` §24.13、`P13_WX_ACCEPTANCE` §29.6、`DECISION_LOG` P13WX-60、本 §14、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`TEAM_TEST_GOVERNANCE` §31.49 为准；§1–§13 历史原文与旧 v1.4 文件保留。

### 14.1 第三方 v1.4 复核结论与 4 项 must-fix

- **结论**：第三方 v1.4 复审为「**方向基本通过、有条件同意、仍不能直接开发**」；进入实现前必须补完 4 项：① `V1_4_SCHEMAS.md` 有占位/不可编译 → 改**无占位、可直接实现 strict contracts**（完整入库 schema、真实 imports/符号、bucket 文件归属定死、禁止省略/“同构”/二选一）；② 统一 stock **raw fieldKey** 与 `cf:` 前缀；③ 统一 `customFieldsByObject` 必返/省略、`customFieldOrderByObject`/`display` 必返规则；④ OpenAPI variants 生成器/快照固定审查。t21 已全部纸面接受并整改为 v1.5（未改正式 docs/产品/测试/DB、未跑 contracts/OpenAPI/tests/服务）；t22 已回填正式 docs。第三方对 v1.5 的复核待后续（门 B/后续），本文件不自行宣布通过/最终基线/门 B/采用。
- **保持项**：用户 A（W1 保留本批；v1.3 正式 supersede D4“Web 另排期/Phase 2a/2b 各自立项”）；D1–D5 不变；W1 独立验收/可并行不前置核心 1A–2b、整批门 B 必含 W1；旧 Q1 已被 v1.4 owner fallback 四分类取代（合法未配置→默认有效配置；未知 owner/缺关联→不返回 product 字段、行/单据仍 200；P53 未就绪/仅白名单 `SCHEMA_NOT_MIGRATED`（owner 已存在）→global defaults；预期外 DB 错误→失败不放宽 5xx）；性能 V13-23…26 OPEN；门 A/门 B 仍生效（门 A 未满足：用户尚未明确说「实现」；门 B 实现后独立验证+第三方复核含 v1.5 复核+验收关闭，整批必含 W1，性能证据属门 B，未过不得称完成/已验证/可合并/用户采用）。

### 14.2 无占位 strict contracts 与文件归属定稿

- **新增** `packages/contracts/src/miniapp-custom-fields.ts`：共享 custom-field 投影 schema + detail field-context 响应 schema + **bucket-options miniapp 三 schema**（`miniappBucketOptionSchema`/`miniappOutboundBucketOptionsLineSchema`/`miniappOutboundBucketOptionsSchema`，`.extend()` 引用 `outbound-buckets.ts` legacy）；只依赖 `./custom-fields.ts` 与 `./outbound-buckets.ts`；真实 imports：`import { z } from 'zod';`、`CUSTOM_FIELD_KEY_PATTERN`/`customFieldObjectTypeSchema` from `./custom-fields.ts`、`outboundBucketOptionSchema`/`outboundBucketOptionsLineSchema` from `./outbound-buckets.ts`；导出 `miniappRawFieldKeySchema`、`miniappRawFieldValuesSchema`、`miniappObjectFieldMapSchema`（= raw values 别名）、`miniappCapabilityFieldKeySchema`（`/^cf:[a-z][a-z0-9_]{1,39}$/` 仅 display）、`miniappOwnerFieldsByObjectSchema`/`miniappProductBatchFieldsByObjectSchema`/`miniappBatchOwnerFieldsByObjectSchema`/`miniappProductBatchOwnerFieldsByObjectSchema`、`miniappMatchedFieldSchema`、`miniappDocMatchedHeaderFieldSchema`、`miniappSearchNoticeSchema`、`miniappProductOrderSchema`、`miniappBucketSearchKeysSchema`、`miniappStockDisplaySchema`、`miniappFieldContextQuerySchema`（`z.strictObject({})`）、field-context header/line/response schemas、bucket 三 schema 等（完整代码见 `V1_5_SCHEMAS.md` §1–§2，无占位/省略）。
- **修改** `packages/contracts/src/miniapp.ts`：顶部 import 完整列表后**整体替换** catalog、stock aggregate/bucket rows/root、snapshot root、docs outbound/inbound line/item/list——全部既有字段完整列出、不再“同构”；`miniappDocsFacetsSchema`（同文件导出 L398）与 `nonnegativeInteger`（同文件私有 L119）保持真实来源；`lineMeasureModeSchema`/`ownerCodesSchema`/`catalogEntryMappingStatusSchema` 等既有 imports 保持；不写占位。
- **修改** `packages/contracts/src/index.ts`：顶部 import + `export * from './miniapp-custom-fields.ts';`；在 `listSchema` 后定义并导出 `miniappOutboundMatchedFieldSchema`（literal `outbound_header`）/`miniappOutboundListItemSchema`（`outboundListItemSchema.extend({customFields,customFieldsByObject,matchedHeaderFields}).strict()`）/`miniappOutboundListSchema`（items/total/page/pageSize/counts?/searchNotice?）；引用真实 `outboundListItemSchema`/`outboundListCountsSchema`；不改 legacy `listSchema`/`outboundListItemSchema`/`orderSchema`/counts。
- **不改** `outbound-buckets.ts`（legacy）、`custom-fields.ts`、`custom-field-index.ts`、`owner-capability.ts`；不引入循环 import（不把 `orderSchema` 移入 `miniapp.ts`）。**strict**：新响应 schema `z.strictObject`（未知键失败）；legacy `orderSchema` 非 strict 且含既有 optional/default 字段，miniapp item `.extend().strict()` 保留 legacy 字段既有可选性、新字段 required；不复用带 `.default({})` 的 `customFieldsValueSchema` 作新响应（新 raw values 用 `miniappRawFieldValuesSchema`；legacy 写输入/legacy schema 不改）。contracts typecheck/build 尚未运行，须在实现阶段按 `WX27-V13-28` 验证。

### 14.3 raw `fieldKey` 与 `cf:` 前缀统一（API 永不泄漏 `cf:` 字段键）

| 位置 | 格式 | 说明 |
|---|---|---|
| `customFields`（own header/line/product）键 | **raw fieldKey**（`^[a-z][a-z0-9_]{1,39}$`，如 `color`） | 不带 `cf:`；stock `customFields` 仅 product cf 且 `cf:<key>`∈effective display.viewFields∩visible 有值，**API 键去 `cf:`→raw** |
| `customFieldsByObject.product/batch/owner` 键/值 map | **raw fieldKey** | 键值 map 非空；键省略规则见 14.4 |
| `matchedFields.fieldKey` / `matchedHeaderFields.fieldKey` | **raw fieldKey** | 机器定位用、前端不渲染；`objectType`/`label`/`valueText` 不变 |
| `customFieldOrderByObject.product[]` | **raw fieldKey** | 必返 `{product:[...]}`；owner effective sortOrder |
| `customFieldSearchKeysByObject.*[]` | **raw fieldKey** | 本地过滤白名单；不依赖索引回填 |
| **`display.viewFields[]`（仅 stock 行）** | **`cf:<key>`**（如 `cf:color`） | 恰为本行实际返回 `customFields` 的键加 `cf:` 前缀、按 effective viewFields 顺序；无则 `[]`；不出现 raw/隐藏/未返回值 |
| 内部 `fieldAllowed(perms, kind, 'cf:'+rawKey)` | `cf:` 仅内部 | 不出 API；`cf:color` 出现在 values/byObject/matchedFields.fieldKey/matchedHeaderFields.fieldKey/order/searchKeys 必须被 strict 拒绝/不出现（F8 负向）；display 出现 raw `color` 亦拒绝；F9 正向 raw `color` values/order/searchKeys/matched + display `cf:color` 接受 |

- v1.4 中“stock `customFields` keys=`cf:<key>` / customFields 用 `cf:<key>` / matched fieldKey 用 `cf:`”等旧表述/示例作废，以本表与 `V1_5_SCHEMAS.md` §0–§5/§7 为准（历史原文保留）。

### 14.4 必返/省略/可选矩阵摘要（响应必返字段 required、无 `.default()`；详见 `V1_5_SCHEMAS.md` §5 与 SPEC §24.13.3）

- **总则**：`customFields`（own）必返 `{}`；`customFieldsByObject` 所有适用响应必返对象（无值 `{}`；内部关联键仅真实有值出现、空 map 键必须省略）；`customFieldOrderByObject` 仅 detail lines/docs lines/bucket candidates/catalog 且必返 `{product:[...]}`（无则 `product:[]`；raw keys；stock 不用）；stock 行 `display` 必返 `{viewFields:[...]}`（无则 `[]`；`cf:` keys 恰为 customFields 键加前缀）；`matchedFields`（docs matchedLines/stock rows）与 `matchedHeaderFields`（docs item/outbound miniapp item）必返数组、无命中/固定字段命中 `[]`；`searchNotice` 仅 docs 两 list/outbound miniapp list/stock legacy/snapshot 根且仅非空出现（无则键省略、不返回 null/[]；unindexedFields 非空、无 fieldKey/id、不泄露隐藏/停用/不可搜 label）；`counts` 仍仅 withFacets=1。
- **逐对象矩阵（摘要）**：detail header → `customFields{}`+`customFieldsByObject{owner?}`；detail line → `customFields{}`+`{product?,batch?}`+order `{product:[...]}`+searchKeys `{outbound_line|inbound_line, product, batch}`（inbound line 用 `inbound_line`）；docs outbound/inbound item → `customFields{}`+`{owner?}`+`matchedHeaderFields[]`；docs matchedLine/line → `customFields{}`+`{product?,batch?}`+order+`matchedFields[]`；`GET /outbound` miniapp item → `customFields{}`+`{owner?}`+`matchedHeaderFields[]`（仅 outbound_header；无 matchedLines）；bucket-options miniapp candidate → 无 own customFields、`customFieldsByObject{product?,batch?,owner?}`（batch 仅候选实际 `bucket.batchId`）+order `{product:[...]}`+searchKeys `{product:[],batch:[]}`；catalog-lookup → `customFields{}`（仅 mapped 同 owner product）+`{owner?}`+order `{product:[...]}`；stock aggregate row → `customFields{}`（raw keys；product cf ∩ effective viewFields ∩ visible 有值）+`{owner?}`+display `{viewFields:[...]}`+`matchedFields[]`；stock bucket row/snapshot labelMatch row → `customFields{}`+`{batch?,owner?}`+display+`matchedFields[]`；legacy Web/PDA `/outbound`/bucket-options 原 schema 无新字段。
- **关联键精确规则**：`product` 仅 `product_id` 非空/商品存在未软删、owner 已知合法（合法未配置→默认有效配置；P53 未就绪→global defaults；未知 owner/缺关联→不返回 product）、active 有非空值且 owner effective visible 时出现；`batch` 仅 `batch_id` 非空/对象存在未软删（bucket-options 仅实际候选 `bucket.batchId`、不套计划批）且 active batch 有非空值时出现（catalog 永无 batch；stock aggregate 永无 batch；detail/docs/outbound item 无 batch；detail/docs line/bucket 候选可有）；`owner` 仅 `owner_code` 非空/owner 存在且 active 有非空值时出现（catalog 仅 mapped 同 owner；catalog/outbound item/docs item/stock agg+bucket/detail header/bucket 候选可出现；line 无 owner 键）；键值 map 非空（有键则至少 1 raw 值）；空/隐藏/停用/不在 viewFields 值不出现。**响应必返字段 schema 一律必填、无 `.default()`**：服务端显式输出空对象/数组；strict 对缺必返字段/未知键/`searchNotice:null` 失败；旧 v1.4 `miniappProductOrderSchema` 的 `.default`/可选数组取消，统一 required raw key array；legacy `listSchema`/`outboundBucketOptionsSchema`/`customFieldsValueSchema`（带 default）不改、仅 legacy 路径/写输入使用。fixtures F1–F7 正向、F8 负向、F9 正向见 `V1_5_SCHEMAS.md` §7；全部测试当前未跑（OPEN）。

### 14.5 OpenAPI variants 生成器精确方案（实现阶段改 `apps/api/src/openapi.ts` 等；当前纸面）

- `OperationResponseVariant{ channels: ReadonlyArray<'web'|'pda'|'miniapp'>; response: z.ZodType }`；`Operation.responseVariants?: ReadonlyArray<OperationResponseVariant>`；`x-client-channel` 保持 `'any'`，不引入 payload discriminator、不改变 Web/PDA wire。
- `operationDocument(operation)` 抽 `envelopeFor(response)`；无 variants 输出与现状逐字一致；有 variants 时 200 schema 为 `z.union(variants.map(v => envelopeFor(v.response)))` → JSON Schema `anyOf`（**顺序固定先 web+pda legacy → 后 miniapp strict**）；operation 加 `'x-response-variants': variants.map(v => ({ channels:[...v.channels], schema: z.toJSONSchema(v.response) }))`（**key 名必须 `schema`**，供 `shareSchemas` 遍历/`$ref`；不得改 `dataSchema`）；`responseMedia`/失败响应/参数/requestBody 逻辑不变。
- `openApiDocument()` 重复 method/path **抛 `Error('Duplicate OpenAPI operation: ...')`**，不再后写覆盖；两处 variants 必须合并在各自唯一 operation；基线如有重复先跑生成定位并处理。`openapi-schemas.ts` 逻辑不改（`walkDocument`/`mapDocument` 已遍历 `anyOf` 与任意对象中 key=`schema` 的值）；组件名仍确定性 `S_<sha256(content)前16hex>`（出现 ≥2 次才 `$ref`，否则 inline）；快照/契约测试须解析 `$ref` 后断言。
- 两处 apply：`GET /outbound`（`apps/api/src/openapi.ts`）variants `[{web,pda → listSchema},{miniapp → miniappOutboundListSchema}]`（import `miniappOutboundListSchema`）；`GET /outbound/{id}/bucket-options`（`features/shipments/openapi.ts`）variants `[{web,pda → outboundBucketOptionsSchema},{miniapp → miniappOutboundBucketOptionsSchema}]`；保留 summary/query/response/channel。新 field-context 两 GET（`features/miniapp/openapi.ts` `miniappReadOperations`）：`/miniapp/docs/outbound/{id}/fields` → `miniappOutboundDocFieldsSchema`、`/miniapp/docs/inbound/{id}/fields` → `miniappInboundDocFieldsSchema`（`channel:'miniapp'`、无 query/body）；既有 docs/stock/cat 操作 response 自动引用更新后 schema（不新增其它 operation）。
- 生成物（仅实现阶段 `npm run openapi`）：`docs/api/openapi.json` 新增两 paths；`/outbound` 与 bucket-options 各 200 `anyOf` 2 分支 + `x-response-variants`；`docs/api/ENDPOINTS.md` 同步新增两行；其它既有 paths/methods 除引用 schema 本身新增字段外逐字不变；快照 diff 只含预期新增/变化。测试清单（涉及 `$ref` 解析、anyOf 长度/分支字段、`x-response-variants` channels/schema 与 anyOf 分支一致、miniapp 分支 items 含 `matchedHeaderFields`/`customFieldsByObject` 且无 `matchedLines`、bucket-options miniapp 分支含 `customFieldsByObject`/`customFieldOrderByObject`/`customFieldSearchKeysByObject`、两新 paths 结构、三渠道运行时解析（Web/PDA legacy 通过且键集不变；miniapp strict 通过；模拟缺必返字段的 legacy 形状对 miniapp strict 失败）、重复 guard 单测、生成快照仅预期 diff）见 `V1_5_SCHEMAS.md` §6.2/§6.3；全部未执行（OPEN）。

### 14.6 验收/当前状态

- **新增验收（全部 OPEN，不预写 PASS；详见 `P13_WX_ACCEPTANCE` §29.6）**：`WX27-V13-28` 无占位 strict contracts 可编译/真实 imports/符号/raw-cf 正负 F8/F9/contracts typecheck+build 实现阶段；`WX27-V13-29` 必返/省略矩阵与 F1–F7 fixtures、缺必返/未知键/`searchNotice:null` strict 失败、legacy Web/PDA 无新字段；`WX27-V13-30` OpenAPI variants 生成/快照/防覆盖/两处 apply/新两 field-context paths/`shareSchemas` 组件/三渠道契约测试。`WX27-V13-22…27`（owner 四类 fallback/W1/性能 V13-23…26/整批门）继续 OPEN 不替代；W1 编号映射保持（计划 §11 V13-17/18 ≡ ACC WX27-V13-14/15；ACC V13-17/18 为其他内容不重排）。
- **状态**：纸面/OPEN/未实现/未验证/未采用；无编译/OpenAPI/测试/性能/模拟器/实现证据；用户尚未明确说「实现」→ 门 A 未满足、t3 仍 cancelled、不派发/不启动实现；owner-fields 仅 docs 提交链：代码基线 `11f76478` → `8c83b3eb` → `64cc16aa` → `47d7da33` → `6c2f9511` → `a9e1a3e7` → `b3f3ab91` → 本次 t22 docs-only commit（父 `b3f3ab91`，不 amend）；不合并/不推送/不发布/不预览重建/不跑完整 test/E2E/最终 L3；主 P13 worktree 仍 `11f76478` + 仅既有 ` M apps/miniapp/project.config.json`（`f4285f64…0ea35e`）；mine worktree 仍 `11f76478` + 仅未提交 docs WIP 备份（无产品代码）不动（mine 批暂停、不计入本批完成、恢复待用户）；root `master@6c74d988` 外部并发不触碰；已采用 outbound/stock/docs/PA-01/NAV-01 不回归；Phase 3/`work-history`/`pages/mine` 不改。**下一步**：lead 将 v1.5 方案与第三方 v1.4 复核结论呈现用户审阅；待用户明确说「实现」并授权范围后按门 A 另行派发；第三方对 v1.5 复核待 t22 回填后由 lead 安排（门 B/后续）；未决见 SPEC §24.13.5/ACC §29.6/`V1_5_DELTA.md` §4。

## 15. v1.6 修订（第三方 v1.5 复核整改，2026-12-23；纸面/OPEN/未实现）
> **v1.6 实现/验证收口指针（2026-12-23）**：§15 及之前为纸面规格历史（保留原文）；用户已授权 v1.3–v1.6 整批实现并已完成，当前状态见 **§16**：独立功能复验 R2 **pass（仅功能；666/0；F-01/F-02/F-03/F-04 关闭；F-05 文档项已在 SPEC §24.15.6 登记）**、设计复核 pass（D-01 medium acceptable deviation、D-02/D-03/D-04 low、未实拍残余）、运行态/DevTools（4391/临时库/53 张截图）取证完成；**性能 V13-23…26 仍 OPEN/部分验证（用户接受实测基线为回归门槛，不派优化）**；**门 B 未全过、未采用、未合并**；完整 L3 已授权待 verifier 在最终候选 SHA（t41 docs commit，父 `8c7d2353`）执行一次，结果以后续记录为准。


> **性质与状态**：本章为 t24 按第三方 v1.5 复审与 t23 v1.6 纸面增量整改（`.local/evidence/p13-wx/visual-design-research/solution_notes/`：`V1_6_SCHEMAS.md` 142 行对 `V1_5_SCHEMAS.md` 718 行的增量修正/场景矩阵/F10–F12/F9 修正/验收 WX27-V13-31…34、`V1_6_DELTA.md` 65 行、`V1_6_ROUND_RESPONSE.md` 36 行；`V1_5_*` 三文件已加历史 banner 指向 v1.6）回填的正式修订。**纸面/OPEN、未实现、未验证、未采用；用户尚未明确说「实现」→ 门 A 未满足、不放行/不派发实现；本修订 docs-only，未改产品/测试/配置/验收副本/DB，未生成/修改 contracts/OpenAPI 代码或生成物，未跑代码/测试/服务/未连库。** 现行版本以 `P13_WX_SPEC` §24.14、`P13_WX_ACCEPTANCE` §29.7、`DECISION_LOG` P13WX-61、本 §15、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`TEAM_TEST_GOVERNANCE` §31.50 为准；§1–§14 历史原文与旧 v1.4/v1.5 研究文件保留。**v1.5 的 Zod 结构/字段名/类型/必返/省略/raw-cf/文件归属/OpenAPI variants 除下列四项外全部保持。**

### 15.1 第三方 v1.5 结论与阶段门

- **第三方 v1.5 复审**：**有条件同意作为分阶段开发基线；1A/1B 无新增阻断；三处细则需在 2a/2b/W1 开工前同步修正规格/研究契约/验收；无实现授权**；另有 `cf:externalCode` 示例笔误。t23 已全部纸面接受并整改为 v1.6；t24 已回填正式 docs。第三方对 v1.6 的复核待后续（门 B/后续），不自行宣布通过/最终基线/门 B/采用。
- **阶段门**：1A/1B 第三方无新增阻断，但仍须门 A（用户明确说「实现」+ 授权具体范围/阶段 + 正式合同/验收修订 + lead 更新对应 inScope/验收完整）；**2a/2b/W1 开工前须先完成本次 t24 正式 docs 同步（§24.14/§29.7/P13WX-61/本 §15）且仍须门 A/用户明确「实现」+授权范围；不得在旧 §24.12.3/§24.13.3 旧规则下先行开发 2a/2b/W1；不把 1A/1B 授权自动延伸到 2a/2b/W1**；门 B（实现后独立验证+第三方复核含 v1.6 复核+验收关闭；整批必含 W1；性能证据属门 B）不阻断门 A 后开始，未过不得称完成/已验证/可合并/用户采用；当前用户尚未说「实现」→ 门 A 未满足、t3 仍 cancelled、不派发。

### 15.2 修正一：未单独配置/继承货主 → 继承已保存的通用库存显示方案（统一 `eff.display.viewFields`）

- **源码只读事实**：`apps/api/src/features/owner-capability/service.ts` `effectiveOwnerCapability` 约 L517–529：`generalDisplay = await readGeneralDisplayPlan(db)`；`override = config?.display && !config.display.inherit ? config.display : null`；`plan = override ?? generalDisplay.config`；`allowedView = (key) => fieldByKey.get(key)?.visible === true`；`display = {..., viewFields: plan.viewFields.filter(allowedView), ...}`。`apps/api/src/features/master-data/display-plan-store.ts` `readGeneralDisplayPlan(db)` 读 060 `stock_display_plan_heads`/`versions` active；**无 head/无行/060 表缺（`ER_NO_SUCH_TABLE`）/config 解析失败→`defaultStockDisplayPlan()`（`packages/contracts/src/owner-capability.ts`：`viewFields:['externalCode']`，configured:false）降级，其他 DB 错误 rethrow**；`displayPlanReady(db)` 可判 060 heads 表。
- **定稿规则**：货主显式覆盖（`display.inherit=false`）→ `override.viewFields ∩ effective visible`；货主 `inherit=true`、合法未配置能力（无 head/version）、或版本无 display 覆盖 → **已保存通用 display plan（060 active）∩ effective visible（继承通用，即使货主无独立配置；通用方案配置 `cf:color` 且 visible 有值则 stock `customFields` 出现 raw `color`、`display.viewFields` 出现 `cf:color`）**；仅无通用方案（060 表缺/无 head/无行/无法解析）→ `defaultStockDisplayPlan()` ∩ effective visible（系统默认动态字段不出现）；P53 能力表未就绪/旧库（owner 已存在）→ global visible ∩ `readGeneralDisplayPlan(db).config.viewFields`（060 可读则继承，060 缺则默认），不 500；未知 owner → 不返回任何 product 字段/不贡献 stock display（行仍 200）；预期外 DB 错误 → 5xx 不放宽、不回退 defaults。
- **输出/测试**：stock `customFields`（raw keys）= `cf:<key>`∈`eff.display.viewFields`∩effective visible∩active 有值；`display.viewFields` = `eff.display.viewFields` 中实际返回的动态 cf 键加 `cf:` 前缀按序（builtin `externalCode` 不入此 DTO；无 → `{viewFields:[]}`）；owner/batch 关联字段不受 display.viewFields 裁剪；建议 `loadMiniappFieldPresentationContext` ready owner 直接用 `effectiveOwnerCapability(...).display.viewFields`，legacy P53 分支调用一次 `readGeneralDisplayPlan(db)` 取 `config.viewFields` 再按 global visible 过滤；不得在调用方直接以 `defaultStockDisplayPlan()` 替代通用方案；按 distinct owner/请求缓存不跨账号。**测试 WX27-V13-31/F10（OPEN）**：未配置 owner+通用 `cf:color`→继承（stock customFields/display 正确）；无通用/060 缺→`display:[]`/动态 customFields 空；override 只按覆盖；inherit=true 继承；通用含 `cf:hidden` 但 visible=false/无值不出现；P53 not-ready+060 通用→继承、060 缺→默认；未知 owner 无 product/display；DB 错误 5xx；非 stock 详情/行仍用 effective sortOrder。

### 15.3 修正二：无批次只省略 batch，保留 product/order/searchKeys.product/matchedFields/stock product fields

- **旧文作废（历史保留）**：v1.5 正式 §24.12.3 “`product_id`/`batch_id` 空/缺失 → 不返回任何 product 字段”、§24.11.4 “缺关联 → 不返回 product”的旧读法作废；以 `V1_6_SCHEMAS.md` §2.1 场景矩阵为准。
- **product 资格独立**：owner 合法（四分类：合法未配置→默认有效配置；未知 owner→不返回 product；P53 未就绪→global defaults；预期外 DB 错误→5xx 不放宽）、`product_id` 非空且商品存在未软删、定义 active 有非空值且 owner effective visible（显示）/visible&&searchable（搜索/命中/searchNotice）。**batch 资格独立**：`batch_id` 非空且批次存在未软删（bucket-options 仅候选实际 `bucket.batchId`，不套计划行 batch）、active batch 定义有非空值 → `customFieldsByObject.batch` 出现；否则只省略 batch 键，不返回 batch 字段/batch 搜索 key/batch matchedFields；**不得因无 batch 清空/省略 product 值/product order/searchKeys.product/product matchedFields/stock product `customFields`/`display`**。
- **场景矩阵（摘要；全端统一见 `V1_6_SCHEMAS.md` §2.1）**：owner 合法+product 合法+无批次（`batch_id NULL`）或 `batch_id` 未知/软删 → **保留** product values/order.product/searchKeys.product/product matchedFields/stock product fields，仅省略 `customFieldsByObject.batch`、`searchKeys.batch: []`、无 batch matchedFields；owner 合法+无/未知 product → 省略 product、order.product `[]`、searchKeys.product `[]`、stock `customFields:{}`/`display:{viewFields:[]}`，但真实 batch 全局 active 有值可保留 batch；未知 owner+真实 batch → product 不返回（不放宽）、batch 全局字段按规则可保留、行仍 200；P53 未就绪+无批次 → product global defaults 保留、只省 batch；DB 错误 → 5xx 不放宽/不包装为无批次；定义停用/无值/不可见/不在 viewFields → 按各自规则省略，与“无批次”区分。**V13-22 原 a–d 四类保留，新增 22e（合法无批次但 product 有效→product 保留/order.searchKeys.product 保留/仅 batch 缺失）**；**测试 WX27-V13-32/F11（OPEN）**：detail/docs line/bucket 候选/stock bucket row 的 product 保留、batch 省略、searchKeys.batch `[]`、无 batch matched；`batch_id` 非空软删同形；同时无 product/未知 owner/P53 未就绪/DB 注入场景；`Object.hasOwn(customFieldsByObject,'product')===true`（有值时）且 batch 键 false；order.product `color`、searchKeys.product `color`。

### 15.4 修正三：catalog 排序例外（`customFieldOrderByObject.product` 对应自身 `customFields`）

- **定稿**：`customFieldOrderByObject.product` 元素 = 同一响应对象中承载 product values 的 raw keys，按 owner effective visible sortOrder（无则 `[]`）；detail field-context line/docs matchedLines/line/bucket-options candidate：product values 在 `customFieldsByObject.product` → order.product 与其键一致（v1.5 保持）。**catalog-lookup 例外**：catalog 自身 `customFields` 是 mapped 且同 owner 的 product values；`customFieldsByObject` 只放 owner（仅 `owner?`；**不要求/不包含 `product` 键、不允许把 product 放 byObject 内重复**）；因此 catalog 的 `customFieldOrderByObject.product` 必须对应**自身 `customFields` 的 raw keys**（`order.product = effVisibleProductOrder.filter(k => hasOwn(customFields,k))`；未映射/跨 owner → `customFields:{}`、order `{product:[]}`）；其他响应不套用；stock 无 order 字段（用 display）。**测试 WX27-V13-33/F12（OPEN）**：mapped 同 owner `customFields:{color:'本白'}`、`customFieldsByObject:{owner:{...}}`、order `['color']` 通过（无需 byObject.product）；若错误把 product 放 byObject.product → strict 拒绝；未映射/跨 owner 为空；order 按 owner effective visible sortOrder；其他响应对 byObject.product 校验；catalog 无 batch/searchKeys/display/matchedFields/searchNotice、保留 productCode 掩码、无自由关键词搜索。

### 15.5 修正四：`cf:` 正向示例小写合法与笔误修正

- **正则**：raw `^[a-z][a-z0-9_]{1,39}$`（小写开头、后续 `[a-z0-9_]`、长度≥2、不含 `:`/大写）；display `^cf:[a-z][a-z0-9_]{1,39}$`（`cf:` + 合法 raw key，小写、尾部≥2）。正向：raw `color`/`external_code`/`grade_note`；display `cf:color`/`cf:external_code`（测试 plan 合法 `cf:weight`/`cf:hidden`）。负向拒绝：display `cf:externalCode`/`cf:Color`/`cf:a`/`cf:`、display raw `color`、raw 大写 `externalCode`、`cf:` 出现在 raw values/byObject/order/searchKeys/matchedFields.fieldKey；若业务 key 为 `external_code`，raw 用 `external_code`、display 用 `cf:external_code`。
- **v1.5 F9 笔误**：`V1_5_SCHEMAS.md` 正向 `["cf:externalCode"]` 含大写 C、违反 regex → 历史研究旧例，仅作负向对照；v1.6 正向改为 `["cf:external_code"]`/`["cf:color"]`；**正式 v1.5 正文/测试若出现正向 `cf:externalCode` 一律作笔误，以本 §15.5/`V1_6_SCHEMAS.md` §4 与 SPEC §24.14.4 为准**；grep 断言正向文档/fixture 无非法大写 `cf:` 示例；`cf:` 仅 display.viewFields 正向与负向夹具/内部权限说明（`fieldAllowed(..., 'cf:'+rawKey)` 不出 API）。**测试 WX27-V13-34/F9 修正（OPEN）**：raw 正负、cf 正负、F9 更新、grep。

### 15.6 验收/保持项与当前状态

- **新增验收（全部 OPEN，不预写 PASS；详见 `P13_WX_ACCEPTANCE` §29.7）**：`WX27-V13-31`（display 继承通用方案/覆盖/inherit/无通用默认/P53 旧库/未知 owner/DB 错误；F10）；`WX27-V13-32`（无批次只省 batch、product/order/searchKeys.product/matchedFields/stock product fields 保留；场景矩阵/F11）；`WX27-V13-33`（catalog order 对应自身 customFields 例外；F12）；`WX27-V13-34`（raw/cf 正则与示例小写；F9 修正）；`WX27-V13-22` 扩 22e（原 a–d 保留）；`WX27-V13-23…30`（性能 V13-23…26、W1 独立验收/整批门 V13-27、strict/必返/OpenAPI V13-28…30）继续 OPEN 不替代；W1 编号映射保持（计划 §11 V13-17/18 ≡ ACC WX27-V13-14/15）。**保持**：用户 A（W1 保留本批；D4“Web 另排期/Phase 2a/2b 各自立项”被 v1.3 supersede）；W1 独立验收/可并行不前置核心、整批门 B 必含 W1；旧 Q1 superseded 四分类 + v1.6 display 继承/无批次限定；性能 OPEN；门 A/门 B；第三方对 v1.6 复核待 t24 回填后由 lead 安排（属门 B/后续）。
- **当前状态**：纸面/OPEN/未实现/未验证/未采用；无编译/OpenAPI/测试/性能/模拟器/实现证据；用户尚未明确说「实现」→ 门 A 未满足、t3 仍 cancelled、不派发/不启动实现；owner-fields 仅 docs 提交链：代码基线 `11f76478` → `8c83b3eb` → `64cc16aa` → `47d7da33` → `6c2f9511` → `a9e1a3e7` → `b3f3ab91` → `53c298bb`（v1.5）→ 本次 t24 docs-only commit（父 `53c298bb`，不 amend）；不合并/不推送/不发布/不预览重建/不跑完整 test/E2E/最终 L3；主 P13 worktree 仍 `11f76478` + 仅既有 ` M apps/miniapp/project.config.json`（`f4285f64…0ea35e`）不触碰；mine worktree 仍 `11f76478` + 仅未提交 docs WIP 备份（无产品代码）不动（mine 批暂停、不计入本批完成、恢复待用户）；root `master@6c74d988` 外部并发不触碰；已采用 outbound/stock/docs/PA-01/NAV-01 不回归；Phase 3/`work-history`/`pages/mine` 不改。**下一步**：lead 将 v1.6 方案与第三方 v1.5 复核结论呈现用户审阅；2a/2b/W1 开工前须先完成本次正式 docs 同步且满足门 A；1A/1B 第三方无新增阻断但仍须门 A/用户「实现」+授权范围；未决见 SPEC §24.14.5/ACC §29.7/`V1_6_DELTA.md` §4。

## 16. 实现/验证收口（2026-12-23；OPEN/未采用/门 B 部分）

> **性质与边界**：本章记录用户已授权并完成的 v1.3–v1.6 整批实现及其验证/设计/性能收口状态。**不是门 B 通过、不是用户采用、不是可合并/可发布**；性能 V13-23…26 仍 OPEN/部分验证；第三方 v1.6 复核、用户采用未完成；完整 L3 已由用户授权一次、待 verifier 在最终候选 SHA 执行，结果以后续记录为准（本章不预判）。证据基目录 `.local/evidence/p13-wx/owner-fields-impl/`、`owner-fields-perf/`、`owner-fields-isolated/`；用户决定 `.local/evidence/p13-wx/owner-fields-research/USER_DECISION_V13_PERF_L3.md`；报告 `.local/evidence/p13-wx/owner-fields-requirements/closeout-report.md`。**t41 仅 docs-only：未改产品/测试/配置/验收副本/DB、未运行测试/E2E/L3。**

### 16.1 实现提交链与最终候选

- **提交链**（docs 基线 `784a5d5a` 之后，均未 amend/reset）：`ddff03bc` R1 只读定义端点 → `02dfecb7` W1 Web → `786c60c6` 1A → `567e1f86` 1B → `ef524962` 2a backend/contracts/OpenAPI → `7dcf6247` 2a miniapp → `74200708` 2b backend → `d7859c23` 2a gap（review/line-record/scan/manual+bucket 上下文）→ `da8fc584` 2b miniapp → `5eaa6d71` F-03/F-04 → `9cfaa38e` F-01 → **`8c7d2353` F-02（最后实现 HEAD，clean）** → **本 §16 所在 t41 docs-only commit（父 `8c7d2353`）= 最终候选 SHA**（完整 SHA 见 `closeout-report.md`）。全链：`11f76478`（代码基线）→ `8c83b3eb` → `64cc16aa` → `47d7da33` → `6c2f9511` → `a9e1a3e7` → `b3f3ab91` → `53c298bb` → `784a5d5a` → 实现链 → 最终候选 docs commit。
- **范围**：W1（Web 正确性补丁，无 Web UI 重设计）与核心 1A/1B/2a/2b 全部完成；相对 `da8fc584` 的修复共 9 文件（`stock.ts`、`p13-wx-2b-search.test.ts`、`detail/index.js`、`owner-fields-pages.test.cjs`、Web `fields.tsx`/`form-state.ts`(新增)/`invalidation.ts`/`product-editor.tsx`/`custom-field-definitions.test.ts`）；全批 `11f76478..8c7d2353` 禁止层 diff 计数 0（PDA、migrations、routes.ts、miniapp 禁止改动路径、master-data/custom-fields router/backfill、库存写链、package/lockfile 等）；`npm run openapi` 后无 diff、无未授权 contracts/DB/迁移/配置/依赖/路由；Phase 3/`work-history`/`pages/mine` 未做（mine 批仍暂停）。各阶段/修复报告见 `owner-fields-impl/{phase1a-report,w1-web-report,phase1b-backend-report,phase1b-miniapp-report,phase2a-backend-report,phase2a-miniapp-report,phase2a-miniapp-gap-report,phase2b-backend-report,phase2b-miniapp-report,fix-f01-report,fix-f02-report,fix-f03-f04-report}.md`。

### 16.2 独立功能验证（R2）与 F-01…F-05

- **R2（verifier t38，`independent-verification-r2.md`）**：verdict **`pass`（仅功能范围）**；HEAD `8c7d2353`、开工/收尾 clean；独立于实现者/证据作者；preflight/build/tsc api/tsc web/openapi 全 exit 0 且 openapi 无 diff；miniapp 46 文件 **563/563** + Web 3 文件 **20/20** + API 19 文件 **83/83** = **666 项通过、0 失败**（显式范围，非完整 `npm run test`/E2E/L3）；**不是门 B/完整 L3/DevTools/真机/性能/第三方复核/用户采用/合并/发布授权**。
- **R1 → R2 关闭**：R1（t34，`independent-verification.md`）为 `needs_revision`：F-01 blocker/high、F-02 blocker/high、F-03 medium、F-04 low、F-05 low（文档/文件计划偏离）。R2：**F-01 关闭**（`9cfaa38e` 恢复库存 UUID `productCode` 精确查询；UUID 用户搜索仍排除；`p13-wx-2b-search` 3/3 + 新增回归）；**F-02 关闭**（`8c7d2353` detail 本地行搜索纳入 `goodsCodeText`，不加 raw productCode；独立复现 002/003/小写/去空白命中、UUID 全文/前缀/片段不命中；miniapp 563/563）；**F-03 关闭（带残余备注）**（`5eaa6d71` `form-state.ts`/`CustomFieldLoadError`/重试/fields/product-editor 错误态不静默；helper 动态复验+Web 20/20+tsc/build/preflight）；**F-04 关闭**（`5eaa6d71` `invalidation.ts` 仅 customField kind 增 `stock-display-plan`，覆盖货主覆盖与通用 `''`，真实 QueryClient 断言）；无新增 blocker；**F-05 不能由 R2 判定（文档项）**，由 SPEC §24.15.6 正式登记等价说明（R2 §3.5、`fix-f03-f04-report.md` §3）。残余 R2-01…R2-04：错误组件无 DOM/SSR 测试、提交按钮未禁用但服务端兜底、product-editor 能力查询失败 fallback、只读 values 定义失败仍静默；性能/运行态（部分由 t39 另行完成）/第三方/采用/L3 不在 t38 范围。
- **F-05 等价说明（不虚称按旧计划建文件/改文件）**：计划 §8.2 的 `owner-fields-copy.js`/`owner-fields-constants.js` 未单独新建（常量/文案实际在 `custom-definitions.js`/`custom-display.js` 与页面 WXML）；§8.3 `features/catalog/query.ts` 未改（catalog 投影在 `miniapp/read-router.ts` + `custom-field-projection.ts` 等价完成，R2 记录 `read-router.ts:176-215`）；旧计划原文保留并被该说明限定；是否在门 B/第三方复核被接受由后续判断。

### 16.3 运行态/模拟器（t39 integrator）与保护

- **环境/保护**：仅隔离 API `127.0.0.1:4391` + 临时库 `maozhi_test_c5e2954c36599ef4b4432b47`（SYNTHETIC；已停止/精确 DROP、未 sweep）；4336 PID 34328/startTime/health 前后不变、未重启/停服/写 4336；原验收副本 `.local/p13-wx-acceptance/project` 10 个关键文件 SHA-256 前后全等、`config.js` 仍 4336 未改；主 P13 仍 `11f76478`+仅 M `project.config.json`、mine 未动、root `master` 仍 `0d981c2e` 未触碰；隔离 DevTools 副本仅改副本 config + 最小同步 47 个 miniapp 运行时文件；token 未落盘。
- **API 运行态矩阵**：82 项断言 + 11 项补充/纠正复验；首轮 73 PASS/9 FAIL 均为脚本期望错误（line 主键 `lineId`/outbound searchNotice 缺未回填 header 夹具），补齐后 11/11 PASS，非产品缺陷；已证 R1 只读定义/鉴权/分页/写 404/库摘要前后不变、field-context 两端点、docs/outbound/stock/catalog/bucket-options 投影/owner 隔离/UUID 排除/searchNotice/matched/facets、display 继承（A 覆盖/B inherit/C 未配置保存通用后继承 `cf:color`、A 不受影响）、Web/PDA legacy 无新字段、catalog 例外、bucket 仅真实候选 batchId；F-01 UUID 商品明细 snapshot 运行态确认。
- **DevTools**：390×844（30 张）+320×568（23 张）= **53 张 PNG**；真实登录、outbound 卡片→detail、detail 显示 002/003、UUID 隐藏、搜 002 2/5、UUID 0/5、docs/outbound-detail/inbound-detail/stock/catalog/bucket/review/line-record/scan/manual；console 无 error、最近 200 条 network 135 条到 4391 全 GET/非 GET 0/到 4336 0、无写请求。
- **未覆盖/OPEN**：owner 未知/缺关联、P53/060 缺表旧库、预期外 DB 错误 5xx 未在隔离运行态单独造数（仅定向单测）；DevTools 失败/慢响应注入态、写操作、history/mine、320 逐控件几何量测、真机/生产未验；模拟器 ≠ 真机/生产验收。

### 16.4 设计复核（t40 designer）与残余

- **verdict `pass`（仅设计范围；HEAD `8c7d2353`；must-fix/blocker/high = 0）**：用户截图闭环通过（detail 002/003 前导零、UUID 隐藏、搜 002 2/5、UUID 0/5）；跨页字段/空值/类型/长文本/提示/命中整体达标、无横溢/重叠/新增技术诊断文案；**D-01 medium acceptable deviation**（bucket 首屏在长行上下文下搜索条/候选桶组被挤到多屏后；可滚动/不丢信息/候选语义正常；后续可折叠摘要优化；未修）；**D-02 low**（searchNotice 无水平 padding 贴左缘）；**D-03 low**（docs/outbound 命中行无标题且重复显示）；**D-04 low**（对象前缀重复如「货主 · 货主别称」）；D-01…D-04 未在本批修复，保留残余/后续打磨。
- **未实拍残余 R-01…R-11**：bucket 候选组/真实批次字段、320 catalog 结果、review 行展开与 line-record/scan/manual 下半字段、docs 行命中、失败/慢/空库/分页超限/401/403 降级、searchNotice 无结果/outbound 提示态、库存 UUID 卡/B 隐藏排序/通用 display plan 继承后 B/C 卡未实拍；未做 DOM 几何量测/未独立复查 console 行数；真机/生产/弱网/大字号/深色未验；history/mine 未改/暂停；W1 无 Web 视觉复核；设计 pass ≠ 门 B/采用/L3/合并/发布/真机验收。

### 16.5 性能（V13-23…26 OPEN/部分验证）与用户决定

- **证据**：`owner-fields-perf/summary.md`、`perf-results.json`、`explain-results.json`、`docs-keyword-full-sql.json`、`perf-run.log`（SYNTHETIC 隔离 4391/临时库/HEAD `8c7d2353`；30 次串行预热后；数据集 506 商品/2008 出库单 10112 行/2003 入库单 10103 行/34 定义/22573 索引项等）。
- **PERF-01 medium（V13-23）**：新字段投影批量查询本身 flat（detail 1→100 恒 15；bucket 字段相关 ≈6/请求；docs pageSize10→50 恒 31；stock 20→100 flat），但每请求重复加载 presentation context（docs capabilityVersions 3/displayPlan 3；stock ×6/defs 8），总 SQL 超建议诊断预算（docs out 31–40 vs ≤15；outbound mini 27/22 vs ≤12；stock 40 vs ≤20；detail 15 vs ≤10；catalog 17 vs ≤8）。
- **PERF-02 medium（V13-23）**：bucket-options 总 SQL 随行线性（1 行 29→5 候选 33→100 行/500 候选 227；既有逐行 getBuckets 100+batchNoMap 101；新字段投影 flat）。
- **PERF-03 medium（V13-25）**：docs 关键字 p95 499.00/501.02/510.66ms（kw_line/kw_color/kw_header；in kw 464.19），2 个 case 略超 500ms 诊断校准线，DB ~423–458ms 在 COUNT/id EXISTS 与前导通配文本扫描（EXPLAIN PRIMARY ref rows≈11605）；无关键字页面快（p95 13–46ms；bucket 100 行 84.5ms）。
- **V13-24**：已采集 10 条代表性 EXPLAIN+JSON 与 30 条完整 SQL（非逐条真实 SQL 的 EXPLAIN；前导通配只走 PRIMARY ref 扫对象+字段全部行；小配置表全扫已说明；Q6 代表排序需与真实列表核对），OPEN 由 lead/第三方核收。**V13-26**：方法/环境/数据/脚本/原始结果齐全（Node v26.15.1/win32+MySQL 8.0.46、buffer pool 1GiB/8/151；仅 SYNTHETIC 不代表生产/真机）；未测 OPEN：W1 混合 owner 搜索/导出查询计数与延迟、旧库缺 `custom_field_index`/job 表运行态、预期外 DB 错误注入、DevTools 失败/慢响应、320 逐控件几何、真机/生产、owner 未知/缺关联/P53-060 缺表 runtime。
- **用户决定 2026-12-23（`USER_DECISION_V13_PERF_L3.md`）**：① **接受实测基线为回归门槛/性能 OPEN，继续收口与第三方复核**——不派性能优化；PERF-01/02/03 与未测项为 medium residual/性能 OPEN；交付标**部分验证**（功能/模拟器/设计已过，门 B 未全过），不得称门 B 全通过/可合并；② **授权在最终候选 SHA 跑完整 L3 一次（不合并/推送）**——在含收口 docs 的最终候选 SHA 上执行完整 `npm run test` + `npm run test:e2e`（主/目录分别、retries=0/workers=1）各一次；失败按治理冻结/归因/隔离、不自动重跑；不表示合并/推送/发布授权。**V13-23…26 仍 OPEN/部分验证，不改为 PASS；L3 结果以后续记录为准。**

### 16.6 阶段门/当前状态/L3 授权
> **t49 首次 L3 追加注记（2026-12-23）**：§16.6 中“完整 L3 已授权、待 verifier 执行”的记录已被实际执行结果更新（旧文保留）：`e08e086e` 上首次 L3 **未通过**（单测 1812/1813 pass，唯一 `business-http.test.ts:27` 基线测试漂移；E2E 主/目录 0 用例收集，根因 1 worktree `@wms/contracts` 普通目录副本；根因 2 候选缺 `apps/web/package.json` `"type":"module"`/master `20008389`）。已按用户授权修复：t43 `5d44e61a` test-only、t47 `be7dcc54` tracked `type:module`、t48 ignored 环境还原 Playwright patch 并保留 contracts Junction；`--list` 主 751/163、目录 38/10 exit0。新最终候选 = t49 docs addendum commit（父 `be7dcc54`）；第二次完整 L3 已授权一次、待 verifier（t46）在该 SHA 执行，**尚未执行、不预判**；仍不写 L3 通过/门 B 通过/采用/可合并。详见 §16.7。


- **门 A**：用户 2026-12-23 已授权 v1.3–v1.6 整批实现（「开始实现」），实现已落库、无未授权层改动。
- **门 B（未通过/部分）**：功能 R2 pass（仅功能）；设计 pass（仅设计）；运行态/模拟器/性能取证完成；**性能 V13-23…26 OPEN/部分验证；第三方 v1.6 复核未完成；完整 L3 已授权、待 verifier 在最终候选 SHA（本 §16 所在 t41 docs commit，父 `8c7d2353`）执行一次；用户采用未发生；合并/推送/发布未授权/未执行**。不得称门 B 通过/整体验证通过/可合并/已采用；本收口是**部分验证**。
- **L3 执行边界**：完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别、retries=0/workers=1、独立临时库）在最终候选 SHA 各一次；由 verifier（t42）执行；失败冻结/归因/隔离、不自动重跑；同 SHA 同条件只允许一次常规 L3；**L3 后不改 docs/代码，除非 lead 另行授权/新 SHA**；L3 不替代性能/第三方复核/真机/用户采用；结果以后续记录为准、本节不预判。
- **保护**：主 P13 worktree 仍 `11f76478` + 仅既有 ` M apps/miniapp/project.config.json`（`f4285f64…0ea35e`）未触碰；mine 仍 `11f76478` + 仅未提交 docs WIP 备份（无产品代码）不动（mine 批暂停、不计入本批完成、恢复待用户）；root `master` 仍外部并发 `0d981c2e5b76cfc364a1ab44091c1cda19f7d1a2` 未触碰；未合并/未推送/未发布/未预览重建；`t3` 仍 `cancelled`。**下一步**：verifier 在最终候选 SHA 执行完整 L3 一次并留证；lead 安排第三方 v1.6 复核/用户审阅采用；在用户明确采用/合并授权前不合并、不推送、不发布。

### 16.7 首次 L3 未通过、根因与修复、第二次 L3 授权（2026-12-23；OPEN/待复跑）
> **t52 第三次 L3 追加注记（2026-12-24）**：§16.7 记录的是首次 L3 未通过/修复/第二次 L3 授权的历史（原文保留、不改写为通过）。其后在 `ff1caf83` 上执行的**第三次完整 L3**（端口空闲稳定后、无 EADDRINUSE）：`npm run test` **1813/1813 pass exit0**（约 4847.4s）；E2E 目录 **38/38 pass exit0**；主套件真实执行 751 用例，**749 passed / 2 failed**（约 5398.2s；总 E2E 6182s、exit1）→ **第三次 L3 未通过**。失败① `inbound-bucket-lifecycle-ui.spec.ts:118` 列序测试漂移（P13 候选列 batch,grade,pieceWeight,.../root master 旧序；本批 component/spec 零 diff）；失败② 既有 OPEN FL-09 `list-ux-a-resize.spec.ts:104` longtask 58ms>50ms（候选零 diff）；两失败非本批引入、非端口冲突，但按规则 L3 未通过。用户决定：仅修该基线 E2E spec（t51 `933a87ec`，不改产品）→ 新 SHA+docs → 第四次完整 L3 一次；**接受既有 FL-09 例外（若唯一剩余，不关闭/不改阈值/不写全绿）**；不自动第 5 次。新最终候选 = t52 docs addendum commit（父 `933a87ec`）；第四次完整 L3 已授权、**尚未执行、待 verifier t53 复跑，不预判**；不写 L3 通过/全绿/门 B 通过/采用/可合并。详见 §16.8。


> **性质/边界**：append-only 补记，不改写 §16.1–§16.6 旧文/旧结论；记录 `e08e086e` 上首次完整 L3 **未通过**（历史事实）、两层根因、修复、新最终候选与第二次 L3 授权。**当前仍不写 L3 通过/门 B 通过/用户采用/可合并/可发布；性能 V13-23…26 仍 OPEN/部分验证（用户接受实测基线为回归门槛）；第三方 v1.6 复核未完成；用户采用未发生；未合并/未推送/未发布。** 依据：`owner-fields-impl/{l3-report,fix-l3-baseline-test-report,l3-env-fix-report,esm-package-type-report,l3-env-fix-r2-report}.md`、`owner-fields-l3/`、`owner-fields-research/USER_DECISION_L3_RETRY.md`、用户 tracked `type:module` 选择（`esm-package-type-report.md` 载明）；新候选/收口报告 `.local/evidence/p13-wx/owner-fields-requirements/l3-retry-closeout-report.md`。

- **首次 L3（`e08e086e`，verifier t42，2026-12-23 约 19:37–21:03，只一次、未重跑）**：
  - 完整 `npm run test`：**exit=1；tests 1813 / pass 1812 / fail 1 / cancelled 0 / skipped 0 / todo 0**（elapsed 4856.5s；19:39:10→21:00:06 +08:00）；唯一失败 `apps/api/tests/business-http.test.ts:27`：miniapp `GET /api/v1/inbound` 预期 403、实际 200 OK（PDA 403 通过）。归因 **测试 — P13 基线既有测试漂移，非本批回归**：本批 `11f76478..e08e086e` 对 routes.ts/middleware/inbound/auth/app/fixture/business-http.test.ts 零 diff；基线 `11f76478` 的 `GET /inbound`、`/:id` 用 `requireWebOrMiniapp`（miniapp 只读放行、pda/其他 403），来自 P13 既有祖先 `41dd4fe8`，同提交未更新旧 403 断言；root master 仍 `requireChannel('web')`（未并入 P13）故 master 同测试可过；仍按规则 L3 未通过，未删/放宽断言、未同 SHA 重跑碰绿。
  - 完整 `npm run test:e2e`：**exit=1；主套件 exit=1、passed=0/failed=0/skipped=0/flaky=0、0 用例收集；目录（catalog）套件 exit=1、0/0/0/0、0 用例收集**（elapsed 47.3s；21:00:37→21:01:24 +08:00）；两套件报 `Error: Stripping types is currently unsupported for files under node_modules, for ".../node_modules/@wms/contracts/src/index.ts"` 与 `Error: No tests found`；因 0 用例执行无有效 E2E pass 数字、无 trace/error-context/screenshot。**根因 1（环境/依赖布局）**：worktree `node_modules/@wms/contracts` 为普通目录副本（LinkType/Target 空；package.json `"type":"module"`/exports `./src/index.ts`），非指向 `packages/contracts` 的 link/junction；Node 26 拒绝对 node_modules 下非 realpath 外链 `.ts` 做 type-stripping；`e2e-api.log` 证临时库 `maozhi_test_7537cc751532e05030d49b0b` ready/seed/listen 4313/health 200，失败在测试模块加载而非服务启动。**根因 2（候选缺 tracked ESM 基线）**：仅将 contracts 改 Junction 后目录套件可收集 38/10（exit0），主套件仍 0 tests，两 spec（hover-tooltip.spec.ts、stock-three-pages.spec.ts）相对导入 apps/web 源码报 `Cannot use import statement outside a module`；root/master `apps/web/package.json` 含 `"type":"module"`（master 提交 `20008389 fix(web): declare ESM package type for Playwright TS loading`），候选 `5d44e61a` 不含该提交（`git merge-base --is-ancestor 20008389 HEAD` exit 1）、无 `type` 字段；属 ESM 加载/基线对齐，非本批产品缺陷；但完整 E2E 未通过 → L3 未通过。t44 临时 ignored Playwright patch（3 文件）曾使 `--list` 收集通过，为临时环境措施、已由 t48 还原。
  - **清理/保护**：执行前仅 4336（PID 34328）监听、`maozhi_test_%`=[]；test 后精确 DROP `maozhi_test_a8178de131037a4bbbbb9dce`；e2e 失败后仅终止本次自己产生的 5176 Web 进程树（12844/38064/41888/esbuild 子进程）与 4313/4314 e2e-api 进程树（10804/40732），精确 DROP `maozhi_test_7537cc751532e05030d49b0b`、`maozhi_test_afd9d1aff6508b104affde29`，移除 `.local/e2e-database.json` 指针；未触碰 4336/业务库、未杀其他 node、未 sweep；清理后仅 4336（PID 34328）监听、`maozhi_test_%`=[]、4336 PID/startTime/health 前后相同；worktree clean @e08e086e；主 P13/mine/root 未动；未写业务库/固定预览/原验收副本；未合并/推送/发布。
- **修复①（t43，test-only）**：`5d44e61a7e69061cb0770c09a5e5dffe49752416`（父 `e08e086e`；仅 `apps/api/tests/business-http.test.ts` 1 文件 +17/−3）；miniapp `GET /api/v1/inbound` 期望 200（断言 `code==='OK'`、`data.items` 为数组），PDA 仍 403；pda/miniapp 对 master-data products、POST /inbound、inbound confirm、outbound confirm、stock adjustments、POST outbound、PATCH outbound 的 403 断言全部保留；Web 两条用例未改；注释注明基线只读放行不改写权限；未改产品；定向验证 `business-http.test.ts` 3/3 pass exit0（约 53s）、`tsc --noEmit -p apps/api` exit0、`git diff --check` exit0、提交后 clean；未跑完整 L3/E2E；报告 `fix-l3-baseline-test-report.md`。
- **修复②（t47，tracked 1 行）**：`be7dcc548b5ab802d4705b77f2474328d4a7f5d3`（父 `5d44e61a`；标题 `fix(web): declare ESM package type for Playwright TS loading`）；仅 `apps/web/package.json` +1 行，在 `"version":"0.2.0"` 后插入 `"type": "module",`；提交前 blob `455734f7…` → 提交后 `b6135a40b6b94d3f92b49c0761f079a53ef5e370`，与 `20008389:apps/web/package.json` 逐字节相同；未改依赖/锁/其它 package.json/源码/测试/docs/配置；`git diff --check` exit0、`npx tsc --noEmit -p apps/web` exit0（22.3s）、提交后 tracked clean；未跑完整 test/E2E/L3/build/preflight；报告 `esm-package-type-report.md`。
- **环境恢复/最终收集（t48，仅 ignored；无 tracked 改动/提交；HEAD be7dcc54）**：保留 `node_modules/@wms/contracts` Junction → worktree `packages/contracts`；@wms/api、@wms/web 原普通目录副本；根 node_modules 未触；**Playwright patch 3 文件完整还原**（`lib/util.js` SHA `874C5549…`、`lib/transform/esmLoader.js` `7184DB32…`、`lib/common/index.js` `176CED6B…`，与 t44 beforeSha/备份/根未补丁文件逐字节一致；全 `node_modules/playwright` patch 标记 grep 0；不再打 patch、无残留；`l3-env-fix-r2/playwright-restore-verification.json`）；`npm run test:e2e -- --list` **exit0，15.5s：主套件 751 tests/163 files（exit0，skipped=751）、目录套件 38 tests/10 files（exit0，skipped=38），2/2 套件 exit0**；输出扫描 TS stripping/import/Error 均 false；`--list` 只收集、未实际执行用例/未启 webServer/Umi/未写 DB；collection 成功 ≠ 完整 L3 通过；报告 `l3-env-fix-r2-report.md`。**切勿在第二次 L3 前 `npm ci`/`npm install`/`git clean -fdx`/重装依赖**（会丢 ignored contracts Junction）；无需再应用/保留 Playwright patch；若 Umi/MFSU 实启报错，冻结证据回报、不擅自改产品/配置；主 751/163 vs root 784/166 为既有分支差异（未删 spec）。
- **用户授权/新最终候选/当前状态**：① `USER_DECISION_L3_RETRY.md`（2026-12-23）：首次 L3 未通过后同 SHA 未重跑、不自动第二次；用户选择「授权修复基线测试 + worktree 依赖 link（仅 ignored 环境）并批准新 SHA 第二次完整 L3（推荐）」（更新测试匹配 P13 基线 miniapp 只读 `/inbound`；worktree junction 仅 ignored、不改依赖清单/产品；落新 SHA+docs；执行第二次完整 L3 一次；失败不自动重跑；不表示合并/推送/发布）。② 发现根因 2 后用户进一步授权：tracked 1 行 `apps/web/package.json` `"type":"module"`（与 master `20008389` 相同）+ 还原 ignored Playwright patch + 新 SHA/收口 docs + 第二次完整 L3（对话记录；t47 报告载明）；t47/t48 即按此实施。**新最终候选** = `5d44e61a`（t43）→ `be7dcc54`（t47）→ **本 §16.7 所在 t49 docs addendum commit（父 `be7dcc54`）**（完整 SHA 见 `l3-retry-closeout-report.md`）；不 amend/reset；提交后 docs 冻结、不再追加（除非 lead 另行授权）。**首次 L3 未通过是历史事实；修复已完成；第二次完整 L3 已授权、尚未在 t49 执行，待 verifier（t46）在新最终候选 SHA 执行一次（完整 `npm run test` + 完整 `npm run test:e2e` 主/目录，retries=0/workers=1；失败按治理冻结/归因/隔离、不自动重跑）；结果以后续 verifier 报告为准、不预判。门 B 仍未通过/部分；性能 V13-23…26 仍 OPEN/部分验证（用户已接受实测基线/不派优化）；第三方 v1.6 复核未完成；用户采用未发生；未合并/未推送/未发布；不写 L3 通过/门 B 通过/采用/可合并/可发布。** t49 仅 docs-only：未改产品/测试/配置/验收副本/DB、未跑测试/E2E/L3；主 P13 仍 `11f76478`+仅 M project.config、mine 仍 `11f76478`+docs WIP、root `0d981c2e` 未触碰；4336 PID 34328 未触碰；`t3` 仍 cancelled。

### 16.8 第三次 L3 结果、基线 E2E 列序测试修复、FL-09 例外接受与第四次 L3 授权（2026-12-24；OPEN/待复跑）
> **t55 第四次 L3 追加注记（2026-12-24）**：§16.8 记录的是第三次 L3 未通过/列序修复/第四次 L3 授权的历史（原文保留、不改写为通过）。其后在 `56c3cdff` 上执行的**第四次完整 L3**（端口/负载空闲稳定后、无 EADDRINUSE）：`npm run test` **1813/1813 pass exit0**（4971.5s）；E2E 目录 **38/38 pass**；主套件真实执行 751 用例，**747 passed / 4 failed**（约 6355s；E2E total 7221.2s、exit1）→ **第四次 L3 未通过**。四失败：① FL-20 `b6i4-resize-performance.spec.ts:56` longtask 60ms>50ms（既有 OPEN，不在上轮例外内）；② FL-09 `list-ux-a-resize.spec.ts:104` 58ms（既有 OPEN，非唯一失败例外不适用）；③ `sidebar-ia.spec.ts:369` `sidebar-scroll-hint` expected0 received1（非本批路径）；④ `stock-three-pages.spec.ts:684` 「最近变动」columnheader 30s timeout（非本批路径）；t51 列序修复实际通过（`inbound-bucket-lifecycle-ui:89` ok 134）。t54 定向隔离诊断（非完整 L3）：FL-20 0/10、FL-09 0/10（既有 OPEN、零 diff、冷启动+longtask 反复）；sidebar-ia 单用例 2/5 通过（非本批非确定性 flake/时序，无现行 FL）；stock-three-pages 单用例 0/5（MFSU 冷启动/耗时预算为主、非本批路径）；四项均无确定性本批缺陷证据。用户决定（`USER_DECISION_L3_FIFTH.md`）：**接受 FL-09+FL-20 既有 OPEN 例外**（不关闭/不改阈值/不写全绿）并**批准第五次完整 L3 一次**；sidebar-ia/stock-three-pages **不在例外内**（若第五次再失败按规则 L3 未通过、另需用户决定）；不自动第 6 次。新最终候选 = t55 docs addendum commit（父 `56c3cdff`）；第五次完整 L3 已授权、尚未执行、待 verifier t56 复跑，不预判；不写 L3 通过/全绿/门 B 通过/采用/可合并。详见 §16.9。


> **性质/边界**：append-only 补记；不改写 §16.1–§16.7 旧文/旧结论，不把第三次失败写成通过、不关闭 FL-09、不预判第四次结果。**当前不写 L3 通过/全绿/门 B 通过/用户采用/可合并/可发布；性能 V13-23…26 仍 OPEN/部分验证（用户接受实测基线为回归门槛、不派优化）；第三方 v1.6 复核未完成；用户采用未发生；未合并/未推送/未发布。** 依据：`owner-fields-impl/{l3-report-r3,fix-l3-e2e-column-report}.md`、`owner-fields-l3-r3/`、`owner-fields-research/USER_DECISION_L3_FOURTH.md`；新候选/报告 `.local/evidence/p13-wx/owner-fields-requirements/l3-fourth-closeout-report.md`。

- **第三次完整 L3（候选 `ff1caf83`；verifier t50，2026-12-24 07:01–12:00 +08:00；Node v26.15.1/npm 11.21.3；只一次、同 SHA 不重跑、不自动第四次）→ 未通过**：环境 contracts Junction 保留、Playwright ignored 3 文件未补丁原始（`874C5549…`/`7184DB32…`/`176CED6B…`）、未重打 patch/未 npm ci/install/git clean；**端口空闲稳定后执行、无 EADDRINUSE/ECONNREFUSED**：初次外部 root 占用 4313/4314/5176（PID 22824/36920；root E2E 06:50:58 起），本次未杀外部资源、仅轮询等待；08:45:26 外部释放，08:45:26–08:47:33 稳定空闲 126s（`READY_FREE_STABLE`），08:47:40 起 test；10:15:51 `E2E_PORTS_READY_STABLE`（连续 120s 空闲），10:15:55 起 E2E；E2E 窗口（10:16–11:59）4313/4314 owner 本次 e2e-api PID 21400、5176 本次 Umi PID 35828，`e2e-api.log` 正常 ready/seed/listen/请求 200。
  - **完整 `npm run test`**：**exit=0；tests 1813 / pass 1813 / fail 0 / cancelled 0 / skipped 0 / todo 0；elapsed 4847.4s**（08:47:40.979→10:08:28.352）；日志 `owner-fields-l3-r3/npm-test-full.log`（约 3.13MB）、`npm-test-full.summary.txt`；本次 test 后 3 个自身临时库 `maozhi_test_19aefa057737abe11c3d31e3`、`maozhi_test_4d08c4a7e24e092d9b333a49`、`maozhi_test_4d77ff087985d9d44ede08e4` 精确 DROP（`post-npmtest-db-drop.txt`）。
  - **完整 `npm run test:e2e`**：**exit=1；elapsed 6182s（103.0min；10:15:55→11:58:57）**；**目录套件 exit=0、passed=38/failed=0/skipped=0/flaky=0（38 用例/10 文件全部执行，约 783.2s/13.0min；expected 38/unexpected 0/errors []）**；**主套件 exit=1、passed=749/failed=2/skipped=0/flaky=0（Running 751 tests using 1 worker，751 用例均真实执行；约 5398.2s/89.97min；expected 749/unexpected 2/skipped 0/flaky 0/errors []）**；runner `总结果：失败（失败套件：主套件）；失败不短路，后续套件已执行；总退出码=1`；证据 `e2e-full.log`（约 1.0MB）、`e2e-full.summary.txt`、`e2e-artifacts/report.json`、`suites/{main.log,catalog.log,catalog.json,summary.json}`、`e2e-artifacts/e2e-api.log`、`main-failures.json`、`failure-classification.txt`；失败 trace/screenshot/error-context 在 `e2e-artifacts/main/{inbound-bucket-lifecycle-u-…,list-ux-a-resize-…}/`。**完整 E2E 未通过（主套件 exit1）→ 第三次 L3 未通过；不得写 E2E 通过/全绿。**
  - **失败①（确定性测试/基线既有列序漂移，不是本批引入）**：`tests/e2e/inbound-bucket-lifecycle-ui.spec.ts:89` 第 **118** 行 `row305.locator('td').nth(1)` 期望 `'2'` 实得 `'优等品'`（9.6s）；`git diff --stat 11f76478..ff1caf83 -- apps/web/src/features/corrections/fields.tsx tests/e2e/inbound-bucket-lifecycle-ui.spec.ts` 为空（候选与 P13 基线 `11f76478` 一致、本批零 diff）；P13 既有祖先 `41dd4fe8`/`718cd03f` 改 `corrections/fields.tsx`；候选 P13 列序 `batch, grade, pieceWeight, originalPieces, effectivePieces, afterPieces`（td 0 批号、1 等级、2 具体件重、3 原单件数、4 当前有效件数、5 更正后件数）；root master 旧序 `pieceWeight, originalPieces, effectivePieces, batch, grade, afterPieces`；spec 旧索引仍按 master → nth(1) 命中等级 `优等品`，确定失败（非 flaky/环境/端口）；P13 产品列序含批次/等级列，属 P13 分支既有测试断言与产品列序漂移，本批无需负责，但导致 E2E exit1。
  - **失败②（既有 OPEN flaky FL-09，不是本批引入）**：`tests/e2e/list-ux-a-resize.spec.ts:50` 第 **104** 行 `expect(performance.tasks.filter(t => t.duration > 50)).toEqual([])` → 1 条 longtask `duration: 58`ms（拖拽 DOM 预览期间；测试 7.2s）；`docs/E2E_FLAKE_LEDGER.md` FL-09 已登记（inbound/outbound 拖拽预览期 51–61ms longtask 超 `>50ms`，历史 54/51、58/61、55/54、70ms 同族），**OPEN、未关闭**；候选 `git diff --name-only 11f76478..ff1caf83 -- tests/e2e/list-ux-a-resize.spec.ts apps/web/src/features/web-lists` 为空（本批未改该 spec/拖拽/列表路径）；本次未做 repeat5/隔离复跑；**FL-09 保持 OPEN、不关闭、不改 50ms 阈值、不删断言**。
  - **两失败均非 owner-fields 本批实现缺陷、非端口冲突；但按 L3 规则主套件 exit1 → 完整 E2E 未通过 → 第三次 L3 未通过。** 清理/保护：本次自身临时库全部清理（test 后 3 个精确 DROP；E2E 各测试库正常 teardown；结束 `maozhi_test_*`=[]）；外部 root 11:59 后出现的 npm test 进程（PID 22868/25196/32624 等）与 11 个外部 `maozhi_test_*` 库未杀/未 DROP/未计入；本次 E2E 后主套件 web/e2e-api、目录 web/helper API 均退出；端口仅 4336（PID 34328）监听，4313/4314/4312/5175/5176 无监听；无 `.local/e2e-database.json` 指针；未执行 npm ci/install/git clean、未重打 Playwright patch；4336 开始前/后/最终 PID 34328 同 startTime、health 200；worktree clean @ff1caf83；主 P13/mine/root 未触碰；未写业务库/固定预览/原验收副本；仅写 `owner-fields-l3-r3/` 与 `l3-report-r3.md`；未合并/推送/发布。
- **用户决定（2026-12-24，`USER_DECISION_L3_FOURTH.md`）**：第三次已用 3 次 L3，第 4 次须用户另行批准并记台账；用户选择「**授权修基线 E2E 列序测试漂移（仅 `tests/e2e/inbound-bucket-lifecycle-ui.spec.ts`；不改产品）+ 新 SHA/docs + 批准第四次完整 L3 一次；并接受既有 FL-09 为例外（若唯一剩余，不关闭/不改阈值）**」；仅改该 spec 为 P13 基线列序（定位/断言不弱化；产品零改）；新 SHA+docs；第 4 次完整 L3 一次（共享端口空闲稳定后）；若只剩 FL-09，按既有 OPEN 例外记录原始数字、**不写全绿/不关闭 FL-09/不改 50ms 阈值**；任何其它失败则第四次 L3 仍未通过；不得自动第 5 次；不合并/推送/发布。FL-09 保持 OPEN、不关闭、不改阈值/不删断言/不改该 spec；例外仅限第四次 L3 若唯一剩余失败为 FL-09 时记录原始数字，不扩展其它失败/不关闭 FL-09。
- **修复（t51，仅测试 spec）**：`933a87ec042b2dc1c10c2d6c1e5103c1c55e40bb`（标题 `test(p13-wx): align inbound bucket correction column assertions with P13 order`；父 `ff1caf83`；**仅 `tests/e2e/inbound-bucket-lifecycle-ui.spec.ts` 1 文件 +4/−3**；未 amend/reset；提交后 clean）；第 117–120 行 td 索引以 P13 列序更正：`row305 nth(1)→nth(3)`（期望 `2`）、`row305 nth(2)→nth(4)`（期望 `2`）、`rows 306 kg nth(1)→nth(3)`（期望 `1`），加 1 行说明注释；**3 条精确值断言及全部生命周期断言未删/未放宽**（原桶键展示、列头原单件数/当前有效件数可见、行数 2、填更正后件数 1、差额 `-1 件/-0.3055 吨`、更正后汇总 `2 件/0.6115 吨`、原因必填、核对提交、二次确认、关闭抽屉、桶层 `305500→1/306000→1`、聚合零变化、审计/流水 DB 断言等）；未改产品（`corrections/fields.tsx` 零 diff）、其它 spec、阈值、FL-09、依赖/lock/contracts/docs/DB/配置；未 npm ci/install/git clean；未合并/推送/发布；未触碰 4336/原验收副本/业务库/主 P13/mine/root。**t51 验证（如实）**：diff-check/staged-check exit0；`npx playwright test tests/e2e/inbound-bucket-lifecycle-ui.spec.ts --list` exit0（**3 tests in 1 file**，静态收集）；**定向运行两次均未跑成**：两次均在用例运行前 `Error: Timed out waiting 60000ms from config.webServer.`（exit1；wall 62.9s、63.4s；`fix-l3-e2e-column-run.log`/`-run2.log`），当时外部 root 全量 npm test（pid 2504 及约 15 个 root node worker，11:59:10 起、约 12:10 仍在运行）占用 MySQL/CPU，运行前 4313/4314/5176 端口 free；未杀外部、未改配置/超时；两次超时不代表 spec 断言失败，**不写该 spec 已通过运行**；运行通过性待 verifier t53 第四次完整 L3 复核；t51 未跑完整 E2E/test/L3；报告 `fix-l3-e2e-column-report.md`。
- **新最终候选/当前状态**：`ff1caf83`（t49 docs）→ `933a87ec`（t51 test-only）→ **本 §16.8 所在 t52 docs addendum commit（父 `933a87ec`）= 新最终候选 SHA**（完整 SHA 见 `.local/evidence/p13-wx/owner-fields-requirements/l3-fourth-closeout-report.md`）；不 amend/reset；提交后 docs 冻结、不再追加（除非 lead 另行授权）。**第三次 L3 未通过是历史事实；修复 t51 已完成；第四次完整 L3 已授权、尚未在 t52 执行，待 verifier（t53）在新最终候选 SHA 上执行一次**：完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别记录、不短路、`retries=0`/`workers=1`、共享端口空闲稳定后启动/独立临时库）；失败按治理冻结/归因/隔离、不自动重跑；同 SHA 同条件只允许一次常规 L3；若仅剩 FL-09，按用户批准例外记录原始数字、不写全绿、不关闭 FL-09、不改阈值；不得自动第 5 次；L3 后不改 docs/代码除非 lead 另行授权/新 SHA；结果以后续 verifier 报告为准、不预判。**门 B 仍未通过/部分；性能 V13-23…26 仍 OPEN/部分验证（用户接受实测基线为回归门槛、不派优化）；第三方 v1.6 复核未完成；用户采用未发生；未合并/未推送/未发布；不写 L3 通过/全绿/门 B 通过/采用/可合并/可发布。** t52 仅 docs-only：未改产品/测试/配置/验收副本/DB、未跑测试/E2E/L3；t51 仅改该 spec 1 文件；主 P13 仍 `11f76478`+仅 M project.config、mine `11f76478`+docs WIP、root `9933c697`（外部并发、与本次无关的其它批 WIP）未触碰；4336 PID 34328 未触碰；`t3` cancelled。

### 16.9 第四次 L3 结果、定向隔离诊断、FL-09/FL-20 例外接受与第五次 L3 授权（2026-12-24；OPEN/待复跑）
> **t60 最终收口追加注记（2026-12-25）**：§16.9 记录的是第四次 L3 未通过/第五次 L3 授权的历史（原文保留、不改写为通过）。第五次 L3（`911886ad`，r5）**未通过**（单测1813/1813、目录38/38、主746 passed/5 failed：FL-20 67/57/52ms、FL-09 56ms、reports-aging 90s timeout、stock-buckets 5s、stock-three-pages 30s）；t57 重建 ignored warm cache（旧1,051MB/MFSU71MB备份→`.cache`约613.8MB/warm），t58 根因证据将 r5 非例外定性为测试/环境稳定性（非本批、W1未触发）。**第六次 L3（`911886ad`，warm cache；verifier t59，2026-12-25 07:22–10:38；全部套件运行到底、无EADDRINUSE/外部未杀）**：单测 **1813/1813 pass exit0（4529.0s）**；目录 **38/38 pass exit0（765.1s）**；主 **746 passed/5 failed/751 executed（5904.7s；E2E total 6670.5s、exit1）**：FL-20 双向 74/51/52/64ms + 51/55/52/54ms、FL-09 双向 57ms + 57ms（既有 OPEN 已接受例外，不关闭/不改50ms阈值）+ **`list-column-fixing.spec.ts:56` timedOut 30.331s**（列设置 hover 操作 not stable→not visible 49 次；候选零diff；r3–r5 同用例 10s 通过；既有交互时序 flake、非例外、未隔离）→ **第六次 L3 未通过（非仅 FL-09/FL-20 例外）**。warm cache 效果：r5 非例外 reports-aging 11.1s、stock-buckets 15.3s、stock-three-pages 23.0s、sidebar-ia 5.9s 全 pass；无 MFSU 冷启动失败；t51列序 8.7s pass。**用户决定（`USER_DECISION_L3_STOP_PARTIAL.md`）：停止完整 L3 重试；按部分验证交付**（不再第7次/不自动修测试或产品/不合并/推送/发布）。**最终交付状态：实现完成 + 独立功能验证R2 pass（仅功能，666/0，F-01…F-04关闭）+ 运行态/DevTools/53截图/API矩阵 + designer pass（D-01…D-04 residual）+ 性能V13-23…26 OPEN/部分验证（接受实测基线/不派优化）+ 完整 L3 未通过（第六次：FL-09/FL-20 既有例外 + list-column-fixing 非例外 timeout；六次尝试均未全绿）+ 门 B 未全过 + 第三方最终复核/用户采用未完成；未合并/未推送/未发布。** 最终候选 = t60 docs addendum commit（父 `911886ad`）；本 commit 为最终 docs commit，之后不再修改/测试/L3；不写 L3 通过/全绿/门 B 通过/采用/可合并。详见 §16.10。


> **性质/边界**：append-only 补记；不改写 §16.1–§16.8 旧文/旧结论，不把第四次失败写成通过、不关闭 FL-09/FL-20、不预判第五次。**当前不写 L3 通过/全绿/门 B 通过/用户采用/可合并/可发布；性能 V13-23…26 仍 OPEN/部分验证（用户接受实测基线为回归门槛、不派优化）；第三方 v1.6 复核未完成；用户采用未发生；未合并/未推送/未发布。** 依据：`owner-fields-impl/{l3-report-r4,l3-r4-isolation-report}.md`、`owner-fields-l3-r4/`、`owner-fields-impl/l3-r4-isolation/`、`owner-fields-research/USER_DECISION_L3_FIFTH.md`；新候选/报告 `.local/evidence/p13-wx/owner-fields-requirements/l3-fifth-closeout-report.md`。

- **第四次完整 L3（候选 `56c3cdff`；verifier t53，2026-12-24 12:14–19:10 +08:00；Node v26.15.1/npm 11.21.3；只一次、不重跑、不自动第5次）→ 未通过**：环境 contracts Junction 保留、Playwright 3 文件未补丁原始（`874C5549…`/`7184DB32…`/`176CED6B…`）；未 npm ci/install/git clean/重打 patch；HEAD 前后 clean @56c3cdff；**端口/负载空闲稳定后执行、无 EADDRINUSE**：初始外部 root 全量 test（PID 22868/25196/32624 等）后 13:36:43 root E2E（PID 2248/31796/41532）持续至约 15:41；本次未杀/未动外部、仅等待（首轮轮询 15:15:42 达 180min 上限转第二等待轮询）；15:41–**15:43:07 连续 120s 无外部 E2E/test 且共享端口空闲**（`READY_FREE_STABLE_120S`），listeners 仅 4336:34328、pre-start-dbs=[]；15:43:12 起 `npm run test`；17:06:04 结束；17:08:12 `E2E_PORTS_READY_STABLE_120S`，17:08:15 起 `npm run test:e2e`；E2E 窗口 17:08–19:08：4313/4314 owner 本次 e2e-api PID 30904、5176 本次 Umi PID 7804，`e2e-api.log` 临时库 `maozhi_test_1bc630134791b7fb918a0497` ready/seed/listen 4313/请求200；无端口冲突、服务正常。
  - **完整 `npm run test`**：**exit=0；tests 1813 / pass 1813 / fail 0 / cancelled 0 / skipped 0 / todo 0；elapsed 4971.5s**（15:43:12.932→17:06:04.453）；日志 `owner-fields-l3-r4/npm-test-full.log`（约3.1MB）、`npm-test-full.summary.txt`；测试后 `maozhi_test_*`=[]。
  - **完整 `npm run test:e2e`**：**exit=1；elapsed 7221.2s（120.4min；17:08:15→19:08:36）**；**目录套件 exit=0、passed=38/failed=0/skipped=0/flaky=0**（38用例/10文件，约864.9s/14.4min；expected38/unexpected0/errors[]）；**主套件 exit=1、passed=747/failed=4/skipped=0/flaky=0**（`Running 751 tests using 1 worker`；751用例均真实执行；约6355.0s/105.9min；report expected747/unexpected4/skipped0/flaky0/errors[]）；runner `总结果：失败（失败套件：主套件）；失败不短路，后续套件已执行；总退出码=1`；证据 `e2e-full.log`、`e2e-full.summary.txt`、`e2e-artifacts/report.json`、`main-failures.json`、`stock-three-pages-failure.json`、`suites/{main.log,catalog.log,catalog.json,summary.json}`、`e2e-artifacts/e2e-api.log`、`failure-classification.txt`；4失败 trace/screenshot/error-context 在 `e2e-artifacts/main/`（另有4个通过 hover-tooltip 截图目录）。**主套件 exit1 → 完整 E2E 未通过 → 第四次 L3 未通过；不写 E2E 通过/全绿。**
  - **失败① FL-20（既有 OPEN；不在上轮仅 FL-09 例外内）**：`tests/e2e/b6i4-resize-performance.spec.ts:27` 第56行 `duration>50` 断言 → 1条 longtask **60ms**（startTime 3670.7；测试38.4s）；`docs/E2E_FLAKE_LEDGER.md:24/44/47` 等明确 FL-20 既有 OPEN（历史 inbound 70ms>50ms、repeat5 0/5；环境/性能阈值+负载；历史用户例外仅 P23 单次、本批第四次未授权）；候选 `11f76478..56c3cdff` 对该 spec/web-lists 零 diff，非本批引入；FL-20 保持 OPEN、不关闭、不改阈值、不删断言。
  - **失败② FL-09（既有 OPEN；本次非唯一失败，例外不适用）**：`tests/e2e/list-ux-a-resize.spec.ts:50` 第104行同 `duration>50` 断言 → 1条 longtask **58ms**（startTime 3738.7；测试7.4s）；`docs/E2E_FLAKE_LEDGER.md:111` 等明确 FL-09 既有 OPEN（历史51–61ms）；候选该 spec/相关路径零 diff；上轮 FL-09 例外仅当唯一剩余失败，本次另有 FL-20 及2个非 FL 失败，不适用；FL-09 保持 OPEN、不关闭、不改50ms阈值、不删断言；按原始58ms记录。
  - **失败③ sidebar-ia（非本批路径）**：`tests/e2e/sidebar-ia.spec.ts:353` 第369行 `sidebar-scroll-hint` `toHaveCount(0)` → expected0 received1（15×仍1元素、5s timeout；测试11.6s）；前置空菜单 hint=0、展开 visible、scrollRegion overflow=true、scrollTop=scrollHeight 均通过，滚到底提示未消失；候选 `11f76478..56c3cdff` 对 spec、`features/shell`（含 `sidebar-scroll-hint.tsx`）、`sidebar-menu`、`app.tsx` 零 diff；无现行以该断言编号 FL（历史 F-PROD-01 已关闭/T6R已修）；第四次未单用例隔离、不判定为本批产品缺陷、不关闭/不新建 FL；但属 FL-09/FL-20 之外**真实失败**（t54 隔离见下）。
  - **失败④ stock-three-pages（非本批路径）**：`tests/e2e/stock-three-pages.spec.ts:545` **timedOut**（`Test timeout of 30000ms exceeded`；测试33.8s）；第684行应用筛选后 URL show 含 lastMovement 已通过，随后等 columnheader「最近变动」可见至30s超时（Received undefined）；候选 `11f76478..56c3cdff` 对 spec、`features/stock` 零 diff；W1 定义分页 hook 不改「最近变动」内置列逻辑；URL show 已更新说明视图切换应用生效；历史 ledger 有该 spec 其他行（如 FL-21:341）与负载超时记录，但本条不是已关闭/批准例外；不擅自归为 FL/不做隔离复跑，按实际 timedOut 失败记录；属 FL-09/FL-20 之外**真实失败**（t54 隔离见下）。
  - **是否仅 FL-09 例外：否**（4失败含 FL-20+2个非 FL 失败）→ 第四次 L3 未通过；不写全绿、不关闭 FL、不改阈值/不删断言；同 SHA 不重跑、不自动第5次。**t51 列序修复本次实际运行通过**：`tests/e2e/inbound-bucket-lifecycle-ui.spec.ts:89` 本次主套件 `ok 134 … (8.8s)`，第三次列序失败消失；`outbound-bucket-ui.spec.ts` 亦通过。**清理/保护**：test 后 `maozhi_test_*`=[]；主套件临时库 `maozhi_test_1bc630134791b7fb918a0497` main teardown DROP（`main.log`）；目录各测试库由 helper teardown；E2E 后 4313/4314/4312/5175/5176 无监听、仅 4336（PID34328）；无 `.local/e2e-database.json` 指针；外部新 root 运行临时库 `maozhi_test_dd3f3cbd…` 非本次、未杀/未DROP/未计入；未 npm ci/install/git clean/重打 patch；4336 开始前/后/最终 PID34328 同 startTime、health200（`4336-before.txt`、`4336-after-e2e.txt`、`4336-final.txt`）；worktree clean @56c3cdff；主 P13/mine/root 未触碰；未写业务库/固定预览/原验收副本；仅写 `owner-fields-l3-r4/` 与 `l3-report-r4.md`；未合并/推送/发布。
- **t54 定向隔离诊断（verifier，非完整 L3；2026-12-24 19:11–19:41；只写 `l3-r4-isolation-report.md` 与 `l3-r4-isolation/`；未改代码/测试/配置/阈值/台账/验收副本；未合并/推送/发布）**：候选 56c3cdff、诊断前后 tracked clean；contracts Junction、Playwright 3 文件原 hash 未 patch、未重装；初始共享端口被外部 `.local/billing-r2-work` 定向 Playwright（PID36188/40908）占用，未杀/未动；**19:25:47 连续120s无外部e2e/test且端口空闲（`READY_FREE_STABLE_120S`）** 后 19:26:04–19:38:47 顺序执行4条标准 Playwright 命令（workers=1、fullyParallel=false、retries默认0；`--repeat-each=5` 为诊断重复非 L3；未改配置/超时/阈值/断言；无 EADDRINUSE）；19:39:19 外部新全量 test 与本诊断不重叠；最后诊断 e2e-api 临时库 `maozhi_test_ebf526e6e575822cb4d0df50` teardown 清理（外部新 test 创建的3个库未触）。
  - **FL-20** `npx playwright test tests/e2e/b6i4-resize-performance.spec.ts --repeat-each=5`：350.8s、exit1、expected0/unexpected10/flaky0 → **0/10 通过**；4次冷启动 line31 `toHaveCount(50)` rows0 5s超时（错误上下文 Bundling/Umi with MFSU/56%）；6次 longtask line56 失败：inbound `[105,54,62,52,51,52]`（max105）、outbound `[51]`、inbound `[53,53]`、outbound `[65,61]`、inbound 13条 max76、outbound 17条 max97；saves=10、宽度稳定；FL-20 既有 OPEN（ledger:24/44/47），候选该 spec/web-lists 零diff；不关/不改阈值；隔离环境更重、非本批回归。
  - **FL-09** `npx playwright test tests/e2e/list-ux-a-resize.spec.ts --repeat-each=5`：155.0s、exit1、expected0/unexpected10/flaky0 → **0/10 通过**；5次冷启动 line66 rows0 5s超时（Bundling 56%）；5次 longtask line104：inbound **96、115ms**；outbound **90、114、76ms**；FL-09 既有 OPEN（ledger:111等；历史51–61ms），候选零 diff；不关/不改阈值。
  - **sidebar-ia** `npx playwright test tests/e2e/sidebar-ia.spec.ts:353 --repeat-each=5`：141.2s、exit1、expected2/unexpected3/flaky0 → **2/5通过、3/5失败**（pass 48.9s/7.7s；fail 13.5/10.7/11.2s；line369 hint expected0 received1）；失败时页面正常加载（heading 入库记录，非MFSU），前置 hint=0→visible→overflow 通过、滚到底提示未消失（5次中3次持续5s仍1元素）→ **非本批非确定性 flake/时序**；候选 spec/shell（含sidebar-scroll-hint.tsx）/sidebar-menu/app.tsx 零diff；无现行FL（历史 F-PROD-01 已关闭/T6R 78922e50 后8/8）；未修改测试/断言/等待/台账/产品。
  - **stock-three-pages** `npx playwright test tests/e2e/stock-three-pages.spec.ts:545 --repeat-each=5`：116.6s、exit1、expected0/unexpected5/flaky0 → **0/5通过**；run1–4 failed（6.2/7.1/5.8/6.4s）line547 `stock-list` visible 5s超时、error-context DOM 为 Bundling/Umi with MFSU/56%；run5 timedOut 33.65s（30s timeout），trace 显示 stock-list 约82.4s才解析、页面已到 `/stock/query?scope=inventory&show=aging%2ClastMovement` → 已进入视图切换流程但冷启动/慢渲染耗尽30s预算；候选 spec/stock 零diff；该断言无现行FL（同spec有FL-21:341等历史）；不能100%排除基线时序；**环境为主（隔离MFSU冷启动/慢编译/耗时预算）+非本批路径**，非本批确定性产品问题；未改测试/超时/断言。
  - **诊断结论**：四项均非本批问题/路径，无确定性本批缺陷证据；支持用户既定方案——接受既有 OPEN FL-09+FL-20 例外并进入第5次完整 L3 一次（本诊断未运行第5次）。**风险**：sidebar-ia（隔离2/5）与 stock-three-pages（隔离0/5、环境冷启动为主）**不在预接受 FL-09/FL-20 两项内**；第5次若再失败仍按用户规则 L3 未通过，需用户/lead 决定是否登记/接受非本批 flake 或先做测试/环境隔离修复；不得自动第6次。
- **用户决定（2026-12-24，`USER_DECISION_L3_FIFTH.md`）**：第四次 L3 未通过后用户选择「**先定向隔离诊断 4 个失败 spec（不跑完整 L3），若为非本批 flake/基线则接受 FL-09+FL-20 既有例外并批准第 5 次完整 L3 一次**」→ verifier 先只做 4 个失败 spec 的隔离/repeat 诊断（不改代码/测试、不改阈值/不删断言）；确认非本批问题后，**接受既有 OPEN FL-09、FL-20 为例外（不关闭/不改阈值/不写全绿）**，在负载/端口空闲稳定后跑第5次完整 L3 一次；其它失败/再冲突即停，不自动第6次；不合并/推送/发布。t54 已确认四项非本批问题/路径，例外仅 FL-09/FL-20；sidebar-ia/stock-three-pages 不在例外内；若第五次仍出现它们或任何其它失败，L3 仍未通过、另需用户决定；不自动第6次。
- **新最终候选/当前状态**：`933a87ec`→`56c3cdff`（t52 docs，第四次 L3 候选）→ **本 §16.9 所在 t55 docs addendum commit（父 `56c3cdff`）= 新最终候选 SHA**（完整 SHA 见 `.local/evidence/p13-wx/owner-fields-requirements/l3-fifth-closeout-report.md`）；不 amend/reset；提交后 docs 冻结、不再追加（除非 lead 另行授权）。**第四次 L3 未通过是历史事实；t54 诊断完成；第五次完整 L3 已授权、尚未在 t55 执行，待 verifier（t56）在新最终候选 SHA 执行一次**：完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别记录、不短路、`retries=0`/`workers=1`、负载/端口空闲稳定后启动/独立临时库）；失败按治理冻结/归因/隔离、不自动重跑；同 SHA 同条件只允许一次常规 L3；若唯一剩余失败为既有 FL-09/FL-20，按用户批准例外记录原始数字、不写全绿、不关闭 FL、不改 50ms 阈值；若 sidebar-ia/stock-three-pages 或其它失败出现，按规则 L3 未通过、另需用户决定；不得自动第6次；L3 后不改 docs/代码除非 lead 另行授权/新 SHA；结果以后续 verifier 报告为准、不预判。**门 B 仍未通过/部分；性能 V13-23…26 仍 OPEN/部分验证（用户接受实测基线为回归门槛、不派优化）；第三方 v1.6 复核未完成；用户采用未发生；未合并/未推送/未发布；不写 L3 通过/全绿/门 B 通过/采用/可合并/可发布。** t55 仅 docs-only：未改产品/测试/配置/验收副本/DB、未跑测试/E2E/L3；主 P13 仍 `11f76478`+仅 M project.config、mine `11f76478`+docs WIP、root `f1a275c8`（外部并发/其它批，未触碰）未触碰；4336 PID 34328 未触碰；`t3` cancelled。

### 16.10 最终交付/部分验证：第六次 L3 全部套件结果、warm cache、停止重试与残余（2026-12-25；最终收口）

> **性质/最终边界**：append-only 最终收口；不改写 §16.1–§16.9 旧文/旧结论，不把第六次 L3 写成通过、不关闭 FL-09/FL-20、不把部分验证交付写成门 B 通过/采用/可合并。**用户已决定停止完整 L3 重试、按部分验证交付；不再第7次、不再改测试/产品；本 commit 为最终 docs commit，之后不再修改/测试/L3。未合并/未推送/未发布；用户采用/第三方最终复核未发生。** 依据：`owner-fields-impl/{l3-report-r5,l3-report-r6,e2e-instability-root-cause,e2e-instability-analysis,independent-verification-r2,integration-runtime-report,design-review}.md`、`owner-fields-l3-r6/`、`owner-fields-perf/`、`USER_DECISION_L3_STOP_PARTIAL.md`；最终报告 `.local/evidence/p13-wx/owner-fields-requirements/final-closeout-report.md`、`.local/evidence/p13-wx/owner-fields-impl/FINAL_DELIVERY_REPORT.md`。

- **t57/t58 warm cache 与根因证据（ignored 环境；未改 tracked）**：t57 旧 `apps/web/node_modules/.cache` 约 **1,051MB**/MFSU 约 **71MB** 已备份；重建并预热后 `.cache` 约 **613.8MB/warm**（r6 前 1128 files/613.8MB：mfsu 35.9MB/1118 files、mfsu-deps 297.4MB/3 files、bundler-webpack-eager 280.4MB/5 files；`.umi` 31 files/0.3MB；`.umi-production` MISSING 已备份）。contracts 仍 **Junction→worktree `packages/contracts`**；`@wms/api`/`@wms/web` 原普通副本；Playwright ignored 3 文件未打补丁原 SHA（`874C5549…`/`7184DB32…`/`176CED6B…`）；`type:module` 保留；未 npm ci/install/git clean/重装/清缓存/重打patch；r6 后 `.cache` 仍1128 files/613.8MB、`.umi-production`仍MISSING。t58 根因：`reports-aging:373` 90s timeout 是 antd Select 选项点击未提交（UI交互竞态；截图占位未选、r4 13.5s通过）；`stock-buckets:62` 勾选 checkbox 后约5ms即 Escape 关闭 Popover、列状态未提交（r4 19.7s通过）；`stock-three-pages:545` 30s 累计预算过紧（低负载warm repeat3 **3/3 pass，18.1/17.7/18.0s**）；FL-09/20 50ms阈值边际；sidebar hint 时序；**均非本批，W1 未触发（相关路径零diff，无额外请求/慢路径）**。r5 非例外是测试/环境稳定性，不应以继续全量碰绿当作修复；测试稳定化需用户批准/新SHA/新L3，本批未做。
- **第五次 L3（r5；t56；2026-12-24 19:46–23:40 +08:00；候选 `911886ad`）→ 未通过**：单测 1813/1813 pass exit0；目录 38/38 pass exit0；主 **746 passed/5 failed/0 skipped/0 flaky**（751 执行；无端口冲突）。5失败：FL-20 inbound **67/57/52ms**、FL-09 inbound **56ms**（既有OPEN）、`reports-aging.spec.ts:373` **90s timeout**、`stock-buckets.spec.ts:62` 列头「库存层」5s超时、`stock-three-pages.spec.ts:545` **30s timeout**；`sidebar-ia:353` pass 9.0s。**非仅 FL-09/FL-20 例外**→第五次未通过；同 SHA不重跑、不自动第6次；`owner-fields-l3-r5/`、`l3-report-r5.md`。
- **第六次 L3（r6；t59；2026-12-25 07:22–10:38 +08:00；候选 `911886ad`，warm cache；用户批准一次并补充「不要遇到失败就停止了。要全部跑完以后看看有所有的失败。」；全部套件运行到底、不因失败提前终止；只一次、不重跑、不自动第7次）→ 未通过**：执行前后 tracked clean @911886ad；主P13 `11f76478`+仅M project.config；mine未动；root `f1a275c8`只读未触；未 npm ci/install/git clean/清缓存/重装/重打patch；单测前 07:22:42–07:24:44 连续120s空闲稳定（`ports-ready.txt`）、07:24:47起test；单测后08:40:16仅4336、无临时库；E2E前等待外部`.local/billing-r2-work`结束后08:45:43起E2E；窗口08:45–10:37主4313/4314 owner本次PID33036、5176本次PID27748；目录5175/4312 owner本次PID30556/38656；`external-during-test.log`该窗口端口owner仅这4个本次PID；`e2e-api.log`临时库`maozhi_test_b8b160a44be0c02b…` ready/seed/listen 4313/请求200；**无 EADDRINUSE/ECONNREFUSED、无外部进程被杀**。
  - **完整 `npm run test`**：**exit=0；tests 1813 / pass 1813 / fail 0 / cancelled 0 / skipped 0 / todo 0；elapsed 4529.0s**（07:24:47.191→08:40:16.201；duration_ms 4528455.6356）；`owner-fields-l3-r6/npm-test-full.log`（约2.9MB）、`npm-test-full.summary.txt`；测试后`maozhi_test_*`=[]。
  - **完整 `npm run test:e2e`**：**exit=1；elapsed 6670.5s（111.2min；08:45:43.846→10:36:54.312）**；**目录套件 exit=0、passed=38/failed=0/skipped=0/flaky=0（约765.1s）**；**主套件 exit=1、passed=746/failed=5/skipped=0/flaky=0（`Running 751 tests using 1 worker`；751全部真实执行；duration 5904721ms≈5904.7s/98.4min；expected746/unexpected5/skipped0/flaky0/errors[]）**；runner `总结果：失败（失败套件：主套件）；失败不短路，后续套件已执行；总退出码=1`；证据 `owner-fields-l3-r6/e2e-full.log`、`e2e-full.summary.txt`、`e2e-artifacts/report.json`、`all-failures.json`、`e2e-artifacts/suites/{main.log,catalog.log,catalog.json,summary.json}`、`e2e-artifacts/e2e-api.log`；5失败目录的trace/screenshot/error-context在`e2e-artifacts/main/`（另有4个通过hover-tooltip截图目录）。**主套件exit1 → 完整E2E未通过 → 第六次L3未通过；不写E2E通过/全绿。**
  - **5失败**：① **FL-20（既有OPEN，已接受例外）**：`b6i4-resize-performance.spec.ts:27` 第56行 `duration>50`：inbound **74/51/52/64ms**（测试43.751s）、outbound **51/55/52/54ms**（测试44.757s）；`E2E_FLAKE_LEDGER:24/44/47` 等既有OPEN；候选 `11f76478..911886ad` 对 spec/web-lists 零diff；不关闭/不改50ms阈值/不删断言。② **FL-09（既有OPEN，已接受例外）**：`list-ux-a-resize.spec.ts:50` 第104行：inbound **57ms** + outbound **57ms**；`E2E_FLAKE_LEDGER:111` 等既有OPEN；候选零diff；不关闭/不改50ms阈值/不删断言。③ **`list-column-fixing.spec.ts:56` timedOut 30.331s（非例外；既有列设置hover操作时序flake）**：列设置弹层行「入库单号」点击移右图标 `.anticon-vertical-align-bottom` 时元素 `not stable`→`not visible`（hover操作图标一直不可点），Playwright重试定位 **49次** 后30s timeout（测试约30.3s）；候选对 spec/列设置路径零diff；r3–r5同用例 **10.0/10.4/10.1s 通过**；**既有交互时序flake、非本批、非确定性；不在用户接受的FL-09/FL-20例外内；未隔离**；不关闭/不归为已批准FL；按真实timeout记录。**是否仅 FL-09/FL-20 例外：否** → 第六次L3**未通过**；不写全绿/不关闭FL/不改阈值/不删断言；不自动第7次。
  - **warm cache 积极效果**：r5三个非例外本次全部通过——`reports-aging:373` **11.1s pass**、`stock-buckets:62` **15.3s pass**、`stock-three-pages:545` **23.0s pass**；`sidebar-ia:353` **5.9s pass**；t51 `inbound-bucket-lifecycle-ui:89` **8.7s pass**；无MFSU冷编译失败；主5904.7s/目录765.1s均低于r5（6155.0s/852.0s）。**FL-09/FL-20阈值flake未消失（本次双向触发），并新增`list-column-fixing`交互时序失败。**
  - **清理/保护**：临时库清（主临时库`maozhi_test_b8b160a44be0c02b…`由teardown DROP、目录各库helper teardown；结束`maozhi_test_*`=[]）；4336 PID34328/startTime/health200未变；主P13/mine/root未触碰；worktree clean @911886ad、HEAD不变；warm cache未破坏；未写业务库/固定预览/原验收副本/4336；仅写`owner-fields-l3-r6/`与`l3-report-r6.md`；未合并/推送/发布。
- **用户决定（2026-12-25，`USER_DECISION_L3_STOP_PARTIAL.md`）**：**停止完整 L3 重试；按部分验证交付**。已用6次完整L3均未全绿、不自动第7次；不再修/改测试/产品（保持候选tracked内容+仅追加收口docs）；不合并/不推送/不发布；用户采用/第三方最终复核未发生，等待后续决定；所有残余/OPEN如实记录。
- **最终交付状态（部分验证交付；不写 L3 通过/全绿/门B通过/采用/可合并）**：① **实现完成**：v1.3–v1.6 实现链至 `8c7d2353`（`ddff03bc`→`02dfecb7`→`786c60c6`→`567e1f86`→`ef524962`→`7dcf6247`→`74200708`→`d7859c23`→`da8fc584`→`5eaa6d71`→`9cfaa38e`→`8c7d2353`；基线`11f76478`）；② **独立功能验证 R2 pass（仅功能）**：666/0（miniapp 46文件563 + Web 3文件20 + API 19文件83；F-01…F-04关闭；`independent-verification-r2.md`；不等于门B/完整L3/性能/真机/采用）；③ **运行态/DevTools/API矩阵**：隔离4391+合成库、390×844/320×568、**53张PNG**（390 30/320 23）、逐页raw、API矩阵首轮82项73 PASS+9脚本期望错误经补充复验11/11 PASS、SQL/EXPLAIN/延迟（`integration-runtime-report.md`、`owner-fields-isolated/`）；④ **designer pass**：独立设计/体验复核pass，D-01（medium acceptable deviation，选件重首屏层级）、D-02/03/04（low：提示内边距、命中行重复、对象前缀重复）为非阻断residual；用户截图闭环（发货详情商品编码002/003、UUID不显示、搜索002命中2/5、UUID全文0/5）；动态字段多页可见；此结论≠门B/完整L3/可合并/采用；⑤ **性能 V13-23…26 OPEN/部分验证**：用户已接受实测基线为回归门槛、不派优化；PERF-01/02/03非阻断findings；V13-23总SQL数偏高（投影flat）、V13-24 EXPLAIN代表性证据（非逐条真实SQL）、V13-25 docs关键字/全量分页延迟偏慢（p95 499ms等）、V13-26方法与原始结果已记录；不签门B pass；⑥ **完整L3未通过**：六次完整L3尝试均未全绿（r1 `e08e086e` 单测1813/1812/1 fail基线测试漂移+E2E 0收集/ESM环境；r2 `ff1caf83` 单测通过、目录38/38、主0/751全部失败因共享端口EADDRINUSE/环境；r3 `ff1caf83` 单测1813/1813、目录38/38、主749/2（列序测试漂移+FL-09）；r4 `56c3cdff` 单测1813/1813、目录38/38、主747/4（FL-20、FL-09、sidebar-ia、stock-three-pages）；r5 `911886ad` 单测1813/1813、目录38/38、主746/5（FL-20、FL-09、reports-aging、stock-buckets、stock-three-pages）；r6 `911886ad` 单测1813/1813、目录38/38、主746/5（FL-20双向、FL-09双向、list-column-fixing非例外）；报告`l3-report.md`、`l3-report-r2.md`…`r6.md`与`owner-fields-l3*/`均保留）；⑦ **门B未全过**；⑧ **第三方最终复核/用户采用未完成**；⑨ **未合并/未推送/未发布/未预览重建**。
- **残余/OPEN/未验证（不得当作完成）**：性能 V13-23…26 OPEN/部分验证、PERF-01/02/03非阻断、未派优化；未测/未覆盖：W1性能专项、旧库迁移/兼容专项、DB错误专项、DevTools失败/慢响应态、320几何专项、真机/微信生产验收（模拟器≠真机）；designer D-01…D-04 residual及未实拍项；F-05 docs已记/仅docs；`list-column-fixing.spec.ts:56`非例外timeout未修复/未隔离/未关闭；`sidebar-ia`既有非确定性hint时序（无现行FL）；FL-09/FL-20保持OPEN、不关闭/不改阈值；reports-aging/stock-buckets交互竞态、stock-three-pages累计预算为既有测试/环境背景未修改；第三方最终复核/用户采用未完成；未合并/推送/发布。
- **最终候选/保护**：**本 §16.10 所在 t60 docs addendum commit（父 `911886ad`）= 最终候选 SHA**（完整见 `final-closeout-report.md` 与 `FINAL_DELIVERY_REPORT.md`）；不 amend/reset；**最终 docs commit，之后不再修改/测试/L3**；仅 `git add` 本任务7个docs；t60 docs-only未改产品/测试/配置/验收副本/DB、未跑测试/E2E/L3；prototype clean @911886ad（提交前）；主P13仍`11f76478`+仅M project.config（`f4285f64…0ea35e`）、mine `11f76478`+docs WIP、root`f1a275c8`外部并发未触碰；4336 PID34328/startTime/health未触碰；原验收副本/业务库/固定预览未触碰；未合并/未推送/未发布/未预览重建；t3 cancelled。
