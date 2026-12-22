import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  stockCellSelectionKey,
  type StockCellKey,
  type WebStockImageResult,
  type WebStockImageRow,
  type WebStockQueryRow,
} from '@wms/contracts';
import {
  buildOnlySelectedParams,
  enterOnlySelectedLocation,
  fetchAllRecheckRows,
  groupSelectionForCompare,
  isOnlySelectedHistoryExit,
  isOnlySelectedReturn,
  normalizeSelectedRows,
  normalizeOnlySelectedScroll,
  onlySelectedRouteKey,
  recheckStockSelectionWith,
  restoreOnlySelectedLocation,
  rowsToSelection,
  selectionAsOfCells,
  selectionCells,
  selectionCovers,
  selectionKey,
  selectionSummary,
  selectedCellForRow,
  toSelectedRow,
  type RecheckFetcher,
  type SelectedStockRow,
} from '../src/features/stock/selection-model';
import { customerImageGuard } from '../src/features/stock/customer-image-state';
import { asOfCellsState } from '../src/features/stock/as-of-cells-state';
import { stockDetailLedgerHref, stockLedgerEvidenceHref } from '../src/features/stock/ledger-links';
import { stockPageCopy } from '../src/features/stock/stock-copy';
import { stockDetailCopy } from '../src/features/stock/stock-detail-copy';
import { overviewCopy } from '../src/features/stock/overview-copy';
import { asOfSortField } from '../src/features/stock/as-of-keys';
import { stocktakeBucketCopy, signedTonnes as stocktakeSignedTonnes } from '../src/features/stocktake/bucket-copy';
import { signedPackages as cycleSignedPackages, signedTonnes as cycleSignedTonnes } from '../src/features/cycle-count/copy';

const qty = (packages: number, weightGrams: number) => ({ packages, weightGrams });

function queryRow(overrides: Record<string, unknown> = {}): WebStockQueryRow {
  const packages = Number(overrides.packages ?? 10);
  const weightGrams = Number(overrides.weightGrams ?? 3_000_000);
  const onHand = qty(packages, weightGrams);
  const zero = qty(0, 0);
  return {
    id: String(overrides.id ?? 'row-1'),
    source: 'inventory',
    sourceKind: 'aggregate',
    warehouseCode: 'W1',
    warehouseName: '龙山库',
    ownerCode: 'S1',
    ownerName: '加成',
    productCode: 'P1',
    productName: '腈纶短纤',
    productModel: '1.2dtex*38mm',
    lastMovementAt: null,
    packages,
    weightGrams,
    onHand,
    bucket: { pieces: 0, weightGrams: 0, onHand: zero },
    total: onHand,
    pending: qty(0, 0),
    available: onHand,
    layers: {
      aggregate: { onHand, pending: zero, available: onHand },
      bucket: { pieces: 0, weightGrams: 0, pending: zero, available: zero, onHand: zero },
    },
    agingBuckets: [0, 0, 0, 0, 0],
    unagingGrams: 0,
    firstInboundAt: null,
    ...overrides,
  } as unknown as WebStockQueryRow;
}

function bucketRow(overrides: Record<string, unknown> = {}): WebStockQueryRow {
  const pieces = Number(overrides.packages ?? 5);
  const weightGrams = Number(overrides.weightGrams ?? 1_000_000);
  return queryRow({
    id: 'bucket-row',
    packages: pieces,
    weightGrams,
    inventoryLayer: 'bucket',
    pendingUnknown: true,
    availableUnknown: true,
    pendingAllocation: 'unallocated',
    pending: qty(0, 0),
    available: qty(pieces, weightGrams),
    hasGap: false,
    ...overrides,
  });
}

function imageRow(overrides: Partial<WebStockImageRow> = {}): WebStockImageRow {
  return {
    ownerCode: 'S1',
    ownerName: '加成',
    productCode: 'P1',
    productName: '腈纶短纤',
    productModel: null,
    warehouseCode: 'W1',
    warehouseName: '龙山库',
    batchNo: null,
    grade: null,
    pieceWeightGrams: null,
    inventoryLayer: null,
    packages: 10,
    weightGrams: 3_000_000,
    onHand: qty(10, 3_000_000),
    pending: qty(0, 0),
    available: qty(10, 3_000_000),
    zeroStock: false,
    hasGap: false,
    fields: {},
    ...overrides,
  };
}

function imageResult(overrides: Partial<WebStockImageResult> = {}): WebStockImageResult {
  return {
    asOf: '2026-12-15T00:00:00.000Z',
    watermark: 'a'.repeat(64),
    owner: { ownerCode: 'S1', ownerName: '加成' },
    layer: 'all',
    split: 'product',
    stockBasis: 'available',
    fields: [],
    rowCount: 1,
    total: 1,
    truncated: false,
    batchWarning: null,
    hasGap: false,
    gap: { hasGap: false, warehouseCount: 0, cellCount: 0, packages: 0, weightGrams: 0 },
    blocked: false,
    blockReason: null,
    rows: [imageRow()],
    ...overrides,
  };
}

const guardOptions = {
  basis: 'available' as const,
  layer: 'all' as const,
  split: 'product',
  selectedMode: false,
  rangeEmpty: false,
  cellsTooMany: false,
  cellsCount: 0,
  ambiguousCount: 0,
  actualHeight: 100,
  maxHeight: 30_000,
};

