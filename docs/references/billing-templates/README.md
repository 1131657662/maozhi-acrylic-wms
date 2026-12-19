# 计费公式核对 Excel 受控模板资产（v1.1.0 完整费用类型）

> 本目录是供 `bill-api` 导出引擎接入/移植的**受控模板、冻结输入合同、公式映射和合成夹具**。它是实现批的参考资产，不是 API/DB/UI/B9 已验收，也不是正版 Microsoft Excel 已通过。全部名称、金额、单价均为占位/合成；没有复制 R3/R4 原件或真实业务数据。

## 1. 版本与文件

| 路径 | 作用 |
|---|---|
| `manifest.json` | 版本索引；`active` 指向 `1.1.0`。旧版只按精确 key/version 读取，不静默回退。 |
| `manifests/billing-check-standard-monthly-v1.1.0.json` | 完整 manifest：源 hash、模板 hash、页面、Sheet/列/公式角色、输入映射、支持范围、边界、验证状态。 |
| `templates/billing-check-standard-monthly-v1.1.0.xlsx` | 受控空白模板 exemplar（占位文本 `{{…}}`、零占位、真公式和零缓存、8 Sheet）。 |
| `schema/frozen-invoice.v1.1.schema.json` | v1.1.0 冻结公开输入的 JSON Schema（字段名/定点格式/正负/层级）。 |
| `fixtures/*-v1.1.json` | 3 个仅合成的冻结账单输入（见 `fixtures/README.md`）。 |
| `FORMULA_MAPPING.md` | 逐 Sheet/列的公式、预期缓存与映射说明。 |
| `schema/frozen-invoice.v1.schema.json`、`schema/frozen-invoice.v1.0.0.schema.json`、v1.0.0 模板/manifest、旧三份 fixture | **1.0.0 历史有限覆盖版本**，保留不可变，仅供已支持费用类型/历史回归；不能用于完整生产导出。 |

- **模板 key**：`billing-check-standard-monthly`；**当前版本**：`1.1.0`。`templateVersion` 发布后不可原地改变；任何结构调整发新版本并保留旧资产。旧 `1.0.0` 的 `notCoveredByV1` 仅描述历史有限版本，不再是当前版本残余。当前 v1.1.0 不以包库/装柜/型号版为缺口，不把这些账单永久拒绝；若调用方输入不符合 v1.1.0 合同，参考 validator 报明确中文错误，产品实现必须按其接入范围完成而不是把缺口常态化。
- **来源仅记 hash**：R3 `6fc4eae4c71330cfd167a5e1aae6a04389de31962ca4913a2433f6625154ac12`、R4 `9d9dda6f0b01c1bf514fdd92167d25cfce06dbf2fdab71fc0dd6a8f31f83d967`。原文件不在仓库；R1/R2/R5/G1/G2/G3 及 PoC 四页合成模板不作母版。版式沿用月报标题带、表头、小计、横向 A4 等语言，业务公式按已确认规则重制而非照搬旧字面费率/错误口径。

## 2. v1.1.0 冻结输入关键口径

完整 JSON Schema 见 `schema/frozen-invoice.v1.1.schema.json`；参考 validator 比 JSON Schema 更严格（未知字段、金额恒等式、日期/枚举/容器唯一性等均检查）。

- 顶层：`schemaVersion:"billing-check-frozen-invoice@1.1.0"`, `meta`, `groups[]`, `invoiceTotals`, `snapshotSha256`。哈希为移除 `snapshotSha256` 后键排序的紧凑 UTF-8 JSON 的 SHA-256。对内部备注/内部 ID 等其他字段 **unknown field 直接拒绝**，调用方必须先做公开白名单投影。
- `meta.storageAlgorithm` ∈ `tonne_day | model_day`：**整单算法**，仅作用于 `storageMode=ton_day` 的仓月。包库不是第三种整单算法。
- **每月每仓分组**多一个 `storageMode:"ton_day"|"package"`；`month` 升序、`month+warehouseName` 唯一。跨月包库→吨天允许存在同张账单：package 组有 `storagePackage` 行、无吨天/型号行；ton_day 组按整单算法使用 `storage` 或 `modelStorage`。这取代旧草案把整单锁为单值的规则。
- 每组**六个键全必填**，都是 `{rows:[…], subtotal, [rawSubtotal]}`（后两者只为高精度类别新增）：

