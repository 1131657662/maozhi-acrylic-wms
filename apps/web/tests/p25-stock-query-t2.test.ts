import { strict as assert } from 'node:assert';
import test from 'node:test';
import type { ColumnStates } from '../src/components/BusinessList/column-settings';
import {
  STOCK_RECOMMENDED_TOTAL_WIDTH,
  STOCK_RECOMMENDED_WIDTH,
  stockRecommendedColumns,
} from '../src/features/stock/stock-column-layout';
import { isStockScopeMismatch, stockScopeSignature } from '../src/features/stock/stock-query-scope';
import { stockPageCopy } from '../src/features/stock/stock-copy';

function currentState(): ColumnStates {
  return {
    productName: { show: true, order: 1, fixed: 'left', width: 190 },
    warehouseCode: { show: true, order: 0, width: 92 },
    ownerName: { show: true, order: 3, fixed: 'left', width: 80 },
    productModel: { show: true, order: 2, width: 150 },
    externalCode: { show: true, order: 4, fixed: 'right', width: 160 },
    packages: { show: true, order: 7, width: 80 },
    weightGrams: { show: true, order: 8, width: 86 },
    pending: { show: true, order: 9, width: 80 },
    available: { show: true, order: 10, width: 82 },
    gap: { show: true, order: 11, width: 88 },
    cf: { show: true, order: 5, width: 108 },
    lastMovementAt: { show: true, order: 14, width: 132 },
    agingBuckets: { show: true, order: 13, width: 168 },
    action: { show: true, order: 18, fixed: 'right', width: 128 },
  } as ColumnStates;
}

test('P25 §3.1 推荐列宽合计 1084，数值列/操作列/库龄列按预算收敛', () => {
  assert.equal(STOCK_RECOMMENDED_TOTAL_WIDTH, 1084);
  assert.deepEqual(
    {
      expand: STOCK_RECOMMENDED_WIDTH.expand,
      selection: STOCK_RECOMMENDED_WIDTH.selection,
      productName: STOCK_RECOMMENDED_WIDTH.productName,
      warehouseCode: STOCK_RECOMMENDED_WIDTH.warehouseCode,
      ownerName: STOCK_RECOMMENDED_WIDTH.ownerName,
      packages: STOCK_RECOMMENDED_WIDTH.packages,
      weightGrams: STOCK_RECOMMENDED_WIDTH.weightGrams,
      pending: STOCK_RECOMMENDED_WIDTH.pending,
      available: STOCK_RECOMMENDED_WIDTH.available,
      agingBuckets: STOCK_RECOMMENDED_WIDTH.agingBuckets,
      action: STOCK_RECOMMENDED_WIDTH.action,
    },
    {
      expand: 48,
      selection: 48,
      productName: 180,
      warehouseCode: 108,
      ownerName: 100,
      packages: 92,
      weightGrams: 96,
      pending: 90,
      available: 90,
      agingBuckets: 140,
      action: 92,
    },
  );
});

test('P25 §3.2 应用推荐核对布局只重写 stock 列偏好：推荐列显示归位、可选列隐藏但保留 key', () => {
  const current = currentState();
  const snapshot = JSON.stringify(current);
  const next = stockRecommendedColumns(current);
  assert.equal(JSON.stringify(current), snapshot, '不修改入参对象');
  assert.deepEqual(Object.keys(next).sort(), Object.keys(current).sort(), '保留全部列 key，供列设置重新开启');
  assert.deepEqual(
    ['productName', 'warehouseCode', 'ownerName', 'packages', 'weightGrams', 'pending', 'available', 'agingBuckets']
      .slice()
      .sort((left, right) => next[left]!.order! - next[right]!.order!),
    ['productName', 'warehouseCode', 'ownerName', 'packages', 'weightGrams', 'pending', 'available', 'agingBuckets'],
  );
  for (const key of ['warehouseCode', 'ownerName', 'packages', 'weightGrams', 'pending', 'available', 'agingBuckets']) {
    assert.equal(next[key]!.show, true, `${key} 推荐显示`);
  }
  assert.equal(next.productName!.width, 180);
  assert.equal(next.packages!.width, 92);
  assert.equal(next.weightGrams!.width, 96);
  assert.equal(next.action!.width, 92);
  assert.equal(next.action!.show, true);
  // P25-12：显式重置固定状态——商品左固定、操作右固定，其余（含老用户自定义固定的货主/业务编码）取消固定。
  assert.equal(next.productName!.fixed, 'left');
  assert.equal(next.action!.fixed, 'right');
  for (const key of ['warehouseCode', 'ownerName', 'packages', 'weightGrams', 'pending', 'available', 'agingBuckets']) {
    assert.equal(next[key]!.fixed, null, `${key} 取消自定义固定`);
  }
  assert.equal(next.ownerName!.fixed, null, '老用户自定义固定货主列在应用推荐后被重置');
  assert.equal(next.externalCode!.fixed, null, '隐藏列的自定义固定也被重置');
  for (const key of ['productModel', 'externalCode', 'gap', 'cf', 'lastMovementAt']) {
    assert.equal(next[key]!.show, false, `${key} 默认隐藏但仍保留`);
  }
  assert.equal(next.externalCode!.width, 104, '重置隐藏列宽度为默认宽度');
  assert.equal(next.cf!.width, 108);
  // 隐藏列排在推荐列之后，仍保留稳定顺序。
  assert.ok(next.productName!.order! < next.warehouseCode!.order!);
  assert.ok(next.agingBuckets!.order! < next.cf!.order!);
});

