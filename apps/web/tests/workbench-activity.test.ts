import assert from 'node:assert/strict';
import test from 'node:test';
import type { AuditRow, Workbench, WorkbenchBlock, WorkbenchMetric } from '@wms/contracts';
import {
  groupRecent,
  quietWarnings,
  recentEmptyText,
  recentRows,
  recentVisible,
  shortcutKind,
} from '../src/features/workbench/activity-data';
import { text } from '../src/features/workbench/display';

const AT = '2026-12-12T04:30:00.000Z';

function metric(value: number | null, unit: WorkbenchMetric['unit'] = '条'): WorkbenchMetric {
  return { value, unit, period: { from: AT, to: AT }, basis: 'posted', verification: 'verified', reason: null };
}

function row(objectType: string, index: number, result = '完成'): AuditRow {
  return {
    id: `event:${index + 1}`,
    source: 'business_event',
    sourceId: `source-${index}`,
    action: '查看',
    objectType,
    objectLabel: `对象 ${index}`,
    href: null,
    actor: '仓管员',
    createdAt: AT,
    summary: '已完成',
    channel: 'web',
    result,
    category: 'business',
    effect: '已生效',
    dangerous: false,
  };
}

function block<T>(data: T | null, reason: string | null = null): WorkbenchBlock<T> {
  return { verification: data === null ? 'failed' : 'verified', reason, data };
}

function vehicles(): NonNullable<Workbench['vehicleOrders']['data']> {
  return { total: metric(0, '单'), items: [] };
}

function catalog(expired = false): NonNullable<Workbench['catalogHealth']['data']> {
  return {
    version: 3,
    publishedAt: AT,
    expired,
    entries: metric(12),
    added: metric(1),
    removed: metric(0),
    weight: metric(0),
  };
}

function handoff(conflicts: number | null): NonNullable<Workbench['handoffEvidence']['data']> {
  return {
    unresolved: metric(0),
    orders: metric(1, '单'),
    conflicts: metric(conflicts),
    registeredAt: AT,
    conflictAt: null,
  };
}

function quiet(
  overrides: {
    expired?: boolean;
    conflicts?: number | null;
    vehiclesMissing?: boolean;
    catalogMissing?: boolean;
    handoffMissing?: boolean;
  } = {},
) {
  return quietWarnings({
    vehicles: block(overrides.vehiclesMissing ? null : vehicles()),
    catalog: block(overrides.catalogMissing ? null : catalog(overrides.expired)),
    handoff: block(overrides.handoffMissing ? null : handoff(overrides.conflicts ?? 0)),
  });
}

test('最近操作按安全投影分作业/系统两签，未归入类型只参与全空判断', () => {
  const rows = [
    ...Array.from({ length: 7 }, (_, index) => row('账号', index)),
    ...Array.from({ length: 3 }, (_, index) => row('未识别类型', index + 7)),
    row('入库单', 20),
  ];
  const groups = groupRecent(rows);
  assert.equal(groups.system.length, 7);
  assert.equal(groups.operations.length, 1);
  assert.equal(groups.other.length, 3);
  assert.deepEqual(recentRows(rows, 'system'), groups.system);
  assert.equal(recentRows(rows, 'operations').length, 1);
});

test('空签只写本签一句：7 条账号事件时作业签写「暂无作业记录」', () => {
  const rows = [
    ...Array.from({ length: 7 }, (_, index) => row('账号', index)),
    ...Array.from({ length: 3 }, (_, index) => row('未记录类型', index + 7)),
  ];
  assert.equal(recentEmptyText(rows, 'operations'), '暂无作业记录');
  assert.equal(recentEmptyText(rows, 'system'), '暂无系统记录');
  // 系统签有数据，作业签为空：不因另一签有数据而改成跨签长句。
  assert.ok(!recentEmptyText(rows, 'operations').includes('系统'));
});

test('双签全空按 P13-28 全局例外写「暂无操作记录」，两签各自空态并存', () => {
  assert.equal(recentEmptyText([], 'operations'), text.emptyRecent);
  assert.equal(recentEmptyText([], 'system'), text.emptyRecent);
  assert.equal(text.emptyRecent, '暂无操作记录');
  const onlyOther = [row('未识别类型', 1)];
  assert.equal(recentEmptyText(onlyOther, 'operations'), '暂无作业记录');
  assert.equal(recentEmptyText(onlyOther, 'system'), '暂无系统记录');
});

test('每签最多展示 5 条，页脚使用该签全量计数', () => {
  const rows = Array.from({ length: 7 }, (_, index) => row('账号', index));
  assert.equal(recentVisible(rows).length, 5);
  assert.equal(rows.length, 7);
  assert.equal(text.recentFooter(Math.min(7, 5), 7), '显示 5 条，共 7 条');
  assert.equal(text.all, '查看全部');
});

test('快捷入口按目标地址选图标，未知地址回退默认图标', () => {
  assert.equal(shortcutKind('/inbound/new'), 'inbound');
  assert.equal(shortcutKind('/outbound/new'), 'outbound');
  assert.equal(shortcutKind('/stocktakes/new'), 'stocktake');
  assert.equal(shortcutKind('/catalog'), 'catalog');
  assert.equal(shortcutKind('/unknown'), 'default');
});

test('折叠摘要只列异常与缺省，正常态不写「无异常」', () => {
  assert.deepEqual(quiet(), []);
  assert.deepEqual(quiet({ expired: true }), [text.catalogExpired]);
  assert.deepEqual(quiet({ conflicts: 2 }), ['已记录冲突尝试 2 条']);
  assert.deepEqual(quiet({ catalogMissing: true }), ['部分数据不可用']);
  assert.deepEqual(quiet({ vehiclesMissing: true, handoffMissing: true }), ['部分数据不可用']);
  assert.deepEqual(quiet({ expired: true, conflicts: 3, handoffMissing: true }), [
    text.catalogExpired,
    '部分数据不可用',
  ]);
  assert.deepEqual(quiet({ expired: true, conflicts: 3 }), [text.catalogExpired, '已记录冲突尝试 3 条']);
  assert.ok(!quiet().includes('无异常'));
  assert.equal(text.evidenceBand, '车号、目录与交接');
  assert.ok(!text.handoffNote.includes('设备实时队列'));
});
