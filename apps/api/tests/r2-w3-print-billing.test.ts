import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ExcelJS from 'exceljs';
import {
  BILLING_TEXT,
  PRINT_BILLING_DATA_CONTRACT_VERSION,
  PRINT_DATA_CATALOG,
  PRINT_DATA_CONTRACT_VERSION,
  PRINT_TEXT,
  printConnectionCategoryLabels,
  printFormatLabels,
  printItemStatusLabels,
  printJobStatusLabels,
  printJobTypeLabels,
  printReprintReasonLabels,
} from '@wms/contracts';
import { deriveEventPricing } from '../src/features/billing/events/math.ts';
import { aliasImportTemplate } from '../src/features/print/aliases.ts';
import {
  inboundPostingLabels,
  measureModeLabels,
  outboundStatusLabels,
  statementStatusLabels,
  tripStatusLabels,
} from '../src/features/print/display.ts';

/** 仅检查用户可见文案；内部键名/注释/字段名不在扫描范围。 */
const LEGACY_PRINT_VISIBLE = /积木|内部对象|只读数据源|受控模板|打印迁移|迁移（0|快照隔离|幂等键|Idempotency-Key|WMS_PRINT_READ_DSN/;
const LEGACY_CATALOG_DESCRIPTION = /快照|落库|冻结|聚合计量|聚合行|具体件重|水印|内部对象|积木|受控模板|数据合同/;
const LEGACY_BILLING_VISIBLE = /迁移（0|受控模板|核对 Excel 生成校验|快照|冻结快照/;

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const readOwned = (relative: string) => readFile(path.join(root, relative), 'utf8');

function collectStrings(value: unknown, out: string[] = [], seen = new Set<unknown>()): string[] {
  if (typeof value === 'string') {
    out.push(value);
    return out;
  }
  if (value && typeof value === 'object') {
    if (seen.has(value)) return out;
    seen.add(value);
    for (const child of Object.values(value as Record<string, unknown>)) collectStrings(child, out, seen);
  }
  return out;
}

