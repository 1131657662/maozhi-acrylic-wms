import { Button, Form, Space } from 'antd';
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
  onCancel,
}: {
  busy: boolean;
  submitLabel: string;
  onCancel: () => void;
}) {
  const form = Form.useFormInstance();
  return (
    <footer className="receipt-submit">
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
