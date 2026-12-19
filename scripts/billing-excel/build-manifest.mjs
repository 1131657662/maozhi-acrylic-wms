#!/usr/bin/env node
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MANIFEST_FILE, MANIFEST_SCHEMA_VERSION, SCHEMA_VERSION, TEMPLATE_FILE, TEMPLATE_KEY, TEMPLATE_VERSION } from './lib/constants.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const DIR = path.join(ROOT, 'docs/references/billing-templates');
const sha = async (file) => createHash('sha256').update(await fs.readFile(file)).digest('hex');
const FIXTURES = ['standard-p2-quarter-v1.1.json', 'compact-p0-correction-v1.1.json', 'compact-p1-two-warehouse-v1.1.json'];
const common = { headerRow: 4, printTitles: 'rows 1:4, cols A:B', cursor: 'start=5; each group band at cursor, rowStart=cursor+1, subtotalRow=rowStart+n; next cursor=subtotalRow+2 for next group (height-8 spacer); notes after last group.', emptyRule: 'rows=[] and subtotal="0.00" renders band + zero structural subtotal formulas' };
const FMT = { INT: '0', TON: '0.0000', PRICE6: '#,##0.000000', MONEY: '#,##0.00', RAW: '0.0000000000' };

function formulaRows() {
  return {
    storage: [
      { cell: 'G{r}', role: 'storage.chargeable_tonnes', formula: '=ROUND(E{r}+F{r},4)', expected: 'rows[].chargeableTonnes', note: 'E=日末库存, N=当日减少; Q=E+N 出库当日仍计租' },
      { cell: 'I{r}', role: 'storage.raw_amount', formula: '=ROUND(G{r}*H{r},10)', expected: 'rows[].rawAmount', note: '吨位版未舍入高精度原始金额，单价6位' },
      { cell: 'J{r}', role: 'storage.amount', formula: '=ROUND(I{r},2)', expected: 'rows[].amount', note: '对外行显示金额，非最终应收依据' },
    ],
    handling: [
      { cell: 'H{r}', role: 'handling.raw_amount', formulaByAlgorithm: { tonne_day: '=ROUND(F{r}*G{r},10)', model_day: '=ROUND(F{r}*G{r},2)' }, expected: 'rows[].rawAmount', note: '吨位版未舍入10位；型号版按型号行取分2位后扩10位；支持负数量/负金额' },
      { cell: 'I{r}', role: 'handling.amount', formula: '=ROUND(H{r},2)', expected: 'rows[].amount' },
    ],
    surcharge: [
      { cell: 'H{r}', role: 'surcharge.raw_amount', formula: '=ROUND(E{r}*G{r},10)', when: 'mode=quantity_price', expected: 'rows[].rawAmount', note: '数量/金额可负；原始10位带符号' },
      { cell: 'I{r}', role: 'surcharge.amount', formula: '=ROUND(H{r},2)', when: 'mode=quantity_price', expected: 'rows[].amount', note: '显示2位可负' },
      { cell: 'H:J', when: 'mode=direct_amount', note: 'H/I 为冻结数值输入（rawAmount=amount×1e8，均带符号），E/F/G 空；无行公式' },
    ],
    modelStorage: [{ cell: 'E{r}', role: 'model_storage.amount', formula: '=ROUND(C{r}*D{r},2)', expected: 'rows[].amount', note: '每行已按型号逐日分摊取分2位；单价6位仅输入' }],
    storagePackage: [{ cell: 'G{r}', role: 'storage_package.amount', when: 'mode=area_unit_price', formula: '=ROUND(D{r}*F{r},2)', expected: 'rows[].amount', note: '包库月租固定项取2位；fixed_monthly G为冻结数值输入' }],
    containerFee: [{ cell: 'H{r}', role: 'container_fee.amount', formula: '=ROUND(F{r}*G{r},2)', expected: 'rows[].amount', note: '固定项取2位；单价6位由冻结输入提供，无硬编码柜价' }],
  };
}

