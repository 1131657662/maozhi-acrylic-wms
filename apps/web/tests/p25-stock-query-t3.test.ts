import { strict as assert } from 'node:assert';
import test from 'node:test';
import { stockPageCopy } from '../src/features/stock/stock-copy';
import { gapScopeLabels } from '../src/features/stock/stock-gap-scope';
import { rowBucketQueryParams } from '../src/features/stock/bucket-params';
import { rowBucketScope } from '../src/features/stock/stock-row-scope';

const base = {
  warehouseCode: 'W1',
  ownerCode: 'S0001',
  productCode: 'P001',
  batchNo: 'B1',
  grade: '优等',
  pieceWeightGrams: 305500,
};

test('P25 §3.4 不分行：件重明细范围只含仓+货主+商品，不限制批号/等级/件重', () => {
  assert.deepEqual(rowBucketScope(base, ''), {
    warehouseCode: 'W1',
    ownerCode: 'S0001',
    productCode: 'P001',
  });
  assert.equal('batchNo' in rowBucketScope(base, '')!, false);
  assert.equal('grade' in rowBucketScope(base, '')!, false);
  assert.equal('pieceWeightGrams' in rowBucketScope(base, '')!, false);
});

test('P25 §3.4 分行：batch/grade/batch-grade 只追加实际分行维度，空值显式 null', () => {
  const missing = { warehouseCode: 'W1', ownerCode: 'S0001', productCode: 'P001', batchNo: null, grade: null };
  assert.deepEqual(rowBucketScope(base, 'batch'), {
    warehouseCode: 'W1',
    ownerCode: 'S0001',
    productCode: 'P001',
    batchNo: 'B1',
  });
  assert.deepEqual(rowBucketScope(missing, 'batch'), {
    warehouseCode: 'W1',
    ownerCode: 'S0001',
    productCode: 'P001',
    batchNo: null,
  });
  assert.deepEqual(rowBucketScope(missing, 'grade'), {
    warehouseCode: 'W1',
    ownerCode: 'S0001',
    productCode: 'P001',
    grade: null,
  });
  assert.deepEqual(rowBucketScope(missing, 'batch-grade'), {
    warehouseCode: 'W1',
    ownerCode: 'S0001',
    productCode: 'P001',
    batchNo: null,
    grade: null,
  });
  assert.equal('pieceWeightGrams' in rowBucketScope(base, 'batch-grade')!, false);
});

test('P25 §3.4 split=bucket 追加整数克件重；缺失/非法件重返回 null 不发起范围不明查询', () => {
  assert.deepEqual(rowBucketScope({ ...base, batchNo: null, grade: null }, 'bucket'), {
    warehouseCode: 'W1',
    ownerCode: 'S0001',
    productCode: 'P001',
    batchNo: null,
    grade: null,
    pieceWeightGrams: 305500,
  });
  assert.equal(rowBucketScope({ ...base, pieceWeightGrams: undefined }, 'bucket'), null);
  assert.equal(rowBucketScope({ ...base, pieceWeightGrams: null }, 'bucket'), null);
  assert.equal(rowBucketScope({ ...base, pieceWeightGrams: 305.5 }, 'bucket'), null);
  assert.equal(rowBucketScope({ ...base, pieceWeightGrams: 0 }, 'bucket'), null);
});

test('P25 §3.5.4 行范围查询只发送 rowScope(JSON 字符串)+分页/排序，不重复旧筛选字段', () => {
  const scope = rowBucketScope(base, 'batch-grade')!;
  const params = rowBucketQueryParams({ scope, page: 2, pageSize: 100, sortBy: 'pieces', direction: 'desc' });
  assert.deepEqual(Object.keys(params).sort(), ['direction', 'page', 'pageSize', 'rowScope', 'sortBy']);
  assert.equal(params.page, '2');
  assert.equal(params.pageSize, '100');
  assert.equal(params.sortBy, 'pieces');
  assert.equal(params.direction, 'desc');
  assert.deepEqual(JSON.parse(params.rowScope!), scope);
  assert.ok(params.rowScope!.length <= 2048);
  for (const oldKey of ['owner', 'ownerCodes', 'warehouse', 'warehouseCodes', 'product', 'productCode', 'batchNo', 'grade', 'pieceWeightGrams', 'split', 'view', 'show', 'planGap']) {
    assert.equal(oldKey in params, false, `不得发送旧字段 ${oldKey}`);
  }
});

test('P25 §3.4 行范围查询排序只接受桶契约键，非法回退 warehouseCode asc', () => {
  const scope = rowBucketScope(base, '')!;
  assert.deepEqual(
    rowBucketQueryParams({ scope, page: 1, pageSize: 50, sortBy: 'notAField', direction: 'sideways' }),
    {
      page: '1',
      pageSize: '50',
      sortBy: 'warehouseCode',
      direction: 'asc',
      rowScope: JSON.stringify(scope),
    },
  );
  assert.equal(rowBucketQueryParams({ scope, page: 1, pageSize: 50, sortBy: 'batchNo', direction: 'desc' }).sortBy, 'batchNo');
  assert.equal(rowBucketQueryParams({ scope, page: 1, pageSize: 50, sortBy: 'ownerCode', direction: 'desc' }).direction, 'desc');
});

test('P25 §3.4.4 分仓核对范围说明如实列出当前筛选类别与层限制，不掩盖筛选', () => {
  assert.deepEqual(gapScopeLabels({ scope: 'inventory', page: '1', pageSize: '50', show: 'aging' }), []);
  assert.deepEqual(
    gapScopeLabels({ scope: 'inventory', layer: 'aggregate', warehouseCodes: 'W1,W2', batchNo: 'B1', page: '2' }),
    ['库存层（按包数和吨数登记）', '仓库筛选', '批号筛选'],
  );
  assert.deepEqual(gapScopeLabels({ grade: '优等', pieceWeight: '305.5', planGap: '1' }), ['等级筛选', '单件重量筛选', '计划缺口']);
  assert.deepEqual(gapScopeLabels({ owner: 'S0001', productCode: 'P001', view: 'rows', split: 'batch' }), []);
  assert.deepEqual(gapScopeLabels({ someFutureFilter: 'x' }), ['其它筛选条件']);
  assert.equal(stockPageCopy.rowDetail.gapFilters([]), '当前无其它筛选限制（可跨仓库核对）');
  assert.match(stockPageCopy.rowDetail.gapFilters(['仓库筛选', '批号筛选']), /仓库筛选、批号筛选/);
  assert.match(stockPageCopy.rowDetail.gapLimitNote, /不扩展到筛选外的仓库或批次/);
  assert.match(stockPageCopy.rowDetail.gapScopeTitle('甲货主', '腈纶短纤'), /当前列表筛选上下文 \+ 货主 甲货主 \+ 商品 腈纶短纤/);
});

test('P25 §3.3/§3.4 文案：抽屉双页签、件重入口、摘要与空态为业务中文', () => {
  const copy = stockPageCopy.rowDetail;
  assert.equal(copy.tabGap, '分仓核对');
  assert.equal(copy.tabBuckets, '件重明细');
  assert.equal(copy.drawerTitle('腈纶短纤 · 1.2dtex'), '库存明细 · 腈纶短纤 · 1.2dtex');
  assert.equal(copy.viewBucketsInRow(2), '查看件重明细（2 件）');
  assert.equal(copy.summary(3, 12, '3.6600'), '共 3 个桶 · 12 件 · 3.6600 吨');
  assert.equal(copy.empty, '当前行范围暂无实桶件重明细');
  assert.match(copy.gapApplyHint, /仅此主动动作会改变主表范围/);
});
