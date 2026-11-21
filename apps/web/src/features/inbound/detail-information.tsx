import { useState } from 'react';
import { Button, Typography } from 'antd';
import { billTypeText, documentExtraCopy, type InboundReceipt } from '@wms/contracts';
import { formatTime } from '../../lib/format-time';
import { detailCopy as text, detailValue } from './detail-copy';

export function ReceiptInformation({ receipt: r }: { receipt: InboundReceipt }) {
  const [all, setAll] = useState(false);
  const fields = [
    [text.deliveryNo, r.deliveryNo],
    [documentExtraCopy.containerNo, r.containerNo],
    [documentExtraCopy.billType, r.billType ? billTypeText('inbound', r.billType) : null],
    [text.sender, r.deliveryName],
    [text.phone, r.deliveryPhone],
    [text.address, r.deliveryAddress],
    [text.creator, r.createdBy],
    [text.createdAt, formatTime(r.createdAt)],
    [text.memo, r.memo],
  ] as const;
  const missing = fields.some(([, v]) => detailValue(v) === text.missing);
  return (
    <section aria-label={text.metadata}>
      <h2>{text.metadata}</h2>
      <dl className="object-meta">
        {fields
          .filter(([, v]) => all || detailValue(v) !== text.missing)
          .map(([label, value]) => (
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
      {missing && (
        <Button type="link" size="small" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? text.collapse : text.allFields}
        </Button>
      )}
    </section>
  );
}
