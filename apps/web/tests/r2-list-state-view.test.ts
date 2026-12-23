import { strict as assert } from 'node:assert';
import test from 'node:test';
import { WEB_LIST_VIEW_SCHEMA_VERSION } from '@wms/contracts';
import {
  acceptedParamKeys,
  reportQueryKeys,
  saveableViewParams,
  viewParamsAccepted,
} from '../src/components/BusinessList/list-params';
import { listRequestParams } from '../src/components/BusinessList/list-state-model';
import { resolveEntry } from '../src/components/BusinessList/view-entry';
import { defaultViewStorageKey, viewsStorageKey } from '../src/components/BusinessList/view-store';
import { normalizeReportState, type ReportPageKind } from '../src/features/reports/report-params';
import {
  countVarianceDefaults,
  derivedReportDefaults,
  reportDefaults,
  stockLedgerDefaults,
  stockSummaryDefaults,
} from '../src/features/reports/date-presets';

/** R2 F14：保存与默认视图入口共用参数定义；10 个接入列表逐一做“保存→设默认→重进→首请求”。 */

const storageStub = () => {
  const storage = new Map<string, string>();
  return {
    storage,
    stub: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => void storage.set(key, value),
      removeItem: (key: string) => void storage.delete(key),
    },
  };
};

function withStorage(run: (storage: Map<string, string>) => void) {
  const { storage, stub } = storageStub();
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { value: stub, configurable: true, writable: true });
  try {
    run(storage);
  } finally {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete (globalThis as { localStorage?: unknown }).localStorage;
  }
}

function seedView(storage: Map<string, string>, kind: string, name: string, params: Record<string, string>) {
  storage.set(
    viewsStorageKey(kind, 'admin'),
    JSON.stringify([{ schemaVersion: WEB_LIST_VIEW_SCHEMA_VERSION, name, params, columns: {} }]),
  );
  storage.set(defaultViewStorageKey(kind, 'admin'), JSON.stringify({ name }));
}

interface Case {
  kind: string;
  name: string;
  params: Record<string, string>;
  page: { defaultSort: string; defaults?: Record<string, string>; fixed?: Record<string, string>; omitted?: string[] };
  expect: Record<string, string>;
}