function detailSheets() {
  const f = formulaRows();
  return {
    '仓储明细': {
      derivedFrom: ['R4 monthly ledger semantics rebuilt to confirmed Q(d)=E(d)+N(d); old closing×days formula intentionally not reused'], tier: 'rows only when group.storageMode=ton_day and meta.storageAlgorithm=tonne_day; other groups zero placeholder',
      columns: 'A商品名称 B业务日期 C来源单号 D摘要 E日末库存E(d) F当日减少N(d) G可计租Q(d)=E+N(公式) H单价6位 I未舍入原始金额(公式) J对外显示金额2位(公式) K备注',
      widths: [16, 12, 19, 24, 15, 15, 19, 18, 24, 18, 28], ...common, printArea: 'A1:K{lastNoteRow}', rowFormulas: f.storage,
      subtotal: { G: '=ROUND(SUM(G{start}:G{end}),4)', I: '=ROUND(SUM(I{start}:I{end}),10)', J: '=ROUND(I{subtotalRow},2)' }, emptyFallback: { G: '=ROUND(0,4)', I: '=ROUND(0,10)', J: '=ROUND(0,2)' },
      frozenInputs: 'E/N/Q 4位吨；H 6位单价；I 10位高精度原额；J 2位行显示；rows[].rawAmount/amount以及storage.rawSubtotal/subtotal为冻结值。',
    },
    '型号仓租明细': {
      derivedFrom: ['controlled new model-version page; R3/R4 title band/header/subtotal language retained'], tier: 'rows only when group.storageMode=ton_day and meta.storageAlgorithm=model_day; rows already per model×business day, each rounded2 by service',
      columns: 'A商品型号 B业务日期 C计费吨（分摊输入4位） D吨天单价6位 E仓租金额2位(公式) F备注', widths: [22, 14, 20, 18, 24, 30], ...common, printArea: 'A1:F{lastNoteRow}', rowFormulas: f.modelStorage,
      subtotal: { C: '=ROUND(SUM(C{start}:C{end}),4)', E: '=ROUND(SUM(E{start}:E{end}),2)' }, emptyFallback: { C: '=ROUND(0,4)', E: '=ROUND(0,2)' },
    },
    '包库租金明细': {
      derivedFrom: ['controlled new package rent page, independent category'], tier: 'rows when group.storageMode=package; storagePackage on ton_day month must be empty; cross-month package→ton_day allowed (per-group storageMode)',
      columns: 'A协议标签 B计租方式 C依据/说明 D面积/数量4位 E单位 F月单价6位 G月租金额2位 H生成方式 I备注', widths: [24, 20, 34, 16, 10, 16, 20, 16, 28], ...common, printArea: 'A1:I{lastNoteRow}', rowFormulas: f.storagePackage,
      subtotal: { G: '=ROUND(SUM(G{start}:G{end}),2)' }, emptyFallback: { G: '=ROUND(0,2)' }, modes: { fixed_monthly: 'amount为冻结2位输入，D/E/F空', area_unit_price: 'quantity4/unit/unitPrice6输入，G公式核对，固定项取2位' },
    },
    '装卸明细': {
      derivedFrom: ['R3/R4 handling rows normalized for mixed months/warehouses and precision versions'], tier: 'all groups; tonne_day algorithm uses high precision raw10, model_day requires row.modelName and uses per-row rounded2 raw (expanded to10)',
      columns: 'A商品型号 B业务日期 C来源单号 D费用项 E方向 F吨数（可负4位） G单价6位 H原始/记账金额(公式) I对外显示金额2位(公式) J备注', widths: [16, 12, 19, 22, 12, 15, 16, 24, 20, 28], ...common, printArea: 'A1:J{lastNoteRow}', rowFormulas: f.handling,
      subtotal: { F: '=ROUND(SUM(F{start}:F{end}),4)', H: '=ROUND(SUM(H{start}:H{end}),10)', I: '=ROUND(H{subtotalRow},2)' }, emptyFallback: { F: '=ROUND(0,4)', H: '=ROUND(0,10)', I: '=ROUND(0,2)' },
      signedRules: 'tonnes可为负；rawAmount/amount可负；amount=ROUND(rawAmount,2)对称HALF_UP；subtotal=ROUND(rawSubtotal,2)。',
    },
    '附加费明细': {
      derivedFrom: ['controlled new fee/event/adjustment page'], tier: 'all groups; supports quantity_price and direct_amount including negative adjustments/credits',
      columns: 'A附加费名称 B计量方式 C业务日期 D依据/来源 E数量（可负4位） F单位 G单价6位 H原始/记账金额 I对外显示金额2位 J备注', widths: [22, 22, 12, 34, 15, 10, 16, 24, 20, 28], ...common, printArea: 'A1:J{lastNoteRow}', rowFormulas: f.surcharge,
      subtotal: { H: '=ROUND(SUM(H{start}:H{end}),10)', I: '=ROUND(H{subtotalRow},2)' }, emptyFallback: { H: '=ROUND(0,10)', I: '=ROUND(0,2)' },
      signedRules: 'quantity_price: quantity可为负，raw=ROUND(quantity×price6,10)，amount=ROUND(raw,2)；direct: raw=amount×1e8，H/I为冻结数值输入均带符号；不截断负数为0。',
    },
    '装柜核对': {
      derivedFrom: ['controlled new container reconciliation/fee/attribution page'], tier: 'all groups, grouped by charging warehouse; one charged row per businessDate+normalizedContainerNo across invoice',
      columns: 'A规范化柜号 B柜型 C业务日期 D收费仓 E参与仓全部 F数量4位 G柜型单价6位 H装柜费金额2位(公式) I归属说明/备注', widths: [24, 12, 12, 24, 34, 10, 18, 22, 30], ...common, printArea: 'A1:I{lastNoteRow}', rowFormulas: f.containerFee,
      subtotal: { F: '=ROUND(SUM(F{start}:F{end}),4)', H: '=ROUND(SUM(H{start}:H{end}),2)' }, emptyFallback: { F: '=ROUND(0,4)', H: '=ROUND(0,2)' },
      invariants: ['containerType explicit large/small; no default', 'chargeWarehouseName==group.warehouseName', 'participants nonempty unique incl charge warehouse', 'date+normalizedContainerNo unique invoice-wide', 'unitPrice frozen6 no hardcoded price'],
    },
  };
}

