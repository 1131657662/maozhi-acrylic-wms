import { strict as assert } from 'node:assert';
import test from 'node:test';
import {
  clearedListParams,
  listRequestParams,
  validPageSize,
} from '../src/components/BusinessList/list-state-model';
import {
  preservedSourceParams,
  saveableViewParams,
  SOURCE_FILTER_KEYS,
} from '../src/components/BusinessList/list-params';

/** R2 W1B 列表状态：F15 页大小保留、F13 来源条件保留、F14 保存参数定义。 */

test('R2 F15 validPageSize：有效档位保留，非法/缺省回落到页面默认值', () => {
  for (const value of ['20', '50', '100', '200']) assert.equal(validPageSize(value), value);
  assert.equal(validPageSize('100'), '100');
  assert.equal(validPageSize(undefined), '50');
  assert.equal(validPageSize(''), '50');
  for (const invalid of ['0', '1', '999', '50.0', '0100', 'abc', '-20']) {
    assert.equal(validPageSize(invalid), '50', `非法 pageSize=${invalid} 回落默认 50`);
  }
  assert.equal(validPageSize(undefined, '100'), '100', '页面默认值有效时按页面默认值');
  assert.equal(validPageSize('999', '100'), '100');
  assert.equal(validPageSize('999', '999'), '50', '页面默认值也非法时回落全局默认');
});

test('R2 F15 查看全部/重置：清业务筛选与页码、保留有效 pageSize，默认 50 不污染 URL', () => {
  // 默认视图带 pageSize=100 + 业务筛选：查看全部后保留 100，回第 1 页、清空筛选。
  const fromView = clearedListParams({ params: { keyword: 'WL-RK-', history: 'live', page: '2', pageSize: '100' } });
  assert.deepEqual(fromView, { pageSize: '100' });
  const next = listRequestParams({ defaultSort: 'createdAt', search: new URLSearchParams(fromView), defaultActive: false });
  assert.equal(next.pageSize, '100');
  assert.equal(next.page, '1');
  assert.equal(next.keyword, undefined);
  assert.equal(next.history, undefined);

  // URL 显式 pageSize=200、page=3 → 重置后仍 200、第 1 页。
  const fromUrl = clearedListParams({ params: { keyword: 'x', page: '3', pageSize: '200', sortBy: 'receiptNo', direction: 'asc' } });
  assert.deepEqual(fromUrl, { pageSize: '200' });
  const after = listRequestParams({ defaultSort: 'createdAt', search: new URLSearchParams(fromUrl), defaultActive: false });
  assert.equal(after.pageSize, '200');
  assert.equal(after.page, '1');
  assert.equal(after.sortBy, 'createdAt', '重置保持既有行为：回默认排序');
  assert.equal(after.keyword, undefined);

  // 当前页大小就是默认 50：不写 pageSize 到 URL，地址保持干净（既有空搜索断言不回归）。
  assert.deepEqual(clearedListParams({ params: { keyword: 'x', page: '2', pageSize: '50' } }), {});

  // 报表默认参数与固定 scope 保留，仍清业务条件；unit 非筛选偏好保留。
  const report = clearedListParams({
    params: { basis: 'posted', asOf: '2026-12-21T10:00:00+08:00', fromDay: '2026-12-01', quick: 'over90', page: '2', pageSize: '100', unit: 'kg' },
    defaults: { basis: 'posted', fromDay: '2026-12-01', toDay: '2026-12-22' },
    fixed: { scope: 'inventory' },
  });
  assert.deepEqual(report, {
    basis: 'posted',
    fromDay: '2026-12-01',
    toDay: '2026-12-22',
    scope: 'inventory',
    pageSize: '100',
    unit: 'kg',
  });
  assert.equal(report.quick, undefined);
  assert.equal(report.asOf, undefined);
  assert.equal(report.page, undefined);

  // 页面默认页大小=100 且当前也是 100：URL 不重复写；当前 50 是有效的非默认档位 → 保留 50。
  assert.deepEqual(clearedListParams({ params: { pageSize: '100' }, defaults: { pageSize: '100' } }), {});
  assert.deepEqual(clearedListParams({ params: { pageSize: '50' }, defaults: { pageSize: '100' } }), { pageSize: '50' });

  // 非法 pageSize 回落：不把非法值写进 URL/首请求。
  assert.deepEqual(clearedListParams({ params: { pageSize: '999', keyword: 'x' } }), {});
  const invalidFirst = listRequestParams({ defaultSort: 'createdAt', search: new URLSearchParams('pageSize=999'), defaultActive: false });
  assert.equal(invalidFirst.pageSize, '50', '非法 URL 页大小不进入首请求，回落页面默认 50');
  const invalidWithDefault = listRequestParams({
    defaultSort: 'createdAt',
    defaults: { pageSize: '100' },
    search: new URLSearchParams('pageSize=999'),
    defaultActive: false,
  });
  assert.equal(invalidWithDefault.pageSize, '100', '回落到页面默认 100');
});

