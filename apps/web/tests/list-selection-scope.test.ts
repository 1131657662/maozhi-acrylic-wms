import { strict as assert } from 'node:assert';
import test from 'node:test';
import { listSelectionScopeKey } from '../src/components/BusinessList/selection-scope';

test('F12 选择 scope：入库与出库同筛选参数不相等', () => {
  const inbound = listSelectionScopeKey('inbound', 'owner', { scope: 'inventory', keyword: 'K' });
  const outbound = listSelectionScopeKey('outbound', 'owner', { scope: 'inventory', keyword: 'K' });
  const audit = listSelectionScopeKey('audit', 'owner', { scope: 'inventory', keyword: 'K' });
  assert.notEqual(inbound, outbound);
  assert.notEqual(inbound, audit);
  assert.notEqual(outbound, audit);
  // 空筛选的入库/出库也不相等（旧实现同为 {}）。
  assert.notEqual(listSelectionScopeKey('inbound', 'owner', {}), listSelectionScopeKey('outbound', 'owner', {}));
  // 同一列表、同一用户、同一生效业务参数相等（与键顺序无关）。
  assert.equal(
    listSelectionScopeKey('inbound', 'owner', { owner: 'A', keyword: 'K' }),
    listSelectionScopeKey('inbound', 'owner', { keyword: 'K', owner: 'A' }),
  );
  assert.notEqual(
    listSelectionScopeKey('inbound', 'owner', { owner: 'A' }),
    listSelectionScopeKey('inbound', 'owner', { owner: 'B' }),
  );
});

test('F12 选择 scope：identity 不同不相等；page/pageSize 不影响', () => {
  const params = { page: '1', pageSize: '50', keyword: 'K' };
  const base = listSelectionScopeKey('inbound', 'owner-a', params);
  assert.notEqual(base, listSelectionScopeKey('inbound', 'owner-b', params));
  assert.notEqual(base, listSelectionScopeKey('inbound', 'anonymous', params));
  assert.equal(base, listSelectionScopeKey('inbound', 'owner-a', { ...params, page: '3', pageSize: '200' }));
  assert.equal(base, listSelectionScopeKey('inbound', 'owner-a', { keyword: 'K' }));
});

test('F12 选择 scope：普通列表 sortBy/direction 不影响；盘点差异 direction 纳入、sortBy/sortDirection 不影响', () => {
  const inboundBase = listSelectionScopeKey('inbound', 'owner', { keyword: 'K', status: 'posted' });
  for (const patch of [
    { sortBy: 'receiptNo', direction: 'asc' },
    { sortBy: 'createdAt', direction: 'desc' },
    { direction: 'asc' },
    { sortDirection: 'asc' },
  ])
    assert.equal(listSelectionScopeKey('inbound', 'owner', { keyword: 'K', status: 'posted', ...patch }), inboundBase);
  const auditBase = listSelectionScopeKey('audit', 'owner', { action: 'login' });
  assert.equal(listSelectionScopeKey('audit', 'owner', { action: 'login', sortBy: 'at', direction: 'asc' }), auditBase);
  assert.equal(
    listSelectionScopeKey('audit', 'owner', { action: 'login', sortBy: 'actor', direction: 'desc' }),
    auditBase,
  );

  const variance = { scope: 'all', direction: 'surplus', sortBy: 'differencePackages', sortDirection: 'desc' };
  const varianceBase = listSelectionScopeKey('report-count-variance', 'owner', variance);
  assert.equal(
    listSelectionScopeKey('report-count-variance', 'owner', {
      ...variance,
      sortBy: 'productName',
      sortDirection: 'asc',
    }),
    varianceBase,
  );
  assert.equal(
    listSelectionScopeKey('report-count-variance', 'owner', { ...variance, sortBy: undefined as unknown as string }),
    varianceBase,
  );
  // 其他报表即使带 direction 也按排序方向处理（非业务条件）。
  const report = listSelectionScopeKey('report-details', 'owner', { direction: 'asc', fromDay: '2026-12-01' });
  assert.equal(listSelectionScopeKey('report-details', 'owner', { direction: 'desc', fromDay: '2026-12-01' }), report);
});

test('F12 选择 scope：盘点差异 direction/scope/日期/货主/仓库/商品变化 => scope 改变', () => {
  const base = { scope: 'diff', direction: 'all', fromDay: '2026-12-01', toDay: '2026-12-31' };
  const baseKey = listSelectionScopeKey('report-count-variance', 'owner', base);
  assert.notEqual(baseKey, listSelectionScopeKey('report-count-variance', 'owner', { ...base, direction: 'surplus' }));
  assert.notEqual(baseKey, listSelectionScopeKey('report-count-variance', 'owner', { ...base, direction: 'shortage' }));
  assert.notEqual(
    listSelectionScopeKey('report-count-variance', 'owner', { ...base, direction: 'surplus' }),
    listSelectionScopeKey('report-count-variance', 'owner', { ...base, direction: 'shortage' }),
  );
  assert.notEqual(baseKey, listSelectionScopeKey('report-count-variance', 'owner', { ...base, scope: 'all' }));
  assert.notEqual(baseKey, listSelectionScopeKey('report-count-variance', 'owner', { ...base, owner: 'OWNER-A' }));
  assert.notEqual(baseKey, listSelectionScopeKey('report-count-variance', 'owner', { ...base, fromDay: '2026-11-01' }));
  assert.notEqual(baseKey, listSelectionScopeKey('report-count-variance', 'owner', { ...base, warehouse: 'WH-01' }));
  assert.notEqual(baseKey, listSelectionScopeKey('report-count-variance', 'owner', { ...base, product: 'P-001' }));
  // 空字符串/未提供条件的行为一致。
  assert.equal(
    listSelectionScopeKey('report-count-variance', 'owner', { direction: 'all', owner: '' }),
    listSelectionScopeKey('report-count-variance', 'owner', { direction: 'all' }),
  );
});