const CASES: Case[] = [
  {
    kind: 'inbound',
    name: '待确认入库来源',
    params: { documentNo: 'WL-RK-000001', history: 'live', postingState: 'pending', pageSize: '100' },
    page: { defaultSort: 'createdAt' },
    expect: { documentNo: 'WL-RK-000001', history: 'live', postingState: 'pending', pageSize: '100', page: '1' },
  },
  {
    kind: 'outbound',
    name: '已扫码超时来源',
    params: { quickStatus: 'pending', stale: 'true', pageSize: '100' },
    page: { defaultSort: 'createdAt' },
    expect: { quickStatus: 'pending', stale: 'true', pageSize: '100', page: '1' },
  },
  {
    kind: 'audit',
    name: '操作记录视图',
    params: { category: 'inventory', actor: 'owner', keyword: '入库', result: 'success', pageSize: '100' },
    page: { defaultSort: 'createdAt' },
    expect: { category: 'inventory', actor: 'owner', keyword: '入库', result: 'success', pageSize: '100' },
  },
  {
    kind: 'stock',
    name: '库存组合视图',
    params: {
      scope: 'inventory',
      warehouseCodes: 'DEMO-WH',
      productCode: 'WL-P000001',
      searchText: '腈纶',
      searchField: 'name',
      searchExact: '1',
      planGap: '1',
      agingBucket: '91-180',
      categoryCodes: 'CAT-A,CAT-B',
      attributes: '{"color":"白"}',
      view: 'by-warehouse',
      split: 'batch',
      show: 'gap,aging',
      pageSize: '100',
      sortBy: 'productCode',
      direction: 'asc',
    },
    page: { defaultSort: 'warehouseCode', fixed: { scope: 'inventory' }, omitted: ['source', 'drilldown', 'types'] },
    expect: {
      scope: 'inventory',
      warehouseCodes: 'DEMO-WH',
      productCode: 'WL-P000001',
      searchText: '腈纶',
      searchField: 'name',
      searchExact: '1',
      planGap: '1',
      agingBucket: '91-180',
      categoryCodes: 'CAT-A,CAT-B',
      view: 'by-warehouse',
      split: 'batch',
      show: 'gap,aging',
      pageSize: '100',
      sortBy: 'productCode',
      direction: 'asc',
    },
  },
  {
    kind: 'report-details',
    name: '明细方向与类型',
    params: {
      scope: 'inventory',
      basis: 'posted',
      fromDay: '2026-12-01',
      toDay: '2026-12-22',
      movements: 'outbound',
      types: 'outbound,correction',
      pageSize: '100',
      sortBy: 'postedAt',
      direction: 'asc',
    },
    page: {
      defaultSort: 'postedAt',
      defaults: reportDefaults(),
      fixed: { scope: 'inventory' },
      omitted: ['source', 'drilldown', 'sourceMovement'],
    },
    expect: { movements: 'outbound', types: 'outbound,correction', pageSize: '100', sortBy: 'postedAt', direction: 'asc' },
  },
  {
    kind: 'report-stock-summary',
    name: '收发存有变动',
    params: {
      scope: 'inventory',
      basis: 'posted',
      fromDay: '2026-11-01',
      toDay: '2026-11-30',
      groupBy: 'product',
      activity: 'moved',
      trendMonths: '12',
      pageSize: '100',
    },
    page: {
      defaultSort: 'activity',
      defaults: stockSummaryDefaults(),
      fixed: { scope: 'inventory' },
      omitted: ['source', 'drilldown', 'sourceMovement'],
    },
    expect: { activity: 'moved', trendMonths: '12', groupBy: 'product', pageSize: '100' },
  },
  {
    kind: 'report-aging',
    name: '超90天库龄',
    params: {
      scope: 'inventory',
      basis: 'posted',
      fromDay: '2026-12-01',
      toDay: '2026-12-21',
      cutoffDay: '2026-12-22',
      quick: 'over90',
      pageSize: '100',
    },
    page: {
      defaultSort: 'warehouseCode',
      defaults: derivedReportDefaults(true),
      fixed: { scope: 'inventory' },
      omitted: ['source', 'sourceMovement', 'drilldown'],
    },
    expect: { quick: 'over90', cutoffDay: '2026-12-22', pageSize: '100' },
  },
  {
    kind: 'report-turnover',
    name: '可计算周转',
    params: {
      scope: 'inventory',
      basis: 'posted',
      fromDay: '2026-06-01',
      toDay: '2026-12-21',
      category: 'calculable',
      pageSize: '100',
    },
    page: {
      defaultSort: 'risk',
      defaults: derivedReportDefaults(),
      fixed: { scope: 'inventory' },
      omitted: ['source', 'sourceMovement', 'drilldown'],
    },
    expect: { category: 'calculable', pageSize: '100' },
  },
  {
    kind: 'report-count-variance',
    name: '盘点差异排序',
    params: {
      scope: 'diff',
      direction: 'all',
      sortBy: 'countDate',
      sortDirection: 'asc',
      fromDay: '2026-12-01',
      toDay: '2026-12-22',
      pageSize: '100',
    },
    page: { defaultSort: 'countDate', defaults: countVarianceDefaults() },
    expect: { sortBy: 'countDate', sortDirection: 'asc', direction: 'all', scope: 'diff', pageSize: '100' },
  },
  {
    kind: 'stock-journal',
    name: '指定仓库流水',
    params: {
      warehouseCodes: 'DEMO-WH',
      productCode: 'WL-P000001',
      layer: 'bucket',
      types: 'outbound',
      sourceNo: 'WL-CK-000001',
      asOf: '2026-12-21T10:00:00+08:00',
      pageSize: '100',
    },
    page: { defaultSort: 'createdAt', defaults: stockLedgerDefaults() },
    expect: {
      warehouseCodes: 'DEMO-WH',
      productCode: 'WL-P000001',
      layer: 'bucket',
      types: 'outbound',
      sourceNo: 'WL-CK-000001',
      asOf: '2026-12-21T10:00:00+08:00',
      pageSize: '100',
    },
  },
];

