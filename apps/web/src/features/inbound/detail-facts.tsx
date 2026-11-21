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
  const rows = [
    [
      [text.supplier, receipt.supplierName],
      [text.warehouse, receipt.warehouseName],
      [text.date, receipt.effectiveBusinessDate],
      [text.vehicleNo, receipt.vehicleNo],
    ],
    [
      [text.rows, String(receipt.lines.length)],
      ...(corrected
        ? [
            [text.original, text.quantity(sum.packages, tonnes(sum.grams))],
            [text.effective, text.quantity(corrected.packages, tonnes(corrected.weightGrams))],
          ]
        : [
            [text.packages, String(sum.packages)],
            [text.tonnes, tonnes(sum.grams)],
          ]),
    ],
  ] as const;
  return (
    <section className="object-facts" aria-label={text.facts}>
      {rows.map((row, i) => (
        <dl key={i}>
          {row.map(
            ([label, value]) =>
              detailValue(value) !== text.missing && (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>
                    {label === text.supplier || label === text.warehouse ? <OverflowText text={value!} /> : value}
                  </dd>
                </div>
              ),
          )}
        </dl>
      ))}
    </section>
  );
}
