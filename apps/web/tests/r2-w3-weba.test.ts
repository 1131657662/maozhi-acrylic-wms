import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { receiptEditorCopy } from '../src/features/inbound/editor-copy';
import { outboundListCopy, outboundStatusChoices } from '../src/features/outbound/list-copy';
import { objectCopy, progressLabels } from '../src/features/outbound/object-copy';
import { shipmentCopy } from '../src/features/outbound/shipment-copy';
import { workListCopy } from '../src/features/work-list/copy';
import { bucketCopy } from '../src/features/stock/bucket-copy';
import { stockPageCopy } from '../src/features/stock/stock-copy';
import { asOfCopy } from '../src/features/stock/as-of-copy';
import { overviewCopy } from '../src/features/stock/overview-copy';
import { stockDetailCopy } from '../src/features/stock/stock-detail-copy';
import { layerLabel } from '../src/features/stock/layer-display';
import { switchCopy } from '../src/features/stock/bucket-switch/copy';
import { stocktakePageCopy } from '../src/features/stocktake/copy';
import { stocktakeBucketCopy } from '../src/features/stocktake/bucket-copy';
import { cyclePageCopy } from '../src/features/cycle-count/copy';

const source = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

/** 递归收集文案表里的字符串与函数源码，用于逐条验证业务文案（内部键/枚举不改）。 */
function copyText(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') out.push(value);
  else if (typeof value === 'function') out.push(String(value));
  else if (Array.isArray(value)) for (const item of value) copyText(item, out);
  else if (value && typeof value === 'object') for (const item of Object.values(value)) copyText(item, out);
  return out;
}
const textOf = (value: unknown) => copyText(value).join('\n');
const includesAll = (text: string, expected: readonly string[], label: string) => {
  for (const phrase of expected) assert.ok(text.includes(phrase), `${label} 缺少目标文案：${phrase}`);
};
const OLD_TERMS = [
  '件重桶',
  '聚合层',
  '全部层',
  '桶键',
  '实桶',
  '影子桶',
  '逐桶',
  '回写',
  '具体件重',
  '快照',
  '口径',
  '落库',
] as const;
const assertNoOldTerms = (text: string, label: string) => {
  for (const term of OLD_TERMS) assert.equal(text.includes(term), false, `${label} 仍含旧词：${term}`);
};

test('W3-WebA 入库/装车/出库/更正文案：逐条目标与确认边界保留', () => {
  assert.equal(receiptEditorCopy.inactiveProduct, '该商品已停用，请换选商品或删除这一行。');
  assert.equal(receiptEditorCopy.effect, '建单后还要确认入账，库存才会增加。');
  assert.equal(receiptEditorCopy.parties, '货主与运输信息');
  assert.equal(receiptEditorCopy.searchMaster, '输入货主名称查找');
  assert.equal(
    receiptEditorCopy.ownerSwitchContent,
    '切换货主会清空本单已选商品、批次、等级和件重，其他已填内容保留。',
  );
  assert.equal(receiptEditorCopy.measureSwitchContent, '切换计量方式会清空原方式下已填的数量。点取消可保留原记录。');
  assert.equal(receiptEditorCopy.chooseOwnerFirst, '请先选择货主，再从该货主的商品中选择。');
  assert.equal(outboundListCopy.guidance, '逐行核对计划、已发和待发数量。确认本次实发后，系统按实发数量扣减库存。');
  assert.equal(objectCopy.hint, '出库计划不扣库存。网页确认发货后，按本趟实发数量扣减库存。');
  assert.equal(objectCopy.posted, '本单已发完。需要更正或撤销时，请先核对发货记录。');
  assert.ok(objectCopy.multiTripDateHint.includes('本单分多趟发货。请在趟次记录中选择已确认的那一趟，再更正业务日期'));
  // 状态主词统一（O-3）；内部 status 键/枚举不改。
  assert.deepEqual(
    ['open', 'partially_shipped', 'confirmed', 'short_closed', 'voided'].map((key) => progressLabels.get(key)),
    ['计划中', '部分发货', '已出库', '已短关', '已作废'],
  );
  assert.deepEqual([...progressLabels.keys()], ['open', 'partially_shipped', 'confirmed', 'short_closed', 'voided']);
  assert.deepEqual(
    outboundStatusChoices.map((choice) => choice.value),
    ['', 'open', 'partially_shipped', 'confirmed', 'short_closed', 'voided', 'cancelled'],
  );
  includesAll(
    textOf(shipmentCopy),
    [
      '带入本趟扫码记录',
      '选件重出库。请核对批号、等级和单件重量，再填写本趟实发件数。1 件按 1 包计。',
      '这一行暂无可选件重，请点击“刷新可用量”后再核对。',
      '正在查询各件重的可用件数…',
      '未能查到各件重的可用件数，暂时不能确认发货。请刷新可用量后再试。',
      '暂时无法确认发货。请先查看单据状态，核对可用件数、盘点进度和关账月份。',
      '按件重发货',
      '撤销出库后，按原批号、等级和单件重量恢复库存件数。按包数和吨数登记的库存不变。',
    ],
    'shipmentCopy',
  );
  assert.equal(shipmentCopy.bucketBreakdown('甲'), '按件重实发明细：甲');
  assertNoOldTerms(textOf(shipmentCopy), 'shipmentCopy');
  includesAll(
    textOf(workListCopy),
    [
      '这里只登记本趟装车情况。请在网页核对实发数量并确认发货，确认后才扣库存。',
      '扫条码出库（也可输入条码）',
      '无条码，填写单件重量和件数',
      '该条码还没有对应商品，只能查看资料，不能计入本次装车清单。',
      '重新打开会载入最新清单，未保存的改动会丢失。确定继续吗？',
    ],
    'workListCopy',
  );
  assertNoOldTerms(textOf(workListCopy), 'workListCopy');
});