test('R2 F15 listRequestParams：默认视图参数直接进入首请求；fixed/omitted/默认值优先级不变', () => {
  const first = listRequestParams({
    defaultSort: 'activity',
    defaults: { basis: 'posted', activity: 'all', trendMonths: '12' },
    fixed: { scope: 'inventory' },
    viewParams: { activity: 'moved', trendMonths: '24', groupBy: 'owner', pageSize: '100' },
    search: new URLSearchParams(),
    defaultActive: true,
  });
  assert.equal(first.activity, 'moved');
  assert.equal(first.trendMonths, '24');
  assert.equal(first.groupBy, 'owner');
  assert.equal(first.pageSize, '100');
  assert.equal(first.scope, 'inventory');
  assert.equal(first.page, '1');

  // 非默认态 URL 显式条件优先于 defaults；fixed 最后覆盖；omitted 去掉透传键。
  const explicit = listRequestParams({
    defaultSort: 'createdAt',
    defaults: { basis: 'posted', fromDay: '2026-12-01' },
    fixed: { scope: 'inventory' },
    omitted: ['source', 'drilldown', 'movement'],
    viewParams: { activity: 'moved' },
    search: new URLSearchParams('movement=inbound&source=foo&pageSize=100'),
    defaultActive: false,
  });
  assert.equal(explicit.basis, 'posted');
  assert.equal(explicit.movement, undefined, 'omitted 去掉 movement');
  assert.equal(explicit.source, undefined, 'omitted 去掉 source');
  assert.equal(explicit.activity, undefined, '非默认态不应用视图参数');
  assert.equal(explicit.pageSize, '100');

  // 默认态页码/页大小（paged）：仅在默认态翻页时采用 URL 的 page/pageSize；改筛选不叠默认视图。
  const paged = listRequestParams({
    defaultSort: 'createdAt',
    viewParams: { keyword: 'WL-RK-', pageSize: '50' },
    search: new URLSearchParams('page=2&pageSize=100'),
    defaultActive: true,
    paged: true,
  });
  assert.equal(paged.page, '2');
  assert.equal(paged.pageSize, '100');
  assert.equal(paged.keyword, 'WL-RK-');

  // ignoreConditions 的空值修正：已失效条件整键去掉，除非页面固定。
  const corrected = listRequestParams({
    defaultSort: 'createdAt',
    fixed: { scope: 'inventory' },
    viewParams: { owner: 'DELETED', keyword: 'RK', pageSize: '100' },
    correction: { owner: '' },
    defaultActive: true,
  });
  assert.equal(corrected.owner, undefined);
  assert.equal(corrected.keyword, 'RK');
  assert.equal(corrected.pageSize, '100');
});

