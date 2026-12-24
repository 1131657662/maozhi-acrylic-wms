import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('A19: three reversible billing row toggles use inline Popconfirm with action words and no modal.confirm', () => {
  const cases = [
    ['../src/features/billing/settings-prices.tsx', 'copy.disableConfirm', 'copy.enableConfirm', 'toggle(row)'],
    ['../src/features/billing/settings-surcharges.tsx', 'copy.disabledDone', 'copy.enabledDone', 'toggle(row)'],
    ['../src/features/billing/settings-warehouse.tsx', 'agreementCopy.overlapHint', 'agreementCopy.overlapHint', 'toggleAgreement(row)'],
  ] as const;
  for (const [file, disableDesc, enableDesc, confirmCall] of cases) {
    const source = read(file);
    assert.match(source, /import \{[^\n]*\bPopconfirm\b[^\n]*\} from 'antd';/, file);
    assert.equal(source.includes('modal.confirm'), false, `${file}: no modal.confirm`);
    assert.match(source, /<Popconfirm[\s\S]{0,620}title=\{row\.enabled \? [\w.]+ : [\w.]+\}/, file);
    assert.ok(source.includes(disableDesc) && source.includes(enableDesc), `${file}: existing confirm copy preserved`);
    assert.match(source, /okText=\{row\.enabled \? [\w.]+ : [\w.]+\}/, file);
    assert.match(source, /cancelText=\{t\.common\.cancel\}/, file);
    assert.ok(source.includes(`return ${confirmCall};`), `${file}: write chain preserved`);
    assert.match(source, /onConfirm=\{\(\) => \{\s*returnToggleFocus\(\);\s*return (?:toggle|toggleAgreement)\(row\);/);
    assert.match(source, /onOpenChange=\{\(next\) => \{\s*if \(!next\) returnToggleFocus\(\);\s*\}\}/);
    assert.match(source, /import \{[^}]*\buseRef\b[^}]*\} from 'react';/);
    assert.match(source, /const toggleTrigger = useRef<HTMLElement \| null>\(null\);/);
    assert.match(source, /const returnToggleFocus = \(\) => \{\s*requestAnimationFrame\(\(\) => \{\s*const node = toggleTrigger\.current;\s*if \(node\?\.isConnected\) node\.focus\(\{ preventScroll: true \}\);/);
    assert.match(source, /onClick=\{\(event\) => \{\s*toggleTrigger\.current = event\.currentTarget;/);
    assert.match(source, /loading=\{togglingId === row\.id\}/, file);
  }
});

test('A11: invoice correction is a 720px Drawer preserving all fields, confirm, loading and dirty-close', () => {
  const source = read('../src/features/billing/invoice-correct-modal.tsx');
  assert.match(source, /import \{[^\n]*\bDrawer\b[^\n]*\} from 'antd';/);
  assert.equal(source.includes('<Modal'), false, 'no Modal JSX remains');
  const antdImport = source.match(/import \{[\s\S]*?\} from 'antd';/)?.[0] ?? '';
  assert.equal(/\bModal\b/.test(antdImport), false, 'Modal no longer imported from antd');
  assert.match(source, /export function InvoiceCorrectDrawer/);
  assert.match(source, /<Drawer[\s\S]{0,300}open=\{open\}/);
  assert.match(source, /width=\{720\}/);
  assert.match(source, /onClose=\{handleClose\}/);
  assert.match(source, /destroyOnHidden/);
  assert.match(source, /styles=\{\{ body: \{ overflowY: 'auto' \} \}\}/);
  assert.match(source, /data-testid="invoice-correct-drawer"/);
  // Full candidate/amount/reason/confirm/error/loading/lock behavior preserved.
  for (const marker of [
    'useFeeEvents',
    'pending_billing',
    'transferred',
    'rowSelection',
    'selectedIds',
    'sumAmounts',
    'delta',
    'expected',
    'copy.expectedReceivable',
    'copy.reason',
    'Input.TextArea',
    'invoice-correct-submit',
    'invoice-correct-cancel',
    'mutation.isPending',
    'modal.confirm',
    't.fees.drawer.unsavedTitle',
    'intent.value()',
    'correctInvoice',
    'useSubmissionKey',
  ]) {
    assert.ok(source.includes(marker), `missing preserved marker: ${marker}`);
  }
  assert.match(source, /function handleClose\(\)[\s\S]{0,700}if \(mutation\.isPending\) return;[\s\S]{0,700}modal\.confirm/);
  assert.match(source, /if \(!reason\.trim\(\)\)[\s\S]{0,160}setReasonError\(copy\.reasonRequired\)/);
  assert.match(read('../src/features/billing/invoice-detail-drawer.tsx'), /import \{ InvoiceCorrectDrawer \}/);
  assert.match(read('../src/features/billing/invoices-page.tsx'), /import \{ InvoiceCorrectDrawer \}/);
  assert.equal(read('../src/features/billing/invoice-detail-drawer.tsx').includes('InvoiceCorrectModal'), false);
  assert.equal(read('../src/features/billing/invoices-page.tsx').includes('InvoiceCorrectModal'), false);
});