test('P20 S01/S09/N03：选择保存完整精确身份，split=batch 只带所选批次', () => {
  const normal = queryRow({ id: 'whole' });
  const wholeRow = toSelectedRow(normal, 'all');
  assert.equal(wholeRow.key, stockCellSelectionKey({ ownerCode: 'S1', warehouseCode: 'W1', productCode: 'P1' }));
  assert.equal(selectionKey(normal, 'all'), JSON.stringify(['S1', 'W1', 'P1']));
  assert.deepEqual(selectionCells([wholeRow]), [{ ownerCode: 'S1', warehouseCode: 'W1', productCode: 'P1' }]);

  const b1 = bucketRow({ id: 'b1', batchNo: 'B1', grade: 'A', packages: 5, weightGrams: 1_000_000 });
  const b2 = bucketRow({ id: 'b2', batchNo: 'B2', grade: 'A', packages: 7, weightGrams: 1_400_000 });
  const splitBatch = toSelectedRow(
    bucketRow({ id: 'split-b1', batchNo: 'B1', grade: undefined, pendingUnknown: true }),
    'all',
  );
  assert.deepEqual(splitBatch.cell, {
    ownerCode: 'S1',
    warehouseCode: 'W1',
    productCode: 'P1',
    inventoryLayer: 'bucket',
    batchNo: 'B1',
  });
  assert.equal(splitBatch.pendingUnknown, true);
  assert.equal(splitBatch.availableUnknown, true);
  assert.notEqual(splitBatch.key, stockCellSelectionKey({ ownerCode: 'S1', warehouseCode: 'W1', productCode: 'P1' }));

  const b1Grade = toSelectedRow(bucketRow({ id: 'b1a', batchNo: 'B1', grade: 'B1A', pieceWeightGrams: 331_400 }), 'all');
  assert.equal(b1Grade.cell.inventoryLayer, 'bucket');
  assert.equal(b1Grade.cell.batchNo, 'B1');
  assert.equal(b1Grade.cell.grade, 'B1A');
  assert.equal(b1Grade.cell.pieceWeightGrams, 331_400);

  // 只选 B1 时 cells 不含未选 B2 / 整 cell 三元组。
  const selected = rowsToSelection([bucketRow({ id: 'only-b1', batchNo: 'B1', grade: undefined })], 'all');
  const cells = selectionCells(selected);
  assert.equal(cells.length, 1);
  assert.equal(cells[0]!.batchNo, 'B1');
  assert.equal(cells[0]!.inventoryLayer, 'bucket');
  assert.equal(JSON.stringify(cells).includes('"B2"'), false);

  // 桶行/层选择与整款三元组键互不碰撞。
  assert.notEqual(selectionKey(b1, 'all'), selectionKey(b2, 'all'));
  assert.notEqual(selectionKey(b1, 'all'), selectionKey(normal, 'all'));
  // 非 split 行的层选择保留层身份，不当作整格。
  const bucketLayerRow = queryRow({ id: 'layer-bucket', inventoryLayer: undefined });
  assert.equal(selectedCellForRow(bucketLayerRow, 'bucket').inventoryLayer, 'bucket');
  assert.equal(selectedCellForRow(bucketLayerRow, 'aggregate').inventoryLayer, 'aggregate');
  assert.equal(selectedCellForRow(queryRow({ id: 'all-layer' }), 'all').inventoryLayer, undefined);
});

test('P20 S01/S09/N03：跨 split/层重叠按包含关系收敛，不重复累计', () => {
  const wholeCell: StockCellKey = { ownerCode: 'S1', warehouseCode: 'W1', productCode: 'P1' };
  const bucketOnly: StockCellKey = {
    ownerCode: 'S1',
    warehouseCode: 'W1',
    productCode: 'P1',
    inventoryLayer: 'bucket',
  };
  const batchB1: StockCellKey = {
    ownerCode: 'S1',
    warehouseCode: 'W1',
    productCode: 'P1',
    inventoryLayer: 'bucket',
    batchNo: 'B1',
  };
  assert.equal(selectionCovers(wholeCell, bucketOnly), true);
  assert.equal(selectionCovers(wholeCell, batchB1), true);
  assert.equal(selectionCovers(bucketOnly, batchB1), true);
  assert.equal(selectionCovers(batchB1, wholeCell), false);

  const whole = toSelectedRow(queryRow({ id: 'whole', packages: 12, weightGrams: 2_400_000 }), 'all');
  const split = rowsToSelection([bucketRow({ id: 'b1', batchNo: 'B1', packages: 5, weightGrams: 1_000_000 })], 'all');
  const merged = normalizeSelectedRows([whole, ...split]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0]!.key, whole.key);
  const summary = selectionSummary(merged);
  assert.equal(summary.lines, 1);
  assert.equal(summary.packages, 12);

  // 同身份来自不同 split/刷新来源只保留一份（最新覆盖）。
  const same = normalizeSelectedRows([
    toSelectedRow(bucketRow({ id: 'a', batchNo: 'B1', grade: 'A' }), 'all'),
    toSelectedRow(bucketRow({ id: 'b', batchNo: 'B1', grade: 'A', packages: 9 }), 'all'),
  ]);
  assert.equal(same.length, 1);
  assert.equal(same[0]!.packages, 9);
});

