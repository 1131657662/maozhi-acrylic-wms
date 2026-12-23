import assert from 'node:assert/strict';
import test from 'node:test';
import type { CatalogLookupResult } from '@wms/contracts';
import { candidateCopy } from '../src/features/catalog/candidate-copy';
import { catalogPageCopy } from '../src/features/catalog/page-copy';
import { catalogQueryCopy } from '../src/features/catalog/query-copy';
import {
  catalogCanWrite,
  catalogCandidateBaseState,
  catalogCandidateInProgress,
  catalogLookupVersionMatches,
  catalogVersionMatches,
  catalogWriteBlockedReason,
  deriveCatalogGateState,
  deriveCatalogLookupState,
  validateCatalogBarcode,
} from '../src/features/catalog/catalog-query-state';
import {
  catalogEntryScanState,
  catalogGroupStatusLabel,
  catalogMappingStatusLabel,
  catalogStatusPresentation,
  catalogHandoffTimeLabel,
  catalogPublishKindLabel,
  catalogTraceRangeLabel,
  catalogTraceVersionLabel,
  catalogWorkflowStageLabel,
  formatCatalogWeight,
} from '../src/features/catalog/query-display';
import { catalogLookupUsability, catalogLookupUsable } from '../src/features/catalog/lookup-usable';
import { catalogManageSearch, resolveCatalogManageSection } from '../src/features/catalog/manage-sections';

const overview = {
  current: { versionId: 11 },
  revision: 4,
};

const hitData: CatalogLookupResult = {
  found: true,
  barcode: '003A0001598',
  version: { versionId: 11, status: 'published', revision: 4 },
  entry: { sourceSpec: 'H815B FIBER', weightGrams: 300000 },
  ownerCode: 'OWNER-A',
  attribution: 'unmapped',
  product: null,
};

const missData: CatalogLookupResult = {
  found: false,
  barcode: 'ABSENT',
  version: { versionId: 11, status: 'published', revision: 4 },
  entry: null,
  ownerCode: 'OWNER-A',
  otherOwner: false,
};

const otherOwnerData: CatalogLookupResult = {
  found: false,
  barcode: 'OTHER',
  version: { versionId: 11, status: 'published', revision: 4 },
  entry: null,
  ownerCode: 'OWNER-A',
  otherOwner: true,
};

const baseLookupState = {
  draft: '003A0001598',
  submitted: '003A0001598',
  dirty: false,
  inputError: null,
  fetching: false,
  failed: false,
  data: hitData,
  versionMatches: true,
};

test('catalog version compatibility requires versionId, revision and owner', () => {
  assert.equal(catalogVersionMatches({ versionId: 11, revision: 4 }, overview), true);
  assert.equal(catalogVersionMatches({ versionId: 11, revision: 3 }, overview), false);
  assert.equal(catalogVersionMatches({ versionId: 10, revision: 4 }, overview), false);
  assert.equal(catalogVersionMatches({ versionId: 11, revision: 4 }, { ...overview, current: null }), false);
  assert.equal(catalogVersionMatches(null, overview), false);
  assert.equal(catalogLookupVersionMatches(hitData, overview, 'OWNER-A'), true);
  assert.equal(catalogLookupVersionMatches(hitData, overview, 'OWNER-B'), false);
  assert.equal(catalogLookupVersionMatches({ ...hitData, ownerCode: null }, overview, 'OWNER-A'), false);
});

test('validateCatalogBarcode trims only and rejects >80 without truncation', () => {
  const trimmed = validateCatalogBarcode('  003A0001598  ');
  assert.deepEqual(trimmed, { value: '003A0001598', error: null });
  const max = validateCatalogBarcode('A'.repeat(80));
  assert.equal(max.error, null);
  assert.equal(max.value.length, 80);
  const over = validateCatalogBarcode('A'.repeat(81));
  assert.match(over.error ?? '', /完整码最长 80 位/);
  assert.match(over.error ?? '', /当前 81 位/);
  assert.match(over.error ?? '', /未查询/);
  assert.equal(over.value.length, 81);
});

