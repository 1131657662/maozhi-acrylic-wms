import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { Workbench, WorkbenchMetric, WorkbenchTodo } from '@wms/contracts';
import { formatPackages, paths, text } from '../src/features/workbench/display';
import {
  mergeQueueRows,
  queueMeta,
  queueModel,
  queueTags,
  timeBasis,
} from '../src/features/workbench/rows';

const AS_OF = '2026-12-12T04:30:00.000Z';

function metric(value: number | null): WorkbenchMetric {
  return {
    value,
    unit: '单',
    period: { from: AS_OF, to: AS_OF },
    basis: 'posted',
    verification: 'verified',
    reason: null,
  };
}

function todo(overrides: Partial<WorkbenchTodo> & Pick<WorkbenchTodo, 'href'>): WorkbenchTodo {
  return {
    number: 'DOC-' + overrides.href,
    label: '计划中',
    at: AS_OF,
    warehouse: '成品仓',
    elapsedHours: 1,
    overdue: false,
    ...overrides,
  };
}

function pendingWith(overrides: {
  stale?: WorkbenchTodo[];
  inbound?: WorkbenchTodo[];
  outbound?: WorkbenchTodo[];
  stocktake?: WorkbenchTodo[];
  counts?: Partial<Record<'stale' | 'inbound' | 'outbound' | 'stocktake', number | null>>;
  missingScanTime?: number;
}): NonNullable<Workbench['pending']['data']> {
  const counts = overrides.counts ?? {};
  const group = (key: 'stale' | 'inbound' | 'outbound' | 'stocktake', items: WorkbenchTodo[] = []) => ({
    count: metric(counts[key] === undefined ? items.length : counts[key]),
    items,
  });
  return {
    total: metric(5),
    inbound: group('inbound', overrides.inbound),
    outbound: group('outbound', overrides.outbound),
    stocktake: group('stocktake', overrides.stocktake),
    stale: group('stale', overrides.stale),
    historyReason: '',
    missingScanTime: metric(overrides.missingScanTime ?? 0),
  };
}

function block(
  data: NonNullable<Workbench['pending']['data']> | null,
  reason: string | null = null,
): Workbench['pending'] {
  return { verification: data ? 'verified' : 'failed', reason, data };
}

function source(name: string): string {
  return readFileSync(new URL(`../src/features/workbench/${name}`, import.meta.url), 'utf8');
}

test('队列把跨组同单合并成一行，chips 只过滤本页并给出本页数', () => {
  const data = pendingWith({
    stale: [todo({ href: '/outbound/1', elapsedHours: 30, overdue: true })],
    inbound: [
      todo({ href: '/outbound/1', label: '待确认', elapsedHours: 30 }),
      todo({ href: '/inbound/2', elapsedHours: 5 }),
    ],
    outbound: [todo({ href: '/outbound/3', elapsedHours: 10 })],
    stocktake: [todo({ href: '/stocktakes/4', elapsedHours: 50, label: '盘点中' })],
    counts: { stale: 2, inbound: 4, outbound: 3, stocktake: 1 },
  });
  const all = queueModel(block(data), 'all');
  assert.equal(all.shownRows.length, 4);
  assert.equal(new Set(all.shownRows.map((row) => row.href)).size, 4);
  assert.equal(all.shownRows[0]!.href, '/outbound/1');
  assert.deepEqual(all.shownRows[0]!.states, [text.stale, text.inboundPending]);
  assert.equal(all.meta.label, '本页展示 4 张');
  assert.equal(all.meta.entry, null, '「全部」不给单一列表链接');

  const inbound = queueModel(block(data), 'inbound');
  assert.equal(inbound.shownRows.length, 2, '同单出现在两个 chip 下，但只渲染一行');
  assert.equal(inbound.meta.label, '本页展示 2 张');
  assert.deepEqual(inbound.meta.entry, { label: '查看全部 4 张', href: paths.pending });
  assert.deepEqual(
    inbound.chips.map((chip) => [chip.key, chip.count]),
    [
      ['all', null],
      ['stale', 2],
      ['inbound', 4],
      ['outbound', 3],
      ['stocktake', 1],
    ],
  );
});

test('时间依据按类型：出库距扫码结束、盘点数据时间、建单天数；缺值写 —', () => {
  const rows = mergeQueueRows(
    pendingWith({
      stale: [todo({ href: '/outbound/1', elapsedHours: 30, overdue: true })],
      inbound: [todo({ href: '/inbound/2', at: '2026-12-10T04:30:00.000Z' })],
      stocktake: [todo({ href: '/stocktakes/4', elapsedHours: 50, at: '2026-12-12T02:00:00.000Z' })],
    }),
  );
  assert.equal(timeBasis(rows[0]!, AS_OF), '距扫码结束 30.0 小时');
  const inbound = rows.find((row) => row.href === '/inbound/2')!;
  assert.equal(timeBasis(inbound, AS_OF), '建单已 2 天');
  const stocktake = rows.find((row) => row.href === '/stocktakes/4')!;
  assert.equal(timeBasis(stocktake, AS_OF), '盘点数据时间 2026-12-12 10:00:00 · 已锁仓 50.0 小时');
  assert.ok(!timeBasis(stocktake, AS_OF).includes('快照'));
});

