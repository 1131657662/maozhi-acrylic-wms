# 计费核对 Excel 受控模板参考实现（v1.1.0）

范围仅本目录与 `docs/references/billing-templates/`。不修改产品 API/Web/迁移，不是生产导出实现；`bill-api` 应移植/接入其规则并在自身 API 内实现冻结快照、审计与下载。参考代码不读原始真实工作簿；模板资产是新重制的脱敏合成版式。

## 1. 文件

- `generate-billing-workbook.mjs`：CLI，读冻结公开输入 JSON → 校验 → ExcelJS 4.4.0 直出；`--cache export`（可交付）、`--cache stale`（仅验证哨兵 -999999）；`--plan-out` 输出逐公式映射。
- `lib/template-engine.mjs`：公共 API：`validateFrozenInvoice`, `canonicalJson`, `computeSnapshotSha256`, `buildRenderPlan`, `compactFormulaMap`, `renderWorkbook`, `generateWorkbookBuffer`, `writeGeneratedWorkbook`。`buildRenderPlan(frozen).formulas` 每项 `{sheet,cell,formula,expected,role,sourcePath,numFmt,groupIndex,rowIndex}`。
- `lib/input-rules.mjs`、`validate-details.mjs`、`validate-invoice.mjs`、`evaluate-invoice.mjs`、`fixed.mjs`、`canonical.mjs`：严格输入白名单/定点/公式恒等式校验，纯函数，无业务取价/外部写入。
- `lib/plan-*.mjs`、`render-plan.mjs`、`render-workbook.mjs`：8 Sheet 布局与样式/页面/公式/缓存渲染。`storage` 日归集 E/N/Q；`modelStorage` 逐型号日；`storagePackage` 独立包库；`handling` 负数/精度双列；`surcharge` 正负调整；`containerFee` 装柜费/归属；两汇总页。
- `build-controlled-template.mjs`：由占位输入（`{{…}}`、零占位）生成 `billing-check-standard-monthly-v1.1.0.xlsx` 及模板 hash。
- `build-manifest.mjs`：写版本化 manifest + 索引，并保留历史 v1.0.0 条目。
- `make-synthetic-fixtures.mjs`：生成 3 个仅合成的 v1.1.0 高精度夹具（不改旧 v1.0.0 文件）。
- `validate-template-asset.mjs`、`validate-manifest.mjs`、`test-input-guards.mjs`、`validate-billing-workbook.mjs`、`lib/verify-workbook.mjs`。
- `strict-recalc.mjs`：Windows 本地 LibreOffice 严格重算包装器；拒绝非 26.8.3.1 或 profile 未显式 `OOXMLRecalcMode=0`/`ODFRecalcMode=0`，记录版本、命令、退出码、输入/输出 hash；不修改原输入。
- `run-reference-evidence.mjs`：生成/生成审计/严格重算/重算审计/负控/输入守卫一条龙，默认把小的脱敏 JSON 摘要写到 gitignored `.local/evidence/billing-excel-r2/evidence/`；验证证据不进 Git。
- `tools/download-libreoffice.py`、`tools/configure-lo-profile.py`：固定 26.8.3.1 MSI SHA-256 下载到 `.local` 与隔离 profile 配置，供重跑；二进制不入 Git。

## 2. 最短运行

```powershell
node scripts/billing-excel/generate-billing-workbook.mjs `
  --input docs/references/billing-templates/fixtures/standard-p2-quarter-v1.1.json `
  --out .local/evidence/billing-excel-r2/my.xlsx --plan-out .local/evidence/billing-excel-r2/my-plan.json

node scripts/billing-excel/validate-billing-workbook.mjs `
  --input docs/references/billing-templates/fixtures/standard-p2-quarter-v1.1.json `
  --workbook .local/evidence/billing-excel-r2/my.xlsx --mode generated --expected-cache export `
  --out .local/evidence/billing-excel-r2/my.generated.json
