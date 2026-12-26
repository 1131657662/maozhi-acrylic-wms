# P24 多货主条码目录与全页管理（规格）

> **状态（2026-12-18 W0 requirements，T1，docs-only）**：用户已确认“按建议确认并开始 P24”；本文件登记已确认合同与实施目标，**不写实现完成、验收通过、构建通过或 L3 通过**。基线 `master`/HEAD `06d64be3`（P23 合并提交）；分支 `codex/p24-barcode-catalog`；主工作区；唯一迁移 **062**（P24 后 124 文件 / 62 组 / 最新 062）；路由/侧栏/权限点计数保持 **40 path / 15 hideInMenu / 侧栏 23 / 报表分析 7**（不新增路由/侧栏/权限点）；角色仅 `admin` / `operator`。
> 依据：用户 2026-12-18 确认；[`.local/evidence/p23/barcode-catalog-development-handoff-prompt.md`](../.local/evidence/p23/barcode-catalog-development-handoff-prompt.md)、[`barcode-catalog-redesign-proposal-v4.md`](../.local/evidence/p23/barcode-catalog-redesign-proposal-v4.md)、[`barcode-catalog-redesign-review-v3.md`](../.local/evidence/p23/barcode-catalog-redesign-review-v3.md)、V4 原型/验证仅作界面意图参考；`DECISION_LOG` P24-1…P24-19（旧行 P23-6、P23-23、P53-6/10/15/16 已按范围标“已废弃/由 P24-x 取代”）；现状见 `P5_3_SPEC` §6、`CATALOG_PAGE_SPEC` §18/§19。
## R1 生效补充（2026-12-20；R04 校验结果失效与 D3 work-list 兼容）

> 本节由 R1-W0 写入；仅补充 R1 涉及条款，不改 P24 目录模型/发布门禁/历史结论（旧文保留）。

- **R04（先复现再判定）**：导入规则/模板文件的校验结果必须绑定**当前文件身份**（文件 id/哈希/选择序号）与**请求序号**；更换或删除文件后旧校验结果立即失效，迟到响应（旧请求序号）不得把结果写回或重新启用“应用”动作；应用前再次核对当前文件与校验结果一致。失败保留证据与风险说明，不直接关闭。
- **F16/F17 D3 work-list 兼容**：P13-WX 已在其分支为作业项输入增加实际桶 `bucket`（`batchId/grade/pieceWeightGrams`）并按 D3 校验；R1 不回退该规则/字段；R1 将 work-list 四条写路径请求上限归 `workList=1MiB`（1,048,576B）作为 P13-WX D3 合并兼容预留——按 P13 实际 `workListSaveInputSchema` 合法 200 条 `replace`（entryMethod=select 无 barcode、unitWeightGrams=bucket.pieceWeightGrams、bucket 必填、reason≤200、clientKey≤80、expectedTrip* 在顶层）控制字符最坏构造 519,393B（verifier 同口径 454,837B；旧 256KiB 会拒绝），add 合法构造 202,037B；R1 基线尚无该 D3 schema，不改 P13。实际桶身份与库存扣减权威仍在 Web 确认/更正（`REQUEST_LIMITS_SPEC` §2/§4/§6）。R1 不改 P24 目录发布/条码解释/历史快照规则。
- **状态**：R1 已实现（`5aa11bc6` R04、`5fb20019` workList/契约）、t17/t19 独立验证通过、t24/t33 评审 pass；R24-L2 边界与 workList 1MiB 合并兼容预留见 [R1_ACCEPTANCE.md](R1_ACCEPTANCE.md)。

> 配套：验收与 A01–A33 追踪 [P24_ACCEPTANCE.md](P24_ACCEPTANCE.md)；批次 [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) P24；治理 [TEAM_TEST_GOVERNANCE.md](TEAM_TEST_GOVERNANCE.md) §30；需求记录 `.local/requirements/p24-barcode-catalog.md`。
> **本文件只登记合同；不自动 merge/push/重建预览/应用迁移；不启动生产、实体设备验收或小程序新增页面；不继承 P23 FL 例外。**
>
> **2026-12-19 收口状态（t10，docs-only）**：P24 实现、F-01…F-11 整改、t32 复评 **pass**（`.local/evidence/p24/review-r2.md`）、t9 设计理念审计 **pass**（principle gap 0；R-01 low 残余；AD-03/04/05 acceptable deviation；`.local/p24-visual-audit.md`）与 t30 最终 L2 全通过（API 151/151、Web 45/45、迁移 5/5、impact 18/18、目录 38/38、主 17/18→p5-3 7/7、stock-as-of 1/1）已登记；A01–A35 状态见 `P24_ACCEPTANCE` §2/§8.6（A26/A27 设备现场残余不阻断）。**最终候选（含 closeout docs）尚未创建，完整 L3 待 t11；不写 L3 通过/全绿/可合并**；未 merge/push/重建预览/应用迁移；真实单位/A 列/136 组对照/目录货主仍待用户确认。详见 `P24_ACCEPTANCE` §8.6。

---

## 1. 范围、不变量与不做项

### 1.1 范围

| 模块 | 范围 | 主要落点（以实际调用链为准） |
|---|---|---|
| ① 四级模型与规则 | 货主独立、版本化导入规则；来源商品组；系统商品；目录条码；规则确认/等价与失效 | `apps/api/src/features/catalog/**`、`packages/contracts/src/catalog*.ts`、迁移 062、`apps/web/src/features/catalog/**` |
| ② 文件接入 | XLSX（主）/CSV（兼容）/明确规则的 TXT；解析预览、错误定位、安全限额；旧 `whitespace_txt_v1` 兼容上传路径 | `catalog/parse*.ts`、`catalog/upload*.ts`、`packages/contracts/src/catalog*.ts`、Web 导入章节 |
| ③ 来源组映射与模板 | 来源组显式映射、唯一候选批量确认、复用/冲突/失效、XLSX/CSV 模板上下文、校验预览→应用通过项两步、错误补丁 | `catalog/**`、Web 来源商品对应/模板章节 |
| ④ 候选/版本/发布/纠错 | 候选服务端持久化与修订、恢复、全量/增量、参考/商品扫码可用双发布态、纠错新版本、哈希/差异/历史 | `catalog/{upload,publish,abandon,rebuild,diff,hash,legacy,source}.ts`、迁移 062、契约、Web 管理全页 |
| ⑤ 扫码/件重桶/设备 | 在线扫码校验、订单改品、同品多行、件重桶、PDA 离线/回传冲突、同 UUID 改正文、设备 manifest=货主当前目录、临时换规格；Web/共享 API/PDA/小程序同口径 | `features/scan/**`、`scan-workbench/**`、`outbound/**`（校验/读模型）、`apps/pda/**`、`apps/miniapp/**`（相关服务，不新增页面） |
| ⑥ Web 全页 | `/catalog?manage=1` 主内容区全页（替代 960 抽屉）；查询 B 保持；1440/1280；权限/空错加载/键盘/焦点 | `apps/web/src/features/catalog/**`、`CATALOG_PAGE_SPEC` §20 |
| ⑦ 测试/文档/评审 | 契约/OpenAPI 同步；A01–A33 追踪；迁移演练；L0/L1/L2；独立验证/评审/设计审计；最终候选一次 L3 | `tests/e2e/catalog*.ts`、`p5-3-owner-capability-catalog.spec.ts`、`tests/e2e/impact-map.json`、`docs/*` |

### 1.2 必须守住的不变量

- **计数与路由**：40 path / 15 hideInMenu / 侧栏 23（2/2/6/7/3/3）/ 报表分析 7 不变；**不新增/删除路由（含隐藏）、侧栏/菜单组、权限点、角色**；管理全页仍用 `/catalog?manage=1`；角色仅 `admin` / `operator`。
- **库存与事实**：目录、扫码、手输条码、件重桶选择、发布、纠错都不直接写库存/流水/单据实发；Web 明确确认的实发才走现有库存/流水/审计事务；负库存禁止；扫码记录 UUID 与正文不可变；重试保留原 UUID/正文；不静默丢弃离线/冲突记录；不迁移历史单据、不重算历史库存/已确认实发。
- **条码不透明**：完整条码 1–80 位可见非空白字符串，区分大小写、保留前导零、不截断、不做前缀/后缀/大小写/全半角归一、不按条码前几位推断商品。
- **映射正确性**：一个货主内一个完整条码在某目录版本只对应一个系统商品；最终目标必须是**同货主唯一、有效的系统商品**；不自动建商品/批次/库存；条码身份不建立件级追溯、不扩展标签打印。
- **发布**：整版/合并快照原子切换；`baseVersionId/baseRevision` CAS；发布门禁、幂等重放、失败不覆盖当前目录、候选不生效期间扫码仍用当前版；参考发布与商品扫码可用发布都不得绕过结构/重量/重复码/旧码冲突/设备发布门禁。
- **权限**：沿用 admin/operator 双角色与既有矩阵（见 §8.3）；不新增角色/权限点/多级审批；`operator` 403 零写入。
- **安全与数据**：真实样本只读（不写开发样本库/常驻预览库/生产、不向样本库造数）；不配置生产；不改 warehouse 系统；不引入新 UI 库/字体/依赖；界面业务中文、不显示库值/UUID/内部 ID/追踪号/货主编码；秘密与 `ref` 内部标识不进 DOM/导出/日志/错误提示。
- **测试与证据**：子批只 L0/L1/L2；最终候选一次完整 L3（§16）；证据只落 `.local/evidence/p24/**`、`.local/p24-*ledger.md`（不进 Git）；不继承 P23 FL 例外；L3 通过 ≠ FL 关闭 ≠ 可合并。

### 1.3 明确不做项

| 不做 | 说明 |
|---|---|
| 小程序新增扫码/选桶页面 | 本批不新增小程序页面/导航；只做与既有相关服务口径一致的数据/接口路径；离线选桶页面为残余 |
| PDA 新增离线选桶页面/大改版 | 只做目录 manifest（货主当前目录）、离线校验/回传冲突/同步时间/临时换规格相关路径；不新增独立选桶页 |
| 生产、实体设备验收、现场业务验收 | 不配置生产；模拟器/自动化 ≠ 现场验收，实体设备未验证不得写现场通过 |
| 自动 merge / push / 重建预览 / 应用迁移 | 均需用户另行明确批准；本批不执行 |
| 新角色/权限点/多级审批/多租户/RBAC | 仅 admin/operator；多货主是货权维度 |
| 新路由/隐藏路由/侧栏/菜单组 | 管理全页在 `/catalog?manage=1` 内；不新增 B9/打印配置 |
| 历史 ERP 单据迁移、未完成单据承接、历史库存/已确认实发重算 | 红线不变 |
| 自动创建商品/批次/库存桶；件级追溯/标签打印/计费 | 红线不变 |
| 新 UI 库/字体/整套设计系统/自写壳替代官方能力 | 沿用 React 19.3.1/Umi Max 4.7.3/antd 6.7.0/ProComponents 3.1.15-9/icons/theme token |
| 继承 P23 FL 例外 | FL-09/FL-20 等保持 OPEN；若最终候选仅剩需豁免项须用户针对 P24 候选明确批准（原始数字、不写全绿、不关 FL） |
| 真实样本业务发布/真实映射率宣称 | 缺单位/A 含义/商品清单，不猜；只读核验 + 合成数据自动化 |
| 设计稿像素级返工、为截图改测试基础设施、向样本库造数 | 禁止 |
| 旧规格与现状冲突之外的无关模块改造 | 出库/库存/报表/系统管理等不扩范围 |

---

## 2. 已确认口径总表

| # | 已确认口径 | 决策 | 落点 |
|---|---|---|---|
| C1 | 范围与发布单元：P24 多货主条码目录与全页管理；单一合并候选/发布单元；迁移 062；不自动 merge/push/预览/应用迁移 | P24-1 | §1、§16、§17 |
| C2 | 管理目录由 960 抽屉改为**应用主内容区全页**，沿用 `/catalog?manage=1` | P24-2 | §15、`CATALOG_PAGE_SPEC` §20 |
| C3 | 四级模型与来源组显式映射取代“仅商品编码列”；条码不透明、不按前缀推断 | P24-3/P24-4 | §3、§6 |
| C4 | XLSX（主）/CSV（兼容）/明确 TXT；旧 `whitespace_txt_v1` 保留兼容上传路径 | P24-5 | §4、§13.2 |
| C5 | 重量十进制定点、正整数克、精确 100 克、不舍入；单位按货主规则确认 | P24-6 | §5 |
| C6 | 模板硬上下文绑定货主+合并后完整来源快照+来源键定义+模板版本（+模板记录）；模板生成时候选修订仅作上下文信息，校验记录 `base_revision`、应用要求修订一致（否则 409 重新预览）；校验预览→应用两步原子；同一快照/键定义/模板版本下错误补丁可重新校验再应用 | P24-7 | §7 |
| C7 | 候选服务端持久化/修订/恢复；状态机；幂等与并发；禁止最后写入覆盖 | P24-8 | §8 |
| C8 | 全量删除与增量合并；发布完整性按合并后完整目录校验 | P24-9 | §9 |
| C9 | 双发布态：参考发布 / 商品扫码可用发布；未映射不得成为有效扫码项 | P24-10/P24-11 | §10 |
| C10 | 管理员纠错：复制新候选、原因、影响预览、正常门禁发布、旧版/旧正文不变；待核对可判定 | P24-11 | §10.3 |
| C11 | 扫码/订单改品/同品多行/件重桶/离线/同 UUID 改正文/临时换规格规则；不写库存 | P24-12/P24-13 | §12 |
| C12 | 哈希/差异/历史快照含最终商品身份；原文件与语义/来源快照摘要分开 | P24-14 | §11 |
| C13 | 权限：仓管员上传/准备候选与候选内映射草稿；管理员发布时确认全局映射与记忆；发布/纠错/放弃/重建/复制旧全局/规则确认仍 admin；不新增角色/权限点/多级审批 | P24-15 | §8.3、§14.3 |
| C14 | 迁移 062 新表/列/索引；兼容旧能力配置；旧版本/事实/库存零改动；down 守卫 | P24-16 | §13 |
| C15 | 测试治理 §30：L0–L3、不继承 P23 FL、旧断言按新规格显式改写、A01–A33 追踪 | P24-17/P24-18 | §16、`P24_ACCEPTANCE` |
| C16 | 真实样本只读核验；缺单位/A 含义/商品清单不猜；只影响真实规则/业务发布 | P24-19 | §17 |
| C17 | 明确不做：小程序新增扫码/选桶页；生产；实体设备验收；自动 merge/push/预览/应用迁移；不继承 P23 FL 例外 | P24-1/P24-18 | §1.3 |
| C18 | **商品编码语义（用户 2026-12-18 澄清）**：`master_products.code` 非内部 UUID 时是真实商品编码（003/011/014 等），`external_code` 为外部/业务编码；库存综合搜索新增字段键 `productCode`（商品编码，固定可见可用、不因货主能力字段配置隐藏、只匹配非内部 UUID 真实商品编码、不匹配内部 UUID/货主编码）；目录映射支持系统商品编码候选/模板目标并进入 `product_code_snapshot`；不按条码前缀、不改同货主；旧“不匹配内部 code”表述由 P24-20 更新（历史保留） | P24-20；P24-4/P24-7/P24-14/P24-16 指针 | §6/§7/§11/§13/§14/§17；`P19_SPEC` §4.5/§5.2 |

---

## 3. 四级模型与来源商品组

### 3.1 四个对象（分别保存，版本各自独立）

| 对象 | 身份范围 | 保存内容 | 用途 |
|---|---|---|---|
| 导入规则 `catalog_import_rules` | **货主 + 规则版本** | 格式/工作表/表头/编码/分隔符/列角色、重量单位、字段规范化（仅描述字段已确认空白处理）、来源键定义、备注、状态、操作者/时间 | 决定如何解析该货主文件、如何形成来源键 |
| 来源商品组 | **货主 + 来源键定义 + 结构化字段值** | 来源键（含字段身份/边界/空值语义）与摘要、显示用来源字段值、首次出现版本 | 多条码共享一次商品对应；映射记忆与复用单位 |
| 系统商品 `master_products` | **同货主内稳定商品身份（`product_id`）** | 完整品名、规格/型号、外部编码、状态；货主归属 | 最终映射目标（必须唯一、有效、同货主）；展示完整品名+规格/型号 |
| 目录条码 `catalog_entries` | **货主 + 完整条码 + 目录版本** | 条码、来源字段快照、参考重量（原值/单位/克）、来源组键、商品归属与商品名/规格/外部编码快照、映射来源、来源行号 | 查询、参考、扫码校验依据 |