test('R2-W3 B9-17/N-010…N-013：打印契约可见文案使用业务词，旧技术词零命中', () => {
  assert.equal(PRINT_TEXT.notMigrated, '当前系统暂不支持打印，请联系系统维护人员完成升级后再试');
  assert.equal(PRINT_TEXT.reportIdInvalid, '报表编号必须是打印报表工作台中的目标报表数值编号，不能填写来源编码或旧编号');
  assert.equal(PRINT_TEXT.objectNotFound, '系统中的名称不存在');
  assert.equal(PRINT_TEXT.templatePublishedReadonly, '已发布模板不能直接修改，请复制为新的打印模板后重新发布新版本');
  assert.equal(PRINT_TEXT.templateFingerprintChanged, '目标模板内容已变化，已停止新任务；请复制为新的打印模板后发布新版本');
  assert.equal(PRINT_TEXT.snapshotInvalid, '打印数据已过期，请重新选择单据');
  assert.equal(PRINT_TEXT.snapshotForbidden, '无权读取该打印数据');
  assert.equal(PRINT_TEXT.idempotencyRequired, '本次提交缺少必要标识，请刷新页面后重新提交');
  assert.equal(PRINT_TEXT.idempotencyConflict, '同一操作已提交过不同内容，本次操作未执行，请先核对相关记录后再处理');
  assert.equal(PRINT_TEXT.jimuUnavailable, '打印报表服务暂不可用');
  assert.equal(PRINT_TEXT.jimuAuthFailed, '打印报表服务连接检查未通过，请联系系统维护人员');
  assert.equal(PRINT_TEXT.jimuResponseInvalid, '打印报表服务返回的文件无效，未生成可下载文件');
  assert.equal(PRINT_TEXT.jimuTimeout, '打印报表服务超时，未生成可下载文件');
  assert.equal(PRINT_TEXT.mergeFailed, '打印报表服务返回的 PDF 无法合并，请按纸张拆单或联系管理员');

  assert.equal(PRINT_DATA_CONTRACT_VERSION, 'b9-1');
  assert.equal(PRINT_BILLING_DATA_CONTRACT_VERSION, 'billing_statement.v1');
  assert.deepEqual(Object.keys(PRINT_TEXT), [
    'notMigrated', 'billingNotAvailable', 'invalidButton', 'reportIdInvalid', 'ownerNotFound', 'objectNotFound',
    'templateNotFound', 'templateDisabled', 'templateNotPublished', 'templatePublishedReadonly',
    'templateFingerprintChanged', 'templateNotChecked', 'templateFormatUnsupported', 'crossOwner', 'mixedOwner',
    'noDocuments', 'tooManyDocuments', 'detailSingleOnly', 'tripRequired', 'tripNotConfirmed', 'tripMismatch',
    'tripSingleOnly', 'documentNotFound', 'documentNotPrintable', 'outboundPaperOnly', 'templateMismatch',
    'aliasDuplicate', 'aliasNotFound', 'aliasImportInvalid', 'aliasPreviewExpired', 'aliasFingerprintRequired',
    'snapshotInvalid', 'snapshotForbidden', 'jobNotFound', 'jobForbidden', 'jobNotRetryable', 'jobNotReprintable',
    'jobNotCancellable', 'reprintReasonRequired', 'reprintOtherNoteRequired', 'fileNotReady', 'fileExpired',
    'fileMissing', 'fileForbidden', 'jimuUnavailable', 'jimuAuthFailed', 'jimuReportNotFound',
    'jimuResponseInvalid', 'jimuTimeout', 'reportEmpty', 'reportTooLarge', 'reportViewChanged',
    'reportScopeInvalid', 'reportSelectionInvalid', 'workbenchUrlInvalid', 'settingsEmpty',
    'idempotencyRequired', 'idempotencyConflict', 'fileSignatureInvalid', 'mergeFailed', 'catalogNotReady',
    'statementNotFound', 'statementVersionMismatch', 'optionsNotSupported', 'copyLimit',
  ]);

  for (const text of collectStrings(PRINT_TEXT)) {
    assert.equal(LEGACY_PRINT_VISIBLE.test(text), false, text);
    assert.doesNotMatch(text, /063|064|报表 ID|中文字段|校验|幂等/);
  }
});

test('R2-W3 打印连接分类/状态映射：标签用业务词，枚举键与状态语义不变', () => {
  assert.deepEqual(printConnectionCategoryLabels, {
    jimu: '系统 → 打印报表服务',
    reader: '打印报表服务 → 报表数据读取账号',
    workbench: '管理员浏览器 → 打印报表工作台',
    catalog: '中文数据目录',
  });
  assert.deepEqual(Object.keys(printJobStatusLabels), ['waiting', 'running', 'partial', 'succeeded', 'failed', 'cancel_requested', 'cancelled']);
  assert.equal(printJobStatusLabels.waiting, '等待中');
  assert.equal(printJobStatusLabels.running, '生成中');
  assert.equal(printJobStatusLabels.partial, '部分失败');
  assert.equal(printJobStatusLabels.succeeded, '已完成');
  assert.equal(printJobStatusLabels.failed, '失败');
  assert.equal(printJobStatusLabels.cancel_requested, '正在取消');
  assert.equal(printJobStatusLabels.cancelled, '已取消');
  assert.deepEqual(Object.keys(printItemStatusLabels), ['waiting', 'running', 'succeeded', 'failed', 'cancelled']);
  assert.deepEqual(Object.keys(printJobTypeLabels), ['document_print', 'report_template_export', 'statement_reprint', 'billing_statement']);
  assert.deepEqual(printReprintReasonLabels, { lost: '丢失', damaged: '污损', customer_request: '客户要求', other: '其他' });
  assert.deepEqual(printFormatLabels, { pdf: 'PDF', xlsx: 'XLSX' });
});