test('W3-WebA 库存/截止/概览文案：两类计量、合计规则与截止空态', () => {
  assert.equal(bucketCopy.layerAll, '全部库存');
  assert.equal(bucketCopy.layerAggregate, '按包数和吨数登记');
  assert.equal(bucketCopy.layerBucket, '按件重登记');
  assert.equal(bucketCopy.aggregateQuantity, '按包数和吨数登记（包 / 吨）');
  assert.equal(bucketCopy.bucketQuantity, '按件重登记（件、吨）');
  assert.equal(bucketCopy.totalQuantity, '两类库存合计（1 件按 1 包计）');
  assert.equal(bucketCopy.shadowHint, '只统计已正式入账的件重库存。切换计量方式时用于核对的临时记录不计入合计。');
  assert.equal(bucketCopy.mergedHint, '合计包括两种计量方式的已入账库存，1 件按 1 包计。总重量按各件实际重量合计。');
  assert.equal(bucketCopy.rows(3), '件重明细共 3 条');
  assert.equal(bucketCopy.adjustTitle, '调整库存件数');
  assert.equal(bucketCopy.adjustConfirmTitle, '确认调整这项库存的件数？');
  assert.equal(bucketCopy.adjustSuccess, '库存件数已更新。');
  assert.equal(bucketCopy.columns.pieceWeight, '单件重量（kg）');
  includesAll(
    textOf(bucketCopy),
    [
      '按包数和吨数登记的货物，按仓库、货主、商品汇总。按件重登记的货物，再按批号、等级和单件重量分别列出。',
      '当前范围暂无按件重登记的库存。按件重登记入库并确认入账后，可在这里查看。',
      '这里只能调整已有记录的件数，不能修改货主、批次、等级或单件重量。',
      '请刷新当前件数，核对调整量和上方提示后再提交。',
      '查看件重明细',
    ],
    'bucketCopy',
  );
  assertNoOldTerms(textOf(bucketCopy), 'bucketCopy');
  includesAll(
    textOf(stockPageCopy),
    [
      '输入商品信息查找，可多选。只要符合其中任一商品，就会显示。',
      '仅本页临时生效。退出或刷新后恢复原设置，不影响其他人，也不会改变可查看的内容范围。',
      '客户库存图',
      '显示列与分行设置',
    ],
    'stockPageCopy',
  );
  assertNoOldTerms(textOf(stockPageCopy), 'stockPageCopy');
  assert.equal(asOfCopy.layer, '库存计量方式');
  assert.deepEqual(asOfCopy.layerOptions, { all: '全部库存', aggregate: '按包数和吨数登记', bucket: '按件重登记' });
  assert.equal(asOfCopy.modelCandidates, '按型号选商品');
  assert.equal(
    asOfCopy.modelCandidatesHint,
    '在当前货主和仓库范围内，按型号选择商品。标为“仅待确认”的商品不计入库存。',
  );
  assert.equal(asOfCopy.bucketEmptyTitle, '当前范围没有可查的件重明细');
  assert.equal(
    asOfCopy.bucketEmpty,
    '关账时只按仓库、货主和商品汇总，未单独保存件重明细。这里没有明细，不代表库存为 0。',
  );
  assert.equal(asOfCopy.bucketEmptyRecalc, '当前条件下未查到已入账的件重明细。请核对日期、货主和仓库。');
  assertNoOldTerms(textOf(asOfCopy), 'asOfCopy');
  includesAll(
    textOf(overviewCopy),
    [
      '查看各仓库的库存总量、商品分布和库龄。两种计量方式的已入账库存都统计在内。',
      '两种计量方式的已入账库存合计，1 件按 1 包计。',
    ],
    'overviewCopy',
  );
  assertNoOldTerms(textOf(overviewCopy), 'overviewCopy');
  assert.equal(stockDetailCopy.bucketSection, '件重库存明细');
  assert.equal(stockDetailCopy.bucketEmpty, '该商品按包数和吨数登记，没有单件重量明细。');
  assert.equal(stockDetailCopy.bucketFilteredEmpty, '当前条件下没有件重记录，请调整筛选条件。');
  assert.equal(stockDetailCopy.bucketLimitHint, '只统计已入账的件重库存，待核对的转换记录不计入合计。');
  assertNoOldTerms(textOf(stockDetailCopy), 'stockDetailCopy');
  assert.equal(layerLabel({ inventoryLayer: 'bucket' }), '按件重登记');
  assert.equal(layerLabel({ inventoryLayer: 'aggregate' }), '按包数和吨数登记');
  // 转换（库存切换）仅管理员工具：不泄露旧术语；确认转换前后数量/总重量与清零语义保留。
  // 说明：switchCopy.status / sourceLabels 直接展开共享契约标签（t9 写域），本 lane 只校验自有文案。
  const { status: _statusLabels, sourceLabels: _sourceLabels, ...ownSwitchCopy } = switchCopy;
  assertNoOldTerms(textOf(ownSwitchCopy), 'switchCopy(own)');
  includesAll(
    textOf(switchCopy),
    [
      '将按包数和吨数登记的库存改为按件重管理。请先核对各件重的件数，确认转换前仍按原方式管理。',
      '件重明细合计与原库存不符，暂不能切换。请核对总件数和总吨数。',
      '请填写改用件重管理的原因，例如现场已按每件实际重量清点。',
      '确认后，系统将这部分库存转为按件重管理。相同批号、等级和单件重量的件数会合并，库存总量不变。转换失败时不改变库存。',
      '确认转换库存计量方式',
      '我已核对转换前后的数量和总重量。确认后这批货改按件重管理，原方式下的库存清零，总量不变。',
    ],
    'switchCopy',
  );
  assert.equal(switchCopy.promote.done('甲'), '甲 已转为按件重管理，原计量方式下的库存已清零。');
});

