import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import dayjs from 'dayjs';
import { accountCopy } from '../src/features/accounts/copy';
import { createAccountFormDirty, resetPasswordFormDirty } from '../src/features/accounts/form-dirty';
import { periodCopy } from '../src/features/accounting-periods/copy';
import { reopenFormDirty } from '../src/features/accounting-periods/form-dirty';
import { statementCopy } from '../src/features/statements/copy';
import { correctionFormDirty, generateBaseline, generateFormDirty } from '../src/features/statements/form-dirty';

/**
 * O4 核心（OVR-5 / OVR-6）：
 * - P0-6 关闭防丢输入：statements correction/generate、accounting-periods reopen、accounts create/reset
 *   按 O0 §3.4 的 S 类口径：有输入才确认放弃、取消/继续编辑保留输入、空表单直接关、密码不落盘、提交锁不弱化；
 * - P0-7 域内 Tooltip：点名点位与域内禁用/不可聚焦提示复用 O2 的 HintTooltip / HintIconButton，不重复造 wrapper；
 *   受控/纯文本 Tooltip 按 O0 不机械替换。
 */

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

const dirtyDiscard = '放弃修改';
const dirtyKeep = '继续编辑';

test('P0-6 statements：生成月单只在条件偏离打开时/上次成功生成时才算未保存', () => {
  const baseline = { period: '2026-11', batch: false, ownerCode: '' };
  assert.equal(generateFormDirty({ period: dayjs('2026-11-01'), batch: false, ownerCode: undefined }, baseline), false);
  assert.equal(generateFormDirty({ period: dayjs('2026-11-01'), batch: false, ownerCode: '' }, baseline), false);
  // 只选货主、只改月份、只勾批量都算有输入。
  assert.equal(generateFormDirty({ period: dayjs('2026-11-01'), ownerCode: 'DEMO-SUPPLIER' }, baseline), true);
  assert.equal(generateFormDirty({ period: dayjs('2026-10-01') }, baseline), true);
  assert.equal(generateFormDirty({ period: dayjs('2026-11-01'), batch: true }, baseline), true);
  // 清空日期（allowClear）也算未保存。
  assert.equal(generateFormDirty({ period: undefined, batch: false, ownerCode: '' }, baseline), true);
  // 改了又改回原条件：没有未保存内容，直接关闭不打扰。
  assert.equal(generateFormDirty({ period: dayjs('2026-10-01'), batch: true, ownerCode: 'X' }, baseline), true);
  assert.equal(generateFormDirty({ period: dayjs('2026-11-01'), batch: false, ownerCode: '' }, baseline), false);

  // 成功提交后以本次条件为新基线：结果仍展示时直接关闭，不再确认；再改条件仍提示。
  const submitted = { period: dayjs('2026-12-01'), batch: false, ownerCode: 'DEMO-SUPPLIER' };
  const next = generateBaseline(submitted);
  assert.deepEqual(next, { period: '2026-12', batch: false, ownerCode: 'DEMO-SUPPLIER' });
  assert.equal(generateFormDirty(submitted, next), false);
  assert.equal(generateFormDirty({ ...submitted, ownerCode: 'OTHER' }, next), true);
  assert.equal(generateFormDirty({ ...submitted, period: dayjs('2027-01-01') }, next), true);
});

test('P0-6 statements：更正版仅非空原因算未保存（空白不算）', () => {
  assert.equal(correctionFormDirty(undefined), false);
  assert.equal(correctionFormDirty({}), false);
  assert.equal(correctionFormDirty({ reason: '' }), false);
  assert.equal(correctionFormDirty({ reason: '   ' }), false);
  assert.equal(correctionFormDirty({ reason: '补录原因' }), true);
});

test('P0-6 accounting-periods：重开弹窗仅原因非空或已勾选确认才算未保存', () => {
  assert.equal(reopenFormDirty('', false), false);
  assert.equal(reopenFormDirty('   ', false), false);
  assert.equal(reopenFormDirty('补录上月入库单', false), true);
  assert.equal(reopenFormDirty('', true), true);
  assert.equal(reopenFormDirty('补录上月入库单', true), true);
});

