import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import * as ts from 'typescript';
import {
  STOCK_AS_OF_EXPORT_HEADERS,
  STOCK_AS_OF_PRODUCT_HEADERS,
  STOCK_AS_OF_WAREHOUSE_HEADERS,
  inventoryLayerCopy,
  stockAsOfCopy,
} from '@wms/contracts';
import { auditChanges } from '../src/features/audit/changes.ts';
import { reportCopy } from '../src/features/reports/copy.ts';

const root = fileURLToPath(new URL('../src/features/', import.meta.url));
const scopedDirs = [
  'inventory',
  'outbound',
  'corrections',
  'stock',
  'trips',
  'reports',
  'web-lists',
  'work-list',
  'inbound',
  'shipments',
  'master-data',
];
const oldVisibleTerms =
  /件重桶|聚合层|全部层|实桶层|实桶|桶键|桶层|影子桶|回写|落库|重述|入账视图|口径|快照|水位|迁移|数据库|精度上限|UTC →/;

function scopedFiles(): string[] {
  const result: string[] = [];
  const walk = (path: string) => {
    if (statSync(path).isDirectory()) {
      for (const name of readdirSync(path)) {
        if (name === 'import') continue;
        walk(join(path, name));
      }
    } else if (path.endsWith('.ts') && !path.endsWith('openapi.ts')) {
      result.push(path);
    }
  };
  for (const dir of scopedDirs) walk(join(root, dir));
  result.push(join(root, 'audit', 'changes.ts'));
  return result;
}

function visibleStrings(path: string): { line: number; text: string }[] {
  const source = readFileSync(path, 'utf8');
  const sf = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const result: { line: number; text: string }[] = [];
  const visit = (node: ts.Node) => {
    if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node)
    ) {
      result.push({ line: sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1, text: node.text });
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return result;
}

function source(relative: string): string {
  return readFileSync(join(root, relative), 'utf8');
}

test('W3/BackendA1 可见字符串旧层名/内部词/迁移号/DB 名清零（注释与 openapi 不计）', () => {
  const hits: string[] = [];
  for (const file of scopedFiles()) {
    for (const item of visibleStrings(file)) {
      if (oldVisibleTerms.test(item.text)) hits.push(`${file}:${item.line}: ${item.text}`);
    }
  }
  assert.deepEqual(hits, []);
});

test('W3/BackendA1 与 t9 共享层名/统计方式/截止库存列头一致', () => {
  assert.deepEqual(inventoryLayerCopy, {
    aggregate: '按包数和吨数登记',
    bucket: '按件重登记',
    total: '全部库存',
  });
  assert.equal(stockAsOfCopy.basisClose, '关账记录');
  assert.equal(stockAsOfCopy.stale, '筛选范围或数据已变化，请重新核对后再导出');
  for (const headers of [STOCK_AS_OF_EXPORT_HEADERS, STOCK_AS_OF_PRODUCT_HEADERS, STOCK_AS_OF_WAREHOUSE_HEADERS])
    assert.equal(headers.at(-1), '需核对事项');
  const exportSource = source('stock/as-of-export.ts');
  assert.equal(exportSource.includes('库存计算依据'), true);
  assert.equal(exportSource.includes("['口径'"), false);
  assert.equal(exportSource.includes('需核对事项'), true);
  assert.equal(exportSource.includes('listTime(shanghaiIsoNow())'), true);
  assert.equal(exportSource.includes('本次范围含'), false);
  assert.equal(source('stock/as-of.ts').includes('inventoryLayerCopy.total'), true);
  assert.equal(source('stock/as-of.ts').includes('`口径：'), false);
  assert.equal(source('web-lists/journal.ts').includes('inventoryLayerLabel(bucket'), true);
  assert.equal(source('reports/count-variance.ts').includes('inventoryLayerLabel(row.inventoryLayer'), true);
  assert.equal(source('stock/rough-location/service.ts').includes('inventoryLayerLabel(layer)'), true);
});

