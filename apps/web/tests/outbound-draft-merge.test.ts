import { strict as assert } from 'node:assert';
import test from 'node:test';
import type { Detail } from '@wms/contracts';
import { draftKey, readDraft, serializeValues } from '../src/components/form-protection/draft-storage';
import {
  diffPlanDraft,
  mergePlanDraft,
  planDraftBinding,
  planFormBaseline,
  snapshotFromFormValues,
  snapshotFromSerialized,
  type PlanDraftLineValues,
  type PlanDraftSnapshot,
} from '../src/features/outbound/draft-merge';

function header(overrides: Partial<PlanDraftSnapshot['header']> = {}): PlanDraftSnapshot['header'] {
  return { vehicleNo: '苏F80807', memo: null, billType: 'sales', containerNo: null, customFields: {}, ...overrides };
}
function line(overrides: Partial<PlanDraftLineValues> = {}): PlanDraftLineValues {
  return {
    plannedPackages: 100,
    plannedWeightTonnes: 30,
    contractNo: null,
    memo: null,
    measureMode: 'package_tonne',
    batchId: null,
    grade: null,
    customFields: {},
    ...overrides,
  };
}
function snapshot(
  headerValues: PlanDraftSnapshot['header'],
  lineIds: string[],
  lines: Record<string, PlanDraftLineValues>,
): PlanDraftSnapshot {
  return { header: headerValues, lineIds, lines };
}

/** 由快照生成编辑表单值（lines 与 lineExtras 同下标），用于 merge 测试与草稿内容。 */
function formOf(snap: PlanDraftSnapshot): Record<string, unknown> {
  return {
    vehicleNo: snap.header.vehicleNo,
    memo: snap.header.memo,
    billType: snap.header.billType ?? undefined,
    containerNo: snap.header.containerNo,
    customFields: snap.header.customFields,
    lines: snap.lineIds.map((id) => ({
      plannedPackages: snap.lines[id]!.plannedPackages,
      plannedWeightTonnes: snap.lines[id]!.plannedWeightTonnes,
    })),
    lineExtras: snap.lineIds.map((id) => {
      const value = snap.lines[id]!;
      return {
        contractNo: value.contractNo,
        memo: value.memo,
        customFields: value.customFields,
        measureMode: value.measureMode,
        batchId: value.batchId,
        grade: value.grade,
      };
    }),
  };
}

function kv(entries: ReturnType<typeof diffPlanDraft>['entries']) {
  return Object.fromEntries(entries.map((entry) => [entry.key, entry.state]));
}

test('R02 三方 diff：仅草稿改 / 仅当前改 / 双方同改冲突 / 双方同值不显示', () => {
  const base = snapshot(header(), ['l1', 'l2'], {
    l1: line(),
    l2: line({ memo: null }),
  });
  const draft = snapshot(
    header({ memo: '甲草稿备注', vehicleNo: '苏F99999' }),
    ['l1', 'l2'],
    {
      l1: line({ memo: '甲行备注' }),
      l2: line({ memo: null }),
    },
  );
  const current = snapshot(
    header({ containerNo: '乙新柜号', billType: 'sample', vehicleNo: '苏F99999' }),
    ['l1', 'l2'],
    {
      l1: line({ memo: '乙行备注' }),
      l2: line({ plannedPackages: 120 }),
    },
  );
  const { entries, removedLineIds } = diffPlanDraft(base, draft, current);
  assert.deepEqual(removedLineIds, []);
  assert.deepEqual(kv(entries), {
    'header:containerNo': 'current-only',
    'header:memo': 'draft-only',
    'header:billType': 'current-only',
    'line:l1:memo': 'conflict',
    'line:l2:plannedPackages': 'current-only',
  });
  // 双方改成同一值（vehicleNo）与完全未变（billType 以外等）不显示。
  assert.equal(entries.some((entry) => entry.key === 'header:vehicleNo'), false);
  assert.equal(entries.some((entry) => entry.key === 'header:customFields'), false);
  const conflict = entries.find((entry) => entry.key === 'line:l1:memo')!;
  assert.equal(conflict.label, '第 1 行 · 行备注');
  assert.equal(conflict.draft, '甲行备注');
  assert.equal(conflict.current, '乙行备注');
  const memo = entries.find((entry) => entry.key === 'header:memo')!;
  assert.equal(memo.label, '单据备注');
  assert.equal(memo.draftText, '甲草稿备注');
  assert.equal(memo.currentText, '（空）');
  const container = entries.find((entry) => entry.key === 'header:containerNo')!;
  assert.equal(container.currentText, '乙新柜号');
  assert.equal(container.draftText, '（空）');
  // 业务中文展示：不显示内部枚举/标识。
  assert.equal(entries.find((entry) => entry.key === 'header:billType')?.currentText, '样品出库');
});