```

全部 node scripts 在本仓库 type=module 下以 ESM 运行；依赖既有工作区 `exceljs@4.4.0`、`jszip`（ExcelJS 依赖），无新增包。`npm` 完整测试/E2E/L3 不属于本参考任务。

## 3. 严格 LibreOffice 重算/证据

本机未用正版 Microsoft Excel；用户接受 LibreOffice 26.8.3.1 + 隔离 profile `OOXMLRecalcMode=0` 严格重算为本批验收。WPS 的 `Excel.Application` 不计证据。

准备（只写 gitignored `.local`，示例本次工作区）：

```powershell
$T='.local/evidence/billing-excel-r2/tools'; New-Item -ItemType Directory -Path $T -Force | Out-Null
python scripts/billing-excel/tools/download-libreoffice.py "$T\LibreOffice_26.8.3_Win_x86-64.msi"
msiexec.exe /a "$T\LibreOffice_26.8.3_Win_x86-64.msi" /qn "TARGETDIR=$((Resolve-Path $T).Path)\lo"
# 先用独立 -env:UserInstallation 的 Lo 初始化一次 profile，再运行：
python scripts/billing-excel/tools/configure-lo-profile.py "$T\lo-profile-strict"
```

严格重算需检查 profile 真正有 `OOXMLRecalcMode=0` 与 `ODFRecalcMode=0`；`strict-recalc.mjs` 缺失即拒绝。默认 profile/仅 exit 0/fullCalcOnLoad 不作重算证据（PoC 反证：默认 62/62 哨兵保留）。

```powershell
node scripts/billing-excel/run-reference-evidence.mjs `
  --soffice .local/evidence/billing-excel-r2/tools/lo/program/soffice.com `
  --profile-dir .local/evidence/billing-excel-r2/tools/lo-profile-strict `
  --workdir .local/evidence/billing-excel-r2/final --input-guards
```

成功时 exit 0。产物均位于 gitignored `.local/evidence/billing-excel-r2/`：工作目录 `final/` 内 generated/recalculated/audits/strict-logs；证据摘要默认写 `evidence/` 内 `verification-summary.json`、`negative-control.json`、`template-audit.json`、`manifest-audit.json`、`input-guards.json`、`strict-recalc-log.json`、`command-log.json`、`environment.json`。**只保留 ExcelJS 直出的 generated 作为可交付合成输出；recalculated 是 LO 往返测试副本，不交付；验证 JSON 只留 `.local`。**

当前最终证据摘要（实际见 `.local/evidence/billing-excel-r2/evidence/verification-summary.json`）：v1.1.0 三夹具 × export/stale 共 6 次生成审计、6 次 LO 严格重算；每夹具公式数 250/72/79（每模式合计 401，6 文件公式实例 802）；生成缓存不符 0、页面错误 0、格式错误 0；重算后与冻结期望不符 0、缺失/非数值缓存 0、残留哨兵 0；陈旧模式 401 个哨兵全部清除；故意将末条 `storage.raw_amount` 加 0.01 的负控在生成缓存仍正确时真实重算检出 11 个传播差异（含 raw 行、显示行、raw 小计、可见小计、汇总、最终应收/差额）。LO 往返副本的列宽/打印元数据改名等仅记录为 informational，不用于交付。仓库 `scripts/billing-excel/` 不含验证证据目录或 JSON 证据文件；历史 manifest 中的冻结 `evidenceDirectory` 字段是版本发布时元数据，不随本卫生修复改写，当前证据位置以本文和 `.local/evidence/billing-excel-r2/evidence/` 为准。

## 4. 产品接入边界

- 生产 `bill-api` 必须从已确认不可变公开快照投影输入；未知字段（尤其内部备注）由调用方剔除，参考 validator 会拒绝 unknown field。ExcelJS 写入结果缓存只取冻结值；失败应中止并返回中文错误不落半文件。
- 实际 Excel 桌面、API/DB/UI/B9/审计、独立 L2/L3 与评审不在本参考目录完成；当前为集成参考候选 v1.1.0，不能自行宣称产品验收通过。
