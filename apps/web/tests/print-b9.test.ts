import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { PrintTemplate } from '@wms/contracts';
import { ApiError } from '../src/api/errors';
import { printCopy } from '../src/features/print/copy';
import { printErrorPresentation, printErrorText } from '../src/features/print/errors';
import {
  buildDocumentOptions,
  defaultOptionState,
  isDocumentPrintable,
  isFileDownloadable,
  isJobCancellable,
  isJobReprintable,
  isJobRetryable,
  optionSupport,
  unsupportedCheckedOptions,
  unsupportedCapabilityLabels,
} from '../src/features/print/options';
import { buildAliasErrorCsv, parseAliasImportXlsx } from '../src/features/print/xlsx';

function template(overrides: Partial<PrintTemplate> = {}): PrintTemplate {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    name: '入库单（A4）',
    buttonKey: 'inbound.list.print',
    buttonLabel: '入库记录',
    purpose: '入库记录 · 打印',
    ownerCode: null,
    ownerName: null,
    ownerScope: 'common',
    reportId: '1234567890123456789',
    outputFormat: 'pdf',
    paper: 'A4 纵向',
    enabled: true,
    published: true,
    publishedVersion: 1,
    publishedAt: null,
    capabilities: { showOwnerName: true, showConsigneeName: false },
    updatedAt: '2026-12-19T00:00:00.000Z',
    ...overrides,
  };
}

test('打印面板选项：入库只传货主名称，出库按模板能力显式传 false，份数收敛到 1–50', () => {
  const inbound = { targetType: 'inbound' };
  const outbound = { targetType: 'outbound' };
  const inboundTemplate = template();
  assert.deepEqual(buildDocumentOptions(inbound, inboundTemplate, defaultOptionState(1)), {
    showOwnerName: true,
    showConsigneeName: false,
    copies: 1,
  });
  // 模板不支持货主名称时必须显式传 false（服务端缺省为 true 会按模板不支持拒绝）。
  const noOwner = template({ capabilities: { showOwnerName: false, showConsigneeName: false } });
  assert.deepEqual(buildDocumentOptions(inbound, noOwner, defaultOptionState(3)), {
    showOwnerName: false,
    showConsigneeName: false,
    copies: 3,
  });
  const outboundTemplate = template({
    buttonKey: 'outbound.list.print',
    capabilities: { showOwnerName: true, showConsigneeName: true },
  });
  assert.deepEqual(buildDocumentOptions(outbound, outboundTemplate, defaultOptionState(99)), {
    showOwnerName: true,
    showConsigneeName: true,
    copies: 50,
  });
  // 出库模板不支持收货方名称：请求显式 false，不触发 422。
  const noConsignee = template({ capabilities: { showOwnerName: true, showConsigneeName: false } });
  assert.deepEqual(buildDocumentOptions(outbound, noConsignee, defaultOptionState(1)), {
    showOwnerName: true,
    showConsigneeName: false,
    copies: 1,
  });
  // 报表/月单入口不带显示选项。
  assert.deepEqual(buildDocumentOptions({ targetType: 'report' }, outboundTemplate, defaultOptionState(2)), {
    showOwnerName: false,
    showConsigneeName: false,
    copies: 1,
  });
});

test('打印面板选项：入口/模板支持集合与已勾选但模板不支持的中文提示', () => {
  const inbound = { targetType: 'inbound' };
  const outbound = { targetType: 'outbound' };
  const inboundTemplate = template();
  const outboundTemplate = template({
    buttonKey: 'outbound.list.print',
    capabilities: { showOwnerName: true, showConsigneeName: true },
  });
  assert.deepEqual(optionSupport(inbound, [inboundTemplate]), { showOwnerName: true, showConsigneeName: false });
  assert.deepEqual(optionSupport(outbound, [outboundTemplate]), { showOwnerName: true, showConsigneeName: true });
  // 入库入口不提供收货方开关；模板/入口都不支持的项不显示勾选。
  assert.deepEqual(unsupportedCheckedOptions(inbound, inboundTemplate, defaultOptionState(1)), []);
  assert.deepEqual(
    unsupportedCheckedOptions(
      outbound,
      template({ capabilities: { showOwnerName: true, showConsigneeName: false } }),
      defaultOptionState(1),
    ),
    [printCopy.panel.showConsigneeName],
  );
  assert.deepEqual(
    unsupportedCheckedOptions(outbound, outboundTemplate, defaultOptionState(1)),
    [],
  );
  assert.deepEqual(unsupportedCapabilityLabels(inbound, inboundTemplate), []);
  assert.deepEqual(unsupportedCapabilityLabels(outbound, outboundTemplate), []);
  assert.deepEqual(
    unsupportedCapabilityLabels(outbound, template({ capabilities: { showOwnerName: false, showConsigneeName: false } })),
    [printCopy.panel.showOwnerName, printCopy.panel.showConsigneeName],
  );
});