test('R02 行按 lineId 对齐：新增行/删除行/重排不串行；已删行草稿不应用', () => {
  const base = snapshot(header(), ['l1', 'l2'], {
    l1: line({ memo: null }),
    l2: line({ memo: null }),
  });
  // 草稿里 l1（后来被删除）与 l2（被重排到当前第一位）各自保留自己的行备注。
  const draft = snapshot(header(), ['l1', 'l2'], {
    l1: line({ memo: '草稿-l1-已删' }),
    l2: line({ memo: '草稿-l2-行备注', plannedWeightTonnes: 31 }),
  });
  // 当前：l1 已删除；l2 被重排为第 1 行且计划包数已由他人改为 120；l3 为当前新增行。
  const current = snapshot(header(), ['l2', 'l3'], {
    l2: line({ plannedPackages: 120, memo: null }),
    l3: line({ memo: '当前新增行' }),
  });
  const { entries, removedLineIds } = diffPlanDraft(base, draft, current);
  assert.deepEqual(removedLineIds, ['l1']);
  assert.equal(entries.some((entry) => entry.lineId === 'l1'), false);
  assert.equal(entries.some((entry) => entry.lineId === 'l3'), false);
  const byKey = Object.fromEntries(entries.map((entry) => [entry.key, entry]));
  assert.equal(byKey['line:l2:memo']?.state, 'draft-only');
  assert.equal(byKey['line:l2:memo']?.label, '第 1 行 · 行备注');
  assert.equal(byKey['line:l2:plannedWeightTonnes']?.state, 'draft-only');
  assert.equal(byKey['line:l2:plannedPackages']?.state, 'current-only');
  const currentValues = formOf(current);
  const merged = mergePlanDraft(currentValues, base, draft, current, [
    'line:l1:memo',
    'line:l2:memo',
    'line:l2:plannedWeightTonnes',
    'line:l2:plannedPackages',
    'line:l3:memo',
  ]);
  const extras = merged.lineExtras as Array<Record<string, unknown>>;
  const lines = merged.lines as Array<Record<string, unknown>>;
  // l2 现在是第 1 行：草稿的 l2 行备注落到 l2，而不是被删除的 l1 或新增的 l3。
  assert.equal(extras[0]?.memo, '草稿-l2-行备注');
  assert.equal(extras[1]?.memo, '当前新增行');
  assert.equal(lines[0]?.plannedWeightTonnes, 31);
  // current-only 字段（l2 计划包数 120）与已删行草稿永不覆盖当前值。
  assert.equal(lines[0]?.plannedPackages, 120);
  assert.equal(extras.length, 2);
});