test('lookup state machine hides stale results on draft/error/conflict/loading', () => {
  assert.equal(catalogLookupView({ ...baseLookupState, hasCurrent: false }), 'unpublished');
  assert.equal(catalogLookupView(baseLookupState), 'hit');
  assert.equal(catalogLookupView({ ...baseLookupState, draft: 'NEW-CODE', dirty: true }), 'dirty');
  assert.equal(catalogLookupView({ ...baseLookupState, draft: 'NEW-CODE' }), 'dirty');
  assert.equal(
    catalogLookupView({ ...baseLookupState, draft: '', submitted: '', dirty: false, data: undefined }),
    'idle',
  );
  assert.equal(
    catalogLookupView({
      ...baseLookupState,
      draft: 'A'.repeat(81),
      inputError: catalogQueryCopy.lookupTooLong(80, 81),
    }),
    'invalid',
  );
  assert.equal(catalogLookupView({ ...baseLookupState, fetching: true }), 'loading');
  assert.equal(catalogLookupView({ ...baseLookupState, failed: true }), 'error');
  assert.equal(catalogLookupView({ ...baseLookupState, versionMatches: false }), 'conflict');
  assert.equal(catalogLookupView({ ...baseLookupState, data: missData }), 'miss');
  assert.equal(catalogLookupView({ ...baseLookupState, data: otherOwnerData }), 'other-owner');
  assert.equal(catalogLookupView({ ...baseLookupState, data: undefined, fetching: false }), 'loading');
});

test('gate tri-state never reports allowed without verified overview', () => {
  assert.equal(
    deriveCatalogGateState({ hasOverview: true, isLoading: false, isError: false, allowed: true }),
    'allowed',
  );
  assert.equal(
    deriveCatalogGateState({ hasOverview: true, isLoading: false, isError: false, allowed: false }),
    'blocked',
  );
  assert.equal(deriveCatalogGateState({ hasOverview: false, isLoading: true, isError: false }), 'loading');
  assert.equal(deriveCatalogGateState({ hasOverview: false, isLoading: false, isError: false }), 'unverified');
  assert.equal(
    deriveCatalogGateState({ hasOverview: true, isLoading: false, isError: true, allowed: true }),
    'unverified',
  );
});

test('A-01 write guard requires verified overview, owner, catalog and gate', () => {
  const allowed = { ownerActive: true, ownerCatalogEnabled: true, gate: { allowed: true, reasons: [] } };
  assert.equal(catalogCanWrite(allowed, true), true);
  assert.equal(catalogWriteBlockedReason(allowed, true), null);
  assert.match(catalogWriteBlockedReason(allowed, false) ?? '', /尚未核实/);
  assert.match(
    catalogWriteBlockedReason({ ...allowed, ownerActive: false }, true) ?? '',
    /货主已停用/,
  );
  assert.match(
    catalogWriteBlockedReason({ ...allowed, ownerCatalogEnabled: false }, true) ?? '',
    /已关闭条码目录/,
  );
  assert.match(
    catalogWriteBlockedReason(
      { ...allowed, gate: { allowed: false, reasons: ['旧协议请求 1 次'] } },
      true,
    ) ?? '',
    /旧协议请求 1 次/,
  );
  assert.match(
    catalogWriteBlockedReason({ ...allowed, gate: { allowed: false, reasons: [] } }, true) ?? '',
    /发布检查未通过/,
  );
});

test('trace labels distinguish owner versions and keep legacy semantics', () => {
  assert.equal(catalogTraceVersionLabel({ versionId: 9, ownerVersionNo: 2 }, true), 'v2');
  assert.equal(catalogTraceVersionLabel({ versionId: 9, ownerVersionNo: null }, true), '版本号待核实');
  assert.equal(catalogTraceVersionLabel({ versionId: 9, ownerVersionNo: null }, false), '第 9 版');
  assert.equal(
    catalogTraceRangeLabel('first', { versionId: 9, ownerVersionNo: 1 }, true),
    '首次出现 · v1',
  );
  assert.equal(
    catalogTraceRangeLabel('last', { versionId: 9, ownerVersionNo: null }, true),
    '最近出现 · 版本号待核实',
  );
  assert.equal(catalogTraceRangeLabel('last', { versionId: 9, ownerVersionNo: null }, false), '最近出现 · 第 9 版');
  assert.equal(catalogStatusPresentation('validated').label, '待发布');
  assert.equal(catalogStatusPresentation('abandoned').label, '已放弃');
  assert.equal(catalogStatusPresentation('published').label, '已发布');
});

