import { test } from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import type { BackupBaseline, OwnerBaseline } from '@wms/contracts';
import { maintenanceErrors, maintenanceHealthText, schedulerText } from '../src/features/maintenance/copy.ts';
import { restoreText } from '../src/features/maintenance/restore-copy.ts';
import { buildRestoreReport } from '../src/features/maintenance/restore-report.ts';
import { masterImportTemplate } from '../src/features/master-data/import/template.ts';
import { writeReconciliation } from '../src/features/web-exports/report-sheet.ts';
import { writeReportView } from '../src/features/web-exports/report-view-sheet.ts';
import type { Database } from '../src/db/mysql.ts';

const LEGACY = /回写|落库|快照|口径|重述|水位|桶键|实桶|件重桶|聚合层|全部层|迁移（0| P24|冻结|幂等|硬上下文|来源快照|软删|数据库上限|log_bin_trust_function_creators/;

function assertClean(value: unknown, label: string): void {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  assert.doesNotMatch(text, LEGACY, `${label} 仍含旧内部词/技术词`);
}

type FakeSheet = { name: string; rows: unknown[][]; columns?: unknown[] };
function fakeBook() {
  const sheets: FakeSheet[] = [];
  return {
    sheets,
    addWorksheet(name: string) {
      const rows: unknown[][] = [];
      const headerRow = { font: null as unknown, commit() {} };
      const sheet: Record<string, unknown> = {
        columns: undefined as unknown,
        getRow() {
          return headerRow;
        },
        addRow(row: unknown[]) {
          rows.push(row);
          const created: Record<string, unknown> = {
            commit() {
              return created;
            },
            getCell() {
              return { numFmt: '' };
            },
          };
          return created;
        },
        commit() {},
      };
      const record: FakeSheet = {
        name,
        rows,
        get columns() {
          return sheet.columns as unknown[] | undefined;
        },
      };
      sheets.push(record);
      return sheet;
    },
  };
}

function sheetRows(sheet: FakeSheet): unknown[][] {
  return sheet.rows;
}

test('R2-W3 BackendA2 维护恢复：错误/恢复文案按 CSV 目标改写，状态与稳定码不改', () => {
  assert.equal(maintenanceErrors.unavailable, '备份功能还没设置好，请联系维护人员。');
  assert.equal(
    maintenanceErrors.identity,
    '备份来源与当前系统使用的数据不一致。已停止备份，请联系系统维护人员核对。',
  );
  assert.equal(maintenanceErrors.failed, '备份未完成，暂无文件可下载。请联系维护人员检查后重试。');
  assert.equal(
    maintenanceErrors.corrupt,
    '备份文件大小或内容与备份时的记录不符，已停止下载。请联系维护人员核查。',
  );
  assert.equal(
    maintenanceErrors.tooMany,
    '备份文件过多，已停止清理。请联系维护人员核对要保留的备份。',
  );
  assert.equal(maintenanceHealthText.httpUnsupported, '暂时无法统计近24小时的系统访问情况。');
  assert.equal(schedulerText.busy, '备份或清理正在进行，本次自动备份已跳过，不会排队补做。');
  assert.equal(schedulerText.failed, '自动备份未能按计划执行，请联系维护人员检查系统备份设置。');

  assert.equal(restoreText.provision, '当前数据已完成备份并通过检查，正在为恢复副本准备独立的存储空间和专用账号。');
  assert.equal(
    restoreText.failed,
    '恢复未完成，当前数据没有被覆盖。请联系维护人员查看保留的恢复副本和操作记录。',
  );
  assert.equal(
    restoreText.interrupted,
    '系统中断，恢复未完成，也不会自动重试。请联系维护人员查看保留的副本和操作记录。',
  );
  assert.equal(restoreText.prebackup, '恢复前的备份未通过检查，已停止恢复，尚未创建副本。');
  assert.equal(restoreText.conflict, '这次提交已对应另一项维护任务。请先查看任务记录，重试时保持原来的选择。');
  assert.equal(restoreText.mismatch, '恢复的数据与备份时的记录不一致，请查看核验报告中的差异。');
  assert.equal(
    restoreText.limited,
    '缺少备份时的核对记录，只能检查数据结构和能否读取，无法确认内容是否一致。',
  );
  assert.equal(
    restoreText.prerequisite,
    '恢复环境尚未准备好，请联系系统维护人员检查必要的数据库设置。',
  );
  // 稳定码/恢复语义未被文案改动：这些键仍存在。
  for (const key of ['failed', 'interrupted', 'prerequisite', 'mismatch', 'limited'] as const)
    assert.equal(typeof restoreText[key], 'string');
  assert.doesNotMatch(restoreText.prerequisite, /log_bin_trust_function_creators/);
  assert.doesNotMatch(restoreText.prerequisite, /\b0\d\d\b/);
  assertClean([maintenanceErrors, maintenanceHealthText, schedulerText, restoreText], 'maintenance copy');
});