- 目录当前版 `catalog_owner_heads`、旧全局 `catalog_legacy_head`、原文件/来源快照、规则、来源键定义、候选修订、单据计划、设备作业各自有版本维度；**不用一个“最新版本”替代所有历史上下文**；规则更新不重新解释旧候选/旧版本/旧单能力版本。
- 来源商品组不是“商品族”：最终关系到完整系统商品；来源名称别名只用于搜索与形成候选。

### 3.2 来源组如何形成

1. **有稳定商品编码**：可使用该字段作为来源键字段之一（不解析编码含义；随机但长期稳定、同货主内唯一可用；每包变化/每次变化的值不能代表商品）。
2. **无编码**：用品名/规格/型号/描述等能区分商品的字段组合（如中新样本暂用来源品名 B + 来源描述 A → 136 组）；字段由货主规则显式确认。
3. **不加入商品身份**：重量、条码、行号、发货日期等变化字段；批号/等级默认作其他业务属性保留来源列与资料用途，不自动建批次/库存、不默认加入商品身份。
4. **保存原值**：规范化规则由货主确认并版本化；首版只对**描述字段**做已确认的空白处理，**条码不套用描述规范化规则**。
5. **结构化键**：区分字段身份、空值、空字符串、字段边界，禁止简单用分隔符拼接字符串（避免键碰撞）；来源键摘要规范化由来源键定义版本决定；键定义变更产生新键，旧组键保留历史。

### 3.3 来源组与商品候选（首次/歧义/无候选）

- 稳定编码精确唯一命中 → **首次唯一候选**（须明确批量确认；看到每组完整目标）。
- 名称/规格/型号精确唯一命中 → 首次唯一候选（同上）。
- 名称相似/多个候选 → 待处理（搜索完整商品或组级模板）。
- 同码历史归属与本次目标不同 → **归属冲突**：普通更新阻断，转纠错或修文件。
- 旧组目标停用/不属于当前货主 → **对应失效**：重新核对，禁止静默换商品。
- 同组已有条码全属同一商品可作为新码候选依据，但新来源键未确认仍须首次确认；同组已有码指向多个商品 → 明确显示“当前字段不足以区分商品”。

---

## 4. 文件接入、格式、安全与限额

### 4.1 支持格式

| 格式 | 解析要求 | 用户操作 |
|---|---|---|
| **XLSX（主）** | 选工作表、确认有无表头、按列角色读取；以 XML/受控解析读取单元格原始值 | 列名或 A/B/C 位置配合样例；条码按文本 |
| **CSV（兼容）** | 确认编码（UTF-8/GB18030 等）与分隔符，按标准引号规则解析；覆盖引号、逗号、换行、空单元格、字段换行、重复表头、空文件、结构错误、未闭合引号 | 预览含特殊字符的字段；错误定位原行 |
| **TXT** | 仅使用**已明确的货主解析规则**：真正分隔符或可靠字段边界；`whitespace_txt_v1` 仅作兼容路径（§13.2）；不按任意空格拆商品描述 | 无法识别时定位原行 |
| 旧式宏/不支持格式 | 拒绝（中文错误）；不执行公式/宏 | — |

- **兼容**：既有 `owner_capability.catalog` 配置（`whitespace_txt_v1`/columns/weightUnit/productCode/enabled）在货主未建新规则时继续作为兼容上传路径；新流程优先使用版本化 `catalog_import_rules`。旧候选/旧版本保留其 `capability_version_id` 与解析配置，不重新解析。
- 中新样本：`sku.txt` GB18030、整段描述可保留为一个来源描述字段（仍按完整描述组映射）；`sku.xlsx` 4 列无表头（A 描述/B 品名/C 条码/D 重量）示例可经规则确认后读取；不固定其他货主格式/列数/商品名/分组。

### 4.2 条码与单元格安全

- 条码单元格**按文本读取**；保留前导零、大小写、原有字符；Excel 已破坏前导零/长整数精度时不恢复、不猜测补零，错误说明回原始数据。
- **公式单元格不执行、不把缓存值当可信条码/重量**；提示转为确定文本/数值后导入。
- 拒绝旧式宏文件/不支持格式；服务端限制并由常量定义：文件大小、行数、解压后总大小（ZIP 膨胀比/上限）、工作表数、单元格数、处理时间；超限中文错误（行/限额/原因），不在前端加载全量规避。
- 导出（错误清单/模板/差异/导出）处理电子表格**公式注入**（可逆编码、保留可核对原值、不改变来源身份）；技术转义不改来源键/条码身份。
- 解析、分组、校验、差异、模板校验、分页都在服务端；来源组与条码详情分别分页，只返回当前页，商品候选批量查询；避免每条码一次查库/一次性渲染大表。

---

## 5. 重量与单位

- **十进制字符串/定点解析**；保存原值（字符串）与已确认单位（`kg` / `g` / `t`）；换算后必须是**正的整数克**且为 **100 克整数倍**；禁止浮点近似/四舍五入制造合格重量。
- 示例：`300.5 kg`=300,500 g 合格；`300.55 kg`=300,550 g 精度不合格报错；`300500 g` 合格；`0.3005 t` 合格；单位未确认不换算、保留草稿、**参考/商品扫码可用发布均拒绝**。
- **单位未确认（`rule.weightUnit=null`，2026-12-18 t17 口径）**：允许按规则上传解析为**候选草稿**，不拒绝导入；条码/来源字段/原始重量字符串按文本保存；仅校验原始重量语法（正十进制、非零、无负号/科学计数法/千分位、≤64 字符）；**不换算、不猜单位、不判 100g 精度**（100g 精度仅在单位确认为 kg/g/t 后判定）；`catalog_entries.raw_weight_value`/`raw_weight_kg` 保留原文，`weight_grams`/`weight_tonnes`/`weight_unit` 为 NULL，`source_group_key`/`source_fields_json` 正常；语法非法/零/负重量仍拒绝导入（错误清单定位行/列/原因）；候选详情/来源组/映射草稿/模板生成/校验/应用仍可用。
- **单位确认路径**：`admin` 新建同来源键规则版本并设 `weightUnit` → `activate`（仅单位/配置变化而来源键定义未变时需 `confirmEquivalent` 等价确认，保留映射）→ `POST /catalog/versions/:id/rebuild` 按当前生效规则重新解析原文件并换算克重（或重新上传）→ 重新核对/映射 → 正常发布门禁；**旧草稿/旧版本保留不改写**（其规则失效表现为 `CATALOG_RULE_INACTIVE`）；不自动换算旧草稿。
- 单位首次确认后保存到货主规则（版本化）；结构漂移/明确单位冲突/规则变化时重新确认；日常不重复填。
- 分别显示：**数量语法有效 / 单位已确认 / 精度合格**（三种状态不同）；语法非法/零/负重量阻断导入；无法精确 100g 在单位已确认后阻断校验与发布；单位未确认时只阻断发布（不判精度）。
- 扫码参考重量不用于按统一件重推算入库，不自动等同库存件重桶；参考重量只作预填/核对，不参与库存计算。

---

## 6. 来源键与映射复用矩阵

| 情况 | 系统处理 | 操作者需要做什么 |
|---|---|---|
| 同货主、同来源键定义、同完整值，目标仍有效 | 复用已确认映射 | 查看汇总，无须逐组重选 |
| 同组新增条码，目标未变化 | 整组继承已有商品 | 核对新增数量 |
| 新来源组、稳定编码精确唯一命中 | 列为首次唯一候选 | 批量确认，看到每组完整目标 |
| 系统商品编码（`master_products.code`，非内部 UUID，如 003/011/014）或外部编码（`external_code`）精确唯一命中 | 列为首次唯一候选（`code_exact`） | 批量确认，看到每组完整目标 |
| 编码命中与名称/规格命中指向不同商品（或任一类命中不唯一） | 歧义组 `status=ambiguous`（候选 2 个、不自动选、`product`/entries `product_id`/mapping 均为 null，`candidateReason=null`）；与旧映射/旧码归属冲突组 `status=conflict`（不自动映射；readiness/publish 报 `CATALOG_CORRECTION_REQUIRED`，F-08） | 修正来源或补区分字段 |
| 名称/规格精确唯一命中（含空规格精确匹配） | 列为首次唯一候选（`name_model_exact`） | 同上 |
| 名称相似/多个候选 | 待处理 | 搜索完整商品或填组级模板 |
| 同码历史归属与本次目标不同 | 归属冲突 | 普通更新阻断，转纠错或修文件 |
| 旧组目标停用/不属于当前货主 | 对应失效 | 重新核对，禁止静默换商品 |
| 商品改名/改外部编码，内部商品身份未变 | 保留稳定关系，更新当前展示 | 历史版本保留当时展示快照 |
| 仅文件列位置/表头改变，字段角色/取值未变 | 明示规则变化，验证来源键等价 | 管理员一次确认规则等价，可保留映射 |
| 分组字段/字段含义/规范化规则改变 | **只读预演** `GET /catalog/import-rules/{ruleId}/key-impact?ownerCode=`：以当前已发布 head 旧键组（`source_group_key`；无 key fallback `legacy:<barcode>`）按目标规则重算新键，返回 splits（1 旧组→多新键）/merges（多旧组→1 新键）/safe/conflict/unmapped/unmappable 计数（按条码数）与 conflicts（最多 200 条；无 `source_fields_json` 整组 `unmappable` 不猜测）；冲突原因 `product_conflict`/`mixed_mapping`/`invalid_target`/`existing_memory_conflict`；无已发布 head → `currentVersionId=null` 计数 0；不写映射/不改目录。**`activate` 扩展 `confirmKeyMigration`（默认 false）**：未确认仍可启用但不迁移（skippedGroups/Barcodes=safe；旧键记忆保留）；确认时在同一事务仅对安全新组写 `catalog_group_mappings`（`source_key_sha256`=新键、`source_key_json`=目标新键定义、`mapping_source='key_migration'`、`confirmed_version_id`=当前已发布 head version_id、`confirmed_by`=操作管理员、`mapping_status='confirmed'`、upsert），冲突/无映射/不可计算组不写；不删旧键记忆、不自动套用、不跨货主/停用、不按条码前缀；返回 `mappingImpact.staleCandidates` 与 `keyMigration{...}`；审计 `catalog.rule.activate` after 含 `keyMigration`；幂等（`confirmKeyMigration=true` 纳入幂等输入）（P24-21/F-05；`catalog-p24-key-migration.test.ts` 3/3） | 预览后由管理员决定是否 `confirmKeyMigration` 批量确认迁移安全组，不自动套用 |

- 映射记忆（`catalog_group_mappings`）按 **货主 + 来源键摘要** 记录已确认商品与确认来源/版本/人/时间；**全局映射记忆只在管理员发布时确认写入**（§8.3）；仓管员在候选内的映射只是草稿（`catalog_candidate_group_mappings`），不改变记忆。
- 目标停用/跨货主/不唯一/两种定位矛盾 → 分项拒绝，不回落到名称相似项；命中其他货主商品整版/该组拒绝（不允许跨货主污染）。
- 旧全局 legacy 只读：不继承旧商品归属、不自动重映射、不用于新上传/当前归属；显式复制为货主候选时 `product_id`/`source_product_code` 保持为空。
- 空目标表示“这次没填”，**不清空已有映射**；清空映射必须独立明确操作并展示影响（admin）。
- **商品编码语义（2026-12-18 用户澄清 / `P24-20`）**：`master_products.code` 在非内部 UUID 时是**真实商品编码**（如中新 003/011/014），内部 UUID 表示未赋业务编码（界面/导出显示 `—`、不参与匹配/不展示；**候选组/候选商品摘要 `catalogProductSummarySchema.code` 改为 nullable——内部 UUID 时为 null，前端按占位 `—` 展示**）；`external_code` 是**商品外部编码/业务编码**（可空；中新样本为 NULL），两者不同、不能互相替代。来源商品组的“编码”字段值可匹配同货主启用且未删除商品的 `master_products.code`（仅非内部 UUID）或 `external_code`（**精确完整值、区分大小写**），命中须唯一且与名称/规格命中指向同一商品，否则歧义不自动选（`code_exact` / `name_model_exact`）；**内部 UUID、货主编码不参与匹配**；不按条码前缀推断；不改同货主要求。候选自动匹配目标/模板目标支持“系统商品编码”（`master_products.code`）；映射记忆/商品身份仍以 `product_id` 为稳定键，快照仅作展示/摘要/差异证据。**内部编码脱敏（P24-21/F-01）**：内部 UUID 形态商品编码一律不写入 `product_code_snapshot`（写入点统一 helper：`isInternalProductCode(code)` 为 true 则存 NULL）、不出现在条目/查码/轨迹/差异/导出的 `productCode`（读取或回退的 `current code` 为内部 UUID 时输出 null，前端显示 `—`、导出显示 `—`）；`product_id`/身份仍用 UUID；不依赖前端隐藏。

---

## 7. 模板上下文与两步应用

### 7.1 正式模板

- **主格式 XLSX，CSV 兼容**；一个来源组一行；来源字段与条码数为只读核对信息；模板目标列：**系统商品编码**（`master_products.code`，非内部 UUID，如 003/011/014；表头“系统商品编码”）、**商品外部编码**（`external_code`；表头“商品外部编码”）、**商品完整品名**、**商品规格/型号**；可填任一或组合（P24-20）；来源字段/目标不展示内部 UUID。
- **空规格精确匹配**：规格允许为空时，空规格只匹配系统中的空规格商品，不能理解为“任意规格”。
- **任一/组合定位唯一性**：系统商品编码 / 外部编码 / 完整品名+规格型号同时填写须指向**同一同货主启用商品**；同时指向不同商品 → 冲突（`CATALOG_TEMPLATE_CONFLICT`）；任一单独定位须唯一（不唯一/不存在/停用/跨货主/内部 UUID 均拒绝）。
- 可用隐藏受控元数据（XLSX）或等价上下文列（CSV，预览隐藏技术值），由系统生成，用户无需手填；不显示内部 ID。
- **模板上下文硬校验**：`owner_code + 合并后完整来源快照（全量/增量合并结果）+ 来源键定义摘要 + 模板版本（+ 模板记录 template_id/versionId）`。**模板生成时记录的候选修订仅作上下文信息**（展示/审计用），不是硬校验条件；候选修订只在**校验/应用步骤**做并发绑定（§7.2）。相同组数、条码数、文件名、导出时间**不能**证明模板仍适用，必须校验上述上下文。
- **模板行选择（`selection_json`）**：生成模板时按 `scope=pending|selected|all` 与选中的来源组 sha256 列表（`keys`）记录；用于下载/模板校验/错误补丁复现同一批来源组；**不参与硬校验**（硬校验仍按上面五项）；内部键（sha256/内部 ID）不展示到前端界面/导出业务列（仅作为模板隐藏技术上下文与错误定位）。`scope=selected` 时必须提供 `sourceKeySha256` 列表；`pending`=当前未映射组、`all`=全部来源组。
- **错误补丁与模板复用**：模板生成/校验/应用都不改变来源快照；应用通过项只使候选修订 +1。**同一来源快照、货主、规则/来源键定义与模板版本未变时，同一模板及错误行补丁可重新上传/校验并应用**，不因前次应用/补丁导致候选修订增加而永久失效。来源文件被替换、货主改变、规则/来源键定义改变或模板版本不兼容 → 拒绝并说明差异（`CATALOG_TEMPLATE_STALE`）。

### 7.2 校验预览 → 确认应用（两步）

1. **校验预览（只读，不写当前候选）**：先扫描**全部行**，再按来源键判定，不能“先写第一行、发现后续重复才报错”。对每个来源键检查：
   - 上下文有效（货主、合并后完整来源快照、来源键定义、模板版本、模板记录、组键存在、行条码数一致；**候选修订不参与模板上下文硬校验**）；
   - 目标存在、启用、同货主、唯一、各定位方式一致（系统商品编码 `master_products.code` 非内部 UUID / 外部编码 `external_code` / 完整品名+规格型号）、空规格精确匹配；内部 UUID 作为目标拒绝；
   - 同组不同目标的**全部行均为冲突**，原候选映射保持不变；
   - 完全相同的重复行合并为一次并提示，不重复计条码；
   - 空目标不覆盖/不清空；非法行给出可定位的错误（行号/来源组/原因）。
   - **校验记录**：每次校验写入 `catalog_template_apply_runs`（`runId`、`base_revision=当前候选修订`、通过/错误/冲突计数与 `result_json`）；结果与该次校验的 `base_revision`、目标商品状态、模板上下文绑定；**无通过项时应用按钮禁用**。