test('P0-6 accounts：新建账号/重置密码关闭脏检查；纯空白不算输入，角色偏离默认值也算', () => {
  assert.equal(createAccountFormDirty({}, 'operator'), false);
  assert.equal(createAccountFormDirty({ username: '  ', displayName: ' ' }, 'operator'), false);
  assert.equal(createAccountFormDirty({ username: 'e2e-op' }, 'operator'), true);
  assert.equal(createAccountFormDirty({ displayName: '仓管员' }, 'operator'), true);
  assert.equal(createAccountFormDirty({ password: 'Passw0rd-12345' }, 'operator'), true);
  assert.equal(createAccountFormDirty({ confirmPassword: 'Passw0rd-12345' }, 'operator'), true);
  // 未输入任何文字、只把角色从「仓管员」改成「管理员」也是未保存修改。
  assert.equal(createAccountFormDirty({}, 'admin'), true);
  assert.equal(createAccountFormDirty({}, 'operator', 'operator'), false);

  assert.equal(resetPasswordFormDirty({}), false);
  assert.equal(resetPasswordFormDirty({ password: '', confirmPassword: '' }), false);
  assert.equal(resetPasswordFormDirty({ password: 'x' }), true);
  assert.equal(resetPasswordFormDirty({ confirmPassword: 'x' }), true);
});

test('P0-6 文案集中在各域 copy：放弃动作/继续编辑，不写“本机草稿会保留”', () => {
  for (const unsaved of [statementCopy.unsaved, periodCopy.unsaved, accountCopy.unsaved]) {
    assert.equal(unsaved.title, '有未保存的修改');
    assert.equal(unsaved.discard, dirtyDiscard);
    assert.equal(unsaved.keep, dirtyKeep);
    assert.equal(unsaved.hint.includes('不会保存'), true);
    assert.equal(unsaved.hint.includes('草稿'), false);
  }
});

test('P0-6 statements 弹窗：Esc/X/取消走同一确认；提交成功直关；提交中/确认中不重复弹、不关闭', () => {
  const correction = read('../src/features/statements/correction-modal.tsx');
  const generate = read('../src/features/statements/generate-modal.tsx');
  for (const [file, source] of [
    ['correction-modal', correction],
    ['generate-modal', generate],
  ] as const) {
    assert.match(source, /const \{ message, modal \} = App\.useApp\(\);/, `${file} 用上下文 modal`);
    assert.equal(source.includes('Modal.confirm('), false, `${file} 不用静态 Modal.confirm`);
    assert.equal(source.includes('onCancel={requestClose}'), true, `${file} onCancel 走守卫`);
    assert.equal(source.includes('if (busy || closing.current) return;'), true, `${file} 锁定/防重`);
    assert.equal(source.includes('autoFocusButton: \'cancel\''), true, `${file} 默认留在表单`);
    assert.equal(source.includes('afterClose: () => {'), true, `${file} 关闭后释放确认锁`);
    assert.equal(source.includes('localStorage'), false, `${file} 不落盘`);
    assert.equal(source.includes('useFormDraft'), false, `${file} S 类不接持久化草稿`);
    assert.equal(source.includes('okText: t.unsaved.discard'), true, `${file} 放弃动作词`);
    assert.equal(source.includes('cancelText: t.unsaved.keep'), true, `${file} 继续编辑`);
  }
  assert.equal(correction.includes('correctionFormDirty(form.getFieldsValue(true))'), true);
  assert.match(correction, /onGenerated\(outcome\.statementId\);\s*onClose\(\);/);
  assert.equal(generate.includes('generateFormDirty(form.getFieldsValue(true), baseline.current)'), true);
  assert.match(generate, /setOutcomes\(result\.items\);\s*baseline\.current = generateBaseline\(values\);/);
  // 原有提交锁属性/校验保留，不因确认而弱化。
  assert.equal(correction.includes('confirmLoading={busy}'), true);
  assert.equal(correction.includes('cancelButtonProps={{ disabled: busy }}'), true);
  assert.equal(correction.includes('closable={!busy}'), true);
  assert.equal(generate.includes('confirmLoading={busy}'), true);
  assert.equal(generate.includes('closable={!busy}'), true);
});