test('R2 F15 searchFor 保留有效页大小（纯函数口径）：筛选提交不把 100 回退 50', () => {
  // searchFor 的页大小取 filters.pageSize ?? 当前 params.pageSize，再经 validPageSize 校验。
  const current = { pageSize: '100' };
  assert.equal(validPageSize(undefined ?? current.pageSize, validPageSize(undefined)), '100');
  assert.equal(validPageSize('20', '100'), '20');
  assert.equal(validPageSize('bad', '100'), '100');
});

test('R2 F13 preservedSourceParams：工具栏重建查询保留 quickStatus/stale/history，只让表单字段被替换', () => {
  assert.deepEqual(SOURCE_FILTER_KEYS, ['quickStatus', 'stale', 'history']);
  const inbound = { postingState: 'pending', history: 'live', documentNo: 'OLD', keyword: 'legacy', page: '2', pageSize: '100' };
  assert.deepEqual(preservedSourceParams(inbound), { history: 'live' });
  // 追加单号搜索：来源 history 保留；新单号替换旧单号；清空的普通字段不残留。
  const rebuilt = { ...preservedSourceParams(inbound), documentNo: 'WL-RK-12', postingState: 'pending' };
  assert.deepEqual(rebuilt, { history: 'live', documentNo: 'WL-RK-12', postingState: 'pending' });
  // 移除来源标签：从 params 去掉 history 后不再保留。
  const withoutTag = { ...inbound };
  delete (withoutTag as { history?: string }).history;
  assert.equal(preservedSourceParams(withoutTag).history, undefined);

  const outbound = { quickStatus: 'pending', stale: 'true', documentNo: 'WL-CK-1', pageSize: '100' };
  assert.deepEqual(preservedSourceParams(outbound), { quickStatus: 'pending', stale: 'true' });
  // 切到另一个人工状态（去掉 quickStatus）后 stale 仍是有效来源范围。
  assert.deepEqual(preservedSourceParams({ ...outbound, quickStatus: undefined }), { stale: 'true' });
  // 重置/查看全部走 clearedListParams：来源条件全部清除。
  assert.deepEqual(clearedListParams({ params: outbound }), { pageSize: '100' });
  assert.deepEqual(preservedSourceParams({ documentNo: 'X', owner: 'A', status: 'pending' }), {});
});

test('R2 F14 saveableViewParams：按 kind 共用定义过滤未知运行时键，保留页大小/排序/自定义筛选', () => {
  const outbound = saveableViewParams('outbound', {
    stale: 'true',
    quickStatus: 'pending',
    documentNo: 'WL-CK-1',
    page: '3',
    pageSize: '100',
    sortBy: 'orderNo',
    direction: 'asc',
    traceId: 't',
    unknownRuntime: 'drop',
    'cf.remark': '自定义筛选',
  });
  assert.deepEqual(outbound, {
    stale: 'true',
    quickStatus: 'pending',
    documentNo: 'WL-CK-1',
    pageSize: '100',
    sortBy: 'orderNo',
    direction: 'asc',
    'cf.remark': '自定义筛选',
  });
  // 其它 kind 不识别的键不会写进其视图（如 inbound 不保存 stale）。
  assert.equal(saveableViewParams('inbound', { stale: 'true', history: 'live' }).stale, undefined);
  assert.equal(saveableViewParams('inbound', { stale: 'true', history: 'live' }).history, 'live');
  // 报表缺键补齐后保留新键。
  const summary = saveableViewParams('report-stock-summary', {
    activity: 'moved',
    trendMonths: '12',
    groupBy: 'product',
    page: '2',
    pageSize: '100',
  });
  assert.deepEqual(summary, { activity: 'moved', trendMonths: '12', groupBy: 'product', pageSize: '100' });
  // 自定义筛选不改名、不丢。
  assert.equal(saveableViewParams('inbound', { 'cf.batchNo': 'B-1' })['cf.batchNo'], 'B-1');
});