2. **确认应用通过项**：展示通过组数、影响条码数、将新增/修改的对应与错误数；用户确认后 **apply 要求当前候选修订仍等于该次校验记录的 `base_revision`**（不一致 → 409 `CATALOG_CANDIDATE_REVISION_CONFLICT`，提示重新预览，不写入）；一致则按当前候选修订一次事务应用通过项（条件更新修订 + 写候选映射草稿 + 审计）；错误项留在错误清单、不删除来源条码、不覆盖已有通过映射；不删除任何来源条码；错误组可下载、修复后**重新校验**再应用；无通过项不写。应用只增候选修订，不改变来源快照。

- 目标不存在/停用/跨货主/编码不唯一/名称或规格不唯一/多定位矛盾（系统商品编码、外部编码、品名规格，错误 `CATALOG_TEMPLATE_CONFLICT`）/内部 UUID/来源键不存在/模板快照过期/行条码数不符分别报告；校验错误/冲突的 `target`/`targets[]` 含 `systemProductCode`（nullable）。
- **模板版本**：`template_version`（如 `p24-map-v1`）存入上下文；解析器/校验规则升级时旧版本按兼容或拒绝策略处理（不静默套用）。
- **候选修订语义**：应用通过项使候选修订 +1 后，已有模板/错误补丁只需重新走“校验 → 应用”即可继续使用（同一来源快照/键定义/模板版本下上下文仍有效）；模板生成时记录的候选修订仅作上下文信息与审计，不因它早于当前修订而拒绝。

---

## 8. 候选状态、修订、角色与恢复

### 8.1 候选状态机

候选 = `catalog_versions` 行（`status` 保持 `staging|validated|published` 兼容）＋ P24 列 `workflow_stage`、`candidate_revision` 等；`abandoned` 沿用现有放弃表/语义。

| 当前状态/阶段 | 动作 | 角色 | 条件与下一状态 | 数据影响 |
|---|---|---|---|---|
| 无任务 | 上传文件（含范围/规则） | 仓管员/管理员 | 接收即写入 `catalog_import_tasks`（`received`，幂等键/文件哈希/原文件）；**解析/失败/候选创建由 `catalog_import_tasks.status`（`received`/`parsed`/`failed`/`candidate_created` + `error_json`）表达**；候选建立后 `workflow_stage` 进入 `awaiting_mapping` | 原发布目录不变 |
| 上传/解析任务（`catalog_import_tasks`） | 解析失败/中断 | 系统 | 任务 `status=failed` + `error_json`（原文件/行号/列/原因），不建立/替换候选；修正后重新上传；**`parsing`/`parse_failed` 不再由 `workflow_stage` 持久表达**（DB 历史 CHECK 值保留兼容，新代码不写） | 原目录/候选不变 |
| 候选建立 | 结构与重量通过 | 系统 | 保存来源快照/来源组 → `workflow_stage='awaiting_mapping'`（全部已映射且无冲突时服务端计算为 `awaiting_review`） | 原发布目录不变 |
| `awaiting_mapping` | 候选内映射草稿/唯一候选批量确认/模板应用通过项 | 仓管员/管理员 | 每次成功应用 `candidate_revision+1`，原子写候选映射草稿与审计；阶段保持/进入 `awaiting_review` | 原发布目录不变 |
| `awaiting_review`/`awaiting_mapping` | 保存并交管理员（提交） | 仓管员 | `workflow_stage=submitted`；保留文件、规则、映射草稿、上传人、更新时间 | 不新增审批节点 |
| `submitted` | 管理员打开继续处理 | 管理员 | 回到待对应/待核对（仅在处理时） | 不产生审批记录 |
| 任意未发布候选 | 目录基准变化（发布/纠错发布导致 head 变化）、规则激活/取代（引用非当前生效规则）、或基准校验失败 | 系统 | **将受影响的未发布 P24 候选持久写 `workflow_stage='stale'`**（其 `base_version_id/base_revision` 不再匹配当前 head；不误伤新 head 上创建的候选；不改已发布/已放弃/旧全局；保留输入与冲突对照）；写路径（映射保存/清空、提交、模板生成/校验/应用）遇 stale 返回 409 `CATALOG_CANDIDATE_STALE` 并保留输入；`rebuild` 允许执行并恢复（新候选基于当前 head/生效规则）；`publish` 维持既有检查（规则失效优先 `CATALOG_RULE_INACTIVE`、基准变化 `CATALOG_BASE_CHANGED`）；detail/readiness 返回 `workflowStage='stale'` 且 blockers 含 `CATALOG_CANDIDATE_STALE`；已发布版本不受影响；列表/详情展示 stale 与重建入口 | 不自动合并/不自动改写 |
| 任意未发布候选 | 放弃并填写原因 | 管理员 | `abandoned`（现有放弃表）；原版本与操作证据只读保留 | 不移动当前指针 |
| 可发布（`ready_reference`/`ready_scan_ready`，服务端校验计算，不落用户勾选） | 参考资料发布 / 商品扫码可用发布 | 管理员 | 门禁通过 → 发布 `published`（`publish_kind=reference\|scan_ready`），原子切换 head | 新版本生效；未映射仍不可作有效扫码项 |
| `published` | 复制形成纠错候选 | 管理员 | 新候选 `correction_of_version_id`；旧版本不变、当前指针不移动 | 历史保留 |
| `published`/任意 | 重建 | 管理员 | 从当前 head 新建候选；旧候选保留 | 不改当前版 |

- **候选 stale 与任务状态（P24-21/F-04）**：`catalog_versions.workflow_stage` 新写入值仅 `awaiting_mapping`/`awaiting_review`/`submitted`/`stale`（可空）；`parsing`/`parse_failed` 由 `catalog_import_tasks` 的 `received`/`parsed`/`failed`/`candidate_created` + `error_json` 表达；`ready_reference`/`ready_scan_ready` 由服务端计算不落库；stale 由系统在基准 head 变化（发布/纠错/复制等）、规则变化/失效/取代或基准校验失败时持久写入，候选可重建（旧候选保留）。
- **候选重建与 duplicate（P24-22/t31）**：`POST /catalog/versions/{id}/rebuild` 始终基于当前 head 生成新候选；重建路径 duplicate 查询排除被重建版本自身，**不因内容与自身/其他历史版本一致而返回 duplicate**（无论目标候选 stale 或已发布）；非重建上传的同内容其他版本重复仍返回 `duplicate=true, version=null, matchedVersionId`；重建候选 `base_version_id/base_revision`=当前 head、`workflow_stage` 按解析/映射结果（`awaiting_mapping`/`awaiting_review` 等，非 `stale`），旧候选（stale/已发布）保留；重建已发布版本仍只生成新候选、不移动当前 head；重建 stale 候选可继续映射并发布恢复；审计 `catalog.upload` after 增 `rebuildOfVersionId`（普通上传为 null），P24 任务幂等输入以该标记区分“重建/非重建”（同 key 标记不一致 → 409 `IDEMPOTENCY_CONFLICT`；失败任务仍按原失败重放）；`uploadP24Catalog` 内部参数 `rebuildOfVersionId` 由 `rebuild.ts` 传入；无 HTTP 契约/迁移变更。
- **单位未确认草稿（t17）**：解析通过后仍按来源/结构进入 `awaiting_mapping`/`awaiting_review`（`weight_grams`/`weight_tonnes`/`weight_unit` 为 NULL）；候选内映射草稿、模板生成/校验/应用、提交/放弃/重建可用；**参考与扫码可用发布均被 422 `CATALOG_WEIGHT_UNIT_UNKNOWN` 阻断**；补单位后重建/重传再走正常门禁；旧草稿/旧版本保留不改写。已发布目录/查码/扫码/设备 manifest 不受影响（只读已发布目录）。
- **修订**：每次写入候选（映射草稿、模板应用、来源变更、提交、发布）都带 `expectedRevision`（或 `expectedCandidateRevision`）条件更新；冲突返回 409 并保留输入；候选修订与 `catalog_owner_heads.revision` 分开。**模板/补丁与候选修订的关系**：模板生成时记录的候选修订仅作上下文信息；校验记录当前候选修订为 `base_revision`；应用要求当前修订 == 该次校验 `base_revision`（否则 409 重新预览）；应用通过项导致修订 +1 不使同一来源快照的模板/错误补丁永久失效（同一来源快照/键定义/模板版本未变可重新校验后应用）。
- 管理员自己上传/处理无需“提交给自己”；仓管员提交只是交接，不是审批；管理员发布时确认候选映射与记忆关系，两者随发布结果一致写入。
- 校验结果（模板校验/发布校验计划）与校验时的候选修订、目标商品状态、基准版本绑定；**模板校验结果只对生成它的那次校验 `base_revision` 有效**（重新预览可刷新）；**前端禁用按钮不能代替服务端门禁**。

### 8.2 恢复情景

| 故障 | 页面提示与可执行动作 | 数据保护 |
|---|---|---|
| 上传网络中断 | 查询原任务结果（`GET /catalog/uploads/:id`；任务落 `catalog_import_tasks`，成功或失败都持久化），未知时按同一 `Idempotency-Key` 重试 | 不另建重复任务；同请求结果可查；旧成功幂等结果兼容 |
| 解析结构错误 | 原行/列用途/原因（任务 `status=failed` + `error_json`），下载错误清单，修复后重新解析 | 当前目录与已有候选不被替换；失败任务保留可查 |
| 对应表部分错误 | 预览通过项；应用后只下载错误组补丁继续填 | 已通过映射保留 |
| 校验后候选被改动 | 展示原值/当前值/本次准备值，重新预览再应用 | 不采用最后写入覆盖；409 + 保留输入 |
| 当前发布目录变化 | 重建新候选，重新计算全量删除/增量合并；相同有效组可带入为待复核，旧候选保留；**重建总是基于当前 head 生成新候选，不因内容与自身/历史一致命中 duplicate**（仅非重建上传的同内容重复提示） | 旧候选可恢复 |
| 候选 stale/需重建 | 从原上传原文重建（admin）；基于当前 head 生成新候选（`workflow_stage` 按解析/映射结果、非 stale），旧 stale 候选保留；重建后可继续映射/发布恢复，不移动当前 head | 旧候选与输入保留 |
| 重复同文件同范围上传 | 提示已有任务/候选并可继续；不重复计组、不生成无变化目录版本 | 幂等/去重提示 |
| 发布请求超时 | 先查询原请求结果（幂等键），显示已发布或仍待处理 | 不重复发布；无重复版本 |
| 返回/刷新/离开未保存页面 | 已保存候选可恢复；未保存修改提示去向/草稿保护 | 浏览器本地草稿不能代替服务端保存 |
| 模板上下文过期 | 仅硬上下文（货主/合并快照/来源键定义/模板版本/模板记录）不符时拒绝并说明差异；**仅候选修订变化**（同快照/键定义/模板版本）→ 重新校验取得新 `base_revision` 后即可应用，不要求重下模板；错误组可下载 | 不静默套用；不因应用/补丁增加修订而永久失效 |
| 重量单位未确认 | 明示“重量单位未确认，仅草稿；参考/扫码发布需管理员确认单位后重建候选”；映射/模板仍可用；补单位→规则等价确认→重建/重传 | 不换算/不猜单位；不发布；旧草稿/旧版本不改写 |
| 多人同时修改 | 后提交方看到修订冲突，原值与当前值对照 | 不覆盖前者 |

- 一次“应用通过项”要么全部进入同一候选修订，要么全部回滚；发布写入（新版本、映射记忆、head 切换、审计）同事务，任何失败全回滚；写命令均带 `Idempotency-Key`，同键同输入重放返回原结果，同键不同输入拒绝。

### 8.3 权限矩阵（不新增权限点）

| 能力 | admin | operator | 说明 |
|---|---|---|---|
| 规则列表/候选/版本/差异/历史/查码/导出等读取（含 `GET /catalog/import-rules/{ruleId}/key-impact` 只读预演） | 允许 | 允许 | 登录态；不区分角色；预演不写映射/不改目录 |
| 创建/确认/启用/停用导入规则（含确认单位/列/来源键/规范化） | 允许 | **禁止** | admin；规则变更需重新核对 |
| 上传文件建立候选（XLSX/CSV/TXT/兼容路径）、重新解析、查询任务 | 允许 | 允许 | operator 只建候选/不发布 |
| 候选内映射草稿（选择完整商品、唯一候选批量确认草稿、模板下载/校验/应用通过项到候选、提交管理员） | 允许 | 允许 | 只改候选草稿，**不改全局映射记忆/当前目录** |
| 清空候选内已继承/已有映射（独立操作，展示影响） | 允许 | **禁止** | 独立明确操作；不自动清空 |
| 参考资料发布 / 商品扫码可用发布 | 允许 | **禁止** | admin；发布时确认全局映射与记忆 |
| 放弃候选（原因）/ 重建 / 纠错（复制新候选、选择范围、填写原因、发布新版本） | 允许 | **禁止** | admin |
| 复制旧全局目录为所选货主候选 | 允许 | **禁止** | admin；不继承旧归属 |
| 版本历史/交接/旧全局目录只读 | 允许 | 允许 | 按现有权限逐个渲染 |
| 待核对列表/处理（`GET /outbound/{id}/review-marks`、`GET /catalog/review-marks`、`POST /outbound/{id}/review-marks/{markId}/close`；P24-21/F-07） | 允许 | 允许 | Web 登录态（pda/miniapp 403）；仅 pending 且 subject 已失效/已归行可关闭（resolved/dismissed + note 1–500，空白 note 422）；subject 仍 active → 409 `CATALOG_REVIEW_SUBJECT_ACTIVE`；非 pending → 409 `CATALOG_REVIEW_ALREADY_CLOSED`；不存在/不属于本单 → 404 `CATALOG_REVIEW_MARK_NOT_FOUND`；旧库未迁移 062 → 409 `SCHEMA_NOT_MIGRATED`；写 `catalog.review` 审计（`subjectKind`/`subjectId`/`reasonCode`/`status`/`note`）同事务；**自动关闭（同事务+审计）**：scan fact 撤回（note 扫码记录已撤回）、work item 撤回/替换（作业项已撤回/作业项已替换）、待归行撤回（待归行已撤回）、待归行 assign 正式行（待归行已归入正式行）；不新增权限点/角色；已确认实发/有效统计口径不变、不写库存 |
| 设备扫码/选桶回传、Web 确认 | 按现行 | 按现行 | 角色不变；目录/选桶不写库存 |

- **仓管员准备候选不等于确认新的全局商品映射**；管理员发布时确认候选映射与记忆关系。
- 不新增角色/权限点/多级审批；不收紧既有读取/导出；operator 写接口 403 且零写入（沿用 `MULTI_USER_SPEC`）。
- 货主维度校验：所有目标商品、候选、目录、导出都按实际请求 `ownerCode` 校验；不新增多租户。

---

## 9. 全量与增量

- 范围选择只做一次（上传时显式选完整目录 `full` 或新增/修改 `incremental`），最终确认页再次展示后果。

| 范围 | 语义 | 门禁与显示 |
|---|---|---|
| **完整目录 `full`** | 本次文件之外的原目录条码从新版本移除；显示删除数及样例；**删除不等于出库，不改库存** | 发布完整性/门禁针对本次完整快照；显示新增/修改/删除/未映射 |
| **新增/修改 `incremental`** | 先与当前发布版合并成**完整候选快照**；文件外旧码保留；同码修改、不同码新增；不保留旧码的删除不生效 | 发布完整性与商品扫码可用门禁针对**合并后完整目录**，不能只检查本次新增行而忽略继承的未映射条码 |

- 合并快照摘要（`source_snapshot_sha256` 及语义摘要）覆盖合并结果；模板上下文与差异/校验都基于合并后完整快照（模板绑定合并后完整来源快照）。
- 旧码指向已删除/失效商品、既有码归属与本次目标不同 → 冲突阻断；普通更新静默换商品禁止（转纠错或修文件）。
- 增量/全量都不能绕过非法重量、重复码、旧码冲突、并发、规则变化、设备发布门禁。
- 重复同文件同范围上传：提示已有任务/候选；不生成无变化目录版本。

---

## 10. 双发布态、发布门禁与纠错

### 10.1 两种发布态（同一条目模型/版本管理，不另建绕开门禁的扫描接口）

| 发布态 | 条件 | 发布后语义 |
|---|---|---|
| **参考资料目录 `reference`** | 结构、重量、重复码、旧码归属、基准/规则、发布时的当前候选修订（`expectedRevision`）与设备/货主门禁通过；**所有条目 `weight_tonnes` 非空（单位未确认草稿 → 422 `CATALOG_WEIGHT_UNIT_UNKNOWN`，提示确认单位后重建候选）**；允许仍有未映射条码 | 发布确认清楚显示已映射和未映射条码数；明示“未映射条码只能查资料，不能作为有效商品扫码项”；未映射条码不能强行归到操作者当前选中的商品行 |
| **商品扫码可用 `scan_ready`** | 合并后该货主完整目录的**所有条码**都已唯一对应有效商品，且全部门禁通过（含全部条目 `weight_tonnes` 非空；未知重量单位同样 422 `CATALOG_WEIGHT_UNIT_UNKNOWN`） | 页面显示“商品扫码校验完整”；局部已映射条码在任何发布态都可按对应关系校验商品；未映射一律提示待对应 |