async function main() {
  const templatePath = path.join(DIR, 'templates', TEMPLATE_FILE); const templateSha = await sha(templatePath); const templateBytes = (await fs.stat(templatePath)).size;
  const fixtures = {};
  for (const name of FIXTURES) { const file = path.join(DIR, 'fixtures', name); const data = JSON.parse(await fs.readFile(file, 'utf8')); fixtures[name] = { sha256: await sha(file), snapshotSha256: data.snapshotSha256, groups: data.groups.length, roundingDigits: data.meta.roundingDigits, storageAlgorithm: data.meta.storageAlgorithm, storageModes: data.groups.map((g) => g.storageMode), versionKind: data.meta.versionKind, invoiceTotals: data.invoiceTotals }; }
  const manifest = {
    manifestSchemaVersion: MANIFEST_SCHEMA_VERSION, templateKey: TEMPLATE_KEY, templateVersion: TEMPLATE_VERSION,
    notice: '全类型/高精度受控基础模板候选 v1.1.0。R3/R4 月报语义重制；日 Q=E+N、高精度原额10位、6位单价、负向调整、跨月包库/吨天共存、型号逐日取分、装柜归属均为受控设计。全部名称金额单价为占位/合成。',
    releaseState: { controlledVersionedAsset: true, integrationReferenceReady: true, independentReview: 'pending', productionAccepted: false, coverage: 'complete v1.1.0 fee types & precision scenarios per captain/t4; two-version comparison omitted because single confirmed-version public snapshot only', supersedes: '1.0.0 retained immutable historical limited draft' },
    ownerBinding: { mode: 'generic-controlled-base', explicitlyApprovedForProduction: false, note: '完整受控基础版本供 bill-api 接入；货主绑定/发布审批由产品流程登记。' },
    templateFile: { path: `templates/${TEMPLATE_FILE}`, sha256: templateSha, bytes: templateBytes, mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', generatedBy: 'scripts/billing-excel/build-controlled-template.mjs' },
    frozenInput: { schema: 'schema/frozen-invoice.v1.1.schema.json', schemaVersion: SCHEMA_VERSION, snapshotHash: 'SHA-256 over canonical JSON excluding snapshotSha256', unknownFields: 'reject; caller projects public whitelist first', algorithm: 'meta.storageAlgorithm∈{tonne_day,model_day} is whole-invoice tonnage/model algorithm; each group.storageMode∈{ton_day,package} is its monthly warehouse rule. Cross-month package↔ton_day is allowed; package is an independent category coexisting with tonnage/model groups.' },
    provenance: {
      sourceStyles: [{ alias: 'R3', sha256: '6fc4eae4c71330cfd167a5e1aae6a04389de31962ca4913a2433f6625154ac12', bytes: 26086, use: 'read-only style/structure reference' }, { alias: 'R4', sha256: '9d9dda6f0b01c1bf514fdd92167d25cfce06dbf2fdab71fc0dd6a8f31f83d967', bytes: 33466, use: 'read-only style/structure reference' }],
      notUsedAsMaster: ['R1', 'R2', 'R5', 'G1', 'G2', 'G3', 'PoC synthetic four-sheet generator'], copiedOriginalBytes: false, copiedRealNamesOrAmounts: false,
      controlledAdditions: ['storage日归集 Q=E+N/原始10位可见2位', 'modelStorage逐型号逐日取分', 'storagePackage独立固定/面积月租', 'containerFee+装柜核对归属参与仓', 'handling/surcharge负向调整与原始/显示双列', '多月多仓五类汇总与rawTotal', '最终应收从rawTotal统一舍入、差额=final−可见分项合计'],
    },
    generator: { packageEntry: 'scripts/billing-excel/generate-billing-workbook.mjs', libraryEntry: 'scripts/billing-excel/lib/template-engine.mjs', cliRequiresExistingExceljs: '4.4.0', templateIsHashBound: true, runtimeNeverOpensSourceWorkbooks: true },
    supported: {
      currency: ['CNY'], roundingDigits: [0, 1, 2], rounding: 'HALF_UP symmetric decimal; finalReceivable=round(rawTotal,10→p) expanded to2; finalReceivable frozen input not Excel formula', groups: { min: 1, max: 120, uniqueness: 'month+warehouseName', ordering: 'month ascending; warehouse order as supplied' },
      precision: { unitPrice: '6 decimal places on all calculated unitPrice inputs', rawAmounts: 'tonne_day storage/handling/surcharge-quantity use unrounded signed 10 decimal rawAmount/rawSubtotal; invoiceTotals.rawTotal signed10', visibleAmounts: '2 decimal per-row display and category visible subtotal; storage/handling/surcharge visible subtotal=ROUND(rawSubtotal,10→2); model/package/container fixed rows are booked/rounded2 then contribute ×1e8 to rawTotal', signed: 'handling tonnes/rawAmount/amount/subtotal, surcharge quantity/rawAmount/amount/subtotal, invoiceTotals money fields may be negative; storage E/N/Q nonnegative' },
      storageAlgorithms: { tonne_day: 'meta.storageAlgorithm=tonne_day: ton_day groups use storage sheet high-precision; package groups independent', model_day: 'meta.storageAlgorithm=model_day: ton_day groups use modelStorage and handling rows must have modelName; package groups independent' },
      groupStorageModes: { ton_day: 'storage OR modelStorage according to whole-invoice algorithm; storagePackage must empty; non-selected storage class empty', package: 'storagePackage rows independent (fixed_monthly/area_unit_price); storage & modelStorage empty; handling/surcharge/container allowed; package rows may be empty for separate settlement and subtotal "0.00"' },
      feeTypes: ['storage tonne_day Q=E+N', 'modelStorage model×day rounded2', 'storagePackage fixed/area', 'handling inbound/outbound signed high-precision/tonnage or booked2/model', 'surcharge quantity×price signed high-precision', 'surcharge direct amount signed fixed2', 'containerFee large/small frozen price', 'final rounding difference'], versionKinds: ['original', 'correction'], rowLimits: { storage: 2000, modelStorage: 2000, storagePackage: 500, handling: 2000, surcharge: 500, containerFee: 1000 },
      emptyCategories: 'six keys required; rows=[] subtotal="0.00" allowed; high precision rawSubtotal for empty storage/handling/surcharge must "0.0000000000".',
      twoVersionComparison: '不含：两版对比是结算只读试算/预览，不是单张已确认版本公开快照；Excel只导出选定的 tonne/model 版本。',
      gapsClosed: ['Q(d)=E+N出库当日计租、行原始10位/外部显示2位与最终统一舍入', '负向调整/来源减少更正可负，含数量×单价负数量与直接负金额', 'group.storageMode跨月包库与吨天/型号共存，meta.storageAlgorithm只选吨位/型号整体算法'],
    },
    pageDefaults: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, horizontalCentered: true, marginsInches: { left: 0.3, right: 0.3, top: 0.55, bottom: 0.55, header: 0.2, footer: 0.2 }, oddHeader: '&L{ownerName}｜{invoiceNo}&R公式核对·非会计凭证', oddFooter: `&L${TEMPLATE_KEY} v${TEMPLATE_VERSION}｜{versionLabel}&C第 &P / &N 页&R{issuedDate}` },
    sheetOrder: ['费用汇总', '分月分仓汇总', '仓储明细', '型号仓租明细', '包库租金明细', '装卸明细', '附加费明细', '装柜核对'],
    sheets: {
      '费用汇总': {
        derivedFrom: ['R3/R4 footer summary semantics promoted'], columns: [10, 28, 38, 22, 28, 15, 15, 15], title: 'A1:H1', freezeYSplit: 6, printArea: 'A1:H18', printTitles: null,
        metaInputs: { B2: 'meta.invoiceNo', D2: 'meta.versionLabel', F2: 'versionKind label', H2: 'meta.currency', B3: 'meta.ownerName', D3: 'period range', F3: 'meta.roundingDigits integer', H3: 'meta.issuedDate', B4: 'originalInvoiceNo ?? "—"', 'D4:H4': 'correctionReason ?? "—"' },
        formulaCells: [
          { cell: 'D7', role: 'invoice.storage_total', formula: '=ROUND(分月分仓汇总!D{T},2)', source: 'invoiceTotals.storageSubtotal' }, { cell: 'D8', role: 'invoice.storage_package_total', formula: '=ROUND(分月分仓汇总!E{T},2)', source: 'invoiceTotals.storagePackageSubtotal' },
          { cell: 'D9', role: 'invoice.handling_total', formula: '=ROUND(分月分仓汇总!F{T},2)', source: 'invoiceTotals.handlingSubtotal' }, { cell: 'D10', role: 'invoice.surcharge_total', formula: '=ROUND(分月分仓汇总!G{T},2)', source: 'invoiceTotals.surchargeSubtotal' },
          { cell: 'D11', role: 'invoice.container_fee_total', formula: '=ROUND(分月分仓汇总!H{T},2)', source: 'invoiceTotals.containerFeeSubtotal' }, { cell: 'D12', role: 'invoice.pre_rounding_total', formula: '=ROUND(SUM(D7:D11),2)', source: 'invoiceTotals.preRoundingTotal' },
          { cell: 'D14', role: 'invoice.rounding_difference', formula: '=ROUND(D13-D12,2)', source: 'invoiceTotals.roundingDifference', signed: true },
        ], frozenValueInputs: [{ cell: 'D13', source: 'invoiceTotals.finalReceivable', note: 'final receivable from rawTotal frozen, not formula' }, { cell: 'D15', source: 'invoiceTotals.rawTotal', numFmt: FMT.RAW, note: 'internal unrounded high-precision total, not a visible fee category' }],
        identity: 'D13 = D12 + D14; D12=sum five visible categories D7:D11; D13=HALF_UP(D15,meta.roundingDigits); D14=final−visible pre. Notes rows17:18, row16 spacer.',
      },
      '分月分仓汇总': {
        derivedFrom: ['R3/R4 monthly subtotal semantics extended to all categories/months/warehouses'], columns: [8, 14, 28, 20, 18, 18, 18, 18, 22], headerRow: 4, freezeYSplit: 4, dynamicRegion: { firstDataRow: 5, lastDataRow: 'T-1', totalRow: 'T=5+groups.length', noteRow: 'T+2' }, printArea: 'A1:I{T+2}', printTitles: 'rows 1:4, cols A:C', autoFilter: 'A4:I{T-1}',
        groupColumns: 'A序号 B账期 C仓库 D仓租(吨天/型号)可见小计 E包库月租小计 F装卸小计 G附加费小计 H装柜费小计 I分仓月合计',
        rowFormulaTemplates: [
          { column: 'D', role: 'month_warehouse.storage_subtotal', formula: '=ROUND(仓储明细!J{storageSub}+型号仓租明细!E{modelSub},2)', source: 'storage.subtotal+modelStorage.subtotal' }, { column: 'E', role: 'month_warehouse.storage_package_subtotal', formula: '=ROUND(包库租金明细!G{pkgSub},2)', source: 'storagePackage.subtotal' },
          { column: 'F', role: 'month_warehouse.handling_subtotal', formula: '=ROUND(装卸明细!I{handlingSub},2)', source: 'handling.subtotal' }, { column: 'G', role: 'month_warehouse.surcharge_subtotal', formula: '=ROUND(附加费明细!I{surchargeSub},2)', source: 'surcharge.subtotal' },
          { column: 'H', role: 'month_warehouse.container_fee_subtotal', formula: '=ROUND(装柜核对!H{containerSub},2)', source: 'containerFee.subtotal' }, { column: 'I', role: 'month_warehouse.total', formula: '=ROUND(SUM(D{r}:H{r}),2)', source: 'sum visible category subtotals' },
        ], totalRowTemplates: ['D storage_grand_total→storageSubtotal', 'E storage_package_grand_total→storagePackageSubtotal', 'F handling_grand_total→handlingSubtotal', 'G surcharge_grand_total→surchargeSubtotal', 'H container_fee_grand_total→containerFeeSubtotal', 'I grand_total→preRoundingTotal'].map((line) => { const [column, role, source] = line.split(/ |→/); return { column, role: `month_warehouse.${role}`, formula: `=ROUND(SUM(${column}5:${column}{T-1}),2)`, source: `invoiceTotals.${source}` }; }),
      }, ...detailSheets(),
    },
    formulaPolicy: { allowedFunctions: ['ROUND', 'SUM'], allowedOperators: ['+', '-', '*', 'parentheses', 'comma', 'colon range'], numericLiteralsAllowedOnly: { '0': 'structural zero empty subtotal fallback', '2': '2-decimal visible/fixed rounding digits', '4': '4-decimal tonnes/quantities rounding digits', '10': '10-decimal raw precision rounding digits' }, forbidden: ['hardcoded fee rates/cabinet prices/rent/unit prices/amounts/names/dates in formulas', 'LOOKUP/dynamic arrays/Excel Tables/macros', 'IF price selection or hidden internal references', 'using visible2 sums or Excel rounding to define finalReceivable'], serverAuthority: ['all unitPrice6/rawAmount10/amount2/subtotal/rawSubtotal/rawTotal/finalReceivable inputs', 'storage E/N/Q movement aggregates', 'model allocation+per-model-day rounding', 'package classification/rent amounts', 'container type/price/charge/participant attribution', 'roundingScope/digits application'], checkFormulaMeaning: 'Formulas mirror frozen values only; generator pre-verifies exact decimal identities; export mode writes frozen results as caches; mismatch fails closed.' },
    integration: { inputMapping: 'README.md + FORMULA_MAPPING.md + manifest.sheets', formulaPlan: 'buildRenderPlan(frozen).formulas → [{sheet,cell,formula,expected,role,sourcePath,numFmt,groupIndex,rowIndex}]', formulaPlanFunction: 'import { buildRenderPlan } from scripts/billing-excel/lib/template-engine.mjs', renderFunction: 'renderWorkbook(frozen,{cacheMode:"export"}) / generateWorkbookBuffer(frozen,{cacheMode:"export"})', errors: 'BillingTemplateError stable code + Chinese message; reject before partial file', deliveryMode: 'ExcelJS 4.4.0 direct output; stale only tests', contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
    fixtures: { directory: 'fixtures', syntheticOnly: true, cases: fixtures, legacyV1_0Retained: ['standard-p2-quarter.json', 'compact-p0-correction.json', 'compact-p1-two-warehouse.json'], coverage: { 'standard-p2-quarter-v1.1.json': 'tonne_day overall; 2 warehouses×3 months; mixed storageMode: Jan-West package rent + other ton_day => storage and storagePackage coexist; high precision Q=E+N incl outbound-day N>0/no-activity day; negative handling adjustment and negative surcharge quantity/direct adjustments in alternating groups; large/small container + cross-warehouse participants; p2', 'compact-p0-correction-v1.1.json': 'tonne_day overall; 2 package months one warehouse; fixed+area package rent independent; correction V2 with original number/reason; signed negative surcharge in Mar; p0; final from raw10 with nonzero diff', 'compact-p1-two-warehouse-v1.1.json': 'model_day overall; 2 warehouses×1 month; per-model×day booked2 amounts; handling rows per model booked2; package empty; p1; final from raw10 with nonzero diff' } },
    verification: { referenceStatus: 'v1.1.0 reference evidence produced; independent review pending', evidenceDirectory: '.local/evidence/billing-excel-r2/evidence', requiredEnvironment: 'LibreOffice 26.8.3.1 + isolated profile OOXMLRecalcMode=0/ODFRecalcMode=0; default conversion not evidence', checks: ['template hash/placeholder/formula policy', 'manifest/fixture hashes & snapshot hashes', 'input guards unknown fields/hash/tamper/binding', 'generated cache/page/format/formula audit', 'stale sentinel clears under strict recalc', 'every recalculated formula cache equals frozen expected', 'wrong formula negative control detected'], boundaries: ['Microsoft Excel not installed/verified; user accepted LO strict for this batch; later Excel may supplement', 'not API/DB/UI/B9 acceptance', 'LO roundtrip not deliverable'] },
  };
  const manifests = path.join(DIR, 'manifests'); await fs.mkdir(manifests, { recursive: true }); const manifestPath = path.join(manifests, MANIFEST_FILE);
  await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  const legacyPath = path.join(manifests, 'billing-check-standard-monthly-v1.0.0.json'); let legacy = null;
  try { legacy = { templateKey: TEMPLATE_KEY, templateVersion: '1.0.0', manifest: 'manifests/billing-check-standard-monthly-v1.0.0.json', manifestSha256: await sha(legacyPath), templateFile: 'templates/billing-check-standard-monthly-v1.0.0.xlsx', templateSha256: await sha(path.join(DIR, 'templates/billing-check-standard-monthly-v1.0.0.xlsx')), status: 'immutable-historical-limited-coverage_superseded-by-1.1.0' }; } catch { /* optional */ }
  const versions = legacy ? [legacy] : []; versions.push({ templateKey: TEMPLATE_KEY, templateVersion: TEMPLATE_VERSION, manifest: `manifests/${MANIFEST_FILE}`, manifestSha256: await sha(manifestPath), templateFile: `templates/${TEMPLATE_FILE}`, templateSha256: templateSha, status: 'integration-reference-candidate_full-fee-type_independent-review-pending' });
  const index = { indexSchemaVersion: 'billing-excel-manifest-index@1.1.0', notice: 'Versions append-only. v1.0.0 retained limited historical. v1.1.0 is the full-fee-type/precision candidate; not independently accepted.', active: { templateKey: TEMPLATE_KEY, templateVersion: TEMPLATE_VERSION, manifest: `manifests/${MANIFEST_FILE}` }, versions };
  await fs.writeFile(path.join(DIR, 'manifest.json'), JSON.stringify(index, null, 2) + '\n', 'utf8');
  process.stdout.write(JSON.stringify({ manifest: path.relative(ROOT, manifestPath).replace(/\\/g, '/'), manifestSha256: versions.at(-1).manifestSha256, templateSha256: templateSha, versions: versions.map((v) => `${v.templateVersion}:${v.status}`), fixtures }, null, 2) + '\n');
}

main().catch((error) => { process.stderr.write(`${error.stack || error.message}\n`); process.exitCode = 1; });