test('R2-W3 BackendA2 恢复报告：库存合计标签/缺基线/摘要提示按目标改写并保留差额格式', () => {
  const actual = {
    version: 3,
    capturedAt: '2026-12-22T00:00:00.000Z',
    tableCount: 1,
    tables: [],
    documents: [],
    migrations: [1, 2],
    inventory: { packages: '6', tonnes: '1.5000', cells: [], bucketCells: [] },
  };
  const expected = {
    version: 3,
    capturedAt: '2026-12-21T00:00:00.000Z',
    tableCount: 1,
    tables: [],
    documents: [],
    migrations: [1],
    inventory: { packages: '6', tonnes: '1.5000', cells: [], bucketCells: [] },
  };
  const report = buildRestoreReport(expected as unknown as BackupBaseline, actual as unknown as OwnerBaseline);
  const packageItem = report.items.find((item) => item.label === '按包数和吨数登记的包数合计（含已删除记录，不含按件重登记）');
  const tonneItem = report.items.find((item) => item.label === '按包数和吨数登记的吨数合计（含已删除记录，不含按件重登记）');
  assert.ok(packageItem, '新包数合计标签存在');
  assert.equal(packageItem.actual, '6');
  assert.ok(tonneItem, '新吨数合计标签存在');
  assert.equal(tonneItem.actual, '1.5000');
  // 数字差额格式保持不变（同库同值显示“无差异”）。
  assert.equal(packageItem.difference, '无差异');
  assert.equal(report.outcome, 'mismatch');
  // 摘要不一致只是提示改写，结论仍 mismatch。
  const digest = report.items.find((item) => item.label === '数据结构版本核对');
  assert.equal(digest?.conclusion, 'mismatch');
  assert.equal(digest?.actual, '这项检查结果与备份时不一致，请联系维护人员核查。');
  assert.equal(digest?.expected, '备份时的数据结构版本记录');

  // 无基线：说明改为可理解句子，不伪造通过。
  const limited = buildRestoreReport(null, actual as unknown as OwnerBaseline);
  assert.equal(limited.outcome, 'limited');
  const countItem = limited.items.find((item) => item.label === '数据表数量');
  assert.equal(countItem?.conclusion, 'unverified');
  assert.equal(countItem?.difference, '缺少备份时的记录，无法核对这一项。');
  assert.equal(countItem?.actual, '1');
  assert.doesNotMatch(JSON.stringify(limited), /缺少备份时基线/);
});

