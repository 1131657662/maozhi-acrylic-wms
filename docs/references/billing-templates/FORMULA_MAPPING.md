# v1.1.0 公式与冻结值映射（供 bill-api 移植/核对）

机器可读的权威布局在 `manifests/billing-check-standard-monthly-v1.1.0.json`。运行时可用 `buildRenderPlan(frozen).formulas` 得到实际地址、公式、预期值和 JSON 来源；下表是稳定角色语义。所有真实 Excel cell 在 export 模式下写 `{formula,result:冻结期望}`；stale 测试模式才写 `-999999`。

## 1. 白名单与位置规则

- 只允许 `ROUND`、`SUM`、四则、括号、逗号、范围冒号；公式内数字字面量只允许结构位次 `0,2,4,10`（空小计零、可见2位、吨4位、原始10位）。不允许费率、柜价、单价、仓名、日期、金额常量或 `IF` 选价；不允许 LOOKUP/动态数组/Table/宏。
- 每组明细行游标：`start=5`；每组先写 band（高度24）→行→小计；下一组 `cursor=subtotalRow+2`（中间保留一行高度8空白）；最后一组小计后空一行写脚注。8 张 Sheet 各自独立游标。`rows=[]` 时仍写 band+小计，公式用结构零回退。
- 数值格式：吨/数量 `0.0000`；单价 `#,##0.000000`；原始十位 `0.0000000000`；可见金额 `#,##0.00`；整数 `0`。显示格式不参与业务取整定义。

## 2. 明细 Sheet

### 仓储明细（吨位版；A:K，表头第4行）

| 列 | 输入/公式 | 角色/预期 |
|---|---|---|
| A-D | productName/date/documentNo/summary 文本输入 | — |
| E,F | endingTonnes E、decreaseTonnes N 输入(4位) | E=日末库存，N=当日减少 |
| G | `=ROUND(E{r}+F{r},4)` | `storage.chargeable_tonnes` → rows[].chargeableTonnes；Q=E+N 出库当日仍计租 |
| H | unitPrice 输入(6位) | 冻结费率，公式不写死 |
| I | `=ROUND(G{r}*H{r},10)` | `storage.raw_amount` → rows[].rawAmount（吨位版高精度原额） |
| J | `=ROUND(I{r},2)` | `storage.amount` → rows[].amount（仅行2位显示） |
| K | note 文本 | — |

- 行小计：G `=ROUND(SUM(Gstart:Gend),4)` → `storage.subtotal_chargeable_tonnes`；I `=ROUND(SUM(Istart:Iend),10)` → `storage.raw_subtotal`→rawSubtotal；J `=ROUND(I{r},2)` → `storage.subtotal_amount`→subtotal（不是SUM(J)）。空组：`=ROUND(0,4)`, `=ROUND(0,10)`, `=ROUND(0,2)`。

### 型号仓租明细（A:F）

| 列 | 输入/公式 | 角色/预期 |
|---|---|---|
| A,B | modelName,date | — |
| C | tonnes 4位输入 | 分摊计费吨 |
| D | unitPrice 6位输入 | — |
| E | `=ROUND(C{r}*D{r},2)` | `model_storage.amount`→rows[].amount；每个型号×业务日行已由计费服务取分2位 |
| F | note | — |

- 小计 C `=ROUND(SUM(Cstart:Cend),4)`→`model_storage.subtotal_tonnes`；E `=ROUND(SUM(Estart:Eend),2)`→`model_storage.subtotal_amount`→modelStorage.subtotal。

### 包库租金明细（A:I）

| 列 | fixed_monthly | area_unit_price |
|---|---|---|
| A/B/C | agreementLabel/mode/basis 文本；B显示“约定月租” | 同左；B显示“面积×月单价” |
| D/E/F | 空（冻结 null） | quantity4、unit、unitPrice6 输入 |
| G | 冻结2位数值输入 | `=ROUND(D{r}*F{r},2)` → `storage_package.amount`→rows[].amount |
| H/I | 生成方式文本/note | 同左 |

- 小计 A:F合并标签；G `=ROUND(SUM(Gstart:Gend),2)`→`storage_package.subtotal_amount`→storagePackage.subtotal；空组 `=ROUND(0,2)`。

### 装卸明细（A:J）

| 列 | 输入/公式 | 角色/预期 |
|---|---|---|
| A | modelName：model_day 非空；tonne_day 必须 null，显示“按吨位汇总” | — |
| B-E | date/documentNo/itemName/direction | 方向显示 入库/出库 |
| F | tonnes 输入4位，可负 | 负向更正/冲减 |
| G | unitPrice 6位输入 | — |
| H | tonne_day `=ROUND(F{r}*G{r},10)`；model_day `=ROUND(F{r}*G{r},2)` | `handling.raw_amount`→rows[].rawAmount；吨位版精确10位；型号版逐行取分2位扩为10位；均可负 |
| I | `=ROUND(H{r},2)` | `handling.amount`→rows[].amount |
| J | note | — |

- 小计 F `=ROUND(SUM(Fstart:Fend),4)`→`handling.subtotal_tonnes`；H `=ROUND(SUM(Hstart:Hend),10)`→`handling.raw_subtotal`→rawSubtotal；I `=ROUND(H{subtotalRow},2)`→`handling.subtotal_amount`→subtotal。空组 F/H/I 用 `ROUND(0,4/10/2)`。

### 附加费明细（A:J）