test('R2 F14：10 个接入列表的保存视图含真实页面支持的键，保存→设默认→重进首请求条件一致', () => {
  assert.equal(CASES.length, 10);
  withStorage((storage) => {
    for (const item of CASES) {
      // 保存前：模拟页面全量生效参数（含固定 scope、分页、未知运行时键、自定义筛选）走共用保存定义。
      const fullState: Record<string, string> = {
        ...item.params,
        page: '2',
        traceId: 'trace-internal',
        unknownRuntimeKey: 'x',
        ...(item.kind === 'inbound' ? { 'cf.batchNo': '批号A' } : {}),
      };
      const saved = saveableViewParams(item.kind, fullState);
      assert.equal(saved.page, undefined, `${item.kind} 保存不含 page`);
      assert.equal(saved.traceId, undefined, `${item.kind} 保存不含 traceId`);
      assert.equal(saved.unknownRuntimeKey, undefined, `${item.kind} 保存不含未知运行时键`);
      assert.equal(saved['cf.batchNo'], item.kind === 'inbound' ? '批号A' : undefined);
      for (const key of Object.keys(item.params)) assert.equal(saved[key], item.params[key], `${item.kind} 保存保留 ${key}`);
      assert.equal(viewParamsAccepted(item.kind, saved), true, `${item.kind} 保存结果可被入口接受`);

      seedView(storage, item.kind, item.name, saved);
      const entry = resolveEntry({ kind: item.kind, identity: 'admin' }, new URLSearchParams());
      assert.equal(entry.mode, 'default', `${item.kind} 默认视图应生效（实际 ${entry.mode}/${entry.notice}）`);
      assert.equal(entry.notice, null, `${item.kind} 正常加载无失效提示`);
      assert.equal(entry.stale, false);
      assert.equal(entry.view?.name, item.name);

      // 首请求：默认视图参数直接进入首屏生效参数（不先请求全部），且页面默认/固定参数不丢。
      const first = listRequestParams({
        defaultSort: item.page.defaultSort,
        defaults: item.page.defaults,
        fixed: item.page.fixed,
        omitted: item.page.omitted,
        viewParams: entry.view!.params,
        search: new URLSearchParams(),
        defaultActive: entry.mode === 'default',
      });
      for (const [key, value] of Object.entries(item.expect)) {
        assert.equal(first[key], value, `${item.kind} 首请求 ${key}=${first[key]}，期望 ${value}`);
      }
      for (const omitted of item.page.omitted ?? []) assert.equal(first[omitted], undefined, `${item.kind} 透传前去掉 ${omitted}`);
    }
  });
});

test('R2 F14：缺键曾失效的视图在补齐白名单后可加载；真正未知键仍按 P10 失效兜底且不改写用户视图', () => {
  withStorage((storage) => {
    // 修复前会整视图失效的六类真实原因（activity/trendMonths、sortDirection、quick、category、warehouseCodes、stale）。
    const repaired: [string, Record<string, string>][] = [
      ['report-stock-summary', { activity: 'moved', trendMonths: '12', groupBy: 'product' }],
      ['report-count-variance', { sortBy: 'countDate', sortDirection: 'asc', direction: 'all', scope: 'diff' }],
      ['report-aging', { quick: 'over90' }],
      ['report-turnover', { category: 'noOutbound' }],
      ['stock-journal', { warehouseCodes: 'DEMO-WH' }],
      ['outbound', { stale: 'true', quickStatus: 'pending' }],
      ['inbound', { history: 'live', postingState: 'pending' }],
    ];
    for (const [kind, params] of repaired) {
      seedView(storage, kind, '旧视图', params);
      const entry = resolveEntry({ kind, identity: 'admin' }, new URLSearchParams());
      assert.equal(entry.mode, 'default', `${kind} 旧视图补齐后应可恢复`);
      assert.equal(entry.notice, null);
      assert.deepEqual(entry.view?.params, params, `${kind} 不改写用户视图参数`);
    }

    // 真未知键：本次回全部并提示失效，但默认标记与视图内容保持（不自愈篡改）。
    const before = JSON.stringify({ schemaVersion: WEB_LIST_VIEW_SCHEMA_VERSION, name: '异常', params: { activity: 'moved', 未知参数: 'x' }, columns: {} });
    storage.set(viewsStorageKey('report-stock-summary', 'admin'), JSON.stringify([JSON.parse(before)]));
    storage.set(defaultViewStorageKey('report-stock-summary', 'admin'), JSON.stringify({ name: '异常' }));
    const entry = resolveEntry({ kind: 'report-stock-summary', identity: 'admin' }, new URLSearchParams());
    assert.equal(entry.mode, 'all');
    assert.equal(entry.notice, '默认视图已失效，已回到全部');
    assert.equal(entry.stale, false);
    assert.equal(storage.get(defaultViewStorageKey('report-stock-summary', 'admin')), '{"name":"异常"}');
    assert.equal(storage.get(viewsStorageKey('report-stock-summary', 'admin')), JSON.stringify([JSON.parse(before)]));
  });
});

test('R2 F14：旧视图兼容键仍被入口接受，但不进入新查询白名单', () => {
  assert.ok(acceptedParamKeys('report-stock-summary').includes('movement'));
  assert.ok(acceptedParamKeys('report-stock-summary').includes('types'));
  assert.ok(!reportQueryKeys('report-stock-summary').includes('movement'));
  assert.ok(!reportQueryKeys('report-stock-summary').includes('types'));
  assert.ok(reportQueryKeys('report-details').includes('movement'));
  assert.ok(reportQueryKeys('report-details').includes('types'));
  assert.ok(acceptedParamKeys('report-aging').includes('quick'));
  assert.ok(acceptedParamKeys('report-turnover').includes('category'));
  assert.ok(acceptedParamKeys('report-count-variance').includes('sortDirection'));
  assert.ok(acceptedParamKeys('stock-journal').includes('warehouseCodes'));
  assert.ok(acceptedParamKeys('inbound').includes('history'));
  assert.ok(acceptedParamKeys('outbound').includes('stale'));
  assert.ok(!acceptedParamKeys('audit').includes('stale'));
  withStorage((storage) => {
    seedView(storage, 'report-stock-summary', '旧汇总视图', { movement: 'inbound', types: 'outbound' });
    const entry = resolveEntry({ kind: 'report-stock-summary', identity: 'admin' }, new URLSearchParams());
    assert.equal(entry.mode, 'default');
    assert.equal(entry.stale, false);
  });
});

