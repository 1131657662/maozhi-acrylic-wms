import assert from 'node:assert/strict';
import test from 'node:test';
import { ApiError } from '../src/api/errors';
import { billingCopy } from '../src/features/billing/copy';
import { printCopy } from '../src/features/print/copy';
import { printErrorText, printSubmitErrorText } from '../src/features/print/errors';

const LEGACY_PRINT_VISIBLE = /积木|内部对象|内部名称|内部导出地址|只读数据源账号|受控模板|提交打印失败|提交导出模板失败|数据合同版本|WMS_PRINT_READ_DSN|进度读取失败，任务仍在后台继续/;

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

test('R2-W3 B9-17：Web 打印文案按目标句更新，补打/重试/过期/未知语义分离', () => {
  assert.equal(printCopy.connection.checkNote, '请逐项查看检查结果。检查不会打印单据。');
  assert.equal(
    printCopy.settings.separateHint,
    '打印服务地址、访问凭据和报表数据读取账号由系统维护人员设置；本页只显示是否已配置和检查结果，不录入、不显示原值。',
  );
  assert.equal(printCopy.connection.credentialNote, '以上三项由系统维护人员设置；本页只显示是否已配置和检查结果，不录入、不显示原值。');
  assert.equal(printCopy.templates.publishedReadonly, '已发布的模板不能直接修改。请先在报表工作台复制一份，修改后再发布新版本。');
  assert.equal(printCopy.aliases.columns.objectName, '系统中的名称');
  assert.equal(printCopy.aliases.internalObjectPlaceholder, '选择需要设置打印别名的资料');
  assert.equal(printCopy.aliases.internalObjectFailed, '未能读取资料，请刷新后重新选择。');
  assert.equal(printCopy.panel.reprintRuleHint, '上次打印未成功，请到打印记录中重试。已有文件需要再打一份时，选择补打。');
  assert.equal(printCopy.job.partialHint, '生成成功的文件可以下载。点击重试，只会重新生成失败的文件。');
  assert.equal(printCopy.job.retryFailedEmpty, '没有生成失败的文件，无需重试。');
  assert.equal(printCopy.job.downloadFailed, '文件未能下载。请检查网络，在打印记录中重新下载。');
  assert.equal(printCopy.job.expiredHint, '文件已过期，打印记录仍在。如需补打，请填写补打原因。');
  assert.equal(printCopy.job.pollFailed, '暂时查不到打印进度，任务可能仍在后台继续。请稍后查看打印记录，核实前不要重复提交。');
});

test('R2-W3 N-019…N-022：打印配置/别名/数据目录文案业务化，管理员配置边界保留', () => {
  assert.equal(printCopy.config.openWorkbench, '打开打印报表工作台');
  assert.equal(printCopy.config.description, '维护打印模板、打印别名，并查看打印与补打记录。模板在打印报表工作台完成后回到这里绑定、检查并发布。');
  assert.equal(printCopy.connection.credentials.exportBaseUrl, '打印服务地址');
  assert.equal(printCopy.connection.credentials.apiToken, '打印服务访问凭据');
  assert.equal(printCopy.connection.credentials.reader, '报表数据读取账号');
  assert.equal(printCopy.connection.categories.jimu, '系统 → 打印报表服务');
  assert.equal(printCopy.connection.categories.reader, '打印报表服务 → 报表数据读取账号');
  assert.equal(printCopy.settings.deploymentTitle, '系统维护配置状态');

  assert.equal(printCopy.templates.reportId, '报表编号');
  assert.equal(printCopy.templates.reportIdLine('1234567890123456789'), '报表编号：1234567890123456789');
  assert.equal(printCopy.templates.reportIdHint, '必须填写打印报表工作台中的目标报表数值编号，不能填写来源编码或旧编号。');
  assert.equal(printCopy.templates.emptyHint, '在打印报表工作台完成模板后，新增并绑定目标报表编号。');

  assert.equal(printCopy.aliases.internalObject, '需要设置打印别名的资料');
  assert.equal(printCopy.aliases.internalObjectLoading, '正在读取资料…');
  assert.equal(printCopy.aliases.internalObjectEmpty, '该货主下没有可设置打印别名的资料');
  assert.equal(printCopy.aliases.objectRequired, '请选择需要设置打印别名的资料');
  assert.equal(
    printCopy.aliases.aliasScopeNote,
    '别名只影响打印与导出模板；页面、库存、报表与明细数据导出仍显示系统中的名称。',
  );
  assert.equal(
    printCopy.aliases.operatorNote,
    '当前为只读查看；打印别名由管理员维护。别名只影响打印与导出模板；页面、库存、报表与明细数据导出仍显示系统中的名称。',
  );
  assert.equal(printCopy.dataCatalog.contractVersion('b9-1'), '数据格式版本 b9-1');
  assert.equal(printCopy.dataCatalog.title, '数据与字段说明');
});