test('R2-W3 打印数据目录：说明用业务词，字段名/数据集名/合同版本不改', () => {
  const descriptions: string[] = [];
  const datasetNames: string[] = [];
  const groupNames: string[] = [];
  const fieldNames: string[] = [];
  for (const group of PRINT_DATA_CATALOG) {
    groupNames.push(group.name);
    for (const dataset of group.datasets) {
      datasetNames.push(dataset.name);
      descriptions.push(dataset.description);
      for (const field of dataset.fields) {
        fieldNames.push(field.name);
        descriptions.push(field.description);
      }
    }
  }
  for (const text of descriptions) assert.equal(LEGACY_CATALOG_DESCRIPTION.test(text), false, text);
  for (const name of ['本次件重汇总', '月单信息', '计费账单信息', '计费账单核对明细', '打印信息']) {
    assert.ok(datasetNames.includes(name), `数据集名应保持不变：${name}`);
  }
  for (const name of ['入库', '本次出库', '月度对账', '计费账单', '报表模板导出', '公共信息']) {
    assert.ok(groupNames.includes(name), `分组名应保持不变：${name}`);
  }
  for (const name of ['水印文案', '单件重量（千克）', '显示货主名称', '显示收货方名称']) {
    assert.ok(fieldNames.includes(name), `字段名应保持不变：${name}`);
  }
  assert.ok(descriptions.includes('指定货主×业务月×版本一行；只读该版本生成时保存的内容'));
  assert.ok(descriptions.includes('每次任务生成时保存；补打按新任务保存，不改写原任务'));
  assert.ok(descriptions.includes('按包数和吨数登记的实收包数；按件重登记的行不推算包数'));
  assert.ok(descriptions.includes('单件重量，0.1 千克'));
});

test('R2-W3 N-014/N-015：计费契约可见文案不含迁移号/受控模板/快照', () => {
  assert.equal(BILLING_TEXT.notMigrated, '当前系统暂不支持计费，请联系系统维护人员完成升级后再试');
  assert.equal(BILLING_TEXT.templateMissing, '尚未配置可用的核对用 Excel 模板，暂不能导出；出账不受影响');
  assert.equal(BILLING_TEXT.excelFailed, '核对 Excel 生成检查失败，未生成文件');
  for (const text of collectStrings(BILLING_TEXT)) {
    assert.equal(LEGACY_BILLING_VISIBLE.test(text), false, text);
    assert.doesNotMatch(text, /064|校验/);
  }
});

test('R2-W3 N-016：适用单价错误按业务词返回，稳定码/状态不变', () => {
  assert.throws(
    () => deriveEventPricing({ method: 'quantity_times_unit_price', quantity: '2', unit: '吨', unitPrice: null, receivable: '10.00', pricingState: 'priced' }),
    (error: unknown) => {
      const appError = error as { code?: string; status?: number; message?: string };
      return appError.code === 'BILLING_FEE_PRICE_REQUIRED'
        && appError.status === 422
        && appError.message === '数量×单价费用必须提供适用单价记录';
    },
  );
});

test('R2-W3 打印快照状态/计量标签按业务词输出，原枚举键不变', () => {
  assert.deepEqual(measureModeLabels, { package_tonne: '按包数和吨数登记', piece_weight: '按件重登记' });
  assert.deepEqual(Object.keys(outboundStatusLabels), ['open', 'frozen', 'confirmed', 'partially_shipped', 'short_closed', 'voided', 'cancelled']);
  assert.equal(outboundStatusLabels.open, '计划中');
  assert.equal(outboundStatusLabels.frozen, '扫码登记已结束，待确认');
  assert.equal(outboundStatusLabels.confirmed, '已出库');
  assert.equal(outboundStatusLabels.partially_shipped, '部分发货');
  assert.equal(outboundStatusLabels.short_closed, '已短关');
  assert.equal(outboundStatusLabels.voided, '已作废');
  assert.equal(outboundStatusLabels.cancelled, '已撤销确认');
  assert.deepEqual(inboundPostingLabels, { legacy: '历史单据', pending: '待确认', confirmed: '已入账', reversed: '已撤销', voided: '已作废' });
  assert.deepEqual(statementStatusLabels, { original: '原版', correction: '更正版' });
  assert.equal(tripStatusLabels.confirmed, '已确认');
  assert.equal(tripStatusLabels.loading, '装车中');
});