test('W3-WebA 盘点/循环盘点文案：盘点中/按件重盘点/差异与更新边界', () => {
  assert.equal(stocktakePageCopy.tabs.counting, '盘点中');
  assert.equal(stocktakePageCopy.kpi.scopeBucket, '全仓暂停确认收发货（按件重盘点）');
  assert.equal(stocktakePageCopy.actionBar.post, '核对差异并更新库存');
  assert.equal(stocktakePageCopy.postPreview.noChanged, '本次盘点没有差异。可手动确认完成，不会生成库存流水。');
  assert.equal(stocktakePageCopy.create.oneLayer, '两种计量方式请分开建盘点单。');
  assert.equal(
    stocktakePageCopy.create.checkSnapshot,
    '系统会记录开始盘点时的库存。实际要盘多少行，以生成的盘点单为准。',
  );
  assert.equal(
    stocktakePageCopy.create.startHint,
    '开始盘点后，仓库、计量方式、盘点模式和范围不能修改。如需调整，请作废后重新建单。',
  );
  assertNoOldTerms(textOf(stocktakePageCopy), 'stocktakePageCopy');
  assert.equal(stocktakeBucketCopy.scope, '按批号、等级和单件重量分别统计已入账件数。');
  assert.equal(stocktakeBucketCopy.bucketKeyTitle, '本次清点的货物（不可修改）');
  assert.ok(stocktakeBucketCopy.summary(2, 5, 0).includes('2 条'));
  assertNoOldTerms(textOf(stocktakeBucketCopy), 'stocktakeBucketCopy');

  assert.equal(cyclePageCopy.tabs.counting, '盘点中');
  assert.equal(
    cyclePageCopy.description,
    '按周、月或季度抽盘。按包数和总吨数登记的货物核对包数和吨数，按件重登记的货物分批号、等级和单件重量清点件数。仅暂停所抽货物的收发确认与调整。',
  );
  assert.equal(
    cyclePageCopy.createForm.productsHint,
    '按包数和吨数盘点时，可选账面库存为 0 的商品，方便登记盘盈。按件重盘点时，只能清点已有件重记录的库存。',
  );
  assert.equal(
    cyclePageCopy.createForm.layerHintAggregate,
    '只抽盘按包数和吨数登记的库存，核对包数和吨数。本次不盘按件重登记的库存。',
  );
  assert.equal(
    cyclePageCopy.createForm.layerHintBucket,
    '按批号、等级和单件重量分别清点件数。本次不盘按包数和吨数登记的库存。',
  );
  assert.equal(cyclePageCopy.detail.migrated, '当前系统暂不支持循环盘点。请联系管理员升级后再试。');
  assert.equal(
    cyclePageCopy.detail.bucketLineHint,
    '请按批号、等级和单件重量分别填实盘件数。还没盘的留空，实盘没有的填 0。',
  );
  assert.equal(cyclePageCopy.reading.bucketKey, '本次清点的货物（不可修改）');
  assert.equal(cyclePageCopy.postForm.submit, '确认并按实盘结果更新库存');
  assert.equal(cyclePageCopy.postForm.reason, '更新库存原因');
  for (const key of [
    'title',
    'reason',
    'reasonRequired',
    'submit',
    'refresh',
    'diffSummary',
    'blockers',
    'changedEmpty',
    'changedTitleBucket',
  ] as const)
    assert.ok(key in cyclePageCopy.postForm, `postForm.${key} 键保留`);
  assert.ok('promote' in switchCopy && 'reconcile' in switchCopy && 'retry' in switchCopy, 'switchCopy 内部键保留');
  assertNoOldTerms(textOf(cyclePageCopy), 'cyclePageCopy');
});