- 两种目录相同条目模型、同一当前版/版本/历史/抽查接口；查码/扫码按条码有效性与当前单据校验，不依赖单独发布开关绕开门禁。
- 概览/版本/查码显示发布态（参考资料/扫码可用）与已映射/未映射计数；候选期间扫码仍用当前版。
- 发布门禁清单：货主启用且目录启用；迁移已应用；结构/重量/重复码/条码不透明；**全部条目重量单位已确认（`weight_tonnes` 非空；否则 422 `CATALOG_WEIGHT_UNIT_UNKNOWN`，候选详情/readiness 给出同码 blocker，提示确认单位后重建候选）**；旧码归属冲突（非纠错）；规则仍被允许且候选未 stale；基准 head/revision CAS；**发布时的当前候选修订（最新已应用修订，`expectedRevision`）**与内容摘要复核；目标商品同货主且启用；`scan_ready` 全量映射完整；现有 `publicationGate`（设备交接/旧客户端门禁）；幂等/重复请求。**模板校验的 `base_revision` 只约束模板 apply，不约束发布**；模板应用/补丁使候选修订 +1 后，发布按新的当前候选修订复核，不会因候选修订增加而拒绝。
- 发布确认：货主、原版与目标版、发布态、范围（全量/增量）、删增改计数、未映射数、影响说明；失败不覆盖当前目录、不产生半发布版本。
- **就绪计数（P24-21/F-11）**：`readiness.reference`/`scanReady` 的 `invalidBarcodes` 按失效来源组（`invalidGroups`）影响的条码数计算（不再固定写 0）；`mappedBarcodes`/`unmappedBarcodes`/`invalidBarcodes` 与组计数口径一致；`eligible` 仍由 blockers 阻断（计数修正不影响发布安全）。

### 10.2 未映射/查码语义（取代 `P5_3_SPEC` §6.3/§6.5 的“人工归行”）

- `lookup(owner, barcode)` 仍只查该货主当前版；命中返回条码、规格、参考重量、所属版本、映射状态（已映射商品名称/外部编码或“未映射商品”）；未命中且其他货主有同码 → 422 `BARCODE_OTHER_OWNER`（不返回他货主商品详情）；完全没有 → `UNKNOWN_BARCODE`。
- **未映射条码不得成为有效扫码项**：扫码/手输命中未映射条目时只显示资料/参考重量与“待对应”，可保留原码待核对，但**不形成成功商品扫码项、不自动挂到当前选中行**；歧义/目标失效/未找到同样不成功。
- 未映射仅参考资料；删除/移出条码不等于出库；旧全局目录不参与新作业写路径查码，只读。
- 注：现行 `P5_3_SPEC §6.3/§6.5` 允许“未映射条目按人工归行，重量仅预填”，由 P24-10/P24-11 取代（**引用更正为 §6.3/§6.5；§6.6 是旧全局目录迁移，沿用不变**）；旧测试中“未映射可人工归行”的断言按新规则失效，必须显式改写为负向断言并登记验收，不静默删除（§16.4）。

### 10.3 管理员纠错（已发布后）

- **入口**：当前版本条码详情/来源组详情“纠正商品对应”。未发布时改当前候选并重新预览；已发布时**复制当前目录创建纠错候选**。
- **范围**：
  - 完整来源组对应错误：整组条码按新来源组/目标纠正；
  - 文件中的部分条码来源描述错误：不能在同一来源键内建立两个商品映射；需修正来源值或增加稳定区分字段形成独立组，再重新解析；来源文件没有任何可区分信息 → 保留待处理，不能靠随机选商品。
- **影响预览**：受影响条码数、待处理作业项、仍在使用旧目录的作业版本信息；设备是否在线/是否有未登记离线记录无法核实时显示“未知”，不虚构覆盖率；旧商品/新商品与条码样例、原因。
- **发布**：创建新目录版本，记录旧/新商品、来源、操作人、时间、原因；仍执行现有目录发布门禁、基准比较、重复请求保护；不绕开设备交接要求；不增加新审批角色/另一管理员签字；不允许直接编辑已发布目录。
- **旧事实不变**：旧版本、旧商品展示快照、旧重量、已写入的扫码 UUID/正文不变；新扫码使用新目录。
- **“待核对”判定（可判定，避免整单判废）**：受影响、**未撤回**且**尚未进入已确认趟/已确认实发事实**的作业事实（未确认订单/趟的扫码事实、作业项、装车明细/桶选择等）标记为`待核对`；已确认实发不改变；待核对事实**从当前有效装车明细/扫码统计中排除**，在详情/统计单列；不自动计入当前有效装车结果；需要业务更正走既有 Web 更正链路。原记录/原商品解释保留。
- **旧离线记录回网**：保留原目录版本与原商品解释；服务端按当前目录/单据重新核验并附加“目录商品已纠正”核对结果（不重写正文、不把旧 A 记录自动解释为新 B）；冲突不丢弃。
- 纠错影响的待核对通过 `catalog_entry_review_marks`（§13.1）追加状态，不修改原事实行。
- **无上下文旧事实的保守待核对（P24-21/F-09；A25 边角）**：无显式行上下文（legacy/无 `lineId`）且无法证明原行身份时——尤其存在行变更痕迹（同品软删旧行、候选行新增/变更标记、另一同品行 line closure）、原行被删除/替换、新增同品行等——**标记 `待核对`（保守，`reason/detail=line_changed`，不写 `scan_fact_context`）**，不得按“同品唯一新行”自动绑定到新行；带上下文的事实按 `line_missing` 等处理；严格交接/绑定对 `line_changed` 抛 409 `FACT_CONTEXT_REQUIRED`；待核对不计入有效统计；测试见 `p24-review-workflow.test.ts` P24_F09（软删旧行+新增同品行：无 context→待核对 line_changed、scanPackages 0；显式 context→有效 scanPackages 1；库存零变化）。

---

## 11. 哈希、差异与历史快照

- **两种/三种摘要分开**：
  - 原文件摘要 `source_sha256`（字节）与原文件保留；
  - 来源快照摘要 `source_snapshot_sha256`（合并后完整来源结构化内容，供模板上下文）；
  - 目录语义摘要 `content_sha256`：覆盖**货主、完整条码、精确重量（克）、来源结构化值/来源组键、最终商品身份（`product_id` 及当时系统商品编码 `product_code_snapshot`、商品外部编码快照）、来源键定义/规范化版本、内容格式版本**。同样文字与重量但商品归属不同 → 摘要必须不同（P24-20 起 `product_code_snapshot` 进入摘要；内部 UUID 不入快照/不展示）。
  - 旧版本已有 `content_sha256` 不重算（版本绑定；新版本用新格式版本标记）。
- **差异**：按条码去重计数（新增/修改/删除/未映射变化），来源组计数单列，不能把“3 组”混称“3 条码”；差异列出商品归属变化（含系统商品编码 `oldProductCode`/`newProductCode`、外部编码、商品名/规格）、重量变化、来源值变化；P24 加性字段仅当任一侧有 P24 快照或确有变化时输出（旧行保持旧形状）；支持任意两版对比/导出沿用现有语义。
- **历史快照**：目录条目/版本保留当时商品名、规格/型号、系统商品编码（`product_code_snapshot`，非内部 UUID）、外部编码、来源显示值、重量；历史查询可同时标明当前档案已更名/停用，**不能以当前名称/编码替换当时归属证据**；扫码事实上下文保留当时目录版本/商品快照；目录条目页/查码/搜索/设备条目/轨迹/差异输出 `productCode`（轨迹含可选 `productCode`/`currentProductCode`；差异含 `oldProductCode`/`newProductCode`；内部 UUID 显示 `—`，不展示、不匹配；旧行无快照时回退当前商品 code、不回填）；`product_code_snapshot` 参与 `content_sha256`（p24-content-v1），**旧版 `content_sha256` 不重算**；商品身份/映射记忆/模板/历史以 `product_id` 为稳定身份，快照只作当时展示/证据。**快照写入点（upload 继承、候选映射、模板应用、纠错）统一使用“非内部 UUID 才取 code，否则 NULL”的 helper；读取/API（entries/lookup/trace/diff/currentProductCode/export）对内部 UUID 一律输出 null/`—`；旧行 NULL 不回填；回归测试覆盖四条写入路径与 API 输出；旧版 `content_sha256` 不重算。**
- **发布校验绑定**：校验计划绑定当前目录 head/revision、候选修订、映射、商品数据修订/状态；校验后目标商品停用、归属冲突、规则变化或他人更新，提交时必须再次校验；前端禁用按钮不能代替服务端门禁。

---

## 12. 扫码、订单改品、同品多行、件重桶、离线与设备边界

> 本节与 `OUTBOUND_FACT_SPEC` §14、`DEVICE_ENDPOINT_SPEC` §11、`DOMAIN_RULES` §14 同步；核心红线不变：扫码/选桶/手输只形成作业结果/预填，**Web 确认是唯一扣减点**。

### 12.1 在线校验

1. 从当前出库单取得货主、仓库、趟次、当前作业行与有效计划。
2. 在当前货主当前目录**精确查完整条码**。未找到、未映射、映射失效/歧义 → 显示具体原因，可保留原码待核对，**不能形成成功商品扫码项**。**P13-WX WX-0 补充（P13WX-4）**：小程序新请求的未知/未映射/歧义条码不建立有效项，也不新增服务端待核对记录；只在页面保留输入与可读原因。
3. 核对条码商品与所选计划行商品一致；即使同单另一行是同一商品也不能静默换行；提示操作者先选择对应行。
4. **同商品多行**：保留操作者选中的原行，校验其合同/批次/等级等行限制；**同品多行且未提供 `lineId` 时拒绝**（不自动分摊/任选一行）；不同商品也必须匹配所选行。**P13-WX 复核注记（2026-12-19，P13WX-10）**：当前共享 work-list 扫码/手输写路径只校验当前目录商品/行/商品一致与行开放，目录/条码没有可用的批次/等级来源；经商品和订单行核实后可作**装车预填记录**，但**不得把计划行 batchId/batchNo/grade 复制到 work item 冒充实物信息，也不得视为已选真实库存件重**；Web 确认发货时必须选择实际件重库存，按计划已填写批号/等级过滤候选并校验，找不到符合限制的实际库存时拒绝确认、保留记录并提示核对（选件重实际桶链按 §12.2/P13-WX §3.5）；不得声称扫码预填已满足批次/等级限制。**无上下文旧事实（legacy/无 `lineId`）在无法证明原行身份（尤其存在行删除/替换/新增同品行等变更痕迹）时按保守口径转待核对（`reason/detail=line_changed`，不写 `scan_fact_context`），不按“同品唯一行”自动绑定新行（P24-21/F-09）**；变更痕迹含同品 `source_del_flag=1` 软删旧行、候选行 `origin='added'`/`added_change_id` 非空、另一同品行存在 line closure；带上下文事实按 `line_missing` 处理；严格交接/绑定对 `line_changed` 抛 409 `FACT_CONTEXT_REQUIRED`（提示原计划行已变更）。
5. 去重与撤回沿用本单本趟同包规则（既有共用作业清单/`PACKAGE_ALREADY_COUNTED` 等），不新增全仓件级追溯。
6. 有效结果仍是预填/作业结果；Web 最终确认时重新校验当前有效行与实际可用库存。
7. **订单改品场景（同一规则适用任意货主）**：如 003/002 → 003/566（或 037/672）：
   - 当前行仍 003，扫 003 → 通过（满足行限制）可继续记；
   - 在线扫 002 → 当前有效计划已无该商品 → 拒绝有效作业项；
   - 扫 566 但当前选中 003 行 → 提示先选 566 行，不自动换行；
   - 修改前已记 002 → 保留原单/原趟/原行，显示旧行已取消/商品已变更的**待核对**状态；
   - 003 原行未变 → 原行及有效结果保留，不因整单修订号变化把全部记录判废；
   - 同商品原行删除后又新建 → 即使品名规格相同也是新行，旧记录不自动迁移；
   - 旧行已确认实发不变（需更正走 Web 既有链路）。

### 12.2 件重桶

- 从当前发货仓库、货主、商品查询库存中真实可选的批号、等级、计量方式和具体件重桶（共享只读候选接口）；缺少某批号来源资料不能靠条码商品名猜库存批次；按包/吨行不自动生成件重桶；**条码参考重量不证明某个库存桶就是这包实物**，不生成库存桶、不用统一件重推算入库。
- 桶选择保留原库存桶与当前单据行的关联；订单取消该行、换商品或原行变更后，原选择进入**待核对**，不搬到新行。
- **设备提交的选桶/件重信息**必须与当前订单行、仓库、货主、商品、具体件重及**批号/等级限制**一致才有效；不一致服务端拒绝并按冲突/待核对保留（不静默丢弃）。**P13-WX D3（P13WX-3，2026-12-19）修订**：计划行明确指定的批号或等级必须匹配；未指定某一维度时该维度允许符合其余条件的实际库存（通配）；两者独立；“只选未分批/只选未分级”须独立显式选项，留空不得解释为只选空值。实际桶来源由服务端校验并写入作业项，Web 确认同规则；细则见 [P13_WX_SPEC.md](P13_WX_SPEC.md) §3.5。
- 库存数量变化时 Web 确认按现有事务与非负库存规则校验（既有扣桶/聚合扣减），不因“设备已经选过”允许负库存。
- **本批不做**：PDA/小程序新增离线选桶页面（登记残余）；只完善共享只读桶候选+Web 确认事务校验+设备提交信息一致性校验。

### 12.3 PDA 离线、回传冲突与临时换规格

- **设备当前目录**：`GET /scan/catalog/manifest`（及按货主请求）改为返回**该货主当前发布目录**（含发布态、目录版本、重量/商品归属/映射状态）；缓存/同步时间显示；旧全局目录只读入口保留（如 `GET /scan/catalog/legacy/manifest` 或等价只读路径），不用于新作业写路径。
- 离线页面持续显示本机订单与目录的**同步时间**；PDA 仅用缓存计划行/目录本地校验；结果显示“**本机已记，待联网核验**”，不能显示成服务器已确认。
- 回网上传：服务端按**当前单据与当前目录**重新核验并保存结果；原记录保留原 UUID、正文、目录版本、原单/原趟/原行；冲突（旧商品、旧行、目录已纠错、计划变化）保存为冲突/待核对状态，**不丢弃、不重分配到新商品/新行、不重写正文**。
- **相同 UUID + 相同正文**：幂等返回原结果、只处理一次；**相同 UUID + 不同正文**：拒绝，留存冲突证据（`scan_fact_conflicts`），不覆盖原事实。
- **明确改货通知的临时换规格**：沿用设备规格“临时换规格”路径（先指定新目标商品→查本机完整条码是否属于该目标→保存到原单本趟“待对应计划行”）；回网由 Web 核对并关联本单新增正式行，关联单独留痕；暂记不等于已接受订单外商品，不直接成为有效发货。
- 端侧不确认库存、不扣库存；结束扫码/提交选择不是出库；Web 是唯一确认点。

---

## 13. 迁移 062 与兼容

> 迁移编号：062（061 之后唯一新迁移；文件 `062_p24_barcode_catalog.{up,down}.sql`）。实施阶段可按“最小必要”微调列名/类型，**必须先回写本节与 `DECISION_LOG`**；原则：新增表/可空列/索引，不改既有列语义、不删历史、不回填业务数据、旧版本/原文件/扫码事实/库存指纹不变。**2026-12-18 t12 已按已落地 062（`apps/api/migrations/062_p24_barcode_catalog.up.sql`）与 down 守卫（`apps/api/src/db/p24-migration.ts`）核对并同步实际 CHECK/索引/外键/原因码；后续实施以实际迁移文件 + 本节为准，变更须先回写。**

### 13.1 新增表（10）

