import { Button, Form, Popconfirm, Space } from 'antd';
import { tonnes as formatTonnes } from '@wms/contracts';
import { receiptEditorCopy as text } from './editor-copy';
import type { ReceiptLine } from './editor-lines';

export function ReceiptTotals() {
  const form = Form.useFormInstance();
  const lines: ReceiptLine[] = Form.useWatch('lines', form) ?? [];
  const packages = lines.reduce((sum, line) => sum + (line?.packages ?? 0), 0);
  const grams = lines.reduce((sum, line) => sum + Math.round((line?.weightTonnes ?? 0) * 1_000_000), 0);
  return (
    <div className="receipt-totals" aria-live="polite">
      <strong>{text.total}</strong>
      <span>{packages} 包</span>
      <span>{formatTonnes(grams)} 吨</span>
    </div>
  );
}

export function ReceiptFooter({
  busy,
  submitLabel,
  resetPrompt,
  onCancel,
  onReset,
}: {
  busy: boolean;
  submitLabel: string;
  resetPrompt: string;
  onCancel: () => void;
  onReset: () => void;
}) {
  const form = Form.useFormInstance();
  return (
    <footer className="receipt-submit">
      <Popconfirm disabled={busy} title={resetPrompt} okText={text.confirmReset} cancelText={text.cancel} onConfirm={() => { if (!busy) onReset(); }}>
        <Button type="text" disabled={busy}>{text.reset}</Button>
      </Popconfirm>
      <ReceiptTotals />
      <Space>
        <Button disabled={busy} onClick={onCancel}>
          {text.cancel}
        </Button>
        <Button type="primary" onClick={() => form.submit()} loading={busy} disabled={busy}>
          {submitLabel}
        </Button>
      </Space>
    </footer>
  );
}
