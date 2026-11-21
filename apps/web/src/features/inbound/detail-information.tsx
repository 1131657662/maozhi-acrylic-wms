import { Card, Descriptions } from 'antd';
import { billTypeText, documentExtraCopy, type InboundReceipt } from '@wms/contracts';
import { formatTime } from '../../lib/format-time';
import { detailCopy as text, detailValue } from './detail-copy';

export function ReceiptInformation({ receipt }: { receipt: InboundReceipt }) {
  const fields = [
    [text.supplier, receipt.supplierName],
    [text.warehouse, receipt.warehouseName],
    [text.date, receipt.effectiveBusinessDate],
    [text.deliveryNo, receipt.deliveryNo],
    [text.vehicleNo, receipt.vehicleNo],
    [documentExtraCopy.containerNo, receipt.containerNo],
    [documentExtraCopy.billType, receipt.billType ? billTypeText('inbound', receipt.billType) : null],
    [text.creator, receipt.createdBy],
    [text.createdAt, formatTime(receipt.createdAt)],
    [text.sender, receipt.deliveryName],
    [text.phone, receipt.deliveryPhone],
    [text.address, receipt.deliveryAddress],
    [text.memo, receipt.memo],
  ] as const;
  return (
    <Card title={text.info} size="small">
      <Descriptions
        size="small"
        items={fields.map(([label, value]) => ({
          key: label,
          label,
          children: detailValue(value),
          span: label === text.memo ? 'filled' : 1,
        }))}
      />
    </Card>
  );
}
