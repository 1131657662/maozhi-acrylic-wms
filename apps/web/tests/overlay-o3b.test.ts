import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { stockPageCopy } from '../src/features/stock/stock-copy';
import { text as scanText } from '../src/features/scan-workbench/copy';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const count = (source: string, pattern: RegExp) => (source.match(pattern) ?? []).length;
const between = (source: string, startMarker: string, endMarker: string) => {
  const start = source.indexOf(startMarker);
  assert.notEqual(start, -1, `missing start marker ${startMarker}`);
  const end = source.indexOf(endMarker, start);
  assert.notEqual(end, -1, `missing end marker ${endMarker}`);
  return source.slice(start, end);
};

test('A7 显示方案设置：Modal→Drawer（size 880）且不再渲染/导入 Modal', () => {
  const source = read('../src/features/stock/query-attributes.tsx');
  const panel = between(source, 'export function StockDisplaySettings(', '/** 列表/预览字段取值');
  assert.equal(panel.includes('<Drawer'), true);
  assert.equal(panel.includes('</Drawer>'), true);
  assert.equal(panel.includes('<Modal'), false);
  assert.equal(panel.includes('</Modal>'), false);
  assert.equal(source.includes('<Modal'), false, 'query-attributes 不再有 Modal 渲染');
  const antdImport = source.slice(source.indexOf("from 'antd'") - 900, source.indexOf("from 'antd'"));
  assert.equal(/\bModal\b/.test(antdImport), false, 'antd import 不再包含 Modal');
  // Drawer 关键属性：受控 open、onClose=requestClose、size 880、保留 destroyOnHidden 与 footer。
  assert.equal(panel.includes('open={open}'), true);
  assert.equal(panel.includes('onClose={() => void requestClose()}'), true);
  assert.equal(panel.includes('size={880}'), true);
  assert.equal(panel.includes('width={880}'), false);
  assert.equal(panel.includes('destroyOnHidden'), true);
  assert.equal(panel.includes('footer={'), true);
  assert.equal(panel.includes('title={copy.display.title}'), true);
  assert.equal(panel.includes('data-testid="stock-display-settings"'), true);
});

test('A7 显示方案设置：全部配置/实时预览/保存/应用/恢复默认/加载/错误/权限入口保留', () => {
  const source = read('../src/features/stock/query-attributes.tsx');
  const panel = between(source, 'export function StockDisplaySettings(', '/** 列表/预览字段取值');
  // 多段配置：方案范围、显示列、分享列、分组/计量/图片分行、预览、模式与分行、显示项。
  for (const marker of [
    '<Radio.Group',
    'copy.display.commonScope',
    'copy.display.ownerScope',
    'copy.display.saveCommon',
    'copy.display.saveOwner',
    'copy.display.restoreInherit',
    'copy.display.viewColumn',
    'copy.display.shareColumn',
    'copy.display.groupMode',
    'copy.display.stockBasis',
    'copy.display.imageSplit',
    'copy.display.preview',
    'copy.display.rowMode',
    'copy.display.columns',
    'copy.display.columnLastMovement',
  ])
    assert.equal(panel.includes(marker), true, `缺少配置 ${marker}`);
  // 实时预览：前 3 行预览与逐行渲染仍在。
  assert.equal(panel.includes('const preview = previewRows.slice(0, 3);'), true);
  assert.equal(panel.includes('data-testid="stock-display-preview"'), true);
  assert.equal(panel.includes('data-testid="stock-display-preview-row"'), true);
  assert.equal(panel.includes('displayFieldValue(row, field)'), true);
  // 保存/方案加载/错误/权限：既有 mutation、owner overview、权限门控不变。
  assert.equal(panel.includes('useMutation({'), true);
  assert.equal(panel.includes('saveStockDisplayPlan({ ...args, idempotencyKey: crypto.randomUUID() })'), true);
  assert.equal(panel.includes('useOwnerCapabilityOverview(scopeOwner ?? \'\', Boolean(scopeOwner) && admin && open)'), true);
  assert.equal(panel.includes('saveOwner.mutate('), true);
  assert.equal(panel.includes('savePlan.mutate({ config: planDraft, baseRevision: plan.revision })'), true);
  assert.equal(panel.includes('if (!admin || !scopeOwner) return;'), true);
  assert.equal(panel.includes('loading={savePlan.isPending} disabled={!plan}'), true);
  assert.equal(panel.includes('loading={saveOwner.isPending}'), true);
  assert.equal(panel.includes('message.error(error.message || copy.display.saveFailed)'), true);
  assert.equal(panel.includes('{!admin && ('), true);
  // 显式入口：应用（仅本页）、保存本机偏好、恢复默认、保存公共/货主、强制覆盖、恢复继承。
  for (const testid of [
    'stock-display-save-common',
    'stock-display-force-override',
    'stock-display-save-owner',
    'stock-display-restore-inherit',
    'stock-display-apply-temp',
  ])
    assert.equal(panel.includes(`data-testid="${testid}"`), true, testid);
  assert.equal(panel.includes('onApply(draft, planDraft);'), true);
  assert.equal(panel.includes('onClose();'), true);
  assert.equal(panel.includes('<Button onClick={() => onSave(draft)}>保存本机偏好</Button>'), true);
  assert.equal(panel.includes('onReset(); setDraft({ view: \'rows\', split: \'\', show: [] }); setPlanDraft(defaultStockDisplayPlan());'), true);
});