test('P20 S03：未知待发/可发不按 0 计，并排任一未知即未知', () => {
  const unknown = toSelectedRow(bucketRow({ id: 'u', batchNo: 'B1', grade: undefined }), 'all');
  const known = toSelectedRow(queryRow({ id: 'k', packages: 3, weightGrams: 900_000 }), 'all');
  assert.equal(unknown.pendingUnknown, true);
  assert.equal(unknown.availableUnknown, true);
  assert.equal(known.pendingUnknown, false);
  assert.equal(known.availableUnknown, false);

  const summary = selectionSummary([unknown, known]);
  assert.equal(summary.pendingUnknown, true);
  assert.equal(summary.availableUnknown, true);

  const mixed = groupSelectionForCompare([unknown, known]);
  assert.equal(mixed.length, 1);
  assert.equal(mixed[0]!.pendingUnknown, true);
  assert.equal(mixed[0]!.availableUnknown, true);
  assert.equal(mixed[0]!.packages, 8);

  const allKnown = groupSelectionForCompare([known]);
  assert.equal(allKnown[0]!.pendingUnknown, false);
  assert.equal(allKnown[0]!.availableUnknown, false);
});

test('P20 S02：客户图任一仓×品格缺口或待发未知禁止可发图；一缺一余不抵销', () => {
  const gap = { hasGap: true, warehouseCount: 1, cellCount: 1, packages: 2, weightGrams: 600_000 };
  const oneGapOneSurplus = imageResult({
    hasGap: true,
    gap,
    blocked: true,
    blockReason: '存在计划缺口（1 仓有缺口），不能生成可发客户图',
    rowCount: 2,
    total: 2,
    rows: [
      imageRow({ warehouseCode: 'W1', warehouseName: '龙山库', hasGap: true, gap: qty(2, 600_000), gapWarehouseCount: 1 }),
      imageRow({ warehouseCode: 'W2', warehouseName: '海安库', packages: 10, weightGrams: 3_000_000, hasGap: false }),
    ],
  });
  const available = customerImageGuard(oneGapOneSurplus, guardOptions);
  assert.equal(available.blocked, true);
  assert.equal(available.blockCode, 'backend-blocked');
  assert.equal(available.backendBlocked, true);
  assert.equal(available.gap.hasGap, true);
  assert.equal(available.gap.warehouseCount, 1);
  assert.equal(available.gap.packages, 2);
  assert.equal(available.gapNotice, true);

  // 内部核对（在库）可展示净额，但必须明确缺口提示且不阻断在库图。
  const onHand = customerImageGuard(oneGapOneSurplus, { ...guardOptions, basis: 'onHand' });
  assert.equal(onHand.blocked, false);
  assert.equal(onHand.gapNotice, true);
  assert.equal(onHand.gap.packages, 2);

  // 待发未知（未按批分配/仅选部分桶）同样拦截可发图。
  const unknownPending = imageResult({
    blocked: true,
    blockReason: '待发/可发存在未分配未知，不能生成可发客户图',
    rows: [imageRow({ pending: null, available: null, pendingUnknown: true })],
  });
  const unknownGuard = customerImageGuard(unknownPending, guardOptions);
  assert.equal(unknownGuard.blocked, true);
  assert.equal(unknownGuard.pendingUnknown, true);
  assert.equal(unknownGuard.unknownNotice, true);
  assert.equal(customerImageGuard(unknownPending, { ...guardOptions, basis: 'onHand' }).blocked, false);

  // 批号/等级等分行按可发出图无可发依据 → 拦截。
  const batch = imageResult({ batchWarning: '按批号/等级/逐桶暂无可发分配依据' });
  assert.equal(customerImageGuard(batch, guardOptions).blockCode, 'batch');
  assert.equal(customerImageGuard(batch, { ...guardOptions, basis: 'onHand' }).blocked, false);

  // 无缺口可发图不拦截。
  const clean = imageResult({});
  assert.equal(customerImageGuard(clean, guardOptions).blocked, false);
  // 聚合层 + 批号/等级/逐桶分行不支持：显式阻止而非发 422。
  assert.equal(
    customerImageGuard(clean, { ...guardOptions, layer: 'aggregate', split: 'batch' }).blockCode,
    'layer-split',
  );

  // 精确选择有 missing/outOfScope → 阻断并提示，不静默忽略。
  const selectionIssue = imageResult({
    selection: { requested: 2, matched: 1, missing: ['m1'], outOfScope: ['o1'], zeroStockCount: 0 },
  });
  const selectionGuard = customerImageGuard(selectionIssue, { ...guardOptions, selectedMode: true });
  assert.equal(selectionGuard.blocked, true);
  assert.equal(selectionGuard.blockCode, 'selection');
  assert.deepEqual(selectionGuard.selectionIssue, { missing: 1, outOfScope: 1 });
});