test('R2-W3 BackendA2 导入模板回读：说明页无 P3-3/落库/内部编码字样，表头结构不变', async () => {
  const db = {
    readCacheClock: { version: 1 },
    get: async () => ({ state: 'applied' }),
    all: async () => [],
  } as unknown as Database;

  async function readGuide(kind: 'products' | 'batches' | 'owners') {
    const { fileName, mediaType, buffer } = await masterImportTemplate(db, kind);
    assert.match(fileName, /导入模板\.xlsx$/);
    assert.equal(mediaType, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer);
    const data = book.getWorksheet('导入数据');
    const guide = book.getWorksheet('填表说明');
    assert.ok(data && guide, '模板工作表存在');
    const headers = ((data!.getRow(1).values as unknown[]) ?? []).slice(1).map(String);
    const lines: string[] = [];
    guide!.eachRow((row) => {
      for (const cell of (row.values as unknown[]).slice(1)) if (typeof cell === 'string') lines.push(cell);
    });
    return { fileName, headers, lines, text: lines.join('\n') };
  }

  const products = await readGuide('products');
  assert.ok(products.headers.length > 0);
  assert.ok(products.text.includes('5. 请填写品名和规格。外部编码可以不填，填写时不能与同一货主的其他商品重复。分类、包装和单位请使用系统中已启用的选项。'));
  assert.ok(products.text.includes('2. 每行填一个商品或批次。导入只新增档案，已有档案保持不变。品名和规格重复或批号重复的行会列入错误清单。'));
  assert.ok(products.text.includes('3. 先预览，再确认。预览时不新增档案，确认后只导入检查通过的行。跳过和报错的行均不导入，可下载错误行清单。'));
  assert.doesNotMatch(products.text, /P3-3|落库|主数据|批次导入不含/);
  assert.doesNotMatch(products.headers.join('|'), /货主编码/);

  const batches = await readGuide('batches');
  assert.ok(batches.text.includes('6. 本模板不导入等级，请勿自行添加等级列。需要记录等级时，请在入库单或出库单明细中选择批号后填写。'));
  assert.doesNotMatch(batches.text, /P3-3|落库|主数据|批次导入不含/);

  const owners = await readGuide('owners');
  assert.ok(owners.text.includes('5. 请填货主名称，此列必填。'));
  assert.doesNotMatch(owners.text, /内部标识|编码列|不提供编码列/);
  assertClean(products.text, 'products template guide');
  assertClean(batches.text, 'batches template guide');
  assertClean(owners.text, 'owners template guide');
});

test('R2-W3 BackendA2 报表导出回读：对账说明/诊断/衔接表头使用业务词，数字与来源不变', () => {
  const book = fakeBook();
  const report = {
    fromDay: '2026-12-01',
    toDay: '2026-12-31',
    timeStatus: '已入账',
    adjustmentCount: 3,
    stocktakeCount: 2,
    unverifiedCells: 1,
    totalCells: 9,
    excludedDeleted: 4,
    missingTime: 5,
    unassignedRows: 6,
    formula: '期初 + 入库 - 出库 ± 调整 = 期末',
    reconciliation: {
      checkState: '可核对',
      reasons: [],
      openingPackages: null,
      openingGrams: null,
      inboundPackages: null,
      inboundGrams: null,
      outboundPackages: null,
      outboundGrams: null,
      adjustmentPackages: null,
      adjustmentGrams: null,
      otherMovementPackages: null,
      otherMovementGrams: null,
      closingPackages: null,
      closingGrams: null,
      differencePackages: null,
      differenceGrams: null,
    },
  };
  writeReconciliation(book as never, report as never, 'report-details');
  const recon = book.sheets[0]!;
  assert.equal(recon.name, '收发存对账');
  assert.equal(
    (recon.columns?.[0] as { header?: string } | undefined)?.header,
    '所选期间全部记录的对账结果（只导出部分明细时，对账范围不变）',
  );
  const rows = sheetRows(recon);
  const text = JSON.stringify(rows);
  assert.ok(text.includes('本期有 3 笔库存调整，另有 2 次盘点结果入账。'));
  assert.ok(text.includes('共 9 个仓库与商品组合，其中 1 个无法核对。'));
  assert.ok(text.includes('已排除标记为删除的记录 4 条，缺少时间 5 条，无法确定来源 6 条。'));
  assert.ok(text.includes('期初和期末库存按相应时点的记录核对。缺少依据时不能按零计算。系统没有为抵消差额生成调整记录。'));
  assert.doesNotMatch(text, /回写|软删|不可验证.*个仓库商品单元/);
  // 列数仍为 3，合计行/原因行结构不变。
  assert.equal(((recon.columns as unknown[]) ?? []).length, 3);
  assert.ok(rows.some((row) => Array.isArray(row) && row[0] === '完整性'));
  assert.ok(rows.some((row) => Array.isArray(row) && row[0] === '诊断'));
  assert.equal(rows.filter((row) => Array.isArray(row) && row[0] === '公式与统计方式').length, 1);
});