| 表 | 关键列 | 索引/约束 | 用途 |
|---|---|---|---|
| `catalog_import_tasks` | `id CHAR(36) PK`、`owner_code`、`idempotency_key VARCHAR(255)`、`file_sha256 CHAR(64)`、`file_name VARCHAR(255)`、`format VARCHAR(32)`、`rule_id CHAR(36) NULL`、`import_scope VARCHAR(16) NOT NULL DEFAULT 'full'`、`status VARCHAR(24) NOT NULL DEFAULT 'received'`、`error_json JSON NULL`（原文件/行号/列/原因等结构化错误）、`version_id INT NULL`、`created_by`、`created_at`、`updated_at` | `UNIQUE(idempotency_key)`、`KEY(owner_code,status)`、`KEY(file_sha256)`、`KEY(version_id)`、FK owner/rule/version/user；CHECK：`format IN ('xlsx_v1','csv_v1','delimited_txt_v1','whitespace_txt_v1')`、`import_scope IN ('full','incremental')`、`status IN ('received','parsed','failed','candidate_created')`、`file_sha256` 长 64、`error_json IS NULL OR JSON_VALID` | **上传/解析任务持久化**（含解析失败/中断）：接收即落库；失败保留原文件、行号/列/原因；`GET /catalog/uploads/:id` 返回成功或失败结果；旧成功幂等结果兼容 |
| `catalog_import_rules` | `id CHAR(36) PK`、`owner_code`、`rule_version`、`status`、`format VARCHAR(32)`、`file_options_json`、`columns_json`、`weight_unit VARCHAR(8) NULL`、`normalization_json`、`source_key_json`、`source_key_def_sha256`、`config_sha256`、`note`、`created_by`、`created_at`、`superseded_at` | `UNIQUE(owner_code,rule_version)`、`KEY(owner_code,status)`、FK owner/user；CHECK：`status IN ('draft','active','superseded')`、`format IN ('xlsx_v1','csv_v1','delimited_txt_v1','whitespace_txt_v1')`、`weight_unit IS NULL OR weight_unit IN ('kg','g','t')`、JSON_VALID（file_options/columns/normalization/source_key）、两个 sha 长 64 | 货主版本化导入规则 |
| `catalog_import_rule_heads` | `owner_code PK`、`active_rule_id`、`revision`、`updated_at` | FK owner/rule；`revision>=1` | 货主当前生效规则与 CAS |
| `catalog_group_mappings` | `owner_code`、`source_key_sha256`、`source_key_json`、`product_id`、`mapping_status('confirmed'\|'invalid')`、`mapping_source`、`confirmed_by`、`confirmed_at`、`confirmed_version_id`、`revision`（默认 1） | `PK(owner_code,source_key_sha256)`、`KEY(product_id)`、`KEY(confirmed_version_id)`、FK owner/product/version/user；CHECK：`mapping_status IN ('confirmed','invalid')`、`revision>=1`、sha 长 64、`JSON_VALID(source_key_json)` | **全局映射记忆**（管理员发布时确认写入） |
| `catalog_candidate_group_mappings` | `version_id`、`source_key_sha256`、`product_id NULL`、`mapping_status('mapped'\|'unmapped'\|'conflict'\|'pending'\|'invalid'\|'reuse')`、`mapping_source`、`updated_by`、`updated_at`、`revision` | `PK(version_id,source_key_sha256)`、`KEY(product_id)`、FK version/product | 候选内映射草稿 |
| `catalog_templates` | `template_id CHAR(36) PK`、`version_id`、`owner_code`、`candidate_revision`（**生成时上下文信息**，非硬校验）、`source_snapshot_sha256`、**`selection_json JSON NULL`（生成时行选择：`scope=pending\|selected\|all`、`keys`=来源组 sha256 列表；供模板下载/错误补丁复现同一批来源组；不参与硬校验、不暴露内部键到前端）**、`rule_id`、`rule_version`、`source_key_def_sha256`、`template_version`、`row_count`、`created_by`、`created_at` | `KEY(version_id,candidate_revision)`、`KEY(owner_code)`、`KEY(rule_id)`、FK version/owner/rule/creator；CHECK：两个 sha 长 64 | 模板导出上下文（隐藏元数据/上下文列）与行选择复现 |
| `catalog_template_apply_runs` | `run_id CHAR(36) PK`、`template_id`、`version_id`、`base_revision`（**校验时绑定的候选修订**）、`result_revision`、`applied_groups`、`applied_barcodes`、`error_groups`、`error_barcodes`、`result_json`、`created_by`、`created_at` | `KEY(template_id)`、FK template/version | 校验/应用记录与错误清单；validate 写 run（记录 `base_revision`），apply 要求当前修订 == 该 run 的 `base_revision` |
| `catalog_corrections` | `correction_id CHAR(36) PK`、`owner_code`、`base_version_id`（已发布）、`correction_version_id UNIQUE`、`reason`、`scope('source_group'\|'partial_barcodes')`、`impact_json`、`created_by`、`created_at` | FK owner/base version/correction version | 已发布纠错证据 |
| `catalog_entry_review_marks` | `mark_id BIGINT UNSIGNED AI PK`、`owner_code`、`subject_kind('scan_fact'\|'job_item'\|'bucket_selection')`、`subject_id VARCHAR(80)`、`catalog_version_id`、`barcode NULL`、`reason_code VARCHAR(40)`、`status`（默认 `pending`）、`note`、`created_at`、`resolved_at`、`resolved_by` | `UNIQUE(subject_kind,subject_id,reason_code,catalog_version_id)`、`KEY(status)`、`KEY(owner_code,status)`（`catalog_review_mark_owner_status`）、`KEY(catalog_version_id)`、FK owner/version/resolver；CHECK：`subject_kind IN ('scan_fact','job_item','bucket_selection')`、`status IN ('pending','resolved','dismissed')`、**`reason_code IN ('directory_corrected','line_changed','product_changed','line_cancelled','unmapped','line_missing','device_mismatch','plan_changed')`（8 值）** | 待核对标记（纠错/改品/取消行/未映射/设备不一致/计划变化等，不重写原事实） |
| `scan_fact_conflicts` | `conflict_id CHAR(36) PK`、`fact_id`、`reason_code VARCHAR(40)`、`stored_payload_hash CHAR(64)`、`received_payload_hash CHAR(64)`、`received_payload_json`、`device_id NULL`、`received_by`、`received_at` | `KEY(fact_id)`、FK fact_id→`scan_facts`、FK received_by→owner；CHECK：**`reason_code IN ('payload_mismatch','context_mismatch')`（2 值）**、两个 sha 长 64、`JSON_VALID(received_payload_json)` | 同 UUID 改正文/回传冲突证据（不丢、不覆盖） |

> **实际枚举与契约（2026-12-18 t16 核对）**：`catalog_import_rules.format` 的 DB CHECK 含 4 值（`xlsx_v1`/`csv_v1`/`delimited_txt_v1`/`whitespace_txt_v1`，保留旧兼容），但**规则 API/契约 `CATALOG_RULE_FORMATS` 仅接受 3 值**（`xlsx_v1`/`csv_v1`/`delimited_txt_v1`）；`whitespace_txt_v1` 只用于旧 `owner_capability.catalog` 兼容上传路径（无生效规则/无 `ruleId` 时）并在 `catalog_import_tasks.format` 记录。`workflow_stage`（6 值）/`import_scope`（2 值）/`publish_kind`（2 值）见 §13.2 与 §14.1；模板选择上下文 `selection_json`（`scope`/`keys`）见 §13.1 `catalog_templates` 与 §7.1。

### 13.2 既有表扩展（可空列/默认值，不改旧语义）

- `catalog_versions` 新增：`rule_id CHAR(36) NULL`、`rule_version INT UNSIGNED NULL`、`import_scope VARCHAR(16) NULL`、`candidate_revision INT UNSIGNED NOT NULL DEFAULT 0`、`source_snapshot_sha256 CHAR(64) NULL`、`merged_base_version_id INT NULL`、`publish_kind VARCHAR(16) NULL`、`correction_of_version_id INT NULL`、`correction_reason VARCHAR(500) NULL`、`submitted_by VARCHAR(80) NULL`、`submitted_at DATETIME(3) NULL`、`workflow_stage VARCHAR(24) NULL`、`content_schema_version VARCHAR(24) NULL`。**CHECK**：`import_scope IS NULL OR import_scope IN ('full','incremental')`；`publish_kind IS NULL OR publish_kind IN ('reference','scan_ready')`；`workflow_stage IS NULL OR workflow_stage IN ('parsing','parse_failed','awaiting_mapping','awaiting_review','submitted','stale')`；`source_snapshot_sha256 IS NULL OR CHAR_LENGTH(source_snapshot_sha256)=64`。**索引**：`catalog_version_rule(rule_id)`、`catalog_version_merged_base(merged_base_version_id)`、`catalog_version_correction_of(correction_of_version_id)`、`catalog_version_owner_status(owner_code,status)`。**新 FK**（ON DELETE RESTRICT）：`rule_id→catalog_import_rules(id)`、`merged_base_version_id→catalog_versions(version_id)`、`correction_of_version_id→catalog_versions(version_id)`、`submitted_by→owner(username)`。既有 `status`/`catalog_owner_scope_ck` 保持兼容；旧行新列 NULL/0，不回填业务语义。
- `catalog_entries` 新增：`source_group_key CHAR(64) NULL`、`source_fields_json JSON NULL`、`weight_grams INT UNSIGNED NULL`、`raw_weight_value VARCHAR(64) NULL`、`weight_unit VARCHAR(8) NULL`、`product_name_snapshot VARCHAR(200) NULL`、`product_model_snapshot VARCHAR(200) NULL`、`product_external_code_snapshot VARCHAR(80) NULL`、**`product_code_snapshot VARCHAR(80) NULL`（系统商品编码 `master_products.code` 快照；非内部 UUID 时保存真实编码，内部 UUID 一律保存 NULL/不展示；P24-20/t19；P24-21/F-01 写入 helper + 读取脱敏）**、`mapping_source VARCHAR(24) NULL`、`source_row_no INT UNSIGNED NULL`。**CHECK**：`weight_unit IS NULL OR weight_unit IN ('kg','g','t')`；**`weight_grams IS NULL OR (weight_grams>0 AND MOD(weight_grams,100)=0)`（正整数、100 克整数倍）**；`source_fields_json IS NULL OR JSON_VALID(source_fields_json)`；`source_group_key IS NULL OR CHAR_LENGTH(source_group_key)=64`。**索引**：`catalog_entry_group(version_id,source_group_key)`、`catalog_entry_source_group(source_group_key)`。**重量列（2026-12-18 t17）**：`weight_tonnes` 由 `NOT NULL DECIMAL(12,4)` 改为 **`MODIFY COLUMN weight_tonnes DECIMAL(12,4) NULL`**（旧非空数据原样保留、不回填）；`DROP CHECK catalog_entries_chk_1`（旧 `weight_tonnes>0`）；新增 **`catalog_entry_weight_tonnes_chk CHECK(weight_tonnes IS NULL OR weight_tonnes>0)`**；`weight_grams`/`weight_unit` CHECK 保持；单位未确认草稿 `weight_grams`/`weight_tonnes`/`weight_unit` 均为 NULL（仅 `raw_weight_value`/`raw_weight_kg` 保留原文）。旧 `source_spec/raw_weight_kg/weight_tonnes/product_id/source_product_code` 保留兼容（`weight_tonnes` 可空）。
- `scan_fact_context` 新增：`catalog_publish_kind VARCHAR(16) NULL`、`catalog_product_id CHAR(36) NULL`、`catalog_product_name_snapshot VARCHAR(200) NULL`、`catalog_product_model_snapshot VARCHAR(200) NULL`、`catalog_source_group_key CHAR(64) NULL`（旧事实为 NULL，不改写；新事实记录当时快照）。**CHECK**：`catalog_publish_kind IS NULL OR catalog_publish_kind IN ('reference','scan_ready')`；`catalog_source_group_key IS NULL OR CHAR_LENGTH(catalog_source_group_key)=64`。**这 5 个快照列纳入 down 守卫**（任一非空即拒绝回退，§13.3）。
- `catalog_legacy_head`/`catalog_candidate_abandons`/`scan_facts`/`master_products` 列语义不变（`scan_facts` 原事实不重写）；如实现需要新增索引，先回写本节。

### 13.3 兼容与回退

- **旧流程兼容**：`owner_capability.catalog`（`enabled/format=whitespace_txt_v1/columns/weightUnit/barcodeMode=full_exact/productCode`）在货主未建 active P24 规则时继续作为兼容上传路径（P5-3/P23 旧上传/候选/发布/放弃/重建/复制旧全局不回归）；新流程优先 P24 规则；规则存在后新上传走规则路径；旧候选/旧版本按自身 `capability_version_id`/`rule_id` 只读回放，不重新解析。
- **旧全局目录**：`catalog_legacy_head` 仍只读、不自动归属、不改码、不继承旧商品归属；复制仍可用；设备 manifest 改为货主当前目录后，旧全局入口只读保留、不用于新作业。
- **旧库/未迁移**：新接口/新流程在未应用 062 时 409 `SCHEMA_NOT_MIGRATED`；旧接口/日常发货/查码不强制先迁移（沿用 P5-3 兼容策略）。
- **上传幂等与旧成功结果兼容**：新上传写 `catalog_import_tasks`（唯一 `idempotency_key`）；旧 `idempotent_commands` 中已成功的 `catalog.upload` 重放继续按原结果返回/可查，不因新增任务表要求重传；解析失败/中断任务保留在 `catalog_import_tasks`（`status=failed`、`error_json`），不写当前目录/不替换已有候选。
- **down 守卫（实现见 `apps/api/src/db/p24-migration.ts`，先于 down DDL 检查并拒绝）**：存在 P24 数据时显式拒绝（不删业务数据/不删列）——①10 张 P24 新表（`catalog_import_rules`/`catalog_import_rule_heads`/`catalog_import_tasks`/`catalog_group_mappings`/`catalog_candidate_group_mappings`/`catalog_templates`/`catalog_template_apply_runs`/`catalog_corrections`/`catalog_entry_review_marks`/`scan_fact_conflicts`）任一行；②`catalog_versions` 的 `candidate_revision<>0` 或任一 P24 非空字段（`rule_id`/`rule_version`/`import_scope`/`source_snapshot_sha256`/`merged_base_version_id`/`publish_kind`/`correction_of_version_id`/`correction_reason`/`submitted_by`/`submitted_at`/`workflow_stage`/`content_schema_version`）；③`catalog_entries` 任一 P24 非空字段（`source_group_key`/`source_fields_json`/`weight_grams`/`raw_weight_value`/`weight_unit`/`product_name_snapshot`/`product_model_snapshot`/`product_external_code_snapshot`/`product_code_snapshot`/`mapping_source`/`source_row_no`）**或 `weight_tonnes IS NULL`（单位未确认草稿；显式拒绝信息「拒绝回退：catalog_entries 含有重量未确认（weight_tonnes 为 NULL）的条目，禁止删除」，先于 DDL）**；④**`scan_fact_context` 任一 P24 快照列非空**（`catalog_publish_kind`/`catalog_product_id`/`catalog_product_name_snapshot`/`catalog_product_model_snapshot`/`catalog_source_group_key`）。down SQL 恢复 `weight_tonnes DECIMAL(12,4) NOT NULL` 并加回原 CHECK `catalog_entries_chk_1 CHECK(weight_tonnes>0)`；**保留 `scan_fact_context` 5 列守卫与 P24 字段守卫**。空库可 down 再 up；演练只在隔离测试库，不删业务数据凑演练。
- **迁移验收**：up/down/再 up；旧目录版本/条目/原文件哈希、`scan_facts`/`scan_fact_context` 旧行、`catalog_owner_heads`/`catalog_legacy_head`、库存/流水指纹不被意外改变；`owner` 空值/约束/指纹检查（沿用既有迁移测试风格）；应用迁移需用户另行批准（本批不应用任何常驻/预览/样本/生产库）。

---

## 14. API、契约、审计与错误码（摘要）

> 新端点全部在 `/api/v1` 下；**实际以 `apps/api/src/features/catalog/p24-routes.ts`、`p24-openapi.ts`、`docs/api/openapi.json`、`docs/api/ENDPOINTS.md` 为准（2026-12-18 t16 核对）**。管理类端点均为 **Web 渠道**（`x-client-channel: web`）+ 登录态；写命令带 `Idempotency-Key`（UUID，除注明外）；路径参数名按实际（规则 `{ruleId}`、发布/纠错 `{versionId}`、放弃/重建/版本详情 `{id}`、上传任务/纠错详情 `{id}`）。文件上传/校验为 `application/octet-stream` raw 体（≤10MB）。

### 14.1 路由清单（新增/扩展，按实际实现对齐）

