import { Typography } from 'antd';
import { billTypeText, documentExtraCopy, type InboundReceipt } from '@wms/contracts';
import { formatTime } from '../../lib/format-time';
import { detailCopy as text, detailValue } from './detail-copy';
import { OwnerCapabilityTag } from '../master-data/owner-capability';

export function ReceiptInformation({ receipt }: { receipt: InboundReceipt }) {
  // T2 契约补充 capabilityVersionNo 后自动显示绑定版本；当前接口未返回时只显示当前设置提示。
  const bound = receipt as InboundReceipt & { capabilityVersionNo?: number | null };
  const fields = [
    [text.owner, receipt.ownerName],
    [text.warehouse, receipt.warehouseName],
    [text.date, receipt.effectiveBusinessDate],
    [text.vehicleNo, receipt.vehicleNo],
    [text.deliveryNo, receipt.deliveryNo],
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
    <details className="object-information">
      <summary>{text.metadata}</summary>
      <dl className="object-meta">
        {fields.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              {label === text.memo && value ? (
                <Typography.Paragraph
                  ellipsis={{
                    rows: 2,
                    expandable: 'collapsible',
                    symbol: (expanded) => (expanded ? text.collapse : '展开'),
                  }}
                >
                  {value}
                </Typography.Paragraph>
              ) : (
                detailValue(value)
              )}
            </dd>
          </div>
        ))}
      </dl>
      <div style={{ marginTop: 8 }}>
        <OwnerCapabilityTag
          ownerCode={receipt.ownerCode}
          boundVersionNo={bound.capabilityVersionNo}
          boundVersionProvided={'capabilityVersionNo' in receipt}
        />
      </div>
    </details>
  );
}