test('R2-W3 BackendA2 报表明细/视图回读（N-002/T220–T224）：sheet 名与重述/口径标签改为业务说明', () => {
  const book = fakeBook();
  const view = {
    basis: 'restated',
    watermarks: { asOf: '2026-12-22T03:04:05.000Z' },
    restatedBalance: {
      checkState: '可核对',
      openingPackages: 10,
      openingGrams: 5_000_000,
      closingPackages: 12,
      closingGrams: 6_000_000,
      differencePackages: 0,
      differenceGrams: 0,
      reasons: [],
    },
    bridge: null,
  };
  writeReportView(book as never, view as never);
  assert.equal(book.sheets[0]!.name, '统计方式');
  const rows = sheetRows(book.sheets[0]!);
  const text = JSON.stringify(rows);
  assert.ok(rows.some((row) => Array.isArray(row) && row[0] === '统计方式'));
  assert.ok(rows.some((row) => Array.isArray(row) && row[0] === '库存统计方式'));
  assert.ok(text.includes('数据截至（上海时间）'));
  assert.ok(text.includes('主表的期初库存、期末库存和对账差额以实际入账记录为准。收发存对账按本期实际入账的数量核算。'));
  assert.ok(rows.some((row) => Array.isArray(row) && row[0] === '按更正后的业务日期重算的余额（不能当作当时的实际库存）'));
  assert.ok(rows.some((row) => Array.isArray(row) && row[0] === '按更正后的业务日期重算的期初库存'));
  assert.ok(rows.some((row) => Array.isArray(row) && row[0] === '按更正后的业务日期重算的期末库存'));
  assert.ok(rows.some((row) => Array.isArray(row) && row[0] === '按更正后的业务日期重算的对账差额'));
  assert.equal(rows.find((row) => Array.isArray(row) && row[0] === '按更正后的业务日期重算的期初库存')?.[1], 10);
  assert.equal(rows.find((row) => Array.isArray(row) && row[0] === '按更正后的业务日期重算的期末库存')?.[2], 6);
  assert.doesNotMatch(text, /重述|报表口径|统计口径|库存口径|快照|水位/);

  // 归期桥接表头不再单独写“重述”；宽表仍保留 10 列。
  const second = fakeBook();
  writeReportView(second as never, { ...view, bridge: [{ month: '2026-12', category: '正常', inRange: true, postedPackages: 1, postedGrams: 1_000_000, restatedPackages: 2, restatedGrams: 2_000_000, deltaPackages: 1, deltaGrams: 1_000_000, reason: null }] } as never);
  const bridge = second.sheets[1]!;
  assert.equal(bridge.name, '归期桥接');
  const headers = ((bridge.columns as { header?: string }[]) ?? []).map((c) => c.header ?? '');
  assert.equal(headers.length, 10);
  assert.ok(headers.includes('按更正后业务日期包数'));
  assert.ok(headers.includes('按更正后业务日期吨数'));
  assert.equal(headers.some((h) => h.includes('重述')), false);
  assert.ok(sheetRows(bridge).some((row) => Array.isArray(row) && row[2] === '是'));
});