test('P20 S04：重核分块并按 total 循环取全量；201 行不误判失效；取不全阻断', async () => {
  // 单 cell 在 split 下可产生 >200 行：翻页取全量。
  const pageSize = 200;
  const allRows = Array.from({ length: 201 }, (_, index) =>
    queryRow({ id: `r-${index}`, warehouseCode: `W-${index}` }),
  );
  const pageCalls: number[] = [];
  const paged: RecheckFetcher = async (params) => {
    const page = Number(params.page);
    pageCalls.push(page);
    const start = (page - 1) * pageSize;
    return {
      items: allRows.slice(start, start + pageSize),
      total: allRows.length,
    };
  };
  const collected = await fetchAllRecheckRows(
    [{ ownerCode: 'S1', warehouseCode: 'W-0', productCode: 'P1' }],
    paged,
  );
  assert.equal(collected.complete, true);
  assert.equal(collected.items.length, 201);
  assert.deepEqual(pageCalls, [1, 2]);

  // 服务端仍称有剩余但不足一页 → 取不全，调用方必须阻断而不是当作失效。
  const truncated: RecheckFetcher = async (params) => ({
    items: params.page === '1' ? allRows.slice(0, 50) : [],
    total: 500,
  });
  const partial = await fetchAllRecheckRows(
    [{ ownerCode: 'S1', warehouseCode: 'W-0', productCode: 'P1' }],
    truncated,
  );
  assert.equal(partial.complete, false);
  assert.equal(partial.items.length, 50);

  // 201 个已选精确组合分块（200 + 1）重核，不误判失效。
  const selectedRows: SelectedStockRow[] = Array.from({ length: 201 }, (_, index) =>
    toSelectedRow(queryRow({ id: `s-${index}`, warehouseCode: `W-${index}`, productCode: `P-${index}` }), 'all'),
  );
  const chunks: number[] = [];
  const fetcher: RecheckFetcher = async (params) => {
    const cells = JSON.parse(params.cells ?? '[]') as StockCellKey[];
    chunks.push(cells.length);
    const items = cells.map((cell) =>
      queryRow({
        id: `${cell.warehouseCode}-${cell.productCode}`,
        warehouseCode: cell.warehouseCode,
        productCode: cell.productCode,
      }),
    );
    return { items, total: items.length, selection: { requested: cells.length, matched: cells.length, missing: [], outOfScope: [], zeroStockCount: 0 } };
  };
  const rechecked = await recheckStockSelectionWith(selectedRows, fetcher);
  assert.equal(rechecked.incomplete, false);
  assert.equal(rechecked.rows.length, 201);
  assert.equal(rechecked.missingKeys.length, 0);
  assert.deepEqual(chunks, [200, 1]);

  // 取不全：保留原选择、不剔除任何行、不产生 missing。
  const incompleteFetcher: RecheckFetcher = async () => ({
    items: [queryRow({ id: 'one' })],
    total: 999,
  });
  const incomplete = await recheckStockSelectionWith([selectedRows[0]!], incompleteFetcher);
  assert.equal(incomplete.incomplete, true);
  assert.equal(incomplete.missingKeys.length, 0);
  assert.equal(incomplete.rows.length, 1);

  // N07：missing 与 outOfScope 分示；零库存身份保留为 matched（不当作缺失）。
  const a = toSelectedRow(queryRow({ id: 'a', productCode: 'PA' }), 'all');
  const b = toSelectedRow(queryRow({ id: 'b', productCode: 'PB' }), 'all');
  const c = toSelectedRow(queryRow({ id: 'c', productCode: 'PC' }), 'all');
  const d = toSelectedRow(queryRow({ id: 'd', productCode: 'PD', packages: 0, weightGrams: 0 }), 'all');
  const classifyFetcher: RecheckFetcher = async () => ({
    items: [
      queryRow({ id: 'a', productCode: 'PA' }),
      queryRow({ id: 'd', productCode: 'PD', packages: 0, weightGrams: 0 }),
    ],
    total: 2,
    selection: {
      requested: 4,
      matched: 2,
      missing: [b.key],
      outOfScope: [c.key],
      zeroStockCount: 1,
    },
  });
  const classified = await recheckStockSelectionWith([a, b, c, d], classifyFetcher);
  assert.deepEqual(classified.missingKeys, [b.key]);
  assert.deepEqual(classified.outOfScopeKeys, [c.key]);
  assert.deepEqual(
    classified.rows.map((row) => row.productCode),
    ['PA', 'PC', 'PD'],
  );
  assert.equal(classified.zeroStockCount, 1);
});