test('P0-6 accounting-periods 重开弹窗：有输入才确认、取消保留原因/勾选，提交锁不变', () => {
  const source = read('../src/features/accounting-periods/reopen-period-modal.tsx');
  assert.match(source, /const \{ modal \} = App\.useApp\(\);/);
  assert.equal(source.includes('Modal.confirm('), false);
  assert.equal(source.includes('if (mutation.isPending || closing.current) return;'), true);
  assert.equal(source.includes('reopenFormDirty(reason, confirmed)'), true);
  assert.equal(source.includes('onOk: close,'), true, '确认放弃后才执行原 close');
  assert.equal(source.includes('onCancel={requestClose}'), true);
  assert.equal(source.includes('okButtonProps={{ disabled: !valid }}'), true);
  assert.equal(source.includes('closable={!mutation.isPending}'), true);
  assert.equal(source.includes('localStorage'), false);
  assert.equal(source.includes('useFormDraft'), false);
});

test('P0-6 accounts 新建/重置：关闭守卫保留输入、密码不写任何草稿/本地存储、新建仍是 Drawer', () => {
  const create = read('../src/features/accounts/create-account-drawer.tsx');
  const reset = read('../src/features/accounts/reset-password-modal.tsx');
  for (const [file, source] of [
    ['create-account-drawer', create],
    ['reset-password-modal', reset],
  ] as const) {
    assert.match(source, /const \{ message, modal \} = App\.useApp\(\);/, `${file} 上下文 modal`);
    assert.equal(source.includes('Modal.confirm('), false, `${file} 不用静态 Modal.confirm`);
    assert.equal(source.includes('localStorage'), false, `${file} 不落盘`);
    assert.equal(source.includes('sessionStorage'), false, `${file} 不落盘`);
    assert.equal(source.includes('useFormDraft'), false, `${file} 不复用会存值的表单草稿`);
    assert.equal(source.includes('useBillingDirtyClose'), false, `${file} 不跨域引用 billing hook`);
    assert.equal(source.includes('okText: t.unsaved.discard'), true, `${file} 放弃动作词`);
    assert.equal(source.includes('cancelText: t.unsaved.keep'), true, `${file} 继续编辑`);
    assert.equal(source.includes('afterClose: () => {'), true);
    assert.equal(source.includes('autoFocusButton: \'cancel\''), true);
  }
  assert.equal(create.includes('createAccountFormDirty(form.getFieldsValue(true), role)'), true);
  assert.equal(create.includes('if (busy || closing.current) return;'), true);
  assert.equal(create.includes('<Drawer'), true, '新建账号仍为 Drawer（类型保持）');
  assert.equal(create.includes('<Modal'), false);
  assert.equal(create.includes('onClose={close}'), true, 'Esc/X/遮罩走守卫');
  assert.equal(create.includes('<Button onClick={close} disabled={busy}>'), true, '取消按钮走守卫');
  assert.equal(create.includes('void message.success(t.form.created(account.username));'), true);
  assert.match(create, /setBusy\(false\);\s*onClose\(\);/, '成功后直接关闭');
  assert.equal(create.includes('disabled={busy}'), true);

  assert.equal(reset.includes('resetPasswordFormDirty(form.getFieldsValue(true))'), true);
  assert.equal(reset.includes('if (busy || closing.current) return;'), true);
  assert.equal(reset.includes('onCancel={requestClose}'), true);
  assert.equal(reset.includes('okButtonProps={{ disabled: busy }}'), true);
  assert.match(reset, /setBusy\(false\);\s*onClose\(\);/, '成功后直接关闭');
});