test('R2-W3 打印/计费文案旧内部词零命中；计费模板标签业务化', () => {
  for (const text of collectStrings(printCopy)) {
    assert.equal(LEGACY_PRINT_VISIBLE.test(text), false, text);
  }
  for (const text of collectStrings(printCopy.job)) {
    assert.doesNotMatch(text, /提交打印失败|提交导出模板失败|未保存|不会重复/);
  }
  assert.equal(billingCopy.invoices.detail.templateVersionValue(2), '核对用 Excel 模板 v2');
  assert.equal(billingCopy.invoices.detail.templateVersionValue(null), '未配置');
  assert.equal(billingCopy.invoices.detail.templateVersionValue(undefined), '未配置');
  for (const text of collectStrings(billingCopy)) {
    assert.equal(/受控模板/.test(text), false, text);
  }
  // 内部备注字段仅管理员可见，继续保留；不进入对外文件。
  assert.equal(billingCopy.invoices.detail.templateVersionValue(1), '核对用 Excel 模板 v1');
});

test('R2-W3 T371/T372：提交打印/导出模板失败按既有 outcome 区分明确拒绝与结果未知', () => {
  const rejected = new ApiError(
    '所选趟次尚未确认，不能打印本次送货单',
    422,
    '',
    undefined,
    undefined,
    '/print/jobs',
    { isWrite: true },
  );
  assert.equal(printSubmitErrorText(rejected, 'print'), '未提交打印：所选趟次尚未确认，不能打印本次送货单');
  assert.equal(printSubmitErrorText(rejected, 'reportExport'), '未提交导出模板：所选趟次尚未确认，不能打印本次送货单');

  const unknown = new ApiError('', 502, '', undefined, undefined, '/print/jobs', { isWrite: true });
  const printUnknown = printSubmitErrorText(unknown, 'print');
  assert.equal(printUnknown, '暂时无法确认打印是否已提交，请先查看打印记录，核实前不要重复打印。');
  assert.doesNotMatch(printUnknown, /未提交|未保存|不会重复/);
  assert.match(printUnknown, /查看打印记录/);
  assert.equal(
    printSubmitErrorText(unknown, 'reportExport'),
    '暂时无法确认报表是否已开始导出，请先查看打印记录。',
  );
  // 通用打印错误呈现仍沿用 R1-18 的结果未知兜底（不改 outcome/文案框架）。
  assert.match(printErrorText(unknown), /操作结果暂时无法确认/);
  assert.doesNotMatch(printErrorText(unknown), /未保存|不会重复|未提交成功/);

  // 已记录任务但文件生成失败：不误报为“未提交/未保存”。
  const recordedFailure = new ApiError(
    '打印文件未生成',
    502,
    '',
    { jobId: '00000000-0000-4000-8000-000000000001', jobNo: 'DY-20261222-0001' },
    undefined,
    '/print/jobs',
    { isWrite: true, code: 'PRINT_JOB_FAILED' },
  );
  const recordedText = printSubmitErrorText(recordedFailure, 'print');
  assert.equal(recordedText, printErrorText(recordedFailure));
  assert.match(recordedText, /打印文件未生成/);
  assert.match(recordedText, /打印记录/);
  assert.doesNotMatch(recordedText, /未提交打印|未保存|不会重复/);
});

test('R2-W3 T373/T374：轮询读取失败是结果未知而非失败/未提交', () => {
  const poll = printCopy.job.pollFailed;
  assert.match(poll, /暂时查不到打印进度/);
  assert.match(poll, /查看打印记录/);
  assert.match(poll, /核实前不要重复提交/);
  assert.doesNotMatch(poll, /未保存|不会重复|提交失败|任务失败/);
  assert.equal(printCopy.panel.submitFailed.unknown, '暂时无法确认打印是否已提交，请先查看打印记录，核实前不要重复打印。');
  assert.equal(printCopy.panel.submitFailed.rejected('示例原因'), '未提交打印：示例原因');
  assert.equal(printCopy.reportExport.submitFailed.rejected('示例原因'), '未提交导出模板：示例原因');
});
