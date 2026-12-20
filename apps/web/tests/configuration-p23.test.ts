import { strict as assert } from 'node:assert';
import test from 'node:test';
import { MASTER_OPTION_LEGACY_ACTION_MAX, type MasterOptionLegacyValue, type NumberingRule } from '@wms/contracts';
import { ApiError } from '../src/api/errors';
import { numberingRulesCopy } from '../src/features/configuration/copy';
import {
  formatBusinessDate,
  numberingDateKey,
  numberingPreviewState,
  sharedNumberingRules,
  sortNumberingRules,
} from '../src/features/configuration/numbering-state';
import {
  buildLegacyPlan,
  classifyLegacyFailure,
  firstLegacyIssueIndex,
  hasLegacyChanges,
  legacyChangeCount,
  legacyIssuesFromPreview,
  legacyLimitExceeded,
  legacyRowKey,
  type LegacyActionMap,
} from '../src/features/master-data/dictionaries/state';
import { customFieldCopy } from '../src/features/master-data/custom-fields/copy';
import {
  customFieldDataFormat,
  customFieldDecimalDetail,
  customFieldRuleLabels,
  customFieldUnitDetail,
} from '../src/features/master-data/custom-fields/display';
import {
  canonicalCustomFieldSearch,
  hasCustomFieldFilters,
  pageOutOfRange,
  parseCustomFieldSearch,
  writeCustomFieldSearch,
} from '../src/features/master-data/custom-fields/url-state';

const UNIT_ROW: MasterOptionLegacyValue = {
  type: 'unit',
  value: '千克',
  usageCount: 2,
  optionId: '11111111-1111-4111-8111-111111111111',
  optionActive: true,
};
const COLOR_ROW: MasterOptionLegacyValue = {
  type: 'package_color',
  value: '白',
  usageCount: 1,
  optionId: null,
  optionActive: null,
};
const ITEMS = [UNIT_ROW, COLOR_ROW];

test('P23-02 映射初始全保留、计划只含非保留动作、1000 上限', () => {
  const actions: LegacyActionMap = {};
  assert.equal(hasLegacyChanges(ITEMS, actions), false);
  assert.deepEqual(buildLegacyPlan(ITEMS, actions), []);
  assert.equal(legacyChangeCount(ITEMS, actions), 0);
  // 只选一行映射 → 仅提交该行；未选的 keep 不占动作数。
  const oneMap: LegacyActionMap = {
    [legacyRowKey(UNIT_ROW)]: { action: 'map', optionId: UNIT_ROW.optionId! },
  };
  assert.deepEqual(buildLegacyPlan(ITEMS, oneMap), [
    { type: 'unit', value: '千克', action: 'map', optionId: UNIT_ROW.optionId },
  ]);
  // 映射未选目标：仍表达为 map（由服务端逐项原因）；新建名称为空时回退历史值本身。
  const mapNoTarget: LegacyActionMap = { [legacyRowKey(UNIT_ROW)]: { action: 'map' } };
  assert.deepEqual(buildLegacyPlan(ITEMS, mapNoTarget), [{ type: 'unit', value: '千克', action: 'map' }]);
  const createBlank: LegacyActionMap = {
    [legacyRowKey(COLOR_ROW)]: { action: 'create', newName: '   ' },
  };
  assert.deepEqual(buildLegacyPlan(ITEMS, createBlank), [
    { type: 'package_color', value: '白', action: 'create', newName: '白' },
  ]);
  assert.equal(legacyLimitExceeded(MASTER_OPTION_LEGACY_ACTION_MAX), false);
  assert.equal(legacyLimitExceeded(MASTER_OPTION_LEGACY_ACTION_MAX + 1), true);
});