test('R02 merge：未勾选保持当前；勾选仅覆盖该字段；current-only 永不被草稿旧值覆盖', () => {
  const base = snapshot(header(), ['l1', 'l2'], { l1: line(), l2: line() });
  const draft = snapshot(
    header({ memo: '甲草稿备注', vehicleNo: '苏F99999' }),
    ['l1', 'l2'],
    { l1: line({ memo: '甲行备注', plannedPackages: 90 }), l2: line() },
  );
  const current = snapshot(
    header({ containerNo: '乙新柜号', vehicleNo: '苏F99999' }),
    ['l1', 'l2'],
    { l1: line({ plannedPackages: 88 }), l2: line({ plannedPackages: 120 }) },
  );
  const diff = diffPlanDraft(base, draft, current);
  assert.deepEqual(kv(diff.entries), {
    'header:containerNo': 'current-only',
    'header:memo': 'draft-only',
    'line:l1:memo': 'draft-only',
    'line:l1:plannedPackages': 'conflict',
    'line:l2:plannedPackages': 'current-only',
  });
  const currentValues = formOf(current);
  // 未勾选任何内容：保持当前单据值。
  assert.deepEqual(mergePlanDraft(currentValues, base, draft, current, []), currentValues);
  // 只勾选行备注：仅覆盖该字段，其它草稿修改不应用。
  const partial = mergePlanDraft(currentValues, base, draft, current, ['line:l1:memo']);
  assert.equal((partial.lineExtras as Array<Record<string, unknown>>)[0]?.memo, '甲行备注');
  assert.equal(partial.memo, null);
  assert.equal(partial.containerNo, '乙新柜号');
  assert.equal((partial.lines as Array<Record<string, unknown>>)[0]?.plannedPackages, 88);
  // 强行传入 current-only 字段/未知键：一律不产生覆盖。
  const forced = mergePlanDraft(currentValues, base, draft, current, [
    'header:containerNo',
    'header:not-a-field',
    'line:l2:plannedPackages',
    'line:unknown:memo',
  ]);
  assert.deepEqual(forced, currentValues);
  // 勾选 draft-only 的表头与行字段：各自只覆盖对应字段；未勾选的冲突字段（l1 计划包数 90）保持当前 88。
  const full = mergePlanDraft(currentValues, base, draft, current, ['header:memo', 'line:l1:memo']);
  assert.equal(full.memo, '甲草稿备注');
  assert.equal(full.containerNo, '乙新柜号');
  assert.equal((full.lineExtras as Array<Record<string, unknown>>)[0]?.memo, '甲行备注');
  assert.equal((full.lines as Array<Record<string, unknown>>)[0]?.plannedPackages, 88);
  assert.equal((full.lines as Array<Record<string, unknown>>)[1]?.plannedPackages, 120);
  // 冲突字段显式勾选后才采用草稿值。
  const conflictPick = mergePlanDraft(currentValues, base, draft, current, ['line:l1:plannedPackages']);
  assert.equal((conflictPick.lines as Array<Record<string, unknown>>)[0]?.plannedPackages, 90);

  // 冲突：双方改成不同值 → 默认保持当前；显式勾选后才采用草稿值。
  const base3 = snapshot(header({ containerNo: null }), ['l1'], { l1: line() });
  const draft3 = snapshot(header({ containerNo: '甲柜号' }), ['l1'], { l1: line() });
  const current3 = snapshot(header({ containerNo: '乙柜号' }), ['l1'], { l1: line() });
  const conflict = diffPlanDraft(base3, draft3, current3);
  assert.equal(conflict.entries.find((entry) => entry.key === 'header:containerNo')?.state, 'conflict');
  assert.equal(mergePlanDraft(formOf(current3), base3, draft3, current3, []).containerNo, '乙柜号');
  assert.equal(mergePlanDraft(formOf(current3), base3, draft3, current3, ['header:containerNo']).containerNo, '甲柜号');

  // 仅当前改（草稿值仍等于 base）：即使强行选择该键，也永不把旧值带回来。
  const base4 = snapshot(header({ containerNo: '原始柜号' }), ['l1'], { l1: line() });
  const draft4 = snapshot(header({ containerNo: '原始柜号' }), ['l1'], { l1: line() });
  const current4 = snapshot(header({ containerNo: '乙新柜号' }), ['l1'], { l1: line() });
  assert.equal(diffPlanDraft(base4, draft4, current4).entries[0]?.state, 'current-only');
  assert.equal(mergePlanDraft(formOf(current4), base4, draft4, current4, ['header:containerNo']).containerNo, '乙新柜号');
});