test('weights use three-decimal kilograms; M-01 labels are visible in copy', () => {
  assert.equal(formatCatalogWeight(300000), '300.000 千克');
  assert.equal(formatCatalogWeight(302500), '302.500 千克');
  assert.equal(catalogPageCopy.inventoryHintTitle, '只用于扫码查重量，不参与库存');
  assert.match(catalogPageCopy.inventoryHint, /不会登记装车扫码，也不会扣库存/);
  assert.match(catalogPageCopy.inventoryHint, /条码从目录中移除，不代表货物已出库/);
  assert.match(catalogQueryCopy.lookupInputHint, /不截短或按开头猜商品/);
  assert.match(catalogQueryCopy.lookupUnmapped, /仅资料/);
  assert.match(catalogQueryCopy.lookupUnmapped, /不能作为有效扫码项/);
  assert.match(catalogQueryCopy.lookupInputHint, /该货主的规则分组/);
  assert.match(catalogQueryCopy.lookupInputHint, /不能计入装车清单/);
  assert.match(catalogQueryCopy.searchMappingHint, /来源商品组/);
  assert.match(catalogQueryCopy.searchMappingHint, /不能作为有效扫码项/);
  assert.match(candidateCopy.mappedHint, /不按条码前缀推断商品/);
  assert.match(candidateCopy.mappedHint, /不自动创建商品或批次/);
  assert.match(candidateCopy.mappedHint, /不能作为有效扫码项/);
  assert.match(catalogPageCopy.manageDescription, /不继承旧归属/);
  assert.match(catalogPageCopy.manageDescription, /来源商品组/);
  assert.match(catalogPageCopy.manageDescription, /不能作为有效扫码项/);
  assert.match(catalogPageCopy.copiedCandidate, /不继承/);
  assert.match(candidateCopy.evidence, /本货主候选交接证据/);
  assert.match(candidateCopy.publishNotChangingQuery, /候选不会改变当前查询/);
  assert.match(candidateCopy.publishBaseChanged, /基准版本已变化/);
});

test('candidate base label uses baseVersionId + baseRevision and hides internal ids', () => {
  const base = {
    currentVersion: { versionId: 11, ownerVersionNo: 2 },
    overviewRevision: 4,
    initialLabel: '无（初始空目录）',
    unknownLabel: '基准版本待核实',
  };
  assert.deepEqual(
    catalogCandidateBaseState({ ...base, baseVersionId: 11, baseRevision: 4 }),
    { matches: true, label: 'v2' },
  );
  // 版本号相同、revision 不同：不得显示当前 vN（F-04）。
  assert.deepEqual(
    catalogCandidateBaseState({ ...base, baseVersionId: 11, baseRevision: 3 }),
    { matches: false, label: '基准版本待核实' },
  );
  assert.deepEqual(
    catalogCandidateBaseState({
      ...base,
      currentVersion: null,
      overviewRevision: 0,
      baseVersionId: null,
      baseRevision: 0,
    }),
    { matches: true, label: '无（初始空目录）' },
  );
  assert.deepEqual(
    catalogCandidateBaseState({ ...base, baseVersionId: 10, baseRevision: 4 }),
    { matches: false, label: '基准版本待核实' },
  );
  assert.deepEqual(
    catalogCandidateBaseState({ ...base, currentVersion: null, baseVersionId: 11, baseRevision: 4 }),
    { matches: false, label: '基准版本待核实' },
  );
});

test('top candidate-in-progress tag only for validated non-current candidates', () => {
  assert.equal(catalogCandidateInProgress({ versionId: 12, status: 'validated' }, 11), true);
  assert.equal(catalogCandidateInProgress({ versionId: 11, status: 'validated' }, 11), false);
  assert.equal(catalogCandidateInProgress({ versionId: 12, status: 'published' }, 11), false);
  assert.equal(catalogCandidateInProgress({ versionId: 12, status: 'abandoned' }, 11), false);
  assert.equal(catalogCandidateInProgress(null, 11), false);
});

test('handoff ISO time labels render Asia/Shanghai without 8h drift or Invalid Date', () => {
  // T2 t24 负责把旧 UTC 库文本归一为 ISO；Web 直接 listTime，UTC 10:00 显示 18:00。
  assert.equal(catalogHandoffTimeLabel('2026-12-17T10:00:00.000Z'), '2026-12-17 18:00:00');
  assert.equal(catalogHandoffTimeLabel('2026-12-17T18:00:00.000+08:00'), '2026-12-17 18:00:00');
  assert.equal(catalogHandoffTimeLabel('not-a-date'), '时间待核实');
  assert.equal(catalogHandoffTimeLabel(''), '—');
  assert.equal(catalogHandoffTimeLabel(null), '—');
});

