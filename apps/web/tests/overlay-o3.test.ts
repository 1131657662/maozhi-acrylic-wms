import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { lineMeasureCopy } from '../src/features/document-lines/copy';
import { exceptionPageCopy } from '../src/features/exception-packages/copy';
import { tripDateCopy } from '../src/features/outbound/p5-1/trip-date-copy';
import { p51Copy } from '../src/features/outbound/p5-1/copy';
import {
  initialRows,
  emptyAddedLine,
  planChangeDirty,
  type AddedLineState,
  type PlanRowState,
} from '../src/features/outbound/p5-1/plan-change-model';
import {
  candidateRowsDirty,
  emptyCandidate,
  type CandidateDraft,
} from '../src/features/stock/bucket-switch/candidate-model';
import { switchCopy } from '../src/features/stock/bucket-switch/copy';
import { stockDisplayDirty, sameStockDisplayPlan } from '../src/features/stock/display-settings-dirty';
import { defaultStockDisplayPlan } from '@wms/contracts';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const feature = (path: string) => read(`../src/features/${path}`);
const count = (source: string, pattern: RegExp) => (source.match(pattern) ?? []).length;

type OutboundLike = Parameters<typeof planChangeDirty>[0];

test('P0-3 件重清空：确认后才清空，取消保留；文案与动作词集中', () => {
  const source = feature('document-lines/piece-weights-field.tsx');
  assert.equal(source.includes('<Popconfirm'), true);
  assert.equal(source.includes('title={copy.clearConfirmTitle}'), true);
  assert.equal(source.includes('description={copy.clearConfirmHint}'), true);
  assert.equal(source.includes('okText={copy.clearConfirmOk}'), true);
  assert.equal(source.includes('cancelText={copy.cancel}'), true);
  assert.equal(source.includes('onConfirm={() => onChange?.(undefined)}'), true);
  assert.equal(source.includes('okButtonProps={{ danger: true }}'), true);
  // 仅在已有件重时渲染清空入口（无值/空态不过度确认）。
  assert.match(source, /\{grams\.length > 0 && \([\s\S]*?<Popconfirm/);
  assert.equal(lineMeasureCopy.clearConfirmOk, '清空');
  assert.equal(lineMeasureCopy.cancel, '取消');
  assert.match(lineMeasureCopy.clearConfirmTitle, /清空/);
  assert.match(lineMeasureCopy.clearConfirmHint, /保留/);
});

test('P0-3 待归行撤回：assigned 与待归行共用同一 Popconfirm 与动作词', () => {
  const source = feature('outbound/p5-1/pending-items-panel.tsx');
  assert.equal(source.includes('function renderRevoke(item: PendingItem)'), true);
  assert.equal(count(source, /\{renderRevoke\(item\)\}/g), 2);
  const helper = source.match(/function renderRevoke[\s\S]*?<\/Popconfirm>/)?.[0] ?? '';
  assert.equal(helper.includes('<Popconfirm'), true);
  assert.equal(helper.includes('title={text.pendingRevokeConfirm}'), true);
  assert.equal(helper.includes('okText={text.pendingRevokeConfirm}'), true);
  assert.equal(helper.includes('cancelText={text.back}'), true);
  assert.equal(helper.includes('onConfirm={() => void submitRevoke(item)}'), true);
  // 旧的 assigned 无确认按钮已移除。
  assert.equal(source.includes('type="link" onClick={() => void submitRevoke(item)}'), false);
  assert.equal(p51Copy.pendingRevokeConfirm, '确认撤回');
});

test('P0-3 异常包切换货主/商品：已填从属字段先点名确认；取消还原；无内容直接切换', () => {
  const source = feature('exception-packages/create-drawer.tsx');
  assert.equal(source.includes('modal.confirm('), true);
  assert.equal(source.includes('async function confirmSwitch(kind: \'owner\' | \'product\', next: string | undefined)'), true);
  assert.equal(source.includes('if (values.productCode || values.batchId || values.grade)'), true);
  assert.equal(source.includes('if (values.batchId || values.grade)'), true);
  assert.equal(source.includes('onChange={handleOwnerChange}'), true);
  assert.equal(source.includes('onChange={handleProductChange}'), true);
  // 取消分支还原原选择，确认分支才清空从属字段。
  assert.match(source, /accepted\s*\? \{ ownerCode: next, productCode: undefined, batchId: null, grade: null \}\s*: \{ ownerCode \}/);
  assert.match(source, /accepted \? \{ productCode: next, batchId: null, grade: null \} : \{ productCode \}/);
  assert.equal(source.includes('autoFocusButton: \'cancel\''), true);
  assert.deepEqual(
    [
      exceptionPageCopy.switchOwnerOk,
      exceptionPageCopy.switchProductOk,
      exceptionPageCopy.switchCancel,
    ],
    ['切换并清空', '切换并清空', '继续编辑'],
  );
  for (const text of [
    exceptionPageCopy.switchOwnerTitle,
    exceptionPageCopy.switchOwnerBody,
    exceptionPageCopy.switchProductTitle,
    exceptionPageCopy.switchProductBody,
  ])
    assert.ok(text.length > 0);
  assert.match(exceptionPageCopy.switchOwnerBody, /清空/);
  assert.match(exceptionPageCopy.switchProductBody, /清空/);
  // 无已填从属字段时直接清空并从原逻辑（无 modal 调用）。
  const directOwner = source.slice(source.indexOf('function handleOwnerChange'), source.indexOf('function handleProductChange'));
  assert.equal(directOwner.includes('void confirmSwitch'), true);
  assert.equal(directOwner.includes('form.setFieldsValue({ productCode: undefined, batchId: null, grade: null });'), true);
});

test('P0-5 继续编辑：抽屉不先关闭；只在放弃确认后卸载（循环盘点新建 + 异常包新建同型）', () => {
  for (const path of ['cycle-count/create-drawer.tsx', 'exception-packages/create-drawer.tsx']) {
    const source = feature(path);
    assert.equal(/setOpen\(false\);\s*void draft\.leave\(onClose\)/.test(source), false, `${path} 旧顺序已移除`);
    assert.equal(source.includes('void draft.leave(() => {'), true, `${path} 以回调关闭`);
    assert.equal(/setOpen\(false\);\s+onClose\(\);/.test(source), true, `${path} 放弃后关闭`);
    // 提交成功路径仍直接关闭，不触发二次确认。
    assert.equal(source.includes('draft.saved();'), true, `${path} saved`);
  }
});

test('P0-6 计划变更：脏判定纯函数 + 关闭确认/取消保留/提交锁', () => {
  const line = (id: string, packages: number, grams: number) => ({ id, plannedPackages: packages, plannedWeightGrams: grams });
  const order = { lines: [line('l1', 10, 3_000_000), line('l2', 5, 1_500_000)] } as unknown as OutboundLike;
  const rows = initialRows(order) as Record<string, PlanRowState>;
  assert.equal(planChangeDirty(order, rows, [], ''), false);
  assert.equal(planChangeDirty(order, rows, [], '   '), false);
  assert.equal(planChangeDirty(order, rows, [], '上游调整'), true);
  const mode = { ...rows, l1: { ...rows.l1!, mode: 'increase' as const } };
  assert.equal(planChangeDirty(order, mode, [], ''), true);
  const packages = { ...rows, l2: { ...rows.l2!, packages: 6 } };
  assert.equal(planChangeDirty(order, packages, [], ''), true);
  const added: AddedLineState[] = [emptyAddedLine()];
  assert.equal(planChangeDirty(order, rows, added, ''), true);
  // 改回原值且无原因/新增行 → 非脏。
  const back = { ...rows, l1: { ...rows.l1!, mode: 'keep' as const, packages: 10, weightTonnes: rows.l1!.weightTonnes } };
  assert.equal(planChangeDirty(order, back, [], ''), false);

  const source = feature('outbound/p5-1/plan-change-drawer.tsx');
  assert.equal(source.includes('planChangeDirty(order, rows, added, reason)'), true);
  assert.equal(source.includes('const { message, modal } = App.useApp();'), true);
  assert.equal(source.includes('title: formCopy.unsaved'), true);
  assert.equal(source.includes('okText: formCopy.abandon'), true);
  assert.equal(source.includes('cancelText: formCopy.keep'), true);
  assert.equal(source.includes('onClose={lock.busy ? undefined : () => void requestClose()}'), true);
  assert.equal(source.includes('if (discard) close();'), true);
  assert.equal(source.includes('planLeaveHint'), true);
  assert.ok(p51Copy.planLeaveHint.includes('原因'));
  assert.equal(count(source, /close\(\);/g) >= 3, true);
});

test('P0-6 行日期更正（S）：仅已输入未保存时确认；取消留在抽屉；提交中不关闭', () => {
  const source = feature('outbound/p5-1/trip-date-correction.tsx');
  assert.equal(source.includes('if (!form.isFieldsTouched())'), true);
  assert.equal(source.includes('title: formCopy.unsaved'), true);
  assert.equal(source.includes('content: t.leaveHint'), true);
  assert.equal(source.includes('okText: formCopy.abandon'), true);
  assert.equal(source.includes('cancelText: formCopy.keep'), true);
  assert.equal(source.includes('autoFocusButton: \'cancel\''), true);
  assert.equal(source.includes('if (mutation.isPending) return;'), true);
  assert.equal(source.includes('onClose={() => void requestClose()}'), true);
  assert.equal(source.includes('<Button onClick={() => void requestClose()} disabled={mutation.isPending}>'), true);
  // 成功回调仍直接 onClose（不二次确认）。
  assert.match(source, /onSuccess: async \(\) => \{[\s\S]*?onClose\(\);/);
  assert.ok(tripDateCopy.leaveHint.includes('继续编辑'));
});

test('P0-6 库存切换 create/retry（L）：候选行脏判定 + 关闭确认不丢输入', () => {
  const base: CandidateDraft[] = [emptyCandidate()];
  assert.equal(candidateRowsDirty(base, [emptyCandidate()]), false);
  assert.equal(candidateRowsDirty([{ ...base[0]!, kilograms: 300, pieces: 2 }], [emptyCandidate()]), true);
  assert.equal(candidateRowsDirty([{ ...base[0]!, grade: '优等品' }], [emptyCandidate()]), true);
  assert.equal(candidateRowsDirty([], [emptyCandidate()]), true);
  const same = [{ key: 'a', batchId: null, grade: '', kilograms: 300, pieces: 2 }];
  const sameOtherKey = [{ key: 'b', batchId: null, grade: '', kilograms: 300, pieces: 2 }];
  assert.equal(candidateRowsDirty(sameOtherKey, same), false);

  for (const path of ['stock/bucket-switch/create-drawer.tsx', 'stock/bucket-switch/retry-drawer.tsx']) {
    const source = feature(path);
    assert.equal(source.includes('candidateRowsDirty('), true, `${path} 脏判定`);
    assert.equal(source.includes('title: formCopy.unsaved'), true, `${path} 标题`);
    assert.equal(source.includes('content: t.leaveHint'), true, `${path} 说明`);
    assert.equal(source.includes('okText: formCopy.abandon'), true, `${path} 放弃`);
    assert.equal(source.includes('cancelText: formCopy.keep'), true, `${path} 继续编辑`);
    assert.equal(source.includes('autoFocusButton: \'cancel\''), true, `${path} 默认聚焦取消`);
    assert.equal(source.includes('if (discard) '), true, `${path} 确认才关闭`);
    assert.equal(/onClose=\{[^}]*\? undefined : \(\) => void requestClose\(\)\}/.test(source), true, `${path} 关闭守卫`);
  }
  const createSource = feature('stock/bucket-switch/create-drawer.tsx');
  assert.equal(createSource.includes('Boolean(reason.trim()) ||'), true);
  assert.equal(createSource.includes('confirmed;'), true);
  assert.ok(switchCopy.leaveHint.includes('继续编辑'));
});

test('P0-6 显示方案设置（L/配置）：偏好或服务端方案草稿任一变更即脏；应用/保存为显式提交', () => {
  const prefs = { view: 'rows' as const, split: '' as const, show: [] as string[] };
  const server = defaultStockDisplayPlan();
  assert.equal(stockDisplayDirty(prefs, prefs, server, server), false);
  assert.equal(stockDisplayDirty({ ...prefs, view: 'by-product' }, prefs, server, server), true);
  assert.equal(stockDisplayDirty({ ...prefs, show: ['aging'] }, prefs, server, server), true);
  assert.equal(stockDisplayDirty(prefs, prefs, { ...server, groupMode: 'batch' }, server), true);
  assert.equal(stockDisplayDirty(prefs, prefs, { ...server, viewFields: [...server.viewFields].reverse() }, server), server.viewFields.length > 1);
  assert.equal(sameStockDisplayPlan(server, { ...server, viewFields: [...server.viewFields], shareFields: [...server.shareFields] }), true);

  const source = feature('stock/query-attributes.tsx');
  assert.equal(source.includes('const dirty = stockDisplayDirty(draft, value, planDraft, serverConfig);'), true);
  // O3b/A7（OVR-8）：显示方案设置由 Modal 改为 Drawer；脏关闭走 onClose，放弃后带焦点回退关闭。
  assert.equal(source.includes('onClose={() => void requestClose()}'), true);
  assert.equal(source.includes('onCancel={() => void requestClose()}'), false);
  assert.equal(source.includes('title: formCopy.unsaved'), true);
  assert.equal(source.includes('content: copy.display.leaveHint'), true);
  assert.equal(source.includes('okText: formCopy.abandon'), true);
  assert.equal(source.includes('cancelText: formCopy.keep'), true);
  assert.equal(source.includes('if (discard) closeAndReturnFocus();'), true);
  assert.equal(source.includes('<Drawer'), true);
  assert.equal(source.includes('size={880}'), true);
  assert.equal(source.includes('<Modal'), false);
  assert.equal(source.includes('const { message, modal } = App.useApp();'), true);
  // 应用/保存本机/保存公共/保存货主/恢复继承仍是显式提交入口，不因脏守卫改为直接丢弃。
  assert.equal(source.includes('onApply(draft, planDraft);'), true);
  assert.equal(source.includes('onSave(draft)'), true);
  assert.equal(source.includes('onReset();'), true);
  assert.ok(read('../src/features/stock/stock-copy.ts').includes('leaveHint'));
  assert.ok(stockDisplayDirty(prefs, prefs, server, server) === false);
});

test('P0-6 循环盘点高级筛选为纯筛选（F）：不弹确认、不存草稿、不引入浮层依赖', () => {
  const source = feature('cycle-count/advanced-filters.tsx');
  for (const banned of ['modal.confirm', 'useFormDraft', 'useBillingDirtyClose', '<Popconfirm', '<Modal', 'formCopy'])
    assert.equal(source.includes(banned), false, banned);
  assert.equal(source.includes('onClose={props.close}'), true);
  assert.equal(source.includes('props.close();'), true);
  assert.equal(source.includes('destroyOnHidden'), true);
});

test('A1 盘点开始确认：Drawer→Dialog（Modal），宽度/内容/按钮动作不变，Esc/取消不提交', () => {
  const source = feature('stocktake/create-confirm.tsx');
  assert.equal(source.includes('<Modal'), true);
  assert.equal(source.includes('<Drawer'), false);
  assert.equal(source.includes('width={520}'), true);
  assert.equal(source.includes('onCancel={busy ? undefined : onClose}'), true);
  assert.equal(source.includes('keyboard={!busy}'), true);
  assert.equal(source.includes('mask={{ closable: !busy }}'), true);
  assert.equal(source.includes('closable={{ disabled: busy }}'), true);
  assert.equal(source.includes('autoFocus'), true);
  assert.equal(source.includes('{copy.create.startButton}'), true);
  assert.equal(source.includes('{copy.create.cancel}'), true);
  assert.equal(source.includes('data-testid="stocktake-start-confirm"'), true);
  assert.equal(source.includes('onClick={onConfirm}'), true);
  assert.equal(source.includes('onClick={onClose}'), true);
  assert.equal(source.includes('loading={busy}'), true);
});

test('A2–A4 作废确认：Drawer→Dialog（Modal），保留宽度/摘要/原因/确认动作/Esc 取消', () => {
  const cases = [
    ['stocktake/void-drawer.tsx', 'width={480}', '确认作废盘点', 'draft.leave(onClose)'],
    ['cycle-count/void-drawer.tsx', 'width={500}', 'copy.voidForm.submit', 'draft.leave(onClose)'],
    ['exception-packages/void-drawer.tsx', 'width={500}', 'copy.confirmVoid', 'draft.leave(onClose)'],
  ] as const;
  for (const [path, width, okMarker, leaveMarker] of cases) {
    const source = feature(path);
    assert.equal(source.includes('<Modal'), true, `${path} Modal`);
    assert.equal(source.includes('<Drawer'), false, `${path} 无 Drawer`);
    assert.equal(source.includes('footer={null}'), true, `${path} 用 ProForm submitter`);
    assert.equal(source.includes(width), true, `${path} 宽度 ${width}`);
    assert.equal(source.includes('mask={{ closable: false }}'), true, `${path} 遮罩不关闭`);
    assert.equal(source.includes('onCancel='), true, `${path} onCancel`);
    assert.equal(source.includes(leaveMarker), true, `${path} 脏关闭确认保留`);
    assert.equal(source.includes('keyboard='), true, `${path} Escape`);
    assert.equal(source.includes('<ProForm'), true, `${path} ProForm`);
    assert.equal(source.includes('async function submit') || source.includes('async function submit('), true, `${path} submit`);
    assert.ok(okMarker.length > 0);
  }
  assert.ok(feature('stocktake/void-drawer.tsx').includes('确认作废盘点'));
  assert.ok(feature('cycle-count/void-drawer.tsx').includes('searchConfig: { submitText: lock.text(copy.voidForm.submit) }'));
  assert.ok(feature('exception-packages/void-drawer.tsx').includes('searchConfig: { submitText: lock.text(copy.confirmVoid) }'));
});

test('A5 确认入库：Popconfirm→Dialog（Modal），完整影响说明、确认前零写入、取消/Esc 不提交', () => {
  const source = feature('inbound/confirm.tsx');
  assert.equal(source.includes('<Modal'), true);
  assert.equal(source.includes('<Popconfirm'), false);
  assert.equal(source.includes('title="确认本单实物及总重量已核对？"'), true);
  assert.equal(source.includes('确认后增加库存并保存审计记录；仅误确认可核对依赖后撤销，更正与退货另行处理。'), true);
  assert.equal(source.includes('okText={lock.text(\'确认入账\')}'), true);
  assert.equal(source.includes('cancelText="返回核对"'), true);
  assert.equal(source.includes('onOk={submit}'), true);
  assert.equal(source.includes('onCancel={close}'), true);
  assert.equal(source.includes('keyboard={!busy}'), true);
  assert.equal(source.includes('mask={{ closable: false }}'), true);
  // 唯一写调用位于 submit（由 Modal onOk 触发），打开/取消不写。
  const submitFn = source.slice(source.indexOf('function submit()'), source.indexOf('return ('));
  assert.equal(submitFn.includes('lock.run(() => confirm.mutateAsync())'), true);
  assert.equal(submitFn.includes('setOpen(false)'), true);
  assert.equal(count(source, /mutateAsync/g), 1);
  assert.equal(source.includes('setOpen(true)'), true);
});

test('A18 库存统计方式：只读 Popover→Tooltip，统计口径原文保留、无操作节点、hover+focus', () => {
  const source = feature('stock/workspace.tsx');
  const start = source.indexOf('function StockDensitySummary');
  const end = source.indexOf('function SummaryText', start);
  const block = source.slice(start, end);
  assert.equal(block.includes('<Popover'), false);
  assert.equal(block.includes('<Tooltip'), true);
  assert.equal(block.includes("trigger={['hover', 'focus']}"), true);
  assert.equal(block.includes('content={'), false);
  assert.equal(block.includes('title={'), true);
  assert.ok(block.includes('按包数和吨数登记 {tonnes(subtotal?.weightGrams ?? 0)} 吨 / {subtotal?.packages ?? 0} 包'));
  assert.ok(block.includes('按件重登记 {tonnes(bucket.weightGrams)} 吨 / {bucket.packages} 件'));
  assert.ok(block.includes('两种计量方式的已入账库存合计，1 件按 1 包计。'));
  assert.ok(block.includes('data-testid="stock-summary-scope"'));
  // 只读触发按钮仍是无操作的原生 button（非链接/按钮动作）。
  assert.equal(block.includes('type="button"'), true);
  assert.ok(block.includes('{split ? copy.split.hint : bucketCopy.mergedHint}'));
  // 其它真正带操作的 Popover 不动（库存视图面板仍保留 Popover）。
  assert.equal(source.includes('<Popover'), true);
});

test('P0-7 点名点位复用 O2 HintTooltip；O3 域内不自造 wrapper，按清单转换', () => {
  const hint = read('../src/components/HintTooltip.tsx');
  assert.ok(hint.includes('export function HintTooltip'));
  const files: [string, string[]][] = [
    ['outbound/p5-1/line-balance-table.tsx', ["./components/HintTooltip", '<HintTooltip title={loaded ? text.endLoadedBlocked : undefined} wrapperLabel={text.endLine}>']],
    ['outbound/plan-fields.tsx', ['../../components/HintTooltip', '<HintTooltip title={text.copy} wrapperLabel={text.copy}>']],
    ['stock/as-of-export.tsx', ['../../components/HintTooltip', 'wrapperLabel={asOfCopy.exportAction.preview}']],
    ['stock/as-of-filters.tsx', ['../../components/HintTooltip', 'focusable wrapperLabel={hint}']],
    ['stock/as-of-page.tsx', ['../../components/HintTooltip', 'focusable wrapperLabel={asOfCopy.basis.recalc}']],
    ['stock/as-of-pending.tsx', ['../../components/HintTooltip', '<HintTooltip title={asOfCopy.originalDate(row.businessDate)}>']],
    ['stock/as-of-table.tsx', ['../../components/HintTooltip', 'focusable wrapperLabel={asOfCopy.negative}']],
    ['stock/as-of-warehouse-totals.tsx', ['../../components/HintTooltip', 'focusable={disabled}']],
    ['stock/overview-aging.tsx', ['../../components/HintTooltip', '<HintTooltip title="无可确认库龄']],
    ['stock/overview-page.tsx', ['../../components/HintTooltip', 'focusable wrapperLabel={overviewCopy.asOfHint}']],
    ['stock/product-pending.tsx', ['../../components/HintTooltip', 'stockDetailCopy.originalBusinessDate(row.businessDate)']],
    ['stock/bucket-switch/cell-section.tsx', ['../../../components/HintTooltip', 'wrapperLabel={t.count}']],
    ['stock/query-attributes.tsx', ['../../components/HintTooltip', '<HintTooltip title={names.join(\'、\') || undefined}>']],
    ['stock/workspace.tsx', ['../../components/HintTooltip', 'focusable={Boolean(headerAsOf.dropped.length || headerAsOf.rangeChange)}']],
    ['stock/list-columns.tsx', ['../../components/HintTooltip', '<HintTooltip title={stockPageCopy.unknownAvailableHint}>']],
    ['inbound/list-header.tsx', ['../../components/HintTooltip', '<HintTooltip title={reason ?? text.summaryUnavailable}>']],
    ['outbound/list.tsx', ['../../components/HintTooltip', '<HintTooltip title={reason ?? text.summaryUnavailable}>']],
  ];
  for (const [path, markers] of files) {
    const source = feature(path);
    for (const marker of markers) assert.ok(source.includes(marker), `${path} 缺 ${marker}`);
  }
  // 点名 disabled Button 直接作为 Tooltip 子元素的旧写法已移除。
  assert.equal(feature('outbound/p5-1/line-balance-table.tsx').includes('<Tooltip'), false);
  assert.equal(feature('outbound/plan-fields.tsx').includes('<Tooltip'), false);
  assert.equal(/import\s+\{[^}]*\bTooltip\b[^}]*\}\s+from\s+'antd'/.test(feature('outbound/p5-1/line-balance-table.tsx')), false);
  // 不重复造第二套 wrapper（仅共享 components/HintTooltip 定义）。
  assert.equal(read('../src/components/HintTooltip.tsx').includes('data-hint-focusable'), true);
});