| 面 | 路由（方法 + 实际路径 + 参数） | 权限 | 说明 |
|---|---|---|---|
| 规则 | `GET /catalog/import-rules?ownerCode=`（ownerCode 必填；返回 `activeRuleId`/`headRevision`/`items`）；`POST /catalog/import-rules`（body：`ownerCode`、`format∈xlsx_v1\|csv_v1\|delimited_txt_v1`、`fileOptions`/`columns`/`weightUnit`/`normalization`/`sourceKey`/`note`；幂等）；`POST /catalog/import-rules/{ruleId}/activate`（body：`expectedRevision`、`confirmEquivalent`；CAS） | 读=登录（web）；写=admin | 规则草稿/生效/取代；**规则 API 格式仅 3 值**（`whitespace_txt_v1` 仅旧 `owner_capability.catalog` 兼容上传路径与 `catalog_import_tasks.format` 记录；DB CHECK 仍含 4 值）；启用返回 `supersededRuleId`/`mappingImpact`（不自动迁移旧组） |
| 规则键影响/迁移（F-05） | `GET /catalog/import-rules/{ruleId}/key-impact?ownerCode=`（只读预演；登录态 admin/operator；`ownerCode` 必填；规则不存在 404 `CATALOG_RULE_INVALID`、不属于该货主 422 `CATALOG_RULE_INVALID`；不写映射/不改目录）；`POST /catalog/import-rules/{ruleId}/activate` body 增 `confirmKeyMigration`（默认 false）；响应 `mappingImpact` 增 `staleCandidates` 与 `keyMigration{confirmRequested, executed, safeGroups, safeBarcodes, migratedGroups, migratedBarcodes, skippedGroups, skippedBarcodes, conflictGroups, conflictBarcodes, unmappedGroups, unmappedBarcodes, unmappableGroups, unmappableBarcodes}`（`executed`=来源键定义变化 && confirmKeyMigration=true） | 预演读=登录（admin/operator）；activate 写=admin | 预演响应字段：`ownerCode/ruleId/ruleVersion/currentVersionId/currentOwnerVersionNo/previousRuleId/previousSourceKeyDefSha256/targetSourceKeyDefSha256/sourceKeyDefinitionChanged/requiresKeyMigrationConfirmation/totalOldGroups/totalNewGroups/totalBarcodes/computableOldGroups/splits{oldGroups,newGroups,barcodes}/merges{newGroups,oldGroups,barcodes}/safeGroups/safeBarcodes/conflictGroups/conflictBarcodes/unmappedGroups/unmappedBarcodes/unmappableGroups/unmappableBarcodes/conflicts[{newKey,oldKeyCount,barcodes,reason,sourceFields,productIds}]（≤200）/conflictsTruncated`；安全=新组无冲突且所有来源旧组全部条目同一有效商品；分裂后每个新子组继承旧商品视为安全；合并不同商品→`product_conflict`；已映射与未映射旧组合并→`mixed_mapping`；目标商品停用/删除/跨货主→`invalid_target`；新键已有旧记忆且商品不同→`existing_memory_conflict`；旧组全未映射→`unmapped`；含无 `source_fields_json` 条目→整组 `unmappable`；confirm 仅写安全新组（见 §6）；未 confirm 不迁移；冲突组后续由冲突/校验规则拦截或人工映射；测试 `catalog-p24-key-migration.test.ts` 3/3 |
| 上传/任务 | `POST /catalog/uploads`（query：`ownerCode` 必填、`fileName`（`*.txt\|*.xlsx\|*.csv`）、`ruleId?`、`importScope?∈full\|incremental`、`encoding?∈utf-8\|gb18030`（旧兼容 TXT 路径需要）、`rebuildOfVersionId?`；raw body；`Idempotency-Key`）；`GET /catalog/uploads?ownerCode=&status?=&limit?`（任务列表；`limit` 1–100 默认 50）；`GET /catalog/uploads/{id}`（任务 id 或原上传幂等键；成功/失败结果） | operator+admin（带 `rebuildOfVersionId` 重建仅 admin；operator 403） | P24 规则路径（`ruleId` 或货主生效规则；XLSX/CSV/明确分隔符 TXT）或旧 `whitespace_txt_v1` 兼容路径（无生效规则且无 `ruleId`）；接收即落 `catalog_import_tasks`；失败/中断可查；旧成功幂等结果兼容；同时支持任务列表恢复（按货主、状态、`limit`） |
| 候选 | `GET /catalog/candidates/{versionId}`（详情：版本、候选修订、`workflowStage`、`headRevision`、rule/scope/snapshot、合并基准、映射/差异计数、`readiness.reference`/`scanReady`、任务/错误等）；`POST /catalog/candidates/{versionId}/submit`（body：`expectedRevision`；幂等） | operator+admin（web） | 服务端计算可发布就绪与 blockers；提交管理员不新增审批节点 |
| 来源组 | `GET /catalog/candidates/{versionId}/groups`（query：`status∈all\|mapped\|unique_candidate\|no_candidate\|ambiguous\|conflict\|review\|invalid`、`q`、`page`、`pageSize∈20\|50\|100` 默认 20）；`POST /catalog/candidates/{versionId}/mappings`（body：`expectedRevision`、`items:[{sourceKeySha256,productId}]` 1–1000；幂等）；`POST /catalog/candidates/{versionId}/clear-mapping`（body：`expectedRevision`、`sourceKeySha256: string[]\|null`；幂等） | 读/写映射草稿=operator+admin；clear=admin | 只改候选草稿，不改全局记忆/当前目录；CAS 409 保留输入 |
| 模板 | `POST /catalog/candidates/{versionId}/templates`（body：`scope∈pending\|selected\|all` 默认 pending、`format∈xlsx\|csv` 默认 xlsx、`sourceKeySha256?:string[]`（≤5000；`selected` 必填）；返回 `template`+`downloadPath`；写 `selection_json`）；`GET /catalog/candidates/{versionId}/templates/{templateId}/download?format=xlsx\|csv`（默认 xlsx）；`POST /catalog/candidates/{versionId}/templates/{templateId}/validate?fileName=`（raw body；只读，写 run `base_revision=当前候选修订`，返回 `runId`/`baseRevision`/`templateRevision`/`summary`/`conflicts`/`errors`/`canApply`；幂等）；`POST /catalog/candidates/{versionId}/templates/{templateId}/apply`（body：`runId`、`expectedBaseRevision`；当前修订≠校验 `base_revision` → 409 `CATALOG_CANDIDATE_REVISION_CONFLICT`；幂等）；`GET /catalog/candidates/{versionId}/template-runs/{runId}/errors?format=json\|xlsx\|csv`（默认 json；xlsx/csv 返回错误补丁） | operator+admin（web） | 生成时记录候选修订仅上下文信息；`selection_json` 复现同一批来源组（不参与硬校验）；同来源快照/键定义/模板版本未变可重新校验后应用 |
| 发布/放弃/重建 | `POST /catalog/versions/{versionId}/publish`（body：`baseRevision`、`contentSha256`、`publishKind?:reference\|scan_ready`、`expectedRevision?`；P24 候选必填 publishKind/expectedRevision，旧调用可省略；幂等；响应含 `activeVersion`/`revision`/`operationId`/`publishedAt`/`ownerCode`/`ownerVersionNo`/`publishKind`/`candidateRevision`/`mappedCount`/`unmappedCount`/`deletedCount`）；`POST /catalog/versions/{id}/abandon`（admin；原因必填；幂等）；`POST /catalog/versions/{id}/rebuild`（admin；从上传原文重建；幂等） | admin | 既有语义保持；发布确认进审计；失败不覆盖当前目录 |
| 纠错 | `POST /catalog/versions/{versionId}/corrections`（admin；body：`reason`（1–500）、`scope∈source_group\|partial_barcodes`、`sourceKeySha256?`、`barcodes?`（≤5000）、`newProductId?`；`source_group` 必填 `sourceKeySha256`+`newProductId` 且不得带 `barcodes`；`partial_barcodes` 必填 `barcodes` 且不得带 `sourceKeySha256`/`newProductId`；幂等）；`GET /catalog/versions/{versionId}/corrections?page=&pageSize=`（pageSize 1–50 默认 20）；`GET /catalog/corrections/{id}`（correctionId；详情含 version/ownerVersionNo/readiness） | 写=admin；读=登录（web） | 影响预览/范围/待核对；旧版与旧事实不改 |
| 旧全局 | `GET /catalog/legacy/{overview,versions,versions/{versionId}/entries,versions/{versionId}/source,barcode-trace}`（只读）；`POST /catalog/legacy/versions/{versionId}/copy`（admin；幂等） | 读=登录；copy=admin | 沿用；不继承旧归属 |
| 既有查询 | `GET /catalog`（`ownerCode` 缺省=旧全局只读兼容）、`GET /catalog/versions`、`GET /catalog/versions/{id}`、`GET /catalog/versions/{versionId}/source`、`GET /catalog/versions/{versionId}/diff`、`GET /catalog/search\|lookup\|spec-summary\|barcode-trace\|export`、`GET /catalog/versions/{id}/handoffs`、`GET /catalog/handoffs*` | 登录（web） | 扩展发布态/映射/摘要/历史快照；旧全局只读兼容；既有交接动作不变 |
| 设备/扫描 | `GET /scan/catalog/manifest?ownerCode=`（`x-client-channel: web-pda`；`ownerCode` 省略=旧全局只读兼容；miniapp 403）；`GET /scan/catalog/legacy/manifest`（web-pda；miniapp 403）；`GET /scan/catalog/versions/{versionId}/entries`（web-pda）；`GET /scan/catalog`（`x-client-channel: any`；只读 v1 兼容目录，PDA 旧协议访问计入发布门禁）；既有 `/scan/plans/:id/facts\|submit` 校验扩展（未新增绕行接口） | 渠道按上述 + 登录；`read` 中间件拒绝 miniapp | 货主当前目录/发布态/条目完整性摘要 `entriesSha256`；不新增绕过校验的扫描接口；旧全局只读 |
| 待核对处理（P24-21/F-07） | `GET /outbound/{id}/review-marks`（query：`status∈pending\|resolved\|dismissed\|all` 默认 pending、`subjectKind∈scan_fact\|job_item\|bucket_selection` 可选；返回 markId/subjectKind/subjectId/barcode/reasonCode/reasonText/note/status/subjectActive/canClose/actions/createdAt/resolvedAt/resolvedBy）；`GET /catalog/review-marks`（query：`ownerCode` 必填、`status`、`subjectKind`；Web 待核对队列）；`POST /outbound/{id}/review-marks/{markId}/close`（body `{status:'resolved'\|'dismissed', note:1–500}`；Web operator+admin；无新增权限点；无 `Idempotency-Key`要求） | operator+admin（Web 登录；pda/miniapp 403） | 仅 pending 且 subject 已失效/已归行可关闭；subject 仍 active → 409 `CATALOG_REVIEW_SUBJECT_ACTIVE`（先撤回/替换/归行）；已关闭 → 409 `CATALOG_REVIEW_ALREADY_CLOSED`；不存在/不属于该单 → 404 `CATALOG_REVIEW_MARK_NOT_FOUND`；空白 note 422；旧库未迁移 062 → 409 `SCHEMA_NOT_MIGRATED`；状态更新与 `catalog.review` 审计（`subjectKind`/`subjectId`/`reasonCode`/`status`/`note`）同事务；**自动关闭（同事务+审计）**：scan fact 撤回（扫码记录已撤回）、work item 撤回/替换（作业项已撤回/作业项已替换）、待归行撤回（待归行已撤回）、待归行 assign 正式行（待归行已归入正式行）；已关闭记录不重新纳入有效统计；不暴露内部 ID/UUID |
| 出库/桶 | `GET /outbound/{id}/bucket-options`（**`x-client-channel: any`：web/pda/miniapp 在线渠道均可，登录态**；只读实桶候选：当前仓库/货主/商品/行批号等级、`is_shadow=0`、`pieces>0`；不写表、不锁库存、不新增离线选桶）；既有 `/web/lists/stock`、`/stock/buckets` 只读候选；`POST /outbound/{id}/scan-records`、`POST /outbound/{id}/scan-candidates/check`、`POST /scan/...`、Web 确认 | 桶候选渠道 any（只读）；其余现行矩阵 | 校验/冲突/待核对；Web 确认唯一扣减；端侧在线渠道与 Web 同口径（本批不新增端侧离线选桶页面） |

### 14.2 契约与错误码

