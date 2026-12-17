import { useState } from 'react';
import { Button, Typography } from 'antd';
import { billTypeText, documentExtraCopy, type InboundReceipt } from '@wms/contracts';
import { formatTime } from '../../lib/format-time';
import { detailCopy as text, detailValue } from './detail-copy';
import { OwnerCapabilityTag } from '../master-data/owner-capability';

/** P15-D：单据元信息默认折叠，展开后先给 6 行关键字段，其余「展开全部」再显示（不丢字段）。 */
const PREVIEW_ROWS = 6;

export function ReceiptInformation({ receipt }: { receipt: InboundReceipt }) {
  const [all, setAll] = useState(false);
  // T2 契约补充 capabilityVersionNo 后自动显示绑定版本；当前接口未返回时只显示当前设置提示。
  const bound = receipt as InboundReceipt & { capabilityVersionNo?: number | null };
  const fields = [
    [text.owner, receipt.ownerName],
    [text.warehouse, receipt.warehouseName],
    [text.date, receipt.effectiveBusinessDate],
    [text.vehicleNo, receipt.vehicleNo],
    [documentExtraCopy.billType, receipt.billType ? billTypeText('inbound', receipt.billType) : null],
    [documentExtraCopy.containerNo, receipt.containerNo],
    [text.deliveryNo, receipt.deliveryNo],
    [text.memo, receipt.memo],
    [text.creator, receipt.createdBy],
    [text.createdAt, formatTime(receipt.createdAt)],
    [text.sender, receipt.deliveryName],
    [text.phone, receipt.deliveryPhone],
    [text.address, receipt.deliveryAddress],
  ] as const;
  const rows = all ? fields : fields.slice(0, PREVIEW_ROWS);
  const more = fields.length > PREVIEW_ROWS;
  return (
    <details className="object-information">
      <summary>
        {text.metadata}
        {' · '}
        {text.fieldCount(fields.length)}
      </summary>
      <dl className="object-meta">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              {label === text.memo && value ? (
                <Typography.Paragraph
                  ellipsis={{
                    rows: 2,
                    expandable: 'collapsible',
                    symbol: (expanded) => (expanded ? text.collapse : text.allFields),
                  }}
                >
                  {value}
                </Typography.Paragraph>
              ) : label === documentExtraCopy.containerNo ? (
                value?.trim() ? value : '—'
              ) : (
                detailValue(value)
              )}
            </dd>
          </div>
        ))}
      </dl>
      {more && (
        <Button type="link" size="small" onClick={() => setAll(!all)} aria-expanded={all}>
          {all ? text.collapse : text.allFields}
        </Button>
      )}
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