| 列 | quantity_price | direct_amount |
|---|---|---|
| A-D | name/mode/basis/date 文本 | 同左 |
| E | quantity4位可负 | 空（null） |
| F | unit 文本 | 空 |
| G | unitPrice6输入 | 空 |
| H | `=ROUND(E{r}*G{r},10)` → `surcharge.raw_amount`→rows[].rawAmount | 冻结10位有符号数值输入=amount×10^8 |
| I | `=ROUND(H{r},2)`→`surcharge.amount`→rows[].amount | 冻结2位有符号数值输入 |
| J | note | — |

- 小计 A:G合并标签；H `=ROUND(SUM(Hstart:Hend),10)`→`surcharge.raw_subtotal`→rawSubtotal；I `=ROUND(H{subtotalRow},2)`→`surcharge.subtotal_amount`→subtotal。空组 H `=ROUND(0,10)`、I `=ROUND(0,2)`。正负调整/来源减少更正不截断为0。

### 装柜核对（A:I）

| 列 | 输入/公式 | 角色 |
|---|---|---|
| A-E | normalizedContainerNo/containerType/businessDate/chargeWarehouseName/participatingWarehouseNames（显示顿号连接） | 柜型显式大柜/小柜；归属与参与仓冻结 |
| F,G | quantity4位、unitPrice6位输入 | 单价冻结，不套默认大柜价 |
| H | `=ROUND(F{r}*G{r},2)` | `container_fee.amount`→rows[].amount（固定项2位） |
| I | note | — |

- 小计 A:E标签；F `=ROUND(SUM(Fstart:Fend),4)`→`container_fee.subtotal_quantity`；H `=ROUND(SUM(Hstart:Hend),2)`→`container_fee.subtotal_amount`→subtotal。空组 F `=ROUND(0,4)`、H `=ROUND(0,2)`。

## 3. 汇总 Sheet

### 分月分仓汇总（A:I，表头4，组行5..T-1，总计T=5+组数，脚注T+2）

| 组行列 | 公式（r=5+i） | 角色 → 冻结期望 |
|---|---|---|
| D | `=ROUND(仓储明细!J{storageSub}+型号仓租明细!E{modelSub},2)` | `month_warehouse.storage_subtotal`→storageSubtotal+modelStorage.subtotal（所选算法一项非零） |
| E | `=ROUND(包库租金明细!G{pkgSub},2)` | `month_warehouse.storage_package_subtotal`→storagePackage.subtotal |
| F | `=ROUND(装卸明细!I{handSub},2)` | `month_warehouse.handling_subtotal`→handling.subtotal |
| G | `=ROUND(附加费明细!I{surchSub},2)` | `month_warehouse.surcharge_subtotal`→surcharge.subtotal |
| H | `=ROUND(装柜核对!H{containerSub},2)` | `month_warehouse.container_fee_subtotal`→containerFee.subtotal |
| I | `=ROUND(SUM(D{r}:H{r}),2)` | `month_warehouse.total`→五类可见小计和 |

- 总计行 D..I 分别 `=ROUND(SUM(col5:col{T-1}),2)`，角色 `month_warehouse.{storage,storage_package,handling,surcharge,container_fee}_grand_total` 及 `grand_total`；期望 `invoiceTotals` 五类可见合计与 `preRoundingTotal`。

### 费用汇总（A:H）

- 元数据：B2 invoiceNo、D2 versionLabel、F2 原版/更正版、H2 currency、B3 ownerName、D3 period、F3 roundingDigits整数、H3 issuedDate、B4 originalInvoiceNo/“—”、D4:H4 correctionReason/“—”。
- 表头行6；行7..14/15 固定：

| 单元格 | 公式/类型 | 角色 → 冻结期望 |
|---|---|---|
| D7 | `=ROUND(分月分仓汇总!D{T},2)` | `invoice.storage_total`→storageSubtotal |
| D8 | `=ROUND(分月分仓汇总!E{T},2)` | `invoice.storage_package_total`→storagePackageSubtotal |
| D9 | `=ROUND(分月分仓汇总!F{T},2)` | `invoice.handling_total`→handlingSubtotal |
| D10 | `=ROUND(分月分仓汇总!G{T},2)` | `invoice.surcharge_total`→surchargeSubtotal |
| D11 | `=ROUND(分月分仓汇总!H{T},2)` | `invoice.container_fee_total`→containerFeeSubtotal |
| D12 | `=ROUND(SUM(D7:D11),2)` | `invoice.pre_rounding_total`→preRoundingTotal（可见五项合计） |
| D13 | 冻结2位数值输入 | `invoice.final_receivable_input`→finalReceivable；不是公式，不由可见分项取整 |
| D14 | `=ROUND(D13-D12,2)` | `invoice.rounding_difference`→roundingDifference，有符号2位 |
| D15 | 冻结10位数值输入 | rawTotal（仅核对不对外分项），finalReceivable应等于HALF_UP(rawTotal,roundingDigits) |

恒等式：`D13 = D12 + D14`；`D13 = HALF_UP(D15,meta.roundingDigits)`；`D15 = 吨位/型号raw + 包库 + 装卸raw + 附加费raw + 装柜`；详见 `evaluate-invoice.mjs`。

## 4. 写缓存前校验与错误

1. `validateFrozenInvoice(frozen)`：未知字段/枚举/定点/唯一性/负向合法性、snapshot hash、公式恒等式与汇总恒等全部通过才渲染。
2. 渲染 `{formula,result}`；export 缓存用冻结字段（非重新业务算费），stale 仅测试写 `-999999`。
3. 写完用 `validate-billing-workbook.mjs`：每公式必须仍为真 formula、缓存存在且为数值、toFixed(scale)===冻结expected；页面/列宽/合并/格式/白名单检查；任何不符 exit 非0，中文/稳定 code 异常。生产应将失败映射为中文错误且不返回半文件。