test('P0-7 O4 点名点位：catalog/groups-section 两处禁用按钮复用 HintTooltip（无自造 wrapper）', () => {
  const groups = read('../src/features/catalog/groups-section.tsx');
  assert.equal(groups.includes("import { HintTooltip } from '../../components/HintTooltip';"), true);
  assert.equal(groups.includes('<HintTooltip title={selected.size ? undefined : copy.templateSelectedRequired}>'), true);
  assert.equal(
    groups.includes('<HintTooltip title={uniqueMissing > 0 ? copy.uniqueNotReady(uniqueMissing) : copy.uniqueReadyHint}>'),
    true,
  );
  assert.equal(groups.includes('<Tooltip'), false, '不再使用默认仅 hover 的 antd Tooltip');
  assert.equal(/import \{[^}]*\bTooltip\b[^}]*\} from 'antd'/.test(groups), false);
  // 共享 wrapper 已在 O2 统一提供：域内不得再写第二套可聚焦 span/role=button。
  assert.equal(groups.includes('data-hint-focusable'), false);
  assert.equal(groups.includes('role="button"'), false);
  assert.equal(groups.includes('<span tabIndex'), false);
  // 两处按钮的禁用条件与点击行为保持原样。
  assert.equal(groups.includes('disabled={!selected.size}'), true);
  assert.equal(groups.includes('disabled={stale || !selected.size || uniqueMissing > 0 || save.isPending}'), true);
});

test('P0-7 O4 域内：图标提示复用 HintIconButton；禁用导出/导入/新建与统计提示复用 HintTooltip', () => {
  const directory = read('../src/features/catalog/directory-search-table.tsx');
  assert.equal(directory.includes("import { HintIconButton } from '../../components/HintIconButton';"), true);
  assert.match(directory, /<HintIconButton\s+aria-label=\{`\$\{copy\.traceAction\} \$\{row\.barcode\}`\}/);
  assert.equal(directory.includes('<Tooltip'), false);

  const catalogTable = read('../src/features/master-data/catalog-table.tsx');
  assert.equal(catalogTable.includes("import { HintTooltip } from '../../components/HintTooltip';"), true);
  assert.equal(catalogTable.includes('<HintTooltip title={t.contactPendingHint}>'), true);
  assert.equal(
    catalogTable.includes('<HintTooltip key="import" title={config.ready ? undefined : config.reason}>'),
    true,
  );
  assert.equal(catalogTable.includes('<HintTooltip key="export" title={exportReason ?? t.exportHint(data?.total)}>'), true);
  for (const [file, source] of [
    ['catalog-table', catalogTable],
    ['product-table', read('../src/features/master-data/product-table.tsx')],
    ['vehicle-table', read('../src/features/master-data/vehicle-table.tsx')],
    ['batch-table', read('../src/features/master-data/batches/batch-table.tsx')],
  ] as const) {
    assert.equal(/import \{[^}]*\bTooltip\b[^}]*\} from 'antd'/.test(source), false, `${file} 不再直接用 antd Tooltip`);
    assert.equal(source.includes('<Tooltip'), false, `${file} 无默认仅 hover 的 Tooltip`);
    assert.equal(source.includes('tabIndex={config.ready ? -1 : 0}'), false, `${file} 不再自造条件可聚焦 span`);
    assert.equal(source.includes('tabIndex={productVerified ? -1 : 0}'), false, `${file} 不再自造条件可聚焦 span`);
    assert.equal(source.includes('data-hint-focusable'), false, `${file} 不自造可聚焦外层`);
    assert.equal(source.includes('role="button"'), false);
  }
  const productTable = read('../src/features/master-data/product-table.tsx');
  assert.equal(productTable.includes('<HintTooltip title={t.categoryUnverifiedHint}>'), true);
  assert.equal(productTable.includes('<HintTooltip key="export" title={exportReason ?? t.exportHint(data?.total)}>'), true);
  assert.equal(productTable.includes('disabled={!config.ready}'), false);
  const vehicleTable = read('../src/features/master-data/vehicle-table.tsx');
  assert.equal(
    vehicleTable.includes('<HintTooltip key="import" title={config.ready ? undefined : config.reason}>'),
    true,
  );
  assert.equal(
    vehicleTable.includes('<HintTooltip key="export" title={exportReason ?? t.exportHint(vehicles?.total)}>'),
    true,
  );
  const batchTable = read('../src/features/master-data/batches/batch-table.tsx');
  assert.equal(batchTable.includes('<HintTooltip title={batchCopy.gradeHint}>'), true);
  assert.equal(batchTable.includes('<HintTooltip key="import" title={batchCopy.contextScopeHint}>'), true);
  assert.equal(
    batchTable.includes('<HintTooltip key="new" title={productVerified ? undefined : batchCopy.newButtonBlocked}>'),
    true,
  );
  // 带入 HintTooltip 的禁用按钮保留原有 disabled 条件，只由共享 wrapper 补可聚焦外层。
  assert.equal(catalogTable.includes('<Button disabled={!config.ready} onClick={() => setImporting(true)}>'), true);
  assert.equal(vehicleTable.includes('<Button disabled={!config.ready} onClick={() => setImporting(true)}>'), true);
  assert.equal(
    batchTable.includes('<Button type="primary" disabled={!productVerified} onClick={() => setCreating(true)}>'),
    true,
  );
});

