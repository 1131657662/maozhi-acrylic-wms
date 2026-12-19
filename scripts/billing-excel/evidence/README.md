# v1.1.0 参考实现证据摘要（仅合成、脱敏）

本目录是 `run-reference-evidence.mjs` 产出的仓库内小型证据；大文件（生成的合成 xlsx、重算测试副本、详细审计）在 `.local/evidence/billing-excel-r2/final`，不入 Git。全部数据是 `docs/references/billing-templates/fixtures/*-v1.1.json` 虚构样本，不含真实客户名称/金额/单价。**这里不是产品 API/DB/UI/B9 验收或独立评审签字。**

## 结果

- 环境：Node/ExcelJS 4.4.0；LibreOffice **26.8.3.1** build `861effc5289d539f15c4c18d1ba8579ffd78728b`；隔离 profile 同时设置 `OOXMLRecalcMode=0`、`ODFRecalcMode=0`；不采用 WPS/正版 Excel 未安装。
- 模板：`template-audit.json`，sha256 `3e4b3f869f1ff91da3b13a61e8e7f25ff6ff33c29167f256feb466e6ac659ca6`、23052 bytes、8 Sheet、43 真公式/零缓存、216 占位单元、无真实金额/费率输入；页面/格式错误均0；`fullCalcOnLoad=1`。
- manifest：`manifest-audit.json`，旧 1.0.0 保留可校验，当前1.1.0模板/夹具 hash与 snapshot均有效；模板公式策略违规0。
- 输入守卫：`input-guards.json`，未知内部字段 `UNKNOWN_FIELD`、陈旧哈希 `SNAPSHOT_HASH_MISMATCH`、篡改金额 `FROZEN_MISMATCH`、错模板绑定 `TEMPLATE_BINDING`、包库月夹带吨天行 `ALGORITHM_ROWS` 均被拒绝；公式白名单拒绝费率字面量与 `VLOOKUP`。
- 主验证 `verification-summary.json`：v1.1.0 三夹具 × export/stale =6 个独立生成文件；公式数 250（tonne_day 全类型混合月）/72（package+更正+p0）/79（model_day+p1）。生成公式实例合计 **802**，缓存不符0、缺缓存0、非数值0、生成页面/格式错误0；export 401 个正确冻结缓存 + stale 401 个哨兵。严格重算后公式仍为250/72/79，**802/802 重算缓存等于冻结期望，差异0，残留哨兵0**。
- 高精度/负向/跨月范围：`standard` 包含 E/N/Q日出库仍计租，吨位版 rawAmount 10位与可见2位；`compact-p0` 包库固定+面积固定取2位、更正版 V2、rawTotal `2605.2386400000`→p0最终 `2605.00`、可见合计 `2605.24`、差额 `-0.24`；`compact-p1` 型号逐行取分2位、rawTotal `1192.3825000000`→p1最终 `1192.40`、可见合计 `1192.38`、差额 `+0.02`；standard同票同时含 storage 与 storagePackage（West Jan包库→Feb吨天），含负数量/负直接金额附加调整与负向装卸更正。
- 负控 `negative-control.json`：故意末条 `storage.raw_amount` 公式加 `0.01`，生成缓存仍全部正确，强重算检出 **11** 个传播差异：`仓储明细!I41/J41/I42/J42`、`分月分仓汇总!D10/I10/D11/I11`、`费用汇总!D7/D12/D14`。`pass=true, negativeControlDetected=true`。
- `strict-recalc-log.json` 保存7次 LO 调用（6主+1负控）版本/隔离设置/命令/输入输出hash/exitCode0等；`command-log.json` 为流水线各步脚本、参数、exitCode（最终全0）；`environment.json` 为工具版本/边界；`template-audit.json`/`manifest-audit.json`/`negative-control.json` 含更完整明细。

LO 往返副本的列宽/打印区域命名等有528个 informational 元数据差异（不作为交付物，也不计入生成结构校验）；交付仅 ExcelJS 直出文件。默认 LO 配置不算重算证据；本轮 `strict-recalc.mjs` 会在重算前硬校验严格 profile 与版本。

## 重跑

按 `../README.md` 准备 `.local` 工具与严格 profile，再执行 `run-reference-evidence.mjs --soffice ... --profile-dir ... --workdir ... --input-guards`。模板/manifest 或夹具改动后必须重跑并一起更新本目录证据；旧 v1.0.0 的 `scripts/billing-excel/evidence` 旧摘要不再保留（v1.0.0 历史只有资产/manifest/fixtures，不能冒充 v1.1.0 证据）。