test('P20 S05/S07/N10：只看已选快照原子恢复，保留 split 与精确身份、分页排序真实生效', () => {
  const original = '?split=batch&page=3&pageSize=20&sortBy=packages&direction=desc&productCode=P1';
  const entered = enterOnlySelectedLocation(original);
  assert.equal(entered.snapshot, original);
  const next = new URLSearchParams(entered.next);
  assert.equal(next.get('page'), null);
  assert.equal(next.get('split'), 'batch');
  assert.equal(next.get('sortBy'), 'packages');
  assert.equal(next.get('direction'), 'desc');
  assert.equal(next.get('productCode'), 'P1');
  assert.equal(restoreOnlySelectedLocation(entered.snapshot), original);

  const splitRows = rowsToSelection(
    [
      bucketRow({ id: 'b1', batchNo: 'B1', grade: 'A', packages: 5, weightGrams: 1_000_000 }),
      bucketRow({ id: 'b2', batchNo: 'B2', grade: 'B', packages: 7, weightGrams: 1_400_000 }),
    ],
    'all',
  );
  const only = buildOnlySelectedParams(splitRows, {
    page: '2',
    pageSize: '20',
    sortBy: 'packages',
    direction: 'desc',
    split: 'batch',
  });
  assert.ok(only);
  assert.equal(only!.split, 'batch');
  assert.equal(only!.page, '2');
  assert.equal(only!.sortBy, 'packages');
  assert.equal(only!.direction, 'desc');
  const cells = JSON.parse(only!.cells) as StockCellKey[];
  assert.equal(cells.length, 2);
  assert.deepEqual(cells.map((cell) => cell.batchNo), ['B1', 'B2']);
  assert.equal(cells.every((cell) => cell.inventoryLayer === 'bucket'), true);
  assert.equal(JSON.stringify(cells).includes('"aggregate"'), false);

  // as-of 只接受三元组：精确桶选择按整款三元组去重（两个批次同一仓同款 → 1 个三元组）。
  assert.deepEqual(selectionAsOfCells(splitRows), [['S1', 'W1', 'P1']]);
  // 全部已选失效/为空时只读查询参数为 null（调用方阻断，不回退当前筛选）。
  assert.equal(buildOnlySelectedParams([], { page: '1', pageSize: '20', split: 'batch' }), null);
});

test('P20 S07/F-04：只看已选滚动快照归一与返回范围识别', () => {
  assert.deepEqual(normalizeOnlySelectedScroll({ windowY: 240, tableTop: 120 }), {
    windowY: 240,
    tableTop: 120,
  });
  // 非法/负值回退 0，不把 NaN 当作恢复目标。
  assert.deepEqual(normalizeOnlySelectedScroll({ windowY: -30, tableTop: Number.NaN }), {
    windowY: 0,
    tableTop: 0,
  });
  assert.deepEqual(normalizeOnlySelectedScroll({}), { windowY: 0, tableTop: 0 });

  const routeKey = onlySelectedRouteKey('?split=batch&page=3&pageSize=20&sortBy=packages&direction=desc&productCode=P1');
  assert.equal(routeKey, 'productCode=P1&split=batch');
  assert.equal(onlySelectedRouteKey('?split=batch&productCode=P1&page=1'), routeKey);
  const session = {
    snapshot: '?split=batch&page=3&pageSize=20&sortBy=packages&direction=desc&productCode=P1',
    routeKey,
    pathname: '/stock/query',
    scroll: { windowY: 240, tableTop: 120 },
  };
  // 返回同一范围但页码/排序不同（视图内分页或返回）仍识别为同一查询范围。
  assert.equal(isOnlySelectedReturn(session, '/stock/query', '?split=batch&productCode=P1&page=2&sortBy=weightGrams'), true);
  assert.equal(isOnlySelectedReturn(session, '/stock/query', '?split=batch&productCode=P2'), false);
  assert.equal(isOnlySelectedReturn(session, '/stock/as-of', '?split=batch&productCode=P1'), false);

  // R2-F-01：返回进入前历史条目（idx <= 基准）才退出；视图内分页/排序（idx 更大）不误退出。
  assert.equal(isOnlySelectedHistoryExit(1, 0), true);
  assert.equal(isOnlySelectedHistoryExit(1, 1), true);
  assert.equal(isOnlySelectedHistoryExit(1, 2), false);
  assert.equal(isOnlySelectedHistoryExit(1, 3), false);
  assert.equal(isOnlySelectedHistoryExit(undefined, 2), true);
  assert.equal(isOnlySelectedHistoryExit(1, undefined), true);
});

test('P20 N08：截止 cellsMeta 三态分示（失效/筛选外/无余额），不静默删除', () => {
  const cell: StockCellKey = { ownerCode: 'S1', warehouseCode: 'W1', productCode: 'P1' };
  const base = {
    requested: 4,
    matched: 2,
    absentCells: [cell],
    noBalanceCells: [cell],
    outOfScopeCells: [cell],
  };
  const state = asOfCellsState(base);
  assert.equal(state.absent, 1);
  assert.equal(state.noBalance, 1);
  assert.equal(state.outOfScope, 1);
  assert.equal(state.blocked, true);
  const noBalanceOnly = asOfCellsState({ ...base, absentCells: [], outOfScopeCells: [] });
  assert.equal(noBalanceOnly.blocked, false);
  assert.equal(noBalanceOnly.noBalance, 1);
  const outOfScopeOnly = asOfCellsState({ ...base, absentCells: [], noBalanceCells: [] });
  assert.equal(outOfScopeOnly.blocked, true);
  assert.equal(outOfScopeOnly.outOfScope, 1);
  assert.equal(asOfCellsState(undefined).hasMeta, false);
});

