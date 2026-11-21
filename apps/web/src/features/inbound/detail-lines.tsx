import { Card, Descriptions, Table, type TableColumnsType } from 'antd';
import { documentExtraCopy, tonnes, type InboundReceipt } from '@wms/contracts';
import { receiptEditorCopy as editor } from './editor-copy';
import { detailCopy as text, detailValue } from './detail-copy';

const columns: TableColumnsType<InboundReceipt['lines'][number]> = [
  { title: editor.sequence, key: 'sequence', render: (_, __, index) => index + 1 },
  {
    title: editor.product,
    key: 'product',
    render: (_, line) => (
      <>
        <span>{detailValue(line.productName)}</span>
        <br />
        <span>{line.productCode}</span>
      </>
    ),
  },
  { title: text.model, key: 'model', render: (_, line) => detailValue(line.productModel) },
  { title: editor.packages, dataIndex: 'packages', align: 'right' },
  { title: text.weight, key: 'weight', align: 'right', render: (_, line) => tonnes(line.weightGrams) },
  { title: documentExtraCopy.lineMemo, key: 'memo', render: (_, line) => detailValue(line.memo) },
];

export function ReceiptLines({ lines }: { lines: InboundReceipt['lines'] }) {
  return (
    <Card title={text.linesTitle(lines.length)} size="small">
      <Table
        rowKey="id"
        size="small"
        aria-label={editor.detail}
        columns={columns}
        dataSource={lines}
        tableLayout="fixed"
        pagination={false}
      />
    </Card>
  );
}

export function ReceiptTotals({ receipt }: { receipt: InboundReceipt }) {
  const packages = receipt.lines.reduce((sum, line) => sum + line.packages, 0);
  const grams = receipt.lines.reduce((sum, line) => sum + line.weightGrams, 0);
  return (
    <Descriptions
      title={text.totals}
      size="small"
      items={[
        { key: 'rows', label: text.rows, children: receipt.lines.length },
        { key: 'packages', label: text.packages, children: packages },
        { key: 'tonnes', label: text.tonnes, children: tonnes(grams) },
        { key: 'supplier', label: text.supplier, children: detailValue(receipt.supplierName) },
        { key: 'warehouse', label: text.warehouse, children: detailValue(receipt.warehouseName) },
      ]}
    />
  );
}