test('A7 显示方案设置：P0-6 stockDisplayDirty 脏关闭契约保持（Drawer onClose/Esc/X 先确认；取消保留；放弃才关）', () => {
  const source = read('../src/features/stock/query-attributes.tsx');
  const panel = between(source, 'export function StockDisplaySettings(', '/** 列表/预览字段取值');
  assert.equal(panel.includes('const dirty = stockDisplayDirty(draft, value, planDraft, serverConfig);'), true);
  assert.equal(panel.includes('onClose={() => void requestClose()}'), true);
  assert.equal(panel.includes('if (!dirty) {'), true);
  assert.equal(panel.includes('title: formCopy.unsaved'), true);
  assert.equal(panel.includes('content: copy.display.leaveHint'), true);
  assert.equal(panel.includes('okText: formCopy.abandon'), true);
  assert.equal(panel.includes('cancelText: formCopy.keep'), true);
  assert.equal(panel.includes("autoFocusButton: 'cancel'"), true);
  assert.equal(panel.includes('if (discard) closeAndReturnFocus();'), true);
  assert.equal(panel.includes('if (closing.current) return;'), true);
  assert.equal(panel.includes('closing.current = false;'), true);
  // 取消/继续编辑分支不调用 onClose；只有确认放弃才关闭（显式应用/保存路径不走 requestClose）。
  const requestClose = between(panel, 'async function requestClose()', 'const signature =');
  assert.equal(requestClose.includes('if (!dirty) {'), true);
  assert.equal(count(requestClose, /closeAndReturnFocus\(\)/g), 2, '仅非脏直关 + discard 后关闭');
  assert.equal(/onClose\(\);/.test(requestClose), false);
  assert.equal(panel.includes('function closeAndReturnFocus() {'), true);
  assert.equal(panel.includes('onClose();'), true);
  assert.equal(panel.includes('window.requestAnimationFrame(() => window.requestAnimationFrame(returnFocusAfterClose));'), true);
  assert.equal(panel.includes('const { message, modal } = App.useApp();'), true);
  // 应用仍然是显式关闭（不能被脏确认拦成二次确认）。
  const applyBlock = between(panel, 'data-testid="stock-display-apply-temp"', '</Button>');
  assert.equal(applyBlock.includes('onApply(draft, planDraft);'), true);
  assert.equal(applyBlock.includes('closeAndReturnFocus();'), true);
  // 恢复默认保留在 Drawer footer 内。
  assert.equal(panel.includes('copy.display.reset'), true);
});