test('P20 S10/N05：详情→流水保留 owner/warehouse/product，evidence 链接补 owner', () => {
  const href = stockDetailLedgerHref({ owner: 'S1', warehouse: 'W1', product: 'P1' });
  const url = new URL(href, 'http://localhost');
  assert.equal(url.pathname, '/reports/stock-ledger');
  assert.equal(url.searchParams.get('owner'), 'S1');
  const warehouse =
    url.searchParams.get('warehouseCodes') ??
    url.searchParams.get('warehouseCode') ??
    url.searchParams.get('warehouse');
  const product =
    url.searchParams.get('productCode') ?? url.searchParams.get('product');
  assert.equal(warehouse, 'W1');
  assert.equal(product, 'P1');

  const evidence = stockLedgerEvidenceHref(
    '/stock/journal?warehouseCode=W1&warehouseCodes=W1&ownerCode=S1&owner=S1&productCode=P1',
  );
  const evidenceUrl = new URL(evidence, 'http://localhost');
  assert.equal(evidenceUrl.pathname, '/reports/stock-ledger');
  assert.equal(evidenceUrl.searchParams.get('owner'), 'S1');
  const evidenceWarehouse =
    evidenceUrl.searchParams.get('warehouseCodes') ??
    evidenceUrl.searchParams.get('warehouseCode') ??
    evidenceUrl.searchParams.get('warehouse');
  const evidenceProduct =
    evidenceUrl.searchParams.get('productCode') ?? evidenceUrl.searchParams.get('product');
  assert.equal(evidenceWarehouse, 'W1');
  assert.equal(evidenceProduct, 'P1');
  assert.equal(evidenceUrl.searchParams.get('ownerCode'), null);
});

test('P20 V09/N12：详情警告/缺口/待发依据缺失/并排与概览缺口均吨主包副，件重桶吨主件数辅，正负号正确', () => {
  // V09（P20-27）：详情警告、缺口提示、待发依据缺失提示吨主包副。
  assert.equal(stockDetailCopy.gapQuantity(2, '0.5354'), '缺口 0.5354 吨 / 2 包');
  assert.equal(
    stockDetailCopy.pendingEvidenceMissing(2, '0.5354'),
    '待发 0.5354 吨 / 2 包，未提供逐单依据。',
  );
  assert.equal(stockPageCopy.gap.detail(2, '0.5354'), '缺口 0.5354 吨 / 2 包');
  assert.equal(stockPageCopy.gap.net(2, '0.5354'), '筛选内合计净可发 0.5354 吨 / 2 包');
  assert.equal(stockPageCopy.compare.gapDetail(1, 2, '0.5354'), '1 仓有缺口 · 0.5354 吨 / 2 包');
  assert.equal(stockPageCopy.compare.gapWarehouse(2, '0.5354'), '本仓缺口 0.5354 吨 / 2 包');
  assert.equal(stockPageCopy.compare.quantities(2, '0.5354'), '0.5354 吨 / 2 包');
  assert.match(stockPageCopy.customerImage.gapNotice(1, 1, 2, '0.5354'), /合计 0\.5354 吨 \/ 2 包/);
  assert.match(stockPageCopy.customerImage.gapBlockedDetail(1, 2, '0.5354'), /1 仓有缺口 \/ 0\.5354 吨 \/ 2 包/);
  assert.equal(overviewCopy.gapDetail(2, '0.5354'), '缺口合计 0.5354 吨 / 2 包');

  // 件重桶层吨主、件数辅，区分包与件。
  assert.equal(stocktakeBucketCopy.postSummary(2, 1, 305_000), '差异 2 条：+0.3050 吨 / +1 件');
  assert.match(stocktakeBucketCopy.summary(2, 1, 305_000), /盘盈\/盘亏 2 条 \/ \+0\.3050 吨 \/ \+1 件$/);

  // 净差异符号：正数带 +，零/负保持数值；吨四位小数。
  assert.equal(stocktakeSignedTonnes(305_000), '+0.3050');
  assert.equal(stocktakeSignedTonnes(0), '0.0000');
  assert.equal(stocktakeSignedTonnes(-305_000), '-0.3050');
  assert.equal(cycleSignedTonnes(305_000), '+0.3050');
  assert.equal(cycleSignedTonnes(0), '0.0000');
  assert.equal(cycleSignedPackages(1), '+1');
  assert.equal(cycleSignedPackages(-1), '-1');
});

test('P20 IR03：只看已选提示为业务中文，不外显 cells/服务端技术词', () => {
  const hint = stockPageCopy.selection.onlySelectedHint(3);
  assert.equal(hint, '只显示已选 3 个库存组合');
  assert.equal(/cells|服务端/i.test(hint), false);
});

