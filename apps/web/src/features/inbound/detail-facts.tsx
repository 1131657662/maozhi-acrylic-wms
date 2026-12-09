import { tonnes, type InboundReceipt } from '@wms/contracts';
import { OverflowText } from '../../components/OverflowText';
import { detailCopy as text, detailValue } from './detail-copy';

export function receiptAmounts(lines: InboundReceipt['lines']) {
  return lines.reduce(
    (sum, line) => ({ packages: sum.packages + line.packages, grams: sum.grams + line.weightGrams }),
    { packages: 0, grams: 0 },
  );
}

export function ReceiptFacts({ receipt }: { receipt: InboundReceipt }) {
  const sum = receiptAmounts(receipt.lines);
  const corrected = receipt.corrections?.records.length ? receipt.corrections.effective : null;
  // P8-D：摘要带一行 6 项（货主/仓库/业务日期/车号/行数/包吨）；有数量更正时并列原单与当前有效。
  const row = [
    [text.owner, receipt.ownerName],
    [text.warehouse, receipt.warehouseName],
    [text.date, receipt.effectiveBusinessDate],
    [text.vehicleNo, receipt.vehicleNo],
    [text.rows, String(receipt.lines.length)],
    ...(corrected
      ? [
          [text.original, text.quantity(sum.packages, tonnes(sum.grams))],
          [text.effective, text.quantity(corrected.packages, tonnes(corrected.weightGrams))],
        ]
      : [[text.packagesTonnes, text.quantity(sum.packages, tonnes(sum.grams))]]),
  ] as const;
  return (
    <section className="object-facts" aria-label={text.facts}>
      <dl
        style={{
          gridTemplateColumns: 'repeat(5, minmax(0, 1fr)) minmax(0, 1.3fr)',
          gridAutoFlow: 'row',
          gap: '8px 16px',
        }}
      >
        {row.map(
          ([label, value]) =>
            detailValue(value) !== text.missing && (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>
                  {label === text.owner || label === text.warehouse ? <OverflowText text={value!} /> : value}
                </dd>
              </div>
            ),
        )}
      </dl>
    </section>
  );
}
