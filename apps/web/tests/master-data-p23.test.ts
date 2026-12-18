import { strict as assert } from 'node:assert';
import test from 'node:test';
import {
  categoryCellState,
  duplicateNameTargets,
  exportLimitReason,
  keywordDraftPending,
  listStateKind,
  listTotalText,
  rowActionLabel,
  searchGroupTitle,
  searchHitKeyword,
} from '../src/features/master-data/list-state';
import { masterMutationInvalidation } from '../src/features/master-data/invalidation';
import { importErrorCsv } from '../src/features/master-data/import/error-row-csv';
import { importErrorCsvColumns, importImpactText, importPreviewColumns } from '../src/features/master-data/import/columns';

test('P23-05 分类三态：空编码未分类、有编码未解析分类待核实、解析出名称', () => {
  assert.deepEqual(categoryCellState(null, undefined), { kind: 'none', label: '未分类' });
  assert.deepEqual(categoryCellState('', 'anything'), { kind: 'none', label: '未分类' });
  assert.deepEqual(categoryCellState('A1', undefined), { kind: 'unverified', label: '分类待核实' });
  assert.deepEqual(categoryCellState('A1', '  '), { kind: 'unverified', label: '分类待核实' });
  assert.deepEqual(categoryCellState('A1', '腈纶'), { kind: 'resolved', label: '腈纶' });
});

test('P23-07 搜索命中定位关键字只用可显示字段，ref 不参与', () => {
  assert.equal(
    searchHitKeyword('products', { name: '同名商品', code: undefined, externalCode: 'EXT-1', ref: 'uuid-secret' } as never),
    'EXT-1',
  );
  assert.equal(
    searchHitKeyword('products', { name: '同名商品', externalCode: '', ref: 'uuid-secret' } as never),
    '同名商品',
  );
  assert.equal(searchHitKeyword('owners', { name: '合成货主', code: 'S0001', ref: 'S0001' } as never), '合成货主');
  assert.equal(searchHitKeyword('customers', { name: '客户甲', code: 'C00001', ref: 'C00001' } as never), 'C00001');
  assert.equal(searchHitKeyword('vehicles', { name: '沪A12345', ref: 'ignored' } as never), '沪A12345');
  assert.equal(searchGroupTitle('商品', 12, 5), '商品 · 共 12 条，展示前 5 条');
});

test('P23-09 重名三类入口：有拆分显示分项，无拆分保留总数与三类入口', () => {
  const withBy = duplicateNameTargets({ customers: 2, owners: 1, warehouses: 3 }, 6);
  assert.equal(withBy.total, 6);
  assert.deepEqual(
    withBy.targets.map((target) => [target.tab, target.count]),
    [
      ['customers', 2],
      ['owners', 1],
      ['warehouses', 3],
    ],
  );
  const withoutBy = duplicateNameTargets(undefined, 4);
  assert.equal(withoutBy.total, 4);
  assert.deepEqual(
    withoutBy.targets.map((target) => target.tab),
    ['customers', 'owners', 'warehouses'],
  );
  assert.ok(withoutBy.targets.every((target) => target.count === undefined));
});

test('P23-07/11 草稿未生效时导出提示、上限预检与分页总数不闪 0', () => {
  assert.equal(keywordDraftPending(' 腈纶 ', '腈纶'), false);
  assert.equal(keywordDraftPending('腈纶', '腈纶短纤'), true);
  assert.equal(keywordDraftPending('', ''), false);
  assert.equal(exportLimitReason(20_000), null);
  assert.match(exportLimitReason(20_001) ?? '', /20,000/);
  assert.equal(listTotalText(0, { loading: false, error: false }), '共 0 条');
  assert.equal(listTotalText(0, { loading: true, error: false }), null);
  assert.equal(listTotalText(0, { loading: false, error: true }), null);
  assert.equal(listTotalText(undefined, { loading: false, error: false }), null);
});