test('P20 V03/Wave7：筛选控件默认=最小宽度、防压缩、按钮默认尺寸与长名称可读', () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
  const source = read('../src/features/stock/query-attributes.tsx');
  const visual = read('../src/styles/p20-visual.css');
  const listStyle = read('../src/components/BusinessList/style.css');

  // 搜索保持主宽与最小宽度；非搜索控件默认宽度=最小宽度且 flex-shrink:0，不被压窄。
  assert.match(visual, /\.p20-search-field\s*\{\s*flex:\s*1 1 260px;\s*min-width:\s*220px;/);
  for (const [field, width] of [
    ['mode', '88px'],
    ['match', '72px'],
    ['batch', '120px'],
    ['grade', '110px'],
    ['piece-weight', '130px'],
  ] as const) {
    assert.match(
      visual,
      new RegExp(`\\.p20-filter-field--${field}\\s*\\{\\s*flex:\\s*0 0 ${width};\\s*min-width:\\s*${width};`),
      field,
    );
  }
  // 货主/仓库只在剩余空间内加宽（grow），最小宽度保证不被压缩，上限避免挤占搜索主宽。
  assert.match(visual, /\.p20-filter-field--owner\s*\{\s*flex:\s*1 0 112px;\s*min-width:\s*112px;\s*max-width:\s*200px;/);
  assert.match(
    visual,
    /\.p20-filter-field--warehouse\s*\{\s*flex:\s*2 0 120px;\s*min-width:\s*120px;\s*max-width:\s*240px;/,
  );
  // W7-V03-01：≤1400 窄屏单行——搜索 basis 收回 220，货主/仓库不再 grow（保持最小宽 112/120），
  // 搜索清空图标位左侧外边距收 0，保证 1280 筛选单行且 input > 220。
  const narrow = visual.slice(visual.indexOf('@media (max-width: 1400px)'));
  assert.equal(narrow.startsWith('@media (max-width: 1400px)'), true);
  assert.match(narrow, /\.p20-search-field\s*\{\s*flex-basis:\s*220px;/);
  assert.match(narrow, /\.p20-filter-field--owner\s*\{\s*flex:\s*0 0 112px;/);
  assert.match(narrow, /\.p20-filter-field--warehouse\s*\{\s*flex:\s*0 0 120px;/);
  assert.match(narrow, /\.ant-input-suffix\s*\{\s*margin-inline-start:\s*0;/);
  // 旧的允许筛选控件被压窄的规则已移除。
  assert.equal(listStyle.includes('flex: 0 1 auto'), false);
  // 仅使用稳定页面/组件类名，不依赖 css-* 生成类名。
  assert.equal(/\.css-/.test(visual), false);
  assert.equal(/\.css-/.test(source), false);

  const filterSource = source.slice(source.indexOf('export function StockQueryFilter'), source.indexOf('function useSearchFieldOptions'));
  // 查询/重置/高级筛选改为默认（middle）尺寸；筛选行不再有 size="small"。
  assert.equal(filterSource.includes('size="small"'), false);
  assert.equal((filterSource.match(/<Button\b/g) ?? []).length, 3);
  // 不删筛选字段/功能/高级筛选入口：搜索、搜索模式、匹配方式、货主、仓库、多选商品、查询/重置/高级筛选仍在。
  for (const marker of [
    'name="keyword"',
    'name="searchField"',
    'name="match"',
    'name="owner"',
    'name="warehouseCodes"',
    'data-testid="stock-filter-submit"',
    'data-testid="stock-advanced-open"',
  ]) {
    assert.equal(filterSource.includes(marker), true, marker);
  }
  assert.equal(filterSource.includes('<MultiProductEntry'), true);
  // 长名称：多选响应式标签 + 折叠项完整名称提示；不再固定 maxTagCount={1}。
  assert.equal(filterSource.includes('maxTagCount={1}'), false);
  assert.equal((filterSource.match(/maxTagCount="responsive"/g) ?? []).length, 2);
  assert.equal((filterSource.match(/omittedTagNames\(omitted\)/g) ?? []).length, 2);
  // 稳定类名挂在筛选控件与操作区上。
  for (const cls of [
    'p20-filter-field--mode',
    'p20-filter-field--match',
    'p20-filter-field--owner',
    'p20-filter-field--warehouse',
    'p20-filter-item--actions',
  ]) {
    assert.equal(filterSource.includes(cls), true, cls);
  }
  // 多选商品触发与浮层按钮同为默认尺寸（不再 small）。
  const multiSource = source.slice(source.indexOf('function MultiProductEntry'), source.indexOf('function StockAdvancedFilters'));
  assert.equal(multiSource.includes('size="small"'), false);
  assert.equal(multiSource.includes('data-testid="stock-multi-product-open"'), true);
  assert.equal((multiSource.match(/<Button\b/g) ?? []).length, 2);
});

test('P20 Wave7 F03-03：截止排序表头键由 columnKey/field 归一为合法 sortBy', () => {
  // 商品/仓库：antd sorter.field = dataIndex（名称），真实排序键在 columnKey。
  assert.equal(asOfSortField('productCode', 'productName'), 'productCode');
  assert.equal(asOfSortField('warehouseCode', 'warehouseName'), 'warehouseCode');
  // 包数/重量：columnKey 与 field 一致。
  assert.equal(asOfSortField('packages', 'packages'), 'packages');
  assert.equal(asOfSortField('weightGrams', 'weightGrams'), 'weightGrams');
  assert.equal(asOfSortField(undefined, 'packages'), 'packages');
  // 非法/不可排序列被忽略。
  assert.equal(asOfSortField('note', 'note'), undefined);
  assert.equal(asOfSortField(undefined, undefined), undefined);
});

test('P20 Wave7 F03：工具栏按钮/保存视图焦点陷阱/as-of 字段映射/表头焦点环静态约束', () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
  const table = read('../src/components/BusinessList/table.tsx');
  const accessibleToolbar = read('../src/components/BusinessList/accessible-toolbar.tsx');
  const columnA11y = read('../src/components/BusinessList/use-column-setting-a11y.ts');
  const exceptionTable = read('../src/features/exception-packages/table.tsx');
  const cycleTable = read('../src/features/cycle-count/table.tsx');
  const workspace = read('../src/features/stock/workspace.tsx');
  const asOfTable = read('../src/features/stock/as-of-table.tsx');
  const visual = read('../src/styles/p20-visual.css');

  // F03-01：列设置/刷新为真实 button + 中文可访问名，保留 ProTable ColumnSetting（拖拽/显隐/重置）。
  assert.equal(accessibleToolbar.includes('aria-label="列设置"'), true);
  assert.equal(accessibleToolbar.includes('aria-label="刷新"'), true);
  assert.equal(accessibleToolbar.includes('icon={<SettingOutlined />}'), true);
  assert.equal(accessibleToolbar.includes('icon={<ReloadOutlined />}'), true);
  assert.equal(accessibleToolbar.includes('useColumnSettingA11y(ref)'), true);
  assert.equal(table.includes('reload: false'), true);
  assert.equal(table.includes('setting: {'), true);
  assert.equal(table.includes('draggable: true'), true);
  assert.equal(table.includes('children: <ColumnSettingButton'), true);
  assert.equal(table.includes('<ReloadButton'), true);
  // 例外包台账与循环盘点列表使用各自 ProTable，同样接入可访问列设置触发。
  assert.equal(exceptionTable.includes('setting: { children: <ColumnSettingButton /> }'), true);
  assert.equal(cycleTable.includes('setting: { children: <ColumnSettingButton /> }'), true);
  assert.equal(columnA11y.includes('ant-pro-table-column-setting-overlay'), true);
  assert.equal(columnA11y.includes("trigger.addEventListener('click'"), true);
  assert.equal(columnA11y.includes("event.key !== 'Tab'"), true);
  assert.equal(columnA11y.includes("event.key === 'Escape'"), true);

  // F03-02：保存视图弹层 aria-modal + Tab 循环 + 背景不可 Tab + Esc 关闭回焦；P10 视图工具条未改。
  assert.equal(workspace.includes('aria-modal="true"'), true);
  assert.equal(workspace.includes('onPanelKeyDown'), true);
  assert.equal(workspace.includes('viewPopoverFocusables(panelRef.current)'), true);
  assert.equal(workspace.includes("document.addEventListener('keydown', onDocumentKeyDown, true)"), true);
  assert.equal(workspace.includes('ListViewToolbar model={views} state={state} design'), true);

  // F03-03：as-of 表头 sorter 用 columnKey/field 归一（不再只读 sorter.field）。
  assert.equal(asOfTable.includes('asOfSortField(current?.columnKey, current?.field)'), true);
  assert.equal(asOfTable.includes("key: 'productCode'"), true);
  assert.equal(asOfTable.includes("key: 'warehouseCode'"), true);

  // F03-04：antd 可排序表头 focus-visible 2px 主色焦点环（仅作用于 sorter 表头）。
  assert.equal(
    visual.includes(
      '.ant-table-wrapper .ant-table-thead > tr > th.ant-table-column-has-sorters:focus-visible',
    ),
    true,
  );
  assert.match(visual, /\.ant-table-column-has-sorters:focus-visible\s*\{\s*outline:\s*2px solid var\(--wms-color-primary\) !important;/);
});

test('P24 t21：库存综合搜索字段选项/占位与商品编码列高亮接入 productCode', () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
  const querySource = read('../src/features/stock/query-attributes.tsx');
  const columnsSource = read('../src/features/stock/list-columns.tsx');
  assert.equal(stockPageCopy.search.fieldProductCode, '商品编码');
  assert.match(stockPageCopy.search.placeholder, /商品编码/);
  assert.match(stockPageCopy.search.placeholder, /如 003/);
  assert.match(stockPageCopy.search.exactHint, /商品编码/);
  // 选项放在名称/型号/业务编码附近。
  const option = "{ value: 'productCode', label: copy.search.fieldProductCode }";
  const optionIndex = querySource.indexOf(option);
  assert.notEqual(optionIndex, -1);
  assert.ok(querySource.indexOf("{ value: 'model', label: copy.search.fieldModel }") < optionIndex);
  assert.ok(optionIndex < querySource.indexOf("{ value: 'externalCode', label: copy.search.fieldExternalCode }"));
  // 固定字段保持可见可用：不因货主能力字段配置被隐藏。
  const optionsFn = querySource.slice(
    querySource.indexOf('function useSearchFieldOptions'),
    querySource.indexOf('function useProductSelectState'),
  );
  assert.equal(optionsFn.includes("if (option.value === 'productCode') return true;"), true);
  // 商品编码列：保持内部 UUID 显示 — 与原 hideInTable 规则，接入命中高亮。
  const columnStart = columnsSource.indexOf("title: '商品编码'");
  const columnBlock = columnsSource.slice(columnStart, columnsSource.indexOf("title: '操作'", columnStart));
  assert.equal(columnStart > 0, true);
  assert.equal(columnBlock.includes('hideInTable: true'), true);
  assert.match(columnBlock, /isInternalProductCode\(row\.productCode\)/);
  assert.match(columnBlock, /'—'/);
  assert.equal(columnBlock.includes("highlightFor('productCode')"), true);
  assert.equal(columnBlock.includes('<Highlighted text={row.productCode}'), true);
});