test('R2 F14：URL 显式业务筛选优先于默认视图；仅分页/排序/库存 layer 等非筛选键仍套默认', () => {
  withStorage((storage) => {
    seedView(storage, 'outbound', '超时默认', { stale: 'true', quickStatus: 'pending' });
    const explicit = resolveEntry({ kind: 'outbound', identity: 'admin' }, new URLSearchParams('documentNo=WL-CK-1&pageSize=100'));
    assert.equal(explicit.mode, 'url');
    assert.equal(explicit.view, null);
    const first = listRequestParams({
      defaultSort: 'createdAt',
      search: new URLSearchParams('documentNo=WL-CK-1&pageSize=100'),
      defaultActive: false,
    });
    assert.equal(first.documentNo, 'WL-CK-1');
    assert.equal(first.pageSize, '100');
    assert.equal(first.stale, undefined, 'URL 显式模式不叠加默认视图条件');

    const paged = resolveEntry({ kind: 'outbound', identity: 'admin' }, new URLSearchParams('page=2&pageSize=100&sortBy=orderNo&direction=asc'));
    assert.equal(paged.mode, 'default');
    const defaultFirst = listRequestParams({
      defaultSort: 'createdAt',
      viewParams: paged.view!.params,
      search: new URLSearchParams('page=2&pageSize=100&sortBy=orderNo&direction=asc'),
      defaultActive: true,
    });
    assert.equal(defaultFirst.stale, 'true');
    assert.equal(defaultFirst.quickStatus, 'pending');
    assert.equal(defaultFirst.page, '1', '默认态仅非筛选键时仍从第 1 页请求');
    assert.equal(defaultFirst.pageSize, '50', '默认态页码/页大小不进视图时首屏用默认档位');
    const pagedFirst = listRequestParams({
      defaultSort: 'createdAt',
      viewParams: paged.view!.params,
      search: new URLSearchParams('page=2&pageSize=100'),
      defaultActive: true,
      paged: true,
    });
    assert.equal(pagedFirst.page, '2');
    assert.equal(pagedFirst.pageSize, '100');
  });
});

test('R2 F14：报表查询归一化与入口白名单共用定义（activity/trendMonths/quick/category/sortDirection/warehouseCodes 保留）', () => {
  const cases: [ReportPageKind, Record<string, string>, Record<string, string>][] = [
    ['report-stock-summary', { activity: 'moved', trendMonths: '12', groupBy: 'product' }, { activity: 'moved', trendMonths: '12', groupBy: 'product' }],
    ['report-aging', { quick: 'over90', cutoffDay: '2026-12-22' }, { quick: 'over90', cutoffDay: '2026-12-22' }],
    ['report-turnover', { category: 'noOutbound' }, { category: 'noOutbound' }],
    ['report-count-variance', { sortBy: 'countDate', sortDirection: 'asc', direction: 'all', scope: 'diff' }, { sortBy: 'countDate', sortDirection: 'asc', direction: 'all', scope: 'diff' }],
    ['stock-journal', { warehouseCodes: 'DEMO-WH', productCode: 'WL-P000001', layer: 'bucket', types: 'outbound', asOf: '2026-12-21T10:00:00+08:00' }, { warehouseCodes: 'DEMO-WH', productCode: 'WL-P000001', layer: 'bucket', types: 'outbound', asOf: '2026-12-21T10:00:00+08:00' }],
    ['report-details', { movements: 'outbound', types: 'outbound', movement: 'inbound' }, { movements: 'outbound', types: 'outbound' }],
  ];
  for (const [kind, input, expected] of cases) {
    const normalized = normalizeReportState(kind, input);
    for (const [key, value] of Object.entries(expected)) {
      assert.equal(normalized.params[key], value, `${kind} 归一化后保留 ${key}`);
    }
    for (const key of Object.keys(normalized.params)) {
      assert.ok(reportQueryKeys(kind).includes(key), `${kind} 归一化结果 ${key} 属于 reportQueryKeys`);
    }
  }
});