test('R2-W3 打印别名导入模板回读：填写说明用业务词，列头/结构不变', async () => {
  const bytes = await aliasImportTemplate();
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(bytes as unknown as ArrayBuffer);
  const sheet = workbook.getWorksheet('打印别名导入');
  const guide = workbook.getWorksheet('填写说明');
  assert.ok(sheet && guide, '模板应保留数据表与填写说明两个工作表');
  const header = [1, 2, 3, 4].map((index) => sheet.getRow(1).getCell(index).value);
  assert.deepEqual(header, ['对象标识', '对象名称', '对外叫法', '是否启用']);
  const texts: string[] = [];
  guide.eachRow((row) => texts.push(String(row.getCell(1).value ?? '')));
  const joined = texts.join('\n');
  assert.match(joined, /先全表检查预览/);
  assert.match(joined, /仍显示系统中的名称/);
  assert.doesNotMatch(joined, /校验预览|内部名称|内部对象|积木/);
});

test('R2-W3 API 打印/计费可见错误句静态回读：新句在位、旧句移除、稳定码/状态仍在', async () => {
  const settings = await readOwned('apps/api/src/features/print/settings.ts');
  for (const phrase of [
    '打印服务尚未设置完整，请联系系统维护人员检查连接设置。',
    '已填写报表数据连接信息。还需由维护人员确认报表能否读取指定数据。',
    '打印服务尚未设置读取报表数据的账号，请联系系统维护人员。',
    '已连接打印报表服务并返回有效文件',
    '工作台地址已配置（HTTPS）；请在浏览器新标签确认可登录',
    '中文数据目录已就绪（数据格式版本 ${PRINT_DATA_CONTRACT_VERSION}）',
  ]) assert.ok(settings.includes(phrase), `settings.ts 缺少：${phrase}`);
  for (const old of ['未配置积木内部导出地址', '只读权限与快照隔离由积木侧验证', 'WMS_PRINT_READ_DSN', '已连接积木报表并返回有效文件', '数据合同']) {
    assert.equal(settings.includes(old), false, `settings.ts 仍含旧句：${old}`);
  }

  const aliases = await readOwned('apps/api/src/features/print/aliases.ts');
  for (const phrase of ['未找到需要设置打印别名的资料，或资料不属于所选货主', '按系统中的名称未找到对应资料', '先全表检查预览', '仍显示系统中的名称']) {
    assert.ok(aliases.includes(phrase), `aliases.ts 缺少：${phrase}`);
  }
  for (const old of ['内部对象不存在', '按对象名称未找到内部对象', '先全表校验预览', '仍使用内部名称']) {
    assert.equal(aliases.includes(old), false, `aliases.ts 仍含旧句：${old}`);
  }

  const templates = await readOwned('apps/api/src/features/print/templates.ts');
  for (const phrase of ['已找到目标报表（报表编号 ${input.reportId}）', '中文数据项', '按数据格式版本 ${contractVersion} 与模板适配清单核对', '缺少打印所需数据项：']) {
    assert.ok(templates.includes(phrase), `templates.ts 缺少：${phrase}`);
  }
  for (const old of ['数值 ID', '中文字段', '目标实例未返回字段元数据', '按 WMS 数据合同版本']) {
    assert.equal(templates.includes(old), false, `templates.ts 仍含旧句：${old}`);
  }

  const jobs = await readOwned('apps/api/src/features/print/jobs.ts');
  assert.ok(jobs.includes('计费账单模板的数据格式版本不匹配，请发布支持计费账单的模板版本'));
  assert.equal(jobs.includes('计费账单模板的数据合同版本不匹配'), false);

  const router = await readOwned('apps/api/src/features/print/router.ts');
  assert.ok(router.includes("'预览检查完成'"));
  assert.equal(router.includes('校验预览完成'), false);

  const exportSource = await readOwned('apps/api/src/features/billing/excel/export.ts');
  for (const phrase of [
    "new AppError('BILLING_EXCEL_SNAPSHOT_INVALID', '费用单已确认内容无效，未生成文件', 422)",
    "new AppError('BILLING_EXCEL_SNAPSHOT_INVALID', '费用单已确认内容完整性检查失败，未生成文件', 422)",
    "new AppError('BILLING_EXCEL_TEMPLATE_MISSING', '历史核对用 Excel 模板在当前系统不可用，不能生成文件', 409)",
    "new AppError('BILLING_EXCEL_TEMPLATE_MISSING', '尚未配置可用的核对用 Excel 模板，暂不能导出；出账不受影响', 409)",
    "new AppError('BILLING_EXCEL_TEMPLATE_MISSING', '核对用 Excel 模板清单不可读取，未生成文件', 409)",
    "new AppError('BILLING_EXCEL_TEMPLATE_MISSING', '核对用 Excel 模板清单版本不匹配或缺少模板条目，未生成文件', 409)",
    "new AppError('BILLING_EXCEL_TEMPLATE_INVALID', '核对用 Excel 模板文件检查失败，未生成文件', 422)",
    '核对用 Excel 已确认内容检查失败，未生成文件：${reason}',
  ]) assert.ok(exportSource.includes(phrase), `billing excel/export.ts 缺少：${phrase}`);
  for (const old of ['费用单据快照不存在', '冻结快照', '受控模板', '冻结输入校验失败', '生成校验失败']) {
    assert.equal(exportSource.includes(old), false, `billing excel/export.ts 仍含旧词：${old}`);
  }

  const frozen = await readOwned('apps/api/src/features/billing/excel/frozen-v11.ts');
  for (const old of ['受控核对模板', '冻结金额', '冻结展示金额', '冻结月租', '冻结差额', '受控核对键', '不能无损']) {
    assert.equal(frozen.includes(old), false, `frozen-v11.ts 仍含旧词：${old}`);
  }
  assert.ok(frozen.includes("throw new AppError('BILLING_EXCEL_TEMPLATE_GAP'"));
  assert.ok(frozen.includes('if (row.unitPrice == null) gap('));

  const guards = await readOwned('apps/api/src/features/billing/guards.ts');
  assert.ok(guards.includes("new AppError('BILLING_IDEMPOTENCY_REQUIRED', '本次提交缺少必要标识，请刷新页面后重新提交', 422)"));
  assert.ok(guards.includes('/^[A-Za-z0-9_-]{8,128}$/'));
  assert.equal(guards.includes('Idempotency-Key'), false);

  const readSource = await readOwned('apps/api/src/features/billing/invoices/read.ts');
  const correct = await readOwned('apps/api/src/features/billing/invoices/correct.ts');
  const projection = await readOwned('apps/api/src/features/billing/print/projection.ts');
  for (const [label, source] of [['read.ts', readSource], ['correct.ts', correct], ['projection.ts', projection]] as const) {
    assert.equal(source.includes('快照不存在'), false, `${label} 仍含快照不存在`);
  }
  assert.ok(readSource.includes("'费用单据记录不存在'"));
  assert.ok(correct.includes("'费用单据记录不存在'"));
  assert.ok(projection.includes("'费用单据记录不存在'"));
  assert.ok(projection.includes("'费用单已确认内容版本不受支持，不能打印'"));
  assert.ok(projection.includes("'PRINT_BILLING_SNAPSHOT_INVALID'"));
});