test('R02 base 绑定：revision/digest/行身份/基线值写入草稿并可读回；旧草稿无 base 可识别', () => {
  const order = {
    id: 'o1',
    revision: 3,
    digest: 'a'.repeat(64),
    vehicleNo: '苏F80807',
    memo: null,
    billType: 'sales',
    containerNo: null,
    customFields: {},
    lines: [
      { id: 'l1', plannedPackages: 100, plannedWeightGrams: 30_000_000, contractNo: null, memo: null, customFields: {}, measureMode: 'package_tonne', batchId: null, grade: null },
      { id: 'l2', plannedPackages: 10, plannedWeightGrams: 3_000_000, contractNo: 'HT-1', memo: null, customFields: {}, measureMode: 'package_tonne', batchId: 'b1', grade: 'A' },
    ],
  } as unknown as Detail;
  const binding = planDraftBinding(order);
  assert.equal(binding.revision, 3);
  assert.equal(binding.digest, 'a'.repeat(64));
  assert.deepEqual(binding.lineIds, ['l1', 'l2']);
  const baseline = planFormBaseline(order);
  assert.equal(serializeValues(baseline), binding.baseValues);
  const fromBinding = snapshotFromSerialized(binding.baseValues, binding.lineIds);
  assert.equal(fromBinding.header.vehicleNo, '苏F80807');
  assert.equal(fromBinding.lines.l1?.plannedPackages, 100);
  assert.equal(fromBinding.lines.l2?.plannedWeightTonnes, 3);
  assert.equal(fromBinding.lines.l2?.contractNo, 'HT-1');
  assert.equal(fromBinding.lines.l2?.batchId, 'b1');
  assert.equal(fromBinding.lines.l2?.grade, 'A');

  const data = new Map<string, string>();
  const stub = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { value: stub, configurable: true, writable: true });
  try {
    const key = draftKey('admin', 'outbound', 'o1');
    const time = '2026/12/20 10:00:00';
    assert.equal(readDraft(key), null);
    // v2：values + base（revision/digest/lineIds/基线 values）
    data.set(
      key,
      JSON.stringify({
        values: serializeValues(formOf(snapshot(header({ memo: '甲草稿备注' }), ['l1', 'l2'], {
          l1: line(),
          l2: line({ contractNo: 'HT-1', batchId: 'b1', grade: 'A', plannedWeightTonnes: 3 }),
        }))),
        time,
        base: { revision: 3, digest: 'a'.repeat(64), lineIds: ['l1', 'l2'], values: binding.baseValues },
      }),
    );
    const v2 = readDraft(key);
    assert.ok(v2?.base);
    assert.equal(v2.base.revision, 3);
    assert.equal(v2.base.digest, 'a'.repeat(64));
    assert.deepEqual(v2.base.lineIds, ['l1', 'l2']);
    assert.equal(v2.base.values, binding.baseValues);
    assert.equal(snapshotFromFormValues(v2.base ? (JSON.parse(v2.base.values) as Record<string, unknown>) : {}, v2.base?.lineIds ?? []).lines.l2?.batchId, 'b1');
    // 旧草稿（无 base）：仍可读取，且 base 为 undefined。
    const legacy = JSON.stringify({ values: serializeValues(baseline), time });
    data.set(key, legacy);
    const old = readDraft(key);
    assert.equal(old?.base, undefined);
    assert.equal(old?.values, JSON.parse(legacy).values);
    // base 损坏 → 视为无版本依据（不自动恢复）。
    data.set(key, JSON.stringify({ values: JSON.stringify(baseline), time, base: { revision: 'x', digest: '', lineIds: [], values: '{}' } }));
    assert.equal(readDraft(key)?.base, undefined);
  } finally {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete (globalThis as { localStorage?: unknown }).localStorage;
  }
  void baseline;
});