test('P25 §3.2 推荐布局在分行上下文保留批号/等级/件重列并排在数量列前', () => {
  const current = currentState();
  current.batchNo = { show: true, order: 19, width: 120 };
  current.grade = { show: true, order: 20, width: 96 };
  const next = stockRecommendedColumns(current);
  assert.equal(next.batchNo!.show, true);
  assert.equal(next.grade!.show, true);
  assert.ok(next.ownerName!.order! < next.batchNo!.order!);
  assert.ok(next.batchNo!.order! < next.grade!.order!);
  assert.ok(next.grade!.order! < next.packages!.order!);
});

test('P25 §3.7 统计标签：顶部当前筛选合计（全部 N 条）/ 表底当前页合计（本页 N 条）', () => {
  assert.equal(stockPageCopy.filterTotal(144), '当前筛选合计（全部 144 条）');
  assert.equal(stockPageCopy.pageTotal(50), '当前页合计（本页 50 条）');
  assert.equal(stockPageCopy.filterTotal(0), '当前筛选合计（全部 0 条）');
  assert.equal(stockPageCopy.pageTotal(0), '当前页合计（本页 0 条）');
  assert.equal(stockPageCopy.statScope, '统计范围：库存商品');
});

test('P25 §3.2 应用推荐入口必须先确认，说明不改筛选/显示方案/视图/客户图字段，并在默认视图覆盖时禁用说明', () => {
  assert.equal(stockPageCopy.columnLayout.action, '应用推荐核对布局');
  assert.match(stockPageCopy.columnLayout.confirmTitle, /应用推荐核对布局/);
  assert.match(stockPageCopy.columnLayout.confirmContent, /列显隐、顺序和宽度/);
  assert.match(stockPageCopy.columnLayout.confirmContent, /同时重置固定状态/);
  assert.match(stockPageCopy.columnLayout.confirmContent, /商品左固定、操作右固定，其余取消自定义固定/);
  assert.match(stockPageCopy.columnLayout.confirmContent, /不会修改筛选、排序、显示方案、客户图显示项、保存视图或默认视图/);
  assert.match(stockPageCopy.columnLayout.confirmContent, /列 key、schema 或版本/);
  assert.equal(stockPageCopy.columnLayout.defaultViewDisabled('核对A'), '当前使用默认视图 核对A，请先退出默认视图再应用');
});

test('P25 §3.7 范围签名排除分页/排序，包含层/视图/split/筛选/cells', () => {
  const base = { scope: 'inventory', page: '1', pageSize: '50', sortBy: 'warehouseCode', direction: 'asc', warehouseCode: 'W1' };
  assert.equal(
    stockScopeSignature(base),
    stockScopeSignature({ ...base, page: '3', pageSize: '200', sortBy: 'packages', direction: 'desc' }),
    '分页/排序不进入范围签名，可保留旧表+busy',
  );
  assert.equal(
    stockScopeSignature({ warehouseCode: 'W1', scope: 'inventory' }),
    stockScopeSignature({ scope: 'inventory', warehouseCode: 'W1' }),
    '键顺序不影响同一范围',
  );
  assert.notEqual(stockScopeSignature(base), stockScopeSignature({ ...base, layer: 'aggregate' }));
  assert.notEqual(stockScopeSignature(base), stockScopeSignature({ ...base, view: 'by-product' }));
  assert.notEqual(stockScopeSignature(base), stockScopeSignature({ ...base, split: 'bucket' }));
  assert.notEqual(stockScopeSignature(base), stockScopeSignature({ ...base, warehouseCode: 'W2' }));
  assert.notEqual(stockScopeSignature(base), stockScopeSignature({ ...base, searchText: '腈纶' }));
  assert.notEqual(stockScopeSignature(base), stockScopeSignature({ ...base, cells: '[["W1","S1","P1"]]' }));
});

test('P25 §3.7 placeholder 数据只在同范围保留；跨范围必须判定为不一致', () => {
  assert.equal(isStockScopeMismatch('A', 'A', true), false);
  assert.equal(isStockScopeMismatch('A', 'B', true), true);
  assert.equal(isStockScopeMismatch('A', 'B', false), false, '新范围数据已到达');
  assert.equal(isStockScopeMismatch(null, 'B', true), true);
});