test('空态三分法：分类 0 返回全部待办、全部 0 才写无事、有数无明细给列表入口', () => {
  const onlyStocktake = pendingWith({ stocktake: [todo({ href: '/stocktakes/4' })], counts: { inbound: 0 } });
  const category = queueModel(block(onlyStocktake), 'inbound');
  assert.equal(category.empty?.kind, 'category-empty');
  assert.equal(category.empty?.message, '当前没有待确认入库单');
  assert.equal(category.empty?.resetToAll, true);
  assert.deepEqual(category.empty?.entries, []);
  assert.deepEqual(category.meta.entry, { label: '在列表中查看', href: paths.pending });

  const limited = queueModel(
    block(pendingWith({ counts: { stale: 0, inbound: 2, outbound: 3, stocktake: 1 } })),
    'all',
  );
  assert.equal(limited.workTotal, 6, '「全部」工作量含盘点');
  assert.equal(limited.empty?.message, '本页未返回待办明细，共 6 张');
  assert.deepEqual(
    limited.empty?.entries.map((entry) => entry.href),
    [paths.pending, paths.pendingOutbound, paths.counting],
  );

  const cleared = queueModel(block(pendingWith({ counts: { stale: 0, inbound: 0, outbound: 0, stocktake: 0 } })), 'all');
  assert.equal(cleared.empty?.message, '今天没有待处理事项');
  assert.deepEqual(cleared.empty?.entries, [{ label: '去登记入库', href: paths.registerInbound }]);

  const failed = queueModel(block(null, '待办加载失败，请重试'), 'all');
  assert.equal(failed.empty?.kind, 'failed');
  assert.equal(failed.empty?.retry, true);
});

test('分类计数未知给「数量待核实」+ 返回全部待办，不重复列表地址', () => {
  const unknown = queueModel(
    block(pendingWith({ stocktake: [todo({ href: '/stocktakes/4' })], counts: { inbound: null } })),
    'inbound',
  );
  assert.equal(unknown.empty?.kind, 'category-unknown');
  assert.equal(unknown.empty?.message, '本页未返回待确认入库明细，数量待核实');
  assert.equal(unknown.empty?.resetToAll, true);
  assert.deepEqual(unknown.empty?.entries, []);
  assert.deepEqual(unknown.meta.entry, { label: '在列表中查看', href: paths.pending });
});

test('队列 UI 契约：合并模型、chips 本页过滤、整行 overlay、查看依据与详情字段', () => {
  const todos = source('todos.tsx');
  for (const token of [
    'queueModel(block, filter)',
    'queueTags(row)',
    'timeBasis(row, asOf)',
    'queueDocumentType(row)',
    'aria-pressed={filter === chip.key}',
    'key={chip.key}',
    'aria-expanded={open}',
    'aria-controls={detailId}',
    'Descriptions',
    '单据状态',
    '待办原因',
    '查看依据',
    '查看单据',
    'listReturn: paths.counting',
    'id="queue-panel"',
    'retryFocusId="queue-panel"',
    'missingScanTime',
  ]) {
    assert.ok(todos.includes(token), `todos.tsx 缺少 ${token}`);
  }
  assert.ok(!todos.includes('今天先处理'));
  assert.ok(!todos.includes('去处理'));
  assert.ok(!todos.includes('快照'));
  assert.ok(!todos.includes('红条'));
  assert.ok(!todos.includes('data-group'), '不再按 2×2 分组渲染');
});

test('「查看依据」按钮在整行 overlay 之上，左条只表达已超时', () => {
  const css = source('rows.css');
  assert.match(css, /\.wb-queue-row--overdue\s*\{\s*border-inline-start-color:\s*var\(--wms-color-error\)/);
  assert.match(css, /\.wb-queue-row\s*\{[^}]*border-inline-start:\s*3px solid var\(--wms-color-border\)/);
  assert.match(css, /\.wb-queue-basis\s*\{[^}]*z-index:\s*2/);
  assert.match(css, /\.wb-queue-number::after\s*\{[^}]*position:\s*absolute/);
  assert.match(css, /\.wb-chip\[aria-pressed='true'\]/);
  assert.match(css, /height:\s*44px/);
  assert.ok(!css.includes('.wb-tone-error'));
  assert.ok(!css.includes('.wb-tone-warning'));
  assert.ok(!css.includes('.wb-tone-info'));
  assert.ok(!css.includes('红条'));
});

test('摘要条不再渲染；Section 失败重试后把焦点落回区块容器', () => {
  const summary = source('summary.tsx');
  assert.ok(summary.includes('return null'));
  assert.ok(!summary.replace(/\/\*[\s\S]*?\*\//g, '').includes('今天先处理'));
  assert.ok(!summary.includes('workbench-summary'));

  const section = source('section.tsx');
  assert.ok(section.includes('retryFocusId'));
  assert.ok(section.includes('document.getElementById(retryFocusId)?.focus()'));
  assert.ok(section.includes('tabIndex={retryFocusId ? -1 : undefined}'));
});

test('包数展示与标签走同一格式化/映射，不再显示 chevron 或组内计数', () => {
  assert.equal(formatPackages(1234), '1,234');
  const tags = queueTags({
    href: '/stocktakes/5',
    number: 'ST-5',
    warehouse: '成品仓',
    label: '盘点中',
    kind: 'stocktake',
    kinds: ['stocktake'],
    states: [text.stocktake],
    at: AS_OF,
    elapsedHours: 2,
    overdue: true,
  });
  assert.deepEqual(tags, [text.stocktake, text.overdue]);
  assert.equal(queueMeta([], 'stale', { stale: 0, inbound: 0, outbound: 0, stocktake: 0 }).entry?.label, '在列表中查看');
});