test('W3/BackendA1 报表统计方式和说明可读，不机械保留重述/入账视图/口径', () => {
  assert.equal(reportCopy.postedBasis, '按入账日期统计');
  assert.equal(reportCopy.restatedBasis, '按更正后的业务日期统计');
  assert.equal(reportCopy.inventoryBasis, '实际余额、周转库存与库龄按入账记录统计');
  assert.equal(reportCopy.missingRestatedAnchor.includes('重述'), false);
  assert.equal(reportCopy.restatedTurnoverBasis.includes('重述'), false);
  const derived = source('reports/derived-rows.ts');
  assert.equal(derived.includes('周转率 = 有效出库量 ÷ 平均库存'), true);
  assert.equal(derived.includes('按件重登记的每类货物分别按先进先出计算后再合计'), true);
  assert.equal(derived.includes('R = O / M'), false);
  assert.equal(derived.includes('平均库存 ${averageGrams'), true);
  const read = source('reports/derived-read.ts');
  assert.equal(read.includes('按吨数先进先出；库龄分为 0–30 天'), true);
  assert.equal(read.includes('吨数 FIFO'), false);
  assert.equal(source('reports/periods.ts').includes('已换算为上海时间'), true);
  assert.equal(source('reports/periods.ts').includes('UTC → 上海时间'), false);
  assert.equal(source('reports/anchors.ts').includes('件重桶层'), false);
  assert.equal(source('reports/anchors.ts').includes('按件重登记的货物有结存'), true);
});

test('W3/BackendA1 审计可见层名与切换临时记录标签同步，不动内部字段名', () => {
  const changes = auditChanges('cycle_count.create', { inventoryLayer: 'aggregate' }, { inventoryLayer: 'bucket' });
  assert.deepEqual(
    changes.map((item) => [item.field, item.label, item.before, item.after]),
    [['inventoryLayer', '库存计量方式', '按包数和吨数登记', '按件重登记']],
  );
  const shadow = auditChanges('stock.bucket_switch.create', { shadowKeys: 1 }, { shadowKeys: 2 });
  assert.deepEqual(
    shadow.map((item) => [item.field, item.label, item.before, item.after]),
    [['shadowKeys', '切换临时记录项数', '1', '2']],
  );
  const changesSource = source('audit/changes.ts');
  assert.equal(changesSource.includes("shadowKeys: { label: '切换临时记录项数'"), true);
  assert.equal(changesSource.includes("objectName: { label: '系统对象名称'"), true);
  assert.equal(changesSource.includes('影子桶键数'), false);
});

test('W3/BackendA1 稳定错误码与拒绝语义保持，只改用户可见文案', () => {
  const actuals = source('outbound/bucket-actuals.ts');
  for (const code of [
    'BUCKET_SCOPE_MISMATCH',
    'BUCKET_NOT_ALLOWED',
    'BUCKET_REQUIRED',
    'BUCKET_KEY_INVALID',
    'BUCKET_QUANTITY_MISMATCH',
  ])
    assert.equal(actuals.includes(`'${code}'`), true, code);
  assert.equal(actuals.includes('所选单件重量的可用件数不足'), false); // 该句属于库存扣减层，不在此校验函数
  const posting = source('inventory/outbound-bucket-posting.ts');
  assert.equal(posting.includes('INSUFFICIENT_BUCKET_STOCK'), true);
  assert.equal(posting.includes('所选单件重量的可用件数不足'), true);
  assert.equal(source('inventory/bucket-posting.ts').includes("'STOCK_OVERFLOW'"), true);
  const attribution = source('corrections/attribution.ts');
  for (const code of [
    'BUCKET_REQUIRED',
    'CORRECTION_BUCKET_INVALID',
    'BUCKET_QUANTITY_MISMATCH',
    'BUCKET_LAYER_UNSUPPORTED',
  ])
    assert.equal(attribution.includes(`'${code}'`), true, code);
  assert.equal(source('corrections/attribution.ts').includes('ORIGINAL_EVIDENCE_MISSING'), true);
  assert.equal(source('reports/read.ts').includes("'REPORT_FUTURE'"), true);
  assert.equal(source('reports/arithmetic.ts').includes("'REPORT_PRECISION'"), true);
  assert.equal(source('outbound/line-closures.ts').includes("'SCHEMA_NOT_MIGRATED'"), true);
  assert.equal(source('outbound/pending-items.ts').includes("'SCHEMA_NOT_MIGRATED'"), true);
  assert.equal(source('inbound/confirm.ts').includes("'ALREADY_CONFIRMED'"), true);
});