- 新增 Zod schema 并同步 `npm run openapi` 生成物（`docs/api/openapi.json`、`ENDPOINTS.md`）；字段变更遵循兼容（新增可选字段优先）；不新增内部 ID 展示。**P24 契约/文案（2026-12-18 t17 核对）**：`catalogBarcodeTraceResultSchema.versions[].weightGrams` 为 nullable（草稿候选可被轨迹回放）；`catalogImportRuleCreateSchema.weightUnit` 可空；`catalogP24Copy.weightUnitUnknown`（存在重量单位未确认的条码，不能发布参考重量；请管理员确认单位后重建候选）与 `weightUnitConfirmHint`（重量单位确认后需重新校验/重建候选（原草稿保留，不自动改写））已入契约。**P24-20/t19-t21 补充**：模板目标字段 `systemProductCode`（系统商品编码，对应 `master_products.code` 非内部 UUID）；`catalogTemplateErrorSchema.target` 与 `catalogTemplateConflictSchema.targets[]` 含 `systemProductCode`（nullable default null）；候选摘要 `catalogProductSummary.code` 用于展示/目标；`catalogDiffRow` 加性字段 `oldProductCode`/`newProductCode`；`catalogBarcodeTraceResultSchema.versions[]` 加性可选 `productCode`/`currentProductCode`；目录条目/查码/搜索/设备条目/轨迹/导出 `productCode` 来自 `product_code_snapshot`（旧行无快照时回退当前商品 code，不回填；内部 UUID 显示 `—`、不参与匹配；历史保留当时编码）；库存综合搜索（`GET /web/lists/stock`、`GET /stock/as-of`）`searchField` 支持 `productCode`（标签“商品编码”，位于品名/型号后、业务编码前；固定可见可用、不因货主能力字段配置隐藏；与 name/model/ownerName/warehouseName 同类固定字段，始终参与 `all` 且 `searchField=productCode` 始终允许，不受货主字段 visible/searchable 关闭影响；只匹配非内部 UUID 的真实 `master_products.code`，不匹配内部 UUID/货主编码；不要求先选货主——未指定时按行匹配所有货主真实商品编码如 003/011/014，指定货主时仍按原货主过滤；覆盖库存查询/分桶/客户图/as-of/型号候选/清单；不写库存），`searchFieldLabel`/综合搜索 chip 显示“商品编码”，占位“货主/品名/型号/商品编码，如 003 或 货主 003”，命中高亮与列表/客户图/分仓/截止/清单同一生效条件（含型号候选）；`keyword` 语义不变。**旧 P19/P18 “不匹配内部 code” 表述由 `P24-20` 更新为“不匹配内部 UUID/货主编码；非内部真实商品编码可搜”，历史行保留。**
- **F-05 契约（t24）**：`catalogImportRuleActivateInputSchema` 增 `confirmKeyMigration`（默认 false）；新增 `catalogRuleKeyImpactSchema`、`catalogRuleKeyImpactConflictSchema`、`catalogRuleKeyMigrationResultSchema`、`catalogRuleKeyImpactQuerySchema` 与 `CATALOG_KEY_MIGRATION_CONFLICT_REASONS=['product_conflict','mixed_mapping','invalid_target','existing_memory_conflict']`；`CATALOG_MAPPING_SOURCES` 增 `'key_migration'`（DB `mapping_source VARCHAR(24)` 无 CHECK，无需迁移）；activate 响应 `mappingImpact` 增 `staleCandidates` 与 `keyMigration{confirmRequested, executed, safeGroups, safeBarcodes, migratedGroups, migratedBarcodes, skippedGroups, skippedBarcodes, conflictGroups, conflictBarcodes, unmappedGroups, unmappedBarcodes, unmappableGroups, unmappableBarcodes}`；OpenAPI/ENDPOINTS 已更新；幂等重放不重复迁移/审计（`confirmKeyMigration=true` 纳入幂等输入，false 兼容旧输入）；测试 `catalog-p24-key-migration.test.ts` 3/3（t24 报告，requirements 未执行）。
- **评审整改契约（P24-21/F-01/F-03/F-04/F-06/F-08/F-11；t23/t25）**：①**内部 UUID 商品编码不入快照/API/导出**——写入点统一 `businessProductCode(code)=isInternalProductCode(code)?null:code`（upload 继承/映射保存/模板应用/纠错复制；清空映射→NULL），读取/返回层对内部 UUID 输出 null（前端 `—`、导出 `—`）：条目/查码/搜索/设备条目 `productCode`、查码 `product.code`（内部 UUID 省略）、轨迹 `productCode`/`currentProductCode`、差异 `oldProductCode`/`newProductCode`、候选组 `product.code`（`catalogProductSummarySchema.code` 改 nullable，内部 UUID 为 null）；`product_id`/内部匹配仍 UUID；旧行/旧版 NULL 不回填；真实 003/011/014 保留；②**`GET /catalog/export` 增 `商品编码` 列**，XLSX 列序 **条码 / 规格 / 商品编码 / 重量（千克）/ 版本**；商品编码优先 `product_code_snapshot`、旧行回退当前非内部 `master_products.code`、内部 UUID 输出 `—`（`catalogExportCopy.productCode='商品编码'`、`noProductCode='—'`；文本列沿用 XlsxWriter 公式注入防护）；③**as-of 待确认单据**（`pending.inbound`/`pending.outbound`）`searchField=productCode` 与 `all` 按非内部 UUID 真实 `master_products.code` 匹配（SQL 守卫排除内部 UUID；货主编码不匹配；NFKC/大小写/分组/精确/模糊与主表一致；`productCode` 为固定字段、不受 `externalCode` 货主字段权限开关影响；`keyword` 旧语义不变）；④**`readiness.reference`/`scanReady` 的 `invalidBarcodes` 按失效（invalid）组条码数之和计算**（不再固定 0；与 `invalidGroups`/mappingCounts 一致；失效组发布被拒 `CATALOG_CORRECTION_REQUIRED`）；⑤候选 stale 写路径（mapping/clear-mapping/submit/template create/validate/apply）返回 409 `CATALOG_CANDIDATE_STALE`（§8.1），`rebuild` 允许恢复，publish 维持既有检查；⑥**A06/F-08**：歧义组 `status=ambiguous` 且候选 2 个、`product`/entries `product_id`/mapping 均 null（不静默选）；记忆与旧码归属冲突组 `status=conflict`、不自动映射、readiness/publish 报 `CATALOG_CORRECTION_REQUIRED`；admin 新路由 operator → 403 `ROLE_NOT_ALLOWED`；mapping 过期 `expectedRevision` → 409 `CATALOG_CANDIDATE_REVISION_CONFLICT`；⑦待核对处理与 `catalog.review` 审计见 §14.1/§8.3/§14.3；F-05 规则键迁移按 t24 实际回写；F-02/F-04 UI/F-10 见 §15；测试：`catalog-p24-review-fixes.test.ts` 6/6、`catalog-exports.test.ts` 同步新表头、`p24-review-workflow.test.ts` 3/3、`stock-as-of-p18` F-06 1/1（t23/t25 报告，requirements 未执行，待 verifier 复核）。
- 错误码（沿用并新增，中文可读；**2026-12-18 t16 已按实际代码核对**）：沿用 `OWNER_CATALOG_DISABLED`、`SCHEMA_NOT_MIGRATED`、`CATALOG_BASE_CHANGED`、`CATALOG_NOT_PUBLISHABLE`、`CATALOG_PUBLISH_BLOCKED`、`CATALOG_LEGACY_IMMUTABLE`、`BARCODE_OTHER_OWNER`、`UNKNOWN_BARCODE`、`LINE_PRODUCT_MISMATCH`、`PRODUCT_MISMATCH`、`PACKAGE_ALREADY_COUNTED`、`LINE_NOT_IN_PLAN`、`OWNER_MISMATCH` 等；**P24 实际新增/使用**：`CATALOG_RULE_INVALID`、`CATALOG_RULE_CHANGED`、`CATALOG_RULE_INACTIVE`、`CATALOG_CANDIDATE_STALE`、`CATALOG_CANDIDATE_REVISION_CONFLICT`、`CATALOG_IMPORT_INVALID`（含行号/列/原因）、`CATALOG_FILE_INVALID`、`CATALOG_FILE_UNSUPPORTED`、`CATALOG_FILE_TOO_LARGE`、`CATALOG_ROW_LIMIT`、`CATALOG_UNZIP_LIMIT`、`CATALOG_ENCODING_UNSUPPORTED`、`CATALOG_WEIGHT_PRECISION`、`CATALOG_WEIGHT_UNIT_UNKNOWN`、`CATALOG_TEMPLATE_STALE`、`CATALOG_TEMPLATE_CONFLICT`、`CATALOG_MAPPING_TARGET_INVALID`、`CATALOG_SCAN_NOT_READY`、`CATALOG_SCAN_UNMAPPED`、`CATALOG_SCAN_AMBIGUOUS`、`CATALOG_CORRECTION_REQUIRED`、`CATALOG_PUBLISH_KIND_INVALID`、`CATALOG_REVIEW_REQUIRED`（待核对 409 提示）、`CATALOG_ABANDONED`、`CATALOG_NOT_ABANDONABLE`、`CATALOG_OWNER_MISMATCH`、`CATALOG_REBUILD_UNAVAILABLE`、`CATALOG_VERSION_UNAVAILABLE`、`CATALOG_NOT_PUBLISHED`、**`CATALOG_REVIEW_MARK_NOT_FOUND`（404，F-07）、`CATALOG_REVIEW_ALREADY_CLOSED`（409，F-07）、`CATALOG_REVIEW_SUBJECT_ACTIVE`（409，F-07）**；共享 `IDEMPOTENCY_CONFLICT`、`OWNER_INACTIVE`、`OWNER_NOT_FOUND`、`NOT_FOUND`、`CLIENT_NOT_ALLOWED`（miniapp 访问目录管理/设备目录 403）。**具体状态码/文案以实际 `AppError` 与 `openapi.json` 为准**；后续变更回到本节与验收表。
- 幂等：写命令 `Idempotency-Key` + 输入摘要；同键同输入返回原结果；同键不同输入 409/拒绝并留证；发布/上传/模板应用/纠错/回传均适用。

### 14.3 审计

- 记录：规则确认/等价/取代（`catalog.rule.save/activate`）、上传与重新解析（`catalog.upload` 补 owner/规则/范围/修订）、候选内映射草稿（`catalog.candidate.mapping`，含操作者/前后/修订）、模板生成/校验/应用（`catalog.template.*`，含 templateId/修订/通过/错误计数/上下文摘要）、提交（`catalog.candidate.submit`）、发布（`catalog.publish` 补发布态/范围/映射记忆变更计数/前后版本）、放弃/重建/复制旧全局（补 owner/原因/基准）、纠错（`catalog.correction.create/publish` 含旧/新商品/范围/原因/影响/待核对数）、设备冲突/待核对处理（`scan.conflict`；**`catalog.review`**：P24-21/F-07 起由手动关闭 `POST /outbound/{id}/review-marks/{markId}/close` 与自动关闭 `resolveSubjectReviewMarks` 写入，targetId=单据 id，before/after 含 `subjectKind`/`subjectId`/`reasonCode`/`status`/`note`，操作者为当前会话账号；与标记状态更新同事务，失败回滚；已关闭记录不重新纳入有效统计）。不落完整源文件/机密；`ref`/内部 ID 不进界面/导出/日志/错误提示（审计原始数据折叠区例外沿用既有）。
- 审计与业务写入同事务；失败回滚不产生“半审计”。
- **评审整改审计补充（P24-21）**：F-07 `catalog.review`（手动关闭/自动关闭，字段见上）；F-05 `catalog.rule.activate` after 含 `keyMigration` 结果（confirmRequested/executed/safe/migrated/skipped/conflict/unmapped/unmappable 组与条码计数；幂等重放不重复迁移/审计）。

---

## 15. Web 全页与页面要求

### 15.1 形态与导航

- 管理目录从 960px 抽屉改为**应用主内容区全页**，沿用 `/catalog?manage=1`（可直达/刷新/分享；不新增路由/侧栏/菜单项/权限点）。
- 保留查询 B 首屏（`CATALOG_PAGE_SPEC` §19.1）；全页内左侧固定章节导航（或 1280 顶部紧凑导航），右侧内容；**章节**：① 恢复候选/候选任务 ② 导入与文件规则（货主、范围、规则/字段/单位/来源分组预览、解析错误）③ 来源商品对应（全宽组表服务端分页/筛选/搜索、完整商品选择、唯一候选批量确认、组级模板下载/上传）④ 模板预览与错误清单 ⑤ 差异与发布（基准、删增改、未映射、发布态选择/发布确认）⑥ 纠错全页（原目标/新目标、范围、影响、原因、新版本）⑦ 版本历史 ⑧ 设备交接（沿用）⑨ 历史全局目录（只读/复制）。
- 返回查码保留货主与搜索条件；浏览器后退恢复上一个章节；章节可只读浏览；**步骤导航不把未验证步骤涂成“已完成”**（只显示当前步骤/服务端校验证据）；发布资格由服务端校验决定。
- 不复制原型自写壳布局；使用现有 ProLayout/PageShell/Toolbar/ProTable/Table/Drawer/Modal/Popconfirm/Alert/RequestError 等与 antd 6.7/ProComponents/token；不引入新 UI 库/字体。

### 15.2 来源组表与批量操作

- 全宽；服务端分页/筛选（已确认映射/首次唯一候选/无候选/歧义/归属冲突/待核对/失效）与搜索（来源名/编码/规格/目标完整品名+规格）；显示组数、影响条码数；不要求逐条选商品。
- 1280 时筛选项可放顶部（避免长规格/目标商品被侧栏挤压）；临时未完整/失效/冲突状态用中文标签（不只靠颜色）；**目标商品统一展示 `[系统商品编码（非内部 UUID）, 外部编码, 完整品名, 规格型号]`**（内部 UUID 显示 `—`/省略；不显示内部 ID/货主编码）；覆盖候选组目标、唯一候选批量确认、详情、模板错误/冲突 target、差异、查码/轨迹/目录表（`product-display.ts` 统一函数；P24-21/F-02，t26 已实现、待复评）。
- 勾选条数与批量工具栏占位固定（勾选/批量切换不造成表格位移）；筛选后已选隐藏项仍保留时明确显示并提供清空；批量操作确认展示全部受影响组与条码数。
- 完整商品选择可用弹窗/官方选择器或行内搜索，支持空规格精确匹配提示；商品选择结果只写候选草稿。
- 模板下载（全部待处理/选中）、上传校验预览（通过/冲突/错误与影响）、应用通过项（唯一主动作，无通过项禁用）、下载错误组；分步状态与“来源快照/规则键/模板版本已变化（需重下/重校验）”或“候选修订已变化（需重新预览后应用）”提示（前者为硬失效，后者重新校验即可，不永久失效）。

### 15.3 差异与发布 / 纠错 / 状态

- 差异与发布：显示基准版本、范围（全量/增量）、新增/修改/删除（含删除数及样例）、未映射数、已映射数、商品归属变化（含 `oldProductCode`/`newProductCode`；内部 UUID 显示 `—`/省略）、来源组计数（单列）；两种发布态选择与后果说明（参考：未映射仅查资料；扫码可用：要求全部对应）；发布确认/取消，超时后查询结果；放弃候选独立+原因+二次确认；重建保留旧候选。**候选 stale 显示与重建入口；发布成功后同步/清理导入章节上传结果标签，不显示过期“待发布”（重复上传提示保留至重建/切换候选；P24-21/F-04/F-10，t26 已实现、待复评）。**
- 纠错：从版本/条码/来源组入口进入；原因必填；范围选择（完整来源组/部分条码来源描述错误及修来源入口）；影响预览（受影响条码、待处理作业项、旧目录使用情况；未知显示未知）；发布确认展示新版本/影响；旧版与历史只读。
- 空/错/加载/禁用/过期/冲突/无权限互斥；不闪假 0/假空态；加载失败给重试；关闭弹窗/章节导航恢复焦点；键盘可达、焦点可见；危险操作（放弃、纠错发布、批量清空、全量删除确认）不与主操作并排且有后果说明与二次确认；每页最多 1 个主操作。
- 1440×960 与 1280×800：覆盖长规格、完整目标商品、状态、批量操作、模板错误、纠错、交接、发布确认；页面零横滚、表内横滚；不缩字号/隐藏字段换密度；200% 文本缩放不破版（按 P23 范围口径，如适用）。
- 现有页面/抽屉中的旧管理入口与文案按全页更新；查码/搜索/版本历史/交接/旧全局读路径不回退；P23 的查询 B、A-01 门禁、换货主重置、回焦等保持。

---

## 16. 测试、证据、L0–L3 与发布单元

### 16.1 分层与执行边界（`TEAM_TEST_GOVERNANCE` §30）

- 子批只跑：**L0** `npm run check:preflight` + 定向 API/契约/Web 单测（`npx tsx --test apps/web/tests/<file>.test.ts`）；**L1** `npm run test:e2e:impact -- --base=<ref>`（impact-map 先行、无映射 fail closed；`contracts`/`pages`/`components` 映射 `all` 时按合同定向 spec 集并记录清单）；**L2** `npm run build` + 定向 API/单测 + 受影响 E2E；本批有迁移时加 up/down/再 up 演练、owner/约束/指纹核对。**禁止子批跑完整 `npm run test`/完整 `npm run test:e2e`。**
- **最终候选一次完整 L3**：在包含 P24 累计代码/测试 + 全部 P24 closeout docs 的最终候选 SHA 上执行一次完整 `npm run test` + 完整 `npm run test:e2e`（主套件/目录套件分别执行、分别记录、分别判定；`retries=0`、`workers=1`、独立临时库；先清 4313/5176/4312/5175 与 `maozhi_test_*`）；同一时间一个重负载运行者；`apps/web/tests` 按合同补充并记录。
- 失败：立即冻结 `.local/evidence/p24/l3/<轮次>/`（trace/error-context/截图/JSON/API 日志）；分类产品/测试/环境/共享状态；缩小到单 spec→单用例→`--repeat-each=5` 记通过数；repeat5 不覆盖首败；修复落新 SHA 后完整重做；同 SHA 同条件一次常规 L3、默认每批最多 2 次、第 3 次须队长/用户批准并登记、不自动第 3 次；L3 后不追加提交（含 docs，确需 docs-only 回写须事先批准）。
- **不继承 P23 FL 例外**：FL-09/FL-20 等保持 OPEN；若最终候选仅剩需豁免项，须用户针对 P24 候选明确批准；按原始数字记录、不写全绿、不关 FL；FL 关闭按 `E2E_FLAKE_LEDGER` 关闭标准；三个结论分离（L3 通过 ≠ FL 关闭 ≠ 可合并）。
- 测试代码改动：先证明旧写法稳定失败或规格变更；禁止删断言/加固定 sleep/retries/fixme/放宽阈值掩盖；测试改动与产品改动同等评审/登记。**旧“未映射可人工归行”断言按 P24-10/11 规格失效，必须显式改写为“未映射不成功/待核对”负向断言并在 `P24_ACCEPTANCE` 登记，不静默删除。**

### 16.2 迁移验收

- 隔离测试库 up/down/再 up；旧目录版本/条目/原文件哈希、旧 `scan_facts`/`scan_fact_context`、库存/流水指纹不变；`owner` 空值/外键/约束检查；down 在 P24 数据存在时显式拒绝且不删数据；不删业务数据凑演练；不在开发样本/常驻预览/生产库演练或应用。

### 16.3 自动化覆盖（至少）

A01–A33（`P24_ACCEPTANCE` §2）及补充用例：上传任务持久化与失败任务/幂等键查询（`catalog_import_tasks`）、跨货主同码、首次唯一候选批量确认、旧组复用、描述冲突、空规格、模板硬上下文过期但条数不变 vs 仅候选修订变化重新校验后可应用、同组不同目标全部冲突、相同重复行合并、部分应用/错误补丁重传、单位/精度/零重量、未知单位、全量删除、增量继承、商品关系进入摘要与差异、已发布纠错、待核对排除、在线改品（002/566/037/672）、同品多行（含缺 lineId 拒绝）、PDA 离线迟到/冲突、重复 UUID 同正文幂等、同 UUID 改正文拒绝留证、件重桶跨货主/仓库/商品/订单行拒绝、桶库存不足 Web 确认非负库存、所有非确认动作库存零变化（目录发布/纠错/扫码/选桶/回传）、旧全局只读/复制不继承、旧 `whitespace_txt_v1` 兼容路径、30,000 行大文件服务端聚合分页及资源记录、1440/1280 与键盘可达/无位移。

### 16.4 真实样本与合成数据

- 中新样本只读解析与计数核验（12,950/12,950/136/6 品名；重量 60–324、5,187 带 .5；`sku.xlsx` 4 列无表头）；不写样本库/不接业务写接口；不宣称真实匹配率（缺商品清单）。
- 至少两家独立合成货主：无编码、稳定随机编码、不同字段/名称规格、缺批号；全部经配置/API 建立；不写死中新 A/B/C/D、6 品名、136 组、条码长度/前缀。

### 16.5 视觉与独立评审