test('P23-18 列表四态互斥与行操作可访问名称', () => {
  assert.equal(
    listStateKind({ loading: true, error: true, hasData: false, quality: true, hasFilters: true }),
    'error',
  );
  assert.equal(
    listStateKind({ loading: true, error: false, hasData: false, quality: false, hasFilters: false }),
    'loading',
  );
  assert.equal(
    listStateKind({ loading: false, error: false, hasData: false, quality: true, hasFilters: true }),
    'quality',
  );
  assert.equal(
    listStateKind({ loading: false, error: false, hasData: false, quality: false, hasFilters: true }),
    'filtered',
  );
  assert.equal(
    listStateKind({ loading: false, error: false, hasData: false, quality: false, hasFilters: false }),
    'first',
  );
  assert.equal(
    listStateKind({ loading: false, error: false, hasData: true, quality: false, hasFilters: false }),
    'data',
  );
  assert.equal(rowActionLabel('编辑', '合成货主'), '编辑 合成货主');
});

test('P23-09 缓存失效键：各类写操作覆盖列表/汇总/搜索（含车辆与联系人）', () => {
  const scopes = (kind: Parameters<typeof masterMutationInvalidation>[0]) =>
    masterMutationInvalidation(kind).map((key) => key.join('/'));
  assert.deepEqual(scopes('vehicle'), ['vehicles', 'master-summary', 'master-global-search']);
  assert.deepEqual(scopes('contact'), ['contacts', 'masterData', 'master-summary', 'master-global-search']);
  assert.deepEqual(scopes('masterItem'), ['masterData', 'master-summary', 'master-options', 'master-global-search']);
  assert.deepEqual(scopes('batch'), ['productBatches', 'master-summary', 'master-global-search']);
  assert.deepEqual(scopes('import'), [
    'masterData',
    'master-summary',
    'productBatches',
    'vehicles',
    'master-global-search',
    'master-options',
  ]);
  assert.deepEqual(scopes('capability'), ['ownerCapability']);
});

test('P23-15 导入列按类型：货主/客户/仓库无编码列，商品无批号列，原因列 240', () => {
  const owners = importErrorCsvColumns('owners').map((column) => column.title);
  assert.deepEqual(owners, ['行号', '名称', '原因']);
  const customers = importErrorCsvColumns('customers').map((column) => column.title);
  assert.deepEqual(customers, ['行号', '名称', '原因']);
  const products = importErrorCsvColumns('products').map((column) => column.title);
  assert.deepEqual(products, ['行号', '货主', '品名', '规格', '原因']);
  const categories = importErrorCsvColumns('categories').map((column) => column.title);
  assert.deepEqual(categories, ['行号', '编码', '名称', '原因']);
  const batchesPreview = importPreviewColumns('batches');
  assert.deepEqual(
    batchesPreview.map((column) => column.key),
    ['row', 'status', 'reason', 'productAction', 'owner', 'name', 'model', 'batchNo'],
  );
  assert.equal(batchesPreview.find((column) => column.key === 'reason')?.width, 240);
  assert.equal(batchesPreview.some((column) => column.key === 'code'), false);
  const ownerPreview = importPreviewColumns('owners').map((column) => column.key);
  assert.deepEqual(ownerPreview, ['row', 'status', 'reason', 'name']);
  const productsPreview = importPreviewColumns('products').map((column) => column.key);
  assert.equal(productsPreview.includes('batchNo'), false);
});

test('P23-15 导入影响文案与错误 CSV：明示不会导入的行数、正确列、公式防护', () => {
  assert.equal(importImpactText(1, 2, 0), '将导入 1 行；另有 2 行错误，不会导入');
  assert.equal(importImpactText(2, 1, 3), '将导入 2 行；另有 1 行错误、3 行跳过，不会导入');
  assert.equal(importImpactText(3, 0, 0), '将导入 3 行，没有错误或跳过行');
  const ownerCsv = importErrorCsv('owners', [
    { row: 3, status: 'error', name: '=坏货主', message: '名称已存在' },
  ]);
  assert.equal(ownerCsv.split('\r\n')[0], '\uFEFF"行号","名称","原因"');
  assert.ok(ownerCsv.includes(`"'=坏货主"`));
  assert.ok(ownerCsv.includes('"名称已存在"'));
  const productCsv = importErrorCsv('products', [
    { row: 2, status: 'error', owner: '合成货主', name: '甲', model: 'M1', message: '货主不存在' },
  ]);
  assert.equal(productCsv.split('\r\n')[0], '\uFEFF"行号","货主","品名","规格","原因"');
  assert.equal(productCsv.includes('批号'), false);
});