function catalogLookupView(input: Parameters<typeof deriveCatalogLookupState>[0]) {
  return deriveCatalogLookupState(input);
}

test('P24 unmapped lookup never becomes a usable scan item', () => {
  const mapped: CatalogLookupResult = {
    ...hitData,
    found: true,
    attribution: 'catalog',
    product: { id: '00000000-0000-4000-8000-000000000001', name: '商品甲', model: 'M1', externalCode: 'P-01', active: true },
    mappingStatus: 'mapped',
  };
  const unmapped: CatalogLookupResult = {
    ...hitData,
    found: true,
    attribution: 'unmapped',
    product: null,
    mappingStatus: 'unmapped',
  };
  const invalid: CatalogLookupResult = { ...mapped, mappingStatus: 'invalid' };
  assert.equal(catalogLookupUsability(mapped), 'usable');
  assert.equal(catalogLookupUsable(mapped), true);
  assert.equal(catalogLookupUsability(unmapped), 'unmapped');
  assert.equal(catalogLookupUsable(unmapped), false);
  assert.equal(catalogLookupUsable(invalid), false);
  assert.equal(catalogLookupUsability(invalid), 'unavailable');
  assert.equal(catalogLookupUsability({ ...mapped, product: null }), 'unavailable');
  assert.equal(catalogLookupUsability(missData), 'not-found');
  assert.equal(catalogLookupUsability(undefined), 'unavailable');
});

test('P24 manage section URL keeps owner, defaults to import, and clears on return', () => {
  assert.equal(resolveCatalogManageSection('groups'), 'groups');
  assert.equal(resolveCatalogManageSection('unknown'), 'import');
  assert.equal(resolveCatalogManageSection(null), 'import');
  const opened = catalogManageSearch('owner=OWNER-A&manage=1&section=groups', { open: true, section: 'template' });
  assert.equal(opened.get('owner'), 'OWNER-A');
  assert.equal(opened.get('manage'), '1');
  assert.equal(opened.get('section'), 'template');
  const closed = catalogManageSearch(opened, { open: false });
  assert.equal(closed.get('owner'), 'OWNER-A');
  assert.equal(closed.get('manage'), null);
  assert.equal(closed.get('section'), null);
});

test('P24 publish state, mapping, scan and workflow labels are Chinese, not color-only', () => {
  assert.equal(catalogPublishKindLabel('reference'), '参考资料目录');
  assert.equal(catalogPublishKindLabel('scan_ready'), '商品扫码可用');
  assert.equal(catalogPublishKindLabel(null), '发布态待核实');
  assert.equal(catalogMappingStatusLabel('mapped'), '已映射');
  assert.equal(catalogMappingStatusLabel('unmapped'), '未映射');
  assert.equal(catalogMappingStatusLabel('invalid'), '对应失效');
  assert.equal(catalogMappingStatusLabel('ambiguous'), '可能对应多个商品，需核对');
  assert.equal(catalogMappingStatusLabel(undefined), '对应待核实');
  assert.equal(catalogEntryScanState('mapped').label, '可作为有效扫码项');
  assert.equal(catalogEntryScanState('unmapped').label, '仅资料，不能作为有效扫码项');
  assert.equal(catalogEntryScanState('invalid').label, '仅资料，不能作为有效扫码项');
  assert.equal(catalogEntryScanState(undefined).label, '扫码可用性待核实');
  assert.equal(catalogWorkflowStageLabel('awaiting_mapping'), '待对应商品');
  assert.equal(catalogWorkflowStageLabel('submitted'), '已提交管理员');
  assert.equal(catalogWorkflowStageLabel('stale'), '已过期（需重新核对）');
  assert.equal(catalogGroupStatusLabel('unique_candidate'), '首次唯一候选');
  assert.equal(catalogGroupStatusLabel('conflict'), '归属冲突');
  assert.equal(catalogGroupStatusLabel('invalid'), '对应失效');
  assert.match(catalogPageCopy.manageDescription, /来源商品组/);
  assert.match(catalogPageCopy.operatorHint, /仓管员/);
});