test('打印任务状态：同步/异步、重试/补打/取消/下载的条件互斥且分离', () => {
  assert.equal(isJobRetryable('partial', 1), true);
  assert.equal(isJobRetryable('failed', 0), false);
  assert.equal(isJobRetryable('succeeded', 1), false);
  assert.equal(isJobReprintable('succeeded'), true);
  assert.equal(isJobReprintable('partial'), true);
  assert.equal(isJobReprintable('failed'), false);
  assert.equal(isJobCancellable('waiting'), true);
  assert.equal(isJobCancellable('running'), true);
  assert.equal(isJobCancellable('cancel_requested'), false);
  assert.equal(isFileDownloadable('partial', 'ready'), true);
  assert.equal(isFileDownloadable('succeeded', 'expired'), false);
  assert.equal(isFileDownloadable('failed', 'ready'), false);
  // 单据可打印状态与服务端校验同源：入库仅已确认；出库列表仅已确认/部分发货/已短关；任务仅计划中/部分发货。
  assert.equal(isDocumentPrintable('inbound.detail.print', 'confirmed', 'confirmed'), true);
  assert.equal(isDocumentPrintable('inbound.detail.print', 'pending', 'pending'), false);
  assert.equal(isDocumentPrintable('outbound.list.print', 'confirmed'), true);
  assert.equal(isDocumentPrintable('outbound.list.print', 'open'), false);
  assert.equal(isDocumentPrintable('outbound.task.print', 'open'), true);
  assert.equal(isDocumentPrintable('outbound.task.print', 'confirmed'), false);
});

test('R1/F25·F26 打印错误按稳定业务码统一呈现：失败任务可查看记录，未知结果不承诺未保存', () => {
  const validation = new ApiError('导入校验未通过，整版不生效', 422, '', undefined, undefined, '/print/aliases/import/preview', {
    code: 'PRINT_ALIAS_IMPORT_INVALID',
    isWrite: true,
  });
  assert.match(printErrorText(validation), /打印别名导入未通过检查/);
  assert.match(printErrorText(validation), /导入校验未通过/);
  assert.doesNotMatch(printErrorText(validation), /未保存|不会重复|未提交成功/);
  const conflict = new ApiError('已发布模板不可原地修改', 409, '', undefined, undefined, '/print/templates/1', {
    code: 'PRINT_TEMPLATE_PUBLISHED_READONLY',
    isWrite: true,
  });
  assert.match(printErrorText(conflict), /已发布的打印模板不能直接修改/);
  assert.doesNotMatch(printErrorText(conflict), /该单据已被修改/);
  const failed = new ApiError('打印任务失败', 502, '', { jobId: 'j-1', jobNo: 'DY-001' }, undefined, '/print/jobs', {
    code: 'PRINT_JOB_FAILED',
    isWrite: true,
  });
  const failedText = printErrorText(failed);
  assert.match(failedText, /打印文件未生成/);
  assert.match(failedText, /DY-001/);
  assert.doesNotMatch(failedText, /未保存|不会重复|暂时无法确认/);
  assert.ok(printErrorPresentation(failed).actions.some((action) => action.href === '/print-config?tab=records'));
  // 未识别 5xx 写操作保守归“结果暂时无法确认”，不直出原文、不承诺未保存/不会重复。
  const unknown = new ApiError('积木报表认证失败', 502, '', undefined, undefined, '/print/jobs', { isWrite: true });
  assert.match(printErrorText(unknown), /操作结果暂时无法确认/);
  assert.doesNotMatch(printErrorText(unknown), /未保存|未提交成功|不会重复|认证失败/);
});

