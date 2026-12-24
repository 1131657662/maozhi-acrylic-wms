import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readdirSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const dirs = ['../src/features/print', '../src/features/billing', '../src/features/print-config'];
const domainFiles = dirs.flatMap((dir) =>
  readdirSync(new URL(dir, import.meta.url))
    .filter((name) => name.endsWith('.tsx'))
    .map((name) => `${dir}/${name}`),
);
const sources = new Map(domainFiles.map((file) => [file, read(file)]));
const has = (file: string, pattern: RegExp) => assert.match(sources.get(file) ?? read(file), pattern, file);

test('P0-1/P0-9: shared PrintTrigger is click/keyboard only and config links are outside Tooltip', () => {
  const trigger = read('../src/features/print/print-trigger.tsx');
  assert.match(trigger, /export function PrintTrigger/);
  assert.match(trigger, /HintTooltip/);
  assert.match(trigger, /aria-disabled=\{disabled\}/);
  assert.match(trigger, /aria-haspopup="dialog"/);
  assert.match(trigger, /if \(disabled\) return/);
  assert.equal(/onMouseEnter|onFocus=/.test(trigger), false, 'print trigger must not auto-open on hover/focus');

  for (const file of [
    '../src/features/print/print-panel.tsx',
    '../src/features/print/report-export.tsx',
    '../src/features/billing/billing-print-panel.tsx',
  ]) {
    const source = read(file);
    assert.match(source, /PrintTrigger/);
    assert.equal(source.includes('onMouseEnter={'), false, `${file}: no hover auto-open`);
    assert.equal(/onFocus=\{\(\) => \{[\s\S]{0,240}openPanel\(\)/.test(source), false, `${file}: no focus auto-open`);
  }
  const printPanel = read('../src/features/print/print-panel.tsx');
  assert.match(printPanel, /disabled && noTemplate && admin/);
  assert.match(printPanel, /<Link to="\/print-config\?tab=templates" style=\{\{ marginInlineStart: 'var\(--wms-space-8\)' \}\}>/);
  const billingPanel = read('../src/features/billing/billing-print-panel.tsx');
  assert.match(billingPanel, /disabled && noTemplate && admin/);
  assert.match(billingPanel, /<Link to="\/print-config\?tab=templates" style=\{\{ marginInlineStart: 'var\(--wms-space-8\)' \}\}>/);
  // Tooltip contents must not contain a clickable Link: config links are siblings outside HintTooltip.
  for (const source of [printPanel, billingPanel]) {
    assert.equal(/<HintTooltip[^>]*>[\s\S]{0,700}<Link /.test(source), false);
  }
});

test('P0-7: all print/billing/print-config Tooltip usages reuse HintTooltip (no local wrapper)', () => {
  for (const [file, source] of sources) {
    assert.equal(source.includes('<Tooltip'), false, `${file}: raw antd Tooltip`);
    assert.equal(source.includes('</Tooltip>'), false, `${file}: raw antd Tooltip closing`);
    assert.equal(/function\s+\w*Tooltip\w*\s*\(/.test(source), false, `${file}: duplicate Tooltip wrapper`);
  }
  const withHint = [...sources.entries()].filter(([, source]) => source.includes('<HintTooltip'));
  assert.ok(withHint.length >= 15, `expected domain-wide HintTooltip reuse, got ${withHint.length}`);
  for (const [file, source] of withHint) {
    assert.match(source, /import \{ HintTooltip \} from '\.\.\/\.\.\/components\/HintTooltip';/, file);
  }
  const shared = read('../src/features/billing/shared.tsx');
  assert.match(shared, /export function GuardedButton/);
  assert.match(shared, /<HintTooltip title=\{reason\}>/);
});

test('P0-4: template drawer save-and-enable uses the same publish confirmation as templates-tab', () => {
  const drawer = read('../src/features/print-config/template-drawer.tsx');
  assert.match(drawer, /import \{[^\n]*Popconfirm[^\n]*\} from 'antd';/);
  assert.match(drawer, /enabled && !published \? \(/);
  assert.match(drawer, /<Popconfirm[\s\S]{0,220}title=\{copy\.publishConfirm\}[\s\S]{0,120}onConfirm=\{\(\) => void save\(\)\}/);
  assert.match(drawer, /copy\.saveAndEnable/);
});

test('P0-8: static Modal.confirm is gone; App.useApp modal supplies theme/context', () => {
  for (const [file, source] of sources) {
    assert.equal(/\bModal\.confirm\s*\(/.test(source), false, `${file}: static Modal.confirm`);
  }
  const dirty = read('../src/features/billing/use-billing-dirty-close.ts');
  assert.match(dirty, /import \{ App, type FormInstance \} from 'antd';/);
  assert.match(dirty, /const \{ modal \} = App\.useApp\(\);/);
  assert.match(dirty, /modal\.confirm\(\{/);
  assert.match(dirty, /\[extraDirty, form, modal, onClose\]/);
  const feeForm = read('../src/features/billing/fee-form-drawer.tsx');
  assert.match(feeForm, /const \{ message, modal \} = App\.useApp\(\);/);
  assert.match(feeForm, /modal\.confirm\(\{/);
  assert.equal(/from 'antd';[\s\S]{0,200}\bModal\b/.test(feeForm.split('\n')[2] ?? ''), false);
});

test('P0-6: billing container/fee/invoice closes confirm unsaved input; pure filter pages untouched', () => {
  const container = read('../src/features/billing/container-drawer.tsx');
  assert.match(container, /const \[warehouseCode, setWarehouseCode\]/);
  assert.match(container, /const dirty = editable && admin &&/);
  assert.match(container, /function handleClose\(\)/);
  assert.match(container, /t\.fees\.drawer\.unsavedTitle/);
  assert.match(container, /onClose=\{handleClose\}/);
  assert.match(container, /<Button onClick=\{handleClose\}>/);

  const feeDialogs = read('../src/features/billing/fee-dialogs.tsx');
  assert.equal((feeDialogs.match(/!form\.isFieldsTouched\(\)/g) ?? []).length, 2);
  assert.equal((feeDialogs.match(/function handleClose\(\)/g) ?? []).length, 2);
  assert.equal((feeDialogs.match(/onCancel=\{handleClose\}/g) ?? []).length, 2);
  assert.equal((feeDialogs.match(/t\.fees\.drawer\.unsavedDiscard/g) ?? []).length, 2);

  const invoice = read('../src/features/billing/invoice-correct-modal.tsx');
  assert.match(invoice, /if \(!reason\.trim\(\) && selectedIds\.length === 0\)/);
  assert.match(invoice, /function handleClose\(\)/);
  // O1b/A11（OVR-8）：更正费用由 720px Modal 改为 720px Drawer，dirty-close 走 Drawer onClose。
  assert.match(invoice, /onClose=\{handleClose\}/);
  assert.match(invoice, /<Drawer\b/);
  assert.equal(invoice.includes('<Modal'), false);
  assert.match(invoice, /setSelectedIds\(\[\]\);/);
  assert.match(invoice, /t\.fees\.drawer\.unsavedKeep/);
  // Filter-only forms do not get a dirty-close confirmation.
  const feesPage = read('../src/features/billing/fees-page.tsx');
  assert.equal(feesPage.includes('unsavedTitle'), false);
  assert.equal(feesPage.includes('useBillingDirtyClose'), false);
});

test('P0-1 handled links in billing print panel empty state remain reachable and templates-tab unchanged', () => {
  const billing = read('../src/features/billing/billing-print-panel.tsx');
  assert.match(billing, /<Link to="\/print-config\?tab=templates" onClick=\{\(\) => setOpen\(false\)\}>/);
  const tabs = read('../src/features/print-config/templates-tab.tsx');
  assert.match(tabs, /title=\{copy\.publishConfirm\}/);
});
