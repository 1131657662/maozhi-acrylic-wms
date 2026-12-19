# 仅合成冻结夹具（无真实业务数据）

所有名称、单号、单价、数量、金额均为虚构演示；不读取/复制任何真实原始工作簿值。由 `scripts/billing-excel/make-synthetic-fixtures.mjs` 生成；`snapshotSha256` 为规范 JSON 哈希。`invoiceNo` 以 `DEMO-` 开头；价格/日期无业务合同含义。

## v1.1.0 完整费用类型/精度夹具

| 文件 | 整单算法 / 各组 storageMode | 覆盖与合成结果 |
|---|---|---|
| `standard-p2-quarter-v1.1.json` | `storageAlgorithm:"tonne_day"`；东仓 1-3 月 ton_day；西仓 1 月 **package**、2-3 月 ton_day | 2 仓×3 月共 6 组；同张账单同时含吨天 storage 与包库 storagePackage（跨月包库→吨天）。21 条仓储日归集行，含 E>0 的 N=0 无收发日、N>0 的出库日 Q=E+N；17 条装卸行，含负向更正行；8 条数量×单价附加费行、6 条直接应收行，其中含负数量/负直接金额调整；9 条装柜行覆盖大/小柜、跨仓参与仓、收费仓归属。精度 p2，可见五类 `480.90 + 772.58 + 195.31 + 127.59 + 3060.00 = 4636.38`；`rawTotal=4636.3788850000`；最终应收 `4636.38`，最终舍入差额 `0.00`。 |
| `compact-p0-correction-v1.1.json` | `storageAlgorithm:"tonne_day"`（整单算法，无 ton_day 仓月）；两组均 package | 1 仓×2 月，更正版 V2：原单号/公开更正说明非空。每组 fixed_monthly+area_unit_price 独立包库；含负向直接附加调整；p0 验证最终应收来自十位 raw。可见仓租吨天 0、包库 `1478.75`、装卸 `56.06`、附加费 `50.43`、装柜 `1020.00`，可见合计 `2605.24`；`rawTotal=2605.2386400000`；最终应收 `2605.00`，舍入差额 `-0.24`（负）。 |
| `compact-p1-two-warehouse-v1.1.json` | `storageAlgorithm:"model_day"`；两组 ton_day | 2 仓×1 月；型号版逐型号×逐日分摊取分（甲/乙/丙型号，行金额2位）；装卸逐行带型号并逐行取分2位；p1 验证高精度汇总/最终应收。可见吨天/型号仓租 `38.33`、包库 0、装卸 `82.24`、附加费 `51.81`、装柜 `1020.00`，可见合计 `1192.38`；`rawTotal=1192.3825000000`；最终应收 `1192.40`，差额 `+0.02`（正）。 |

**验证要点**：standard 的 `rawTotal` 有多位尾数但 p2 最终应收进位；p0/p1 夹具分别有显式原始尾数使最终舍入差额非零，不会只由可见分项反推应收。所有高精度原额、型号/包库/装柜固定项、最终应收与差额都由生成器用十进制 BigInt 定点冻结写入 JSON；`generate-billing-workbook.mjs` 只读这些冻结值作为公式缓存，不用 Excel 当业务算费器、不硬编码费率。

## v1.0.0 历史有限覆盖夹具（保持不可变）

`standard-p2-quarter.json`、`compact-p0-correction.json`、`compact-p1-two-warehouse.json` 是最初 1.0.0 草稿的夹具，manifest v1.0.0 仍引用其原字节/hash；仅保留用于历史回归，不适用于 v1.1.0 的六类键/高精度 schema，不能替代 v1.1.0 证据或生产导出。

## 重新生成/检查

```powershell
node scripts/billing-excel/make-synthetic-fixtures.mjs
node scripts/billing-excel/build-manifest.mjs   # 更新新 fixture hash/snapshot；旧清单不被覆盖
```

重新生成只写入 v1.1.0 文件名，不动旧 v1.0.0 文件。模板/manifest 的 hash 变更后须重跑参考证据，不能只改摘要。