- 非实现者做设计理念审计（1440×960/1280×800；对照参考图/原型为意图非像素）；`principle gap` 必须修复，`acceptable deviation` 记录理由与影响；审计通过 ≠ L3 通过 ≠ 可合并。
- 独立评审覆盖：权限/不变量/迁移/契约/状态机/恢复/扫码/桶/离线/旧断言改写/A01–A33 证据；实现者不给自己签通过；`needs_revision`/`reject` 未关闭不得进入下一阶段；L3 执行前需评审与审计通过。
- 设备模拟器、实体设备、现场业务分别记录；实体设备未验证不得写现场通过；不为截图向样本库造数。

---

## 17. 待确认、缺口与后续

1. **真实业务事实（不猜；含用户 2026-12-18 澄清）**：中新重量单位；A 列准确含义；136 组与真实系统商品清单对照（可由有权限系统只读取得）。本地预览事实：`master_products.code`=003/011/014（非内部 UUID，真实商品编码）、`external_code`=NULL、默认货主 `owner_code=S0001`；系统另有宁波中新（`SUPP000002`）货主；`sku.txt`/`sku.xlsx` 136 组与真实商品清单的对照仍未完成。**P24 不自动跨货主、不自动迁移商品归属；需用户确认目录货主（S0001 或 SUPP000002）与 136 组对照后，才能做真实规则确认/样本映射/业务发布。** 只影响真实货主规则确认、样本映射与业务发布，不阻断通用能力、合成数据自动化与契约实现。
2. **真实数据无法区分两个系统商品**：界面显示“信息不足”，给出补字段/修来源入口；不借模糊匹配或临时选择掩盖；不承诺任意 30,000 个全新描述可自动对应。
3. **PDA/小程序离线选桶页面**不在本批（残余）；实体设备验收（M71 扫码/断电/弱网/戴手套）留现场。
4. **设备目录缓存与回传**：现有 PDA 实现需按本规格核对 manifest/离线校验/回传冲突；若发现超出“相关路径”的大改版（新增页面/新协议），停下报告并另批。
5. **残余缺口**：`CATALOG_PAGE_SPEC` §4/§13/§18.1 的同规格偏离 >10% 标黄、全局交接登记时间字段（P23 已登记 G-01/G-02）不在 P24 自动纳入；若本批全页需要，先补决定/规格并获批。
6. 真实映射率、真实设备与生产验收均未做；`06d64be3` 起点之上不重跑/不修改 P23 L3 历史结论；不继承 P23 FL 例外。
7. **评审整改（2026-12-18；`DECISION_LOG` P24-21、`P24_ACCEPTANCE` §8.5）**：F-01…F-11 口径与整改追踪见 P24-21/§8.5；F-05 规则来源键变化预演 `GET /catalog/import-rules/{ruleId}/key-impact?ownerCode=` 与 `confirmKeyMigration` 已按 t24 实际回写（Web UI 待 t29 收尾）；F-10 已按 t26 实现（import-section 清理/同步上传结果，待复评）；真实事实（003/011/014 为中新商品编码、`owner=S0001`、`external_code=NULL`、另有 `SUPP000002`、136 组对照未完成）保持不变，不猜/不自动跨货主/不迁移归属；F 整改状态见 `P24_ACCEPTANCE` §8.5，未写通过。

## 附录 A：A01–A33 锚点（详细追踪表见 `P24_ACCEPTANCE` §2）

| 编号 | 主题 | 规格锚点 |
|---|---|---|
| A01–A02 | 样本计数/完整描述分组 | §3、§4、§16.4 |
| A03–A06 | 复用/跨货主/稳定随机编码/冲突 | §3、§6 |
| A07–A08 | 唯一候选批量确认/空规格 | §6、§7 |
| A09–A13 | 模板过期/同组不同目标/重复行/部分应用/目标异常 | §7 |
| A14 | 单位/精度/零重量 | §5 |
| A15–A16 | 全量删除/增量继承 | §9 |
| A17 | 未映射扫码 | §10.2、§12.1 |
| A18 | 商品关系进入摘要与差异 | §11 |
| A19–A20 | 并发修订冲突/发布超时幂等 | §8.2 |
| A21–A22 | 纠错/旧离线回传 | §10.3、§12.3 |
| A23–A25 | 在线改品/未改行保留/新行不迁移 | §12.1 |
| A26–A27 | PDA 离线改单/临时换规格 | §12.3 |
| A28–A29 | 件重桶范围/余量 | §12.2 |
| A30 | 非确认动作库存零变化 | §1.2、§12 |
| A31 | UUID 重试/改正文 | §12.3 |
| A32 | 30,000 行大文件 | §4、§16.3 |
| A33 | 1440/1280 与键盘 | §15、§16.5 |

## 修订记录

- 2026-12-19（t10，收口状态同步，docs-only）：补收口状态（t31 重建语义 P24-22；t32 复评 pass；t33/t34 Web 审计整改与受限验证：`1a5aed68` preflight 0、Web 31/31、build 0、目录 E2E 16/16；t9 最终复评 pass/principle gap 0/R-01 low/AD-03-04-05；t30 L2 原始数字；A26/A27 与 D-02/03/04/D-06 设备现场残余）；明确最终候选（含 closeout docs）与完整 L3 待 t11、不写 L3 通过/全绿/可合并、未 merge/push/预览/应用迁移、不继承 P23 FL 例外；真实样本/owner 事实保持不变。同步 `P24_ACCEPTANCE` §2/§8.5/§8.6/§9/§10、`DECISION_LOG` P24-23；只改 docs 与 `.local`，未改产品/测试/迁移、未 commit/push；未触碰 B9 print 未提交内容。
- 2026-12-18（t31，requirements 候选重建口径同步，docs-only）：新增 P24-22（`rebuild` 始终基于当前 head 生成新候选；重建 duplicate 查询排除被重建版本自身，不因内容与自身/历史一致返回 duplicate；非重建上传同内容其他版本重复仍 `duplicate=true, version=null, matchedVersionId`；重建候选 base=当前 head、workflow_stage 按解析/映射结果非 stale、旧候选保留；重建已发布版本不移动 head；审计 `catalog.upload` after `rebuildOfVersionId`；幂等标记区分重建/非重建，同 key 不一致 409 `IDEMPOTENCY_CONFLICT`）；同步 §8.1/§8.2 恢复场景、`P24_ACCEPTANCE` G-25/F-04、`DECISION_LOG` P24-22；无 HTTP 契约/迁移变更；只改 docs 与 `.local`，未改代码/测试、未跑测试/构建、未 commit/push。
- 2026-12-18（t27，requirements 评审整改规格回写，docs-only）：按 `.local/evidence/p24/review.md` F-01…F-11 与 t23/t25/t26 已落地实现回写——§6 商品编码内部 UUID 脱敏（helper/读取/导出/currentProductCode）；§7/§8.1/§8.2 候选 stale 持久化与写路径 409 `CATALOG_CANDIDATE_STALE`、`parsing`/`parse_failed` 由 `catalog_import_tasks` 表达；§8.3 待核对处理（operator+admin，仅 subject 失效/已归行可关闭，自动关闭，`catalog.review` 审计）；§10.1 `invalidBarcodes` 计数；§10.3/§12.1 A25 无上下文保守待核对；§14.1 新增待核对列表/关闭接口（`GET /outbound/{id}/review-marks`、`GET /catalog/review-marks`、`POST /outbound/{id}/review-marks/{markId}/close`）；§14.2 评审整改契约（F-01/F-03/F-06/F-11、导出商品编码列、as-of 待确认搜索、内部编码脱敏、review 错误码 `CATALOG_REVIEW_MARK_NOT_FOUND`/`CATALOG_REVIEW_ALREADY_CLOSED`/`CATALOG_REVIEW_SUBJECT_ACTIVE`）；§14.3 `catalog.review` 审计字段；§15.2/§15.3 F-02/F-04/F-10 界面；§17 增评审整改项；§13.1 `product_code_snapshot` 内部 UUID 不写（F-01）；§6/§14.1/§14.2/§14.3 规则键变化预演 `GET /catalog/import-rules/{ruleId}/key-impact?ownerCode=` 与 `confirmKeyMigration`/`keyMigration`/`mapping_source='key_migration'`/审计/幂等（F-05，按 t24 实际）；同步 `P24_ACCEPTANCE` §8.5 F 追踪/A25/A34/A35/G-07/W-02/W-05/W-11/P-02/P-06/P-07 与 `DECISION_LOG` P24-21。t28 F-07 UI 代码已见、t29 F-05 UI 待收尾；只改 docs 与 `.local`，未改产品/测试/迁移、未跑测试/构建、未 commit/push；**未写完成/通过**。
- 2026-12-18（t22，requirements 规格同步，docs-only）：按用户 2026-12-18 商品编码澄清与 t19/t20/t21 实现回写——§6 商品编码语义（`master_products.code` 非内部 UUID 为真实商品编码、`external_code` 为外部编码；候选 `code_exact` 可命中两者、精确完整值区分大小写；内部 UUID/货主编码不匹配；映射身份仍按 `product_id`）；§7.1/§7.2 模板目标增“系统商品编码”（`systemProductCode`）并保留外部编码/品名/规格，任一/组合须唯一指向同一同货主启用商品、多法指向不同→`CATALOG_TEMPLATE_CONFLICT`、错误/冲突 target 含 `systemProductCode`；§11 `product_code_snapshot` 进入摘要/差异（`oldProductCode`/`newProductCode`）/历史/轨迹（`productCode`/`currentProductCode`）、旧版 `content_sha256` 不重算、旧行回退不回填；§13.2/§13.3 `catalog_entries.product_code_snapshot VARCHAR(80) NULL` 加入列清单与 down 守卫；§14.2 契约补充（模板目标、错误/冲突 target、差异/轨迹加性字段、条目/查码/搜索/设备条目快照、库存综合搜索 `productCode` 字段/占位/标签/高亮、旧“不匹配内部 code”更新；t20 补充：`productCode` 与 name/model/ownerName/warehouseName 同类固定字段、始终参与 `all`/显式 `searchField` 始终允许、不受货主字段权限关闭影响、不要求先选货主且未指定货主时匹配所有货主真实商品编码【003/011/014 可分属不同货主】、指定货主仍过滤、覆盖库存查询/分桶/客户图/as-of/型号候选/清单、不写库存）；§17 记录真实事实（003/011/014、external_code NULL、S0001/SUPP000002、136 组对照待确认、不自动跨货主/迁移归属）；§2 增 C18；修订记录。只改 docs 与 `.local`，未改产品/测试/迁移、未跑测试/构建、未 commit/push。
- 2026-12-18（t18，requirements 规格同步，docs-only）：按 backend-core t17 实际实现回写——§5 新增单位未确认（`rule.weightUnit=null`）草稿口径（允许导入、仅原始重量语法校验、不换算/不判 100g、raw 保留、`weight_grams`/`weight_tonnes`/`weight_unit` NULL、映射/模板可用、reference/scan_ready 发布 422 `CATALOG_WEIGHT_UNIT_UNKNOWN`、补单位路径=等价规则版本+activate+rebuild/重传、旧草稿/旧版本保留、已发布目录/查码/扫码/manifest 不受影响）；§8.1/§8.2 增单位未确认草稿状态与恢复；§10.1 发布门禁增 `weight_tonnes` 非空条件；§13.2 `catalog_entries.weight_tonnes` 改 NULL、DROP `catalog_entries_chk_1`、ADD `catalog_entry_weight_tonnes_chk`；§13.3 down 守卫增 `weight_tonnes IS NULL`（先于 DDL，含错误信息）并 down 恢复 NOT NULL/原 CHECK，保留 `scan_fact_context` 5 列守卫；§14.2 补 trace `weightGrams` 可空/copy 文案/规则 weightUnit 可空；同步 `P24_ACCEPTANCE` A01/A02/A14/G-02/G-05/G-16/G-23/M-01/M-04/M-05 与 `DECISION_LOG` P24-6/P24-16、`IMPLEMENTATION_PLAN`；只改 docs 与 `.local`，未改产品/测试/迁移、未跑测试/构建、未 commit/push。
- 2026-12-18（t16，requirements 规格同步，docs-only）：按 `apps/api/src/features/catalog/p24-routes.ts`/`p24-openapi.ts`、`docs/api/openapi.json`/`ENDPOINTS.md` 与 062 实际实现核对——§13.1 `catalog_templates` 增 `selection_json JSON NULL`（`scope=pending|selected|all`、`keys`=来源组 sha256；供下载/错误补丁复现同一批来源组；不参与硬校验、不暴露内部键到前端）并注明规则 API 格式 3 值 vs DB CHECK 4 值；§7.1 增模板行选择说明；§14.1 按实际重写全部 P24 路由（新增 `GET /catalog/uploads` 任务列表、模板下载 `GET .../download?format=`、校验 raw+`fileName`、`POST .../apply` 用 `runId`+`expectedBaseRevision`、规则 `{ruleId}/activate`、放弃/重建 `{id}`、纠错参数与分页、发布 body 字段、设备/扫描渠道与 `GET /outbound/{id}/bucket-options` channel any）；§14.2 错误码改为实际实现集合；同步 `P24_ACCEPTANCE` M-01/M-10/G-05/G-21/G-22/P-08/D-08 与 `DECISION_LOG` P24-12/P24-16/`IMPLEMENTATION_PLAN`；只改 docs 与 `.local`，未改产品/测试/迁移、未跑测试/构建、未 commit/push。
- 2026-12-18（t12，requirements 规格同步，docs-only）：按已落地 `apps/api/migrations/062_p24_barcode_catalog.{up,down}.sql` 与 `apps/api/src/db/p24-migration.ts` 核对并同步 §13.1/§13.2/§13.3——`catalog_entry_review_marks.reason_code` CHECK 8 值、`scan_fact_conflicts.reason_code` CHECK 2 值、索引 `catalog_review_mark_owner_status(owner_code,status)`、`catalog_import_tasks`/`catalog_import_rules` 格式/单位/JSON/SHA CHECK、`catalog_group_mappings` 索引、`catalog_entries.weight_grams` 正整数/100g 与 `weight_unit` CHECK、`catalog_versions` workflow_stage/import_scope/publish_kind/source_snapshot_sha CHECK 与 rule/merged_base/correction_of/submitted_by FK、`scan_fact_context` 快照列 CHECK 并纳入 down 守卫；确认待核对采用 `catalog_entry_review_marks`（不存在独立校验表）；只改 docs 与 `.local`，未改产品/测试/迁移、未跑测试/构建、未 commit/push；不写实现/验收/L3 通过。
- 2026-12-18（T1，P24 W0 requirements，docs-only）：新建 `P24_SPEC.md`；登记范围/不变量/不做、四级模型、文件与安全、重量、来源键与复用矩阵、模板上下文与两步应用、候选状态/权限/恢复、全量/增量、双发布态与纠错、哈希/差异/历史、扫码/桶/离线/设备、迁移 062（表/列/索引/兼容）、API/契约/审计、Web 全页、测试与 L0–L3、待确认；同步 `DECISION_LOG` P24-1…P24-19 与 `P24_ACCEPTANCE.md`；**只改 docs 与 `.local`，未改产品/测试/契约/迁移、未跑测试/构建/E2E、未 commit/push；不写实现/验收/L3 通过。**

## 修订记录（合并/推送/预览）

> **2026-12-19（用户明确指示合并、推送、重建预览）**：在已报告 L3 R2 仅剩既有 FL-09 OPEN 后，用户指示合并/推送/重建预览。候选 `695e7a04` 已以 `--no-ff` 合并 master **`02cf8092`** 并 push；预览重建到 master 当前 HEAD（`maozhi_preview_ee33f6c8441a55c0`，062 已应用）。L3 R1（`2a34b4f1`）完整单测 1202/1204（2 条旧迁移回退测试夹具未清 P24 快照，测试侧）、主 E2E 749/750（`p24-stock-search` 共享库断言过窄，测试侧）、目录 38/38；L3 R2（`695e7a04`，第 2 次/默认最后一次）完整单测 **1204/1204**、主 E2E **749 pass / 1 fail**（唯一失败 `list-ux-a-resize.spec.ts` inbound longtask **53ms > 50ms**，FL-09 既有 OPEN；隔离 repeat5 **1 passed / 4 failed**）、目录 **38/38**；无新增 FL、未关闭任何 FL、未改 50ms 阈值/断言/retries/fixme，未重跑同 SHA、未跑第 3 次。 **FL-09 保持 OPEN，未关闭、不写全绿、仅本批、不自动延伸；L3 未判定通过；不合并后续批次。** 证据 `.local/evidence/p24/l3/r2/`、`.local/p24-test-ledger.md` §11。