| 组键 | 行字段与冻结含义 | 公式核对/精度 |
|---|---|---|
| `storage` | 吨位版日归集：`productName,date,documentNo,summary,endingTonnes E,decreaseTonnes N,chargeableTonnes Q,unitPrice,rawAmount,amount,note?`；`rawSubtotal,subtotal`。每行一天归集，`Q=E+N`。 | `G=ROUND(E+F,4)` 核对 Q；`I=ROUND(G*H,10)` 核对 rawAmount；`J=ROUND(I,2)` 核对行显示 amount。`rawSubtotal=ΣrawAmount`十位、`subtotal=ROUND(rawSubtotal,2)`。单价6位；吨4位；E/N/Q非负。 |
| `modelStorage` | `modelName,date,tonnes,unitPrice,amount,note?`；`subtotal`。每行已是计费服务按型号×业务日分摊并逐行取分2位的冻结金额。 | `E=ROUND(C*D,2)`；单价6位，吨4位，行/小计2位。型号行合计进入仓租可见小计。 |
| `storagePackage` | `agreementLabel,mode:"fixed_monthly"|"area_unit_price",basis,quantity,unit,unitPrice,amount,note?`。fixed：quantity/unit/unitPrice=`null`，amount为冻结固定项2位；area：quantity4位、unit非空、unitPrice6位。 | area：`G=ROUND(D*F,2)`；fixed：G为冻结数值输入。独立 Sheet/独立汇总项“包库月租”，不混入吨天/装卸/附加费。 |
| `handling` | `modelName,productName,date,documentNo,itemName,direction:"inbound"|"outbound",tonnes,unitPrice,rawAmount,amount,note?`；`rawSubtotal,subtotal`。`modelName`：model_day 必填、tonne_day 必须 `null`。tonnes 可负。 | tonne_day：`H=ROUND(F*G,10)` 高精度 rawAmount，`I=ROUND(H,2)` 显示；model_day：`H=ROUND(F*G,2)` 逐行取分后扩10位，I同样为2位。负数量/负金额/负小计支持冲减。 |
| `surcharge` | `name,mode:"quantity_price"|"direct_amount",date,basis,quantity,unit,unitPrice,rawAmount,amount,note?`；`rawSubtotal,subtotal`。quantity_price：数量可负、单价6位；direct：quantity/unit/unitPrice=`null`。 | quantity_price：`H=ROUND(E*G,10)` 原始金额、`I=ROUND(H,2)` 显示；direct：H/I为冻结数值输入（rawAmount=amount×10^8，均带符号），E/F/G空。正/负调整均保留符号。 |
| `containerFee` | `normalizedContainerNo,containerType:"large"|"small",businessDate,quantity,unitPrice,amount,chargeWarehouseName,participatingWarehouseNames:[…],note?`；`subtotal`。 | `H=ROUND(F*G,2)`；单价6位、固定项取2位。柜型显式、无默认；收费仓==组仓；参与仓非空唯一含收费仓；全账单 `businessDate+normalizedContainerNo` 唯一收费。 |

**精度/最终应收**（严格按 `BILLING_SPEC` §5.7）：

- 吨位版（`storageAlgorithm=tonne_day`）仓储、装卸、数量×单价的原始金额为未舍入/十位定点 `rawAmount`；`amount` 只是行显示2位。型号版型号行/型号版装卸行逐行取分2位再进入小计；包库/装柜/直接附加为固定项取2位（对 rawTotal 贡献为其2位金额×10^8）。原始列可到10位小数，单价6位；不把内部计算金额写入二进制浮点的业务计算。
- `invoiceTotals` 九字段：`storageSubtotal`（吨天/型号可见2位，不含包库）、`storagePackageSubtotal`、`handlingSubtotal`、`surchargeSubtotal`、`containerFeeSubtotal`、`preRoundingTotal`（上述五项可见小计合计）、`finalReceivable`、`roundingDifference`、`rawTotal`（十位有符号原始合计）。可见金额字段均可为负（固定项/调整/最终差额）。 
- `finalReceivable = HALF_UP(rawTotal, 精度 p)` 扩为2位显示；**不是**从 `preRoundingTotal` 计算，也不是 Excel 公式。`roundingDifference = finalReceivable − preRoundingTotal`（有符号2位）。五类可见分项 + 差额 = 最终应收；`rawTotal`只用于核对/最终应收依据，不是第六类费项。
- `finalReceivable`、`rawTotal`、各 rawSubtotal 都是冻结输入；公式只验证其与行输入/小计的十进制恒等关系，不自行取价、分摊或决定最终应收。写入双精度缓存前限制金额范围并校验十进制往返（`toExcelNumber`）。