test('P23-02 逐项原因、跨页定位与 409/413/422 区分', () => {
  const issues = legacyIssuesFromPreview({
    items: [
      { type: 'unit', value: '千克', valid: false, message: '目标字典项已停用' },
      { type: 'package_color', value: '白', valid: true },
    ],
  });
  assert.deepEqual(issues, { [`unit\u0000千克`]: '目标字典项已停用' });
  assert.equal(firstLegacyIssueIndex([UNIT_ROW, COLOR_ROW], issues), 0);
  const many = Array.from({ length: 21 }, (_, index) => ({
    type: 'unit' as const,
    value: `v${index}`,
    usageCount: 1,
    optionId: null,
    optionActive: null,
  }));
  const lateIssue = { [`unit\u0000v20`]: '需要修正' };
  assert.equal(firstLegacyIssueIndex(many, lateIssue), 20);

  const notReady = classifyLegacyFailure(
    new ApiError('数据库未应用 P11 迁移（058），业务字典暂不可用', 409, '', null, undefined, '', {
      code: 'SCHEMA_NOT_MIGRATED',
      isWrite: true,
    }),
  );
  assert.equal(notReady.kind, 'notReady');
  assert.doesNotMatch(notReady.message, /058|迁移|数据库/);
  const conflict = classifyLegacyFailure(
    new ApiError('映射方案或影响范围已变化，请重新预览后再应用', 409, '', null, undefined, '', {
      code: 'MASTER_OPTION_PLAN_CHANGED',
      isWrite: true,
    }),
  );
  assert.equal(conflict.kind, 'conflict');
  assert.match(conflict.message, /重新预览/);
  const other409 = classifyLegacyFailure(
    new ApiError('盘点暂停中', 409, '', null, undefined, '', { code: 'WAREHOUSE_STOCKTAKE_PAUSED', isWrite: true }),
  );
  assert.equal(other409.kind, 'other');
  assert.doesNotMatch(other409.message, /影响范围已变化|该单据已被修改/);
  const payload = classifyLegacyFailure(
    new ApiError('提交内容过大，请分批提交', 413, '', null, undefined, '', { code: 'PAYLOAD_TOO_LARGE', isWrite: true }),
  );
  assert.equal(payload.kind, 'payload');
  assert.match(payload.message, /未提交/);
  assert.doesNotMatch(payload.message, /分批提交/);
  const invalid = classifyLegacyFailure(
    new ApiError('映射方案中有 1 项无效', 422, '', {
      items: [{ type: 'unit', value: '千克', message: '目标字典项已停用' }],
    }, undefined, '', { code: 'MASTER_OPTION_INVALID', isWrite: true }),
  );
  assert.equal(invalid.kind, 'invalid');
  assert.equal(invalid.items?.[0]?.message, '目标字典项已停用');
  const tooLarge = classifyLegacyFailure(
    new ApiError('存量映射一次最多处理 1000 项（本次 1001 项）', 422, '', { limit: 1000, totalItems: 1001 }, undefined, '', {
      code: 'MASTER_OPTION_PLAN_TOO_LARGE',
      isWrite: true,
    }),
  );
  assert.equal(tooLarge.kind, 'tooLarge');
});

test('P23-17 字段 URL 六参数：校验/回退/清理默认值/越界页', () => {
  const valid = new URLSearchParams(
    'tab=fields&objectType=product&dataType=number&status=active&keyword=+abc+&page=2&pageSize=50',
  );
  const parsed = parseCustomFieldSearch(valid);
  assert.deepEqual(parsed, {
    page: 2,
    pageSize: 50,
    objectType: 'product',
    dataType: 'number',
    status: 'active',
    keyword: 'abc',
  });
  // 非法值逐字段回退默认（不会抛错，也不会把非法值发给 strict 契约后端）。
  const invalid = parseCustomFieldSearch(
    new URLSearchParams(
      'tab=fields&objectType=bad&dataType=nope&status=x&keyword=' + 'x'.repeat(201) + '&page=abc&pageSize=999',
    ),
  );
  assert.deepEqual(invalid, {
    page: 1,
    pageSize: 20,
    objectType: undefined,
    dataType: undefined,
    status: 'all',
    keyword: '',
  });
  assert.equal(parseCustomFieldSearch(new URLSearchParams('page=0')).page, 1);
  assert.equal(parseCustomFieldSearch(new URLSearchParams('page=1.5')).page, 1);
  assert.equal(parseCustomFieldSearch(new URLSearchParams('page=1000001')).page, 1);
  // 默认值不落 URL；保留 tab 与未知参数；旧链接六参数被消费。
  const cleaned = canonicalCustomFieldSearch(
    new URLSearchParams('tab=fields&page=1&pageSize=20&status=all&keyword=abc&foo=bar'),
  );
  assert.equal(cleaned.changed, true);
  assert.equal(cleaned.params.toString(), 'tab=fields&foo=bar&keyword=abc');
  // 合法链接规范后稳定（不再反复重写）。
  const stable = canonicalCustomFieldSearch(new URLSearchParams('tab=fields&objectType=product&keyword=abc'));
  assert.equal(stable.changed, false);
  // 清空筛选后只留 tab=fields。
  const cleared = writeCustomFieldSearch(new URLSearchParams('tab=fields&objectType=product&keyword=abc&page=2'), {
    page: 1,
    pageSize: 20,
    status: 'all',
    keyword: '',
  });
  assert.equal(cleared.toString(), 'tab=fields');
  assert.equal(hasCustomFieldFilters({ page: 1, pageSize: 20, status: 'all', keyword: '' }), false);
  assert.equal(hasCustomFieldFilters({ page: 2, pageSize: 20, status: 'all', keyword: '' }), false);
  assert.equal(hasCustomFieldFilters({ page: 1, pageSize: 20, status: 'inactive', keyword: '' }), true);
  // 越界页码：total=21/pageSize=20 时 page=3 回退；total=0 且 page=2 回退。
  assert.equal(pageOutOfRange({ page: 2, pageSize: 20 }, 21), false);
  assert.equal(pageOutOfRange({ page: 3, pageSize: 20 }, 21), true);
  assert.equal(pageOutOfRange({ page: 2, pageSize: 20 }, 0), true);
  assert.equal(pageOutOfRange({ page: 1, pageSize: 20 }, 0), false);
});