test('P0-7 O4 域内：statements 更多操作与期间原业务日期复用 HintTooltip；受控/纯文本提示保持不改', () => {
  const detail = read('../src/features/statements/detail.tsx');
  assert.equal(detail.includes("import { HintTooltip } from '../../components/HintTooltip';"), true);
  assert.equal(detail.includes('title={ownerInactive ? t.correctionForm.ownerInactive : undefined}'), true);
  assert.equal(detail.includes('wrapperLabel={t.detail.moreActions}'), true);
  assert.equal(detail.includes('<Tooltip'), false);
  // 下拉直接挂在可聚焦 Button 上：不额外多一个 Tab 停靠点，也不自造 role=button。
  const dropdownAt = detail.indexOf('<Dropdown');
  const inlineSpanAt = detail.indexOf("<span style={{ display: 'inline-block' }}>");
  const hintAt = detail.indexOf('<HintTooltip', dropdownAt);
  assert.equal(dropdownAt > 0 && inlineSpanAt > dropdownAt && hintAt > inlineSpanAt, true, 'Dropdown → span → HintTooltip(Button)');
  assert.equal(detail.includes('data-testid="statement-more-actions"'), true);
  assert.equal(detail.includes('aria-haspopup="menu"'), true);

  const pending = read('../src/features/accounting-periods/pending-documents.tsx');
  assert.equal(pending.includes("import { HintTooltip } from '../../components/HintTooltip';"), true);
  assert.equal(pending.includes('<HintTooltip title={t.pendingColumns.originalDate(row.businessDate)}>'), true);
  assert.equal(pending.includes('<Tooltip'), false);
  assert.equal(pending.includes('<span>{row.effectiveBusinessDate}</span>'), true, '可见日期文本保持原样');

  // O0 §3.5：受控/截断测量提示已具备 hover+focus（或由自身 focus 控制），不机械替换。
  const select = read('../src/features/master-data/select.tsx');
  assert.equal(select.includes("trigger={['hover', 'focus']}"), true);
  assert.equal(select.includes('open={hintOpen && Boolean(current)}'), true);
  const accountMenu = read('../src/features/identity/account-menu.tsx');
  assert.equal(accountMenu.includes('trigger={[]}'), true);
  assert.equal(accountMenu.includes('open={showName && !open}'), true);
  assert.equal(accountMenu.includes('aria-label={name || t.title}'), true);
  // 其余 O4 域文件不再残留默认仅 hover 的 antd Tooltip。
  for (const path of [
    '../src/features/statements/detail.tsx',
    '../src/features/catalog/groups-section.tsx',
    '../src/features/accounting-periods/pending-documents.tsx',
    '../src/features/master-data/catalog-table.tsx',
  ]) {
    assert.equal(/from 'antd'/.test(read(path)) && /\bTooltip\b/.test(read(path).split("from 'antd'")[0].slice(-400)), false, path);
  }
});