## 3. 输出 8 Sheet（R3/R4 风格受控重制）

顺序固定：`费用汇总` → `分月分仓汇总` → `仓储明细` → `型号仓租明细` → `包库租金明细` → `装卸明细` → `附加费明细` → `装柜核对`。

- 全部横向 A4、fitToPage、宽1/高不限、居中、冻结、打印区域、明细页重复行1:4/列A:B、页眉页脚/页码、合并标题带/表头/小计、数字格式均定义在 manifest `sheets` 与生成器；页面不靠 LO 往返件交付。
- `费用汇总`：D7..D11 五类可见合计跨 Sheet 引用；D12=SUM五类；D13=冻结最终应收输入；D14=ROUND(D13-D12,2)差额；D15=冻结rawTotal十位输入（仅内部核对）；D2/D3/D4 显示单号、版本/原版或更正、更正原因等。
- `分月分仓汇总`：第5行起每组一行，D=吨天/型号可见小计、E包库、F装卸、G附加费、H装柜、I=SUM(D:H)；T=5+组数合计行、T+2脚注，筛选/打印区域随行数。跨月包库/吨天在同表各自列示。
- `仓储明细`：高精度日归集 E/N/Q 原额/显示；`型号仓租明细`：型号×日、单价6、逐行取分金额；`包库租金明细`：独立固定/面积月租；`装卸明细`：型号列、可负吨数/原额/显示；`附加费明细`：数量×单价/直接应收/负向调整；`装柜核对`：柜号、柜型、参与仓、收费仓、金额及归属说明。未选定算法的 storage 类页面仍存在并显示每组零小计占位，不丢组。
- **两版对比**：不含。两版对照属于结算只读试算/预览，不是单张已确认版本公开快照；本文件只输出已确认选定的吨位或型号版本。此为该单版本导出范围，不是遗漏费用类型。

## 4. 参考生成/核验/严格重算

见 `../../../scripts/billing-excel/README.md`。最短路径：

```powershell
node scripts/billing-excel/generate-billing-workbook.mjs `
  --input docs/references/billing-templates/fixtures/standard-p2-quarter-v1.1.json `
  --out .local/my-check.xlsx --plan-out .local/my-plan.json
```

参考模块 `scripts/billing-excel/lib/template-engine.mjs`：`validateFrozenInvoice`, `buildRenderPlan`, `compactFormulaMap`, `renderWorkbook`, `generateWorkbookBuffer`, `writeGeneratedWorkbook`, `canonicalJson`, `computeSnapshotSha256`。`buildRenderPlan(frozen).formulas` 返回逐单元格 `formula/expected/role/sourcePath/numFmt`，产品导出在写缓存前应按它或等价移植逐格核对。错误为 `BillingTemplateError`（稳定 code + 中文信息）。实际交付模式只用 `cacheMode:"export"`；`stale` 仅证据测试。

## 5. 验证状态与边界

- 参考证据只在 gitignored `.local/evidence/billing-excel-r2/evidence/`（默认输出），不进 Git：v1.1.0 的 8 Sheet 模板审计、manifest/fixture hash、输入守卫、3 个合成夹具 × export/stale 的生成审计与 **LibreOffice 26.8.3.1 隔离严格 profile（`OOXMLRecalcMode=0`）**重算逐格比对、故意错误公式负控制。历史 manifest 内冻结的 `evidenceDirectory` 字段保留原发布元数据，不随证据迁移改写；本文件/脚本说明为当前证据位置。**v1.0.0 旧证据不替代 v1.1.0。**
- **未完成/不宣称**：正版 Microsoft Excel 桌面未安装/未验证（用户接受 LO 严格 profile 为本批验收，后续可补）；未做产品 API/DB/UI/B9 或完整 L2/L3；未做 PDF 渲染/实体打印；模板为通用受控基础版本，货主绑定/发布审批/独立评审未签。任何“已通过/可交付”须独立验证评审与产品定向测试结论，本文仅参考实现证据。