test('W3-WebA JSX/内联页：目标文案落地、内部字段/事件/错误码不动', () => {
  const cases: [string, string[]][] = [
    ['../src/features/outbound/plan-fields.tsx', ['可用量 · 按包数和吨数登记', '吨，按件重登记', '合计']],
    ['../src/features/outbound/review-marks-model.ts', ["bucket_selection: '按件重选货'", 'scan_fact', 'job_item']],
    [
      '../src/features/document-lifecycle/preview.tsx',
      [
        '按件重登记',
        '撤销后，按原货主、仓库、商品、批号、等级和单件重量恢复件数。按包数和吨数登记的库存不变。',
        '撤销时增减件数',
        '撤销后件数',
      ],
    ],
    [
      '../src/features/corrections/drawer.tsx',
      [
        '请按原批号、等级和单件重量，分别填写更正后的件数。',
        '请先查看原单的更正记录。若已有新记录，请重新打开更正页面，按最新数量核对。',
      ],
    ],
    ['../src/features/corrections/fields.tsx', ["correctionBuckets: '更正件重明细'", "pieceWeight: '单件重量'"]],
    ['../src/features/corrections/summary.tsx', ["effectiveTitle: '更正后件数'", "recordTitle: '件数变化'"]],
    ['../src/features/stock/overview-movements.tsx', ['按包数登记的显示包数和吨数，按件重登记的显示件数和吨数。']],
    ['../src/features/stock/product-detail-page.tsx', ['查看该商品在各仓库的库存、件重明细、待发数量和最近变动。']],
    ['../src/features/stock/rough-location/drawer.tsx', ['按包数和吨数登记', "按件重登记（${key.join(' / ')}）"]],
    ['../src/features/stock/warehouse-detail-table.tsx', ['按包数和吨数登记', '按件重登记']],
    [
      '../src/features/stock/workspace.tsx',
      [
        '按包数和吨数登记 {tonnes(subtotal?.weightGrams ?? 0)}',
        '按件重登记 {tonnes(bucket.weightGrams)}',
        '两种计量方式的已入账库存合计，1 件按 1 包计。',
      ],
    ],
    [
      '../src/features/stock/bucket-adjustment-drawer.tsx',
      [
        '该件重库存已不存在或已变更，不能继续调整；请关闭后刷新列表。',
        "{ title: '单件重量', render: () => kg }",
        '确认后，将直接修改这批货在该件重下的库存件数。',
      ],
    ],
    [
      '../src/features/stocktake/post-drawer.tsx',
      [
        '人工核对并更新库存',
        '还有收发记录未入账。请先核对未入账清单和盘点开始时的库存，再决定是否按实盘结果更新库存。',
        '请先查看盘点单状态。若仍在盘点，请刷新差异预览，核对明细和实盘数量。',
      ],
    ],
    ['../src/features/cycle-count/list.tsx', ['暂时无法使用循环盘点，请联系系统维护人员。']],
    ['../src/features/cycle-count/post-panel.tsx', ['未能加载盘点差异，库存尚未更新。请重试。']],
  ];
  for (const [path, markers] of cases) includesAll(source(path), markers, path);
  // 错误/操作稳定码不改：盘点的错误/权限码、出库状态库值仍在源码。
  for (const marker of ['STOCKTAKE_INCOMPLETE', 'stocktakePostDrawer1'])
    assert.ok(source('../src/features/stocktake/post-drawer.tsx').includes(marker), marker);
  // 共享契约未被本 lane 改写（仅引用）。
  assert.equal(source('../src/features/inbound/editor-copy.ts').includes('@wms/contracts'), false);
});