test('P23-17 字段格式与精度：0 位与未设置分开、非数字不适用、三规则显式文本', () => {
  const base = {
    objectType: 'product' as const,
    fieldKey: 'dtex',
    label: '旦数',
    dataType: 'number' as const,
    options: [],
    required: false,
    searchable: false,
    exportable: false,
  };
  assert.equal(
    customFieldDataFormat({ dataType: 'number', unit: 'dtex', decimalPlaces: 0, options: [] }),
    '数字 · dtex · 0 位小数',
  );
  assert.equal(
    customFieldDataFormat({ dataType: 'number', unit: null, decimalPlaces: null, options: [] }),
    '数字 · 单位未设 · 小数位未设',
  );
  assert.equal(
    customFieldDataFormat({ dataType: 'number', unit: 'kg', decimalPlaces: 2, options: [] }),
    '数字 · kg · 2 位小数',
  );
  assert.equal(
    customFieldDataFormat({ dataType: 'select', unit: null, decimalPlaces: null, options: ['A', 'B'] }),
    '下拉 · 2 项',
  );
  assert.equal(customFieldDataFormat({ dataType: 'text', unit: null, decimalPlaces: null, options: [] }), '文本');
  assert.equal(customFieldDecimalDetail({ dataType: 'number', decimalPlaces: 0 }), '0 位（整数）');
  assert.equal(customFieldDecimalDetail({ dataType: 'number', decimalPlaces: null }), '未设置');
  assert.equal(customFieldDecimalDetail({ dataType: 'text', decimalPlaces: null }), '不适用');
  assert.equal(customFieldUnitDetail({ dataType: 'number', unit: null }), '未设置');
  assert.equal(customFieldUnitDetail({ dataType: 'text', unit: null }), '不适用');
  assert.deepEqual(customFieldRuleLabels(base), {
    required: '非必填',
    searchable: '不可搜索',
    exportable: '不可导出',
  });
  // 空态/规则文案集中在 copy，不引导无权限角色点击新增（operator 文案不含“新增字段”）。
  assert.equal(customFieldCopy.emptyOperatorHint.includes('新增字段'), false);
  assert.match(customFieldCopy.businessNote, /更新时间在行详情查看/);
});

function rule(overrides: Partial<NumberingRule> = {}): NumberingRule {
  return {
    kind: 'inbound',
    prefix: 'RK',
    width: 3,
    version: 0,
    dateKey: '20261217',
    timeZone: 'Asia/Shanghai',
    preview: 'RK-20261217-001',
    previewError: null,
    ...overrides,
  };
}

test('P23-17 编号：dateKey 日期、共用规则合并、未占用/不可预览、去 B10', () => {
  const rules = [
    rule({ kind: 'correction', prefix: 'GZ', preview: 'GZ-20261217-001' }),
    rule({ kind: 'outbound', prefix: 'CK', preview: null, previewError: '编号容量已用尽，需计划重编' }),
    rule({ kind: 'inbound' }),
  ];
  const sorted = sortNumberingRules(rules);
  assert.deepEqual(
    sorted.map((item) => item.kind),
    ['inbound', 'outbound', 'correction'],
  );
  assert.equal(formatBusinessDate('20261217'), '2026 年 12 月 17 日');
  assert.equal(formatBusinessDate('bad'), 'bad');
  assert.equal(numberingDateKey(sorted), '20261217');
  assert.deepEqual(sharedNumberingRules(sorted), { dateKey: '20261217', width: 3, timeZone: 'Asia/Shanghai' });
  assert.equal(numberingPreviewState(sorted[0]!), 'unreserved');
  assert.equal(numberingPreviewState(sorted[1]!), 'unavailable');
  // 三类日期不一致 → 不合并，日期返回 null（不猜日期）。
  const mixed = [
    rule({ kind: 'inbound', dateKey: '20261216' }),
    rule({ kind: 'outbound', prefix: 'CK', dateKey: '20261217' }),
    rule({ kind: 'correction', prefix: 'GZ', dateKey: '20261217' }),
  ];
  assert.equal(numberingDateKey(mixed), null);
  assert.equal(sharedNumberingRules(mixed), null);
  assert.equal(sharedNumberingRules(sorted.slice(0, 2)), null);
  // 用户可见文案：无内部批号 B10；状态区分“未占用/不可预览”；盘点单独立编号。
  assert.equal(JSON.stringify(numberingRulesCopy).includes('B10'), false);
  assert.equal(numberingRulesCopy.unreserved, '未占用');
  assert.equal(numberingRulesCopy.unavailable, '不可预览');
  assert.match(numberingRulesCopy.note, /盘点单独立编号/);
});