function storedZip(files: { name: string; content: string }[]): ArrayBuffer {
  const encoder = new TextEncoder();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const file of files) {
    const name = encoder.encode(file.name);
    const data = encoder.encode(file.content);
    const local = new Uint8Array(30 + name.length + data.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, 0, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, name.length, true);
    local.set(name, 30);
    local.set(data, 30 + name.length);
    locals.push(local);
    const central = new Uint8Array(46 + name.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(10, 0, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    central.set(name, 46);
    centrals.push(central);
    offset += local.length;
  }
  const centralSize = centrals.reduce((sum, part) => sum + part.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  const out = new Uint8Array(offset + centralSize + 22);
  let position = 0;
  for (const part of [...locals, ...centrals, eocd]) {
    out.set(part, position);
    position += part.length;
  }
  return out.buffer;
}

const sharedStrings = ['对象标识', '对象名称', '对外叫法', '是否启用', 'WH-01', '一号仓库']
  .map((value) => `<si><t>${value}</t></si>`)
  .join('');

function aliasWorkbook(sheetXml?: string): ArrayBuffer {
  return storedZip([
    {
      name: 'xl/sharedStrings.xml',
      content: `<sst>${sharedStrings}</sst>`,
    },
    {
      name: 'xl/worksheets/sheet1.xml',
      content:
        sheetXml ??
        `<worksheet><sheetData>
          <row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c><c r="D1" t="s"><v>3</v></c></row>
          <row r="2"><c r="A2" t="s"><v>4</v></c><c r="B2" t="s"><v>5</v></c><c r="C2" t="inlineStr"><is><t>一号仓</t></is></c><c r="D2" t="inlineStr"><is><t>是</t></is></c></row>
          <row r="3"><c r="B3" t="inlineStr"><is><t>二号仓库</t></is></c><c r="C3" t="inlineStr"><is><t>二号仓</t></is></c><c r="D3" t="inlineStr"><is><t>否</t></is></c></row>
        </sheetData></worksheet>`,
    },
  ]);
}

test('别名导入 Excel：读取模板表头、共享字符串与行内字符串，空启用按是处理', async () => {
  const rows = await parseAliasImportXlsx(aliasWorkbook());
  assert.deepEqual(rows, [
    { rowNo: 2, objectCode: 'WH-01', objectName: '一号仓库', alias: '一号仓', enabled: true },
    { rowNo: 3, objectName: '二号仓库', alias: '二号仓', enabled: false },
  ]);
  await assert.rejects(
    () =>
      parseAliasImportXlsx(
        aliasWorkbook(
          `<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c></row></sheetData></worksheet>`,
        ),
      ),
    /文件表头不完整/,
  );
  await assert.rejects(
    () =>
      parseAliasImportXlsx(
        aliasWorkbook(
          `<worksheet><sheetData>
            <row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c><c r="D1" t="s"><v>3</v></c></row>
            <row r="2"><c r="A2" t="s"><v>4</v></c><c r="C2" t="inlineStr"><is><t>别名</t></is></c><c r="D2" t="inlineStr"><is><t>也许</t></is></c></row>
          </sheetData></worksheet>`,
        ),
      ),
    /只能填写“是”或“否”/,
  );
});

test('打印面板几何：360px 固定宽度、48px 模板行、5 行后自身滚动与共享 overlay 滚动条', () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
  const constants = read('../src/features/print/constants.ts');
  assert.match(constants, /PRINT_PANEL_WIDTH = 360;/);
  assert.match(constants, /PRINT_PANEL_TEMPLATE_ROW = 48;/);
  assert.match(constants, /PRINT_PANEL_MAX_TEMPLATE_ROWS = 5;/);
  const css = read('../src/features/print/print.css');
  assert.match(css, /\.wms-print-template-row \{[\s\S]*?height: 48px;/);
  assert.match(css, /\.wms-print-template-list \{[\s\S]*?max-height: 240px;[\s\S]*?overflow-y: auto;/);
  const scrollbar = read('../src/styles/scrollbar.css');
  const selectors = read('../src/components/scrollbar-overlay/selectors.ts');
  assert.match(scrollbar, /scrollbar-width:\s*none !important;/);
  assert.match(selectors, /'\.wms-print-template-list'/);
  assert.equal(scrollbar.includes('--wms-scrollbar-size'), false);
});

test('别名导入错误清单：带 BOM、中文表头与需修正行', () => {
  const preview = {
    previewToken: 'a'.repeat(64),
    fingerprint: 'b'.repeat(64),
    valid: false,
    expiresAt: '2026-12-19T00:00:00.000Z',
    rows: [
      {
        rowNo: 2,
        objectCode: null,
        objectName: '一号"仓库"',
        alias: '一号仓',
        enabled: true,
        action: 'error' as const,
        issues: ['内部对象不存在', '名称冲突'],
      },
    ],
    issues: ['整版未写入'],
  };
  const csv = buildAliasErrorCsv(preview);
  assert.equal(csv.startsWith('\uFEFF'), true);
  assert.match(csv, /行号,对象名称,对外叫法,是否启用,处理,问题/);
  assert.match(csv, /"一号""仓库"""/);
  assert.match(csv, /需修正/);
  assert.match(csv, /内部对象不存在；名称冲突/);
});