test('A20 清空已选：modal.confirm→锚定 Popconfirm；取消不写、确认才清、动作词/写链/只看已选保持', () => {
  const source = read('../src/features/stock/workspace.tsx');
  assert.equal(source.includes('<Popconfirm'), true);
  assert.equal(source.includes('confirmClearSelection'), false, '旧命令式确认函数已移除');
  const pop = between(source, '<Popconfirm', '</Popconfirm>');
  assert.equal(pop.includes('title={copy.selection.clearConfirmTitle}'), true);
  assert.equal(pop.includes('description={copy.selection.clearConfirmContent}'), true);
  assert.equal(pop.includes('okText={copy.selection.clearConfirmOk}'), true);
  assert.equal(pop.includes('cancelText={copy.selection.clearConfirmCancel}'), true);
  assert.equal(pop.includes('okButtonProps={{ danger: true }}'), true);
  assert.equal(pop.includes('onOpenChange={(next) => {'), true);
  assert.equal(pop.includes('clearSelectionButton.current?.focus({ preventScroll: true })'), true);
  assert.equal(pop.includes('ref={clearSelectionButton}'), true);
  assert.equal(pop.includes('onConfirm={() => {'), true);
  assert.equal(pop.includes('selection.clear();'), true);
  assert.equal(pop.includes('if (onlySelected) exitOnlySelected();'), true);
  assert.equal(pop.includes('message.success(copy.selection.cleared);'), true);
  // 触发器仍是已选栏内的原生按钮（锚定），可访问名与 testid 不变。
  for (const marker of ['size="small"', 'aria-label="清空选择"', 'data-testid="stock-selection-clear"', 'ref={clearSelectionButton}'])
    assert.equal(pop.includes(marker), true, `清空已选触发按钮保留 ${marker}`);
  assert.match(pop, /<Button[\s\S]*?data-testid="stock-selection-clear"[\s\S]*?>\s*\{copy\.selection\.clear\}\s*<\/Button>/);
  assert.equal(pop.includes('{copy.selection.clear}'), true);
  // 清空确认不再走 modal.confirm（仅保留无关的按已选查截止确认）。
  assert.equal(count(source, /copy\.selection\.clearConfirmTitle/g), 1);
  assert.match(source, /modal\.confirm\(\{\s+title: copy\.selection\.asOfRangeTitle/);
  // 文案：标题点名、动作词「清空已选」、取消保留。
  assert.equal(stockPageCopy.selection.clearConfirmTitle, '清空已选？');
  assert.equal(stockPageCopy.selection.clearConfirmContent, '将移除全部已选行，不影响库存与筛选条件。');
  assert.equal(stockPageCopy.selection.clearConfirmOk, '清空已选');
  assert.equal(stockPageCopy.selection.clearConfirmCancel, '取消');
  assert.equal(stockPageCopy.selection.clear, '清空已选');
});

test('A21 撤回最近计数：modal.confirm→锚定 Popconfirm；取消不写、确认走原 revoke 命令与幂等/审计链', () => {
  const source = read('../src/features/scan-workbench/footer.tsx');
  assert.equal(source.includes('<Popconfirm'), true);
  assert.equal(source.includes('useLockedConfirm'), false, '不再使用命令式 useLockedConfirm');
  assert.equal(source.includes('modal.confirm'), false);
  assert.equal(source.includes('Modal'), false);
  const pop = between(source, '<Popconfirm', '</Popconfirm>');
  assert.equal(pop.includes('title={text.undoTitle}'), true);
  assert.equal(pop.includes('{latest.barcode}'), true);
  assert.equal(pop.includes('{text.undoNotice}'), true);
  assert.equal(pop.includes('okText={text.confirm}'), true);
  assert.equal(pop.includes('cancelText={text.cancel}'), true);
  assert.equal(pop.includes('onConfirm={() => undoLatest()}'), true);
  assert.equal(pop.includes('onOpenChange={(next) => {'), true);
  assert.equal(pop.includes('undoButton.current'), true);
  assert.equal(pop.includes('ref={undoButton}'), true);
  assert.equal(pop.includes('disabled={!editable || !latest || command.busy}'), true);
  assert.equal(pop.includes('<Button ref={undoButton} danger disabled={!editable || !latest || command.busy}>'), true);
  assert.equal(pop.includes('{text.undo}'), true);
  // 写链：仍是 command.run({kind:'revoke', recordId: latest.id})，未绕过提交锁/幂等/审计；失败由工作台呈现并保留原错误。
  const undo = between(source, 'async function undoLatest()', 'return (');
  assert.equal(undo.includes("await command.run({ kind: 'revoke', recordId: latest.id });"), true);
  assert.equal(undo.includes('catch {'), true);
  assert.equal(source.includes('useCountingCommand'), false, 'footer 不重建命令/幂等实现，只消费传入 command');
  assert.equal(source.includes('CountingCommand'), true);
  assert.equal(count(source, /command\.run\(/g), 1);
  // 其余按钮/下载错误提示不变。
  assert.equal(source.includes('{download.error && <RequestError error={download.error} />}'), true);
  assert.equal(source.includes('onClick={() => void fill()}'), true);
  assert.equal(source.includes('onClick={() => download.mutate()}'), true);
  assert.equal(source.includes('<Button onClick={close}>{text.close}</Button>'), true);
  // 文案保持：撤销语义/轻确认取消。
  assert.equal(scanText.undoTitle, '撤销这条清点记录');
  assert.equal(scanText.undoNotice, '撤销后不再计入进度、预填与导出，原记录仍保留。');
  assert.equal(scanText.confirm, '确认撤销');
  assert.equal(scanText.cancel, '取消');
  assert.equal(scanText.undo, '撤销上一条');
});
