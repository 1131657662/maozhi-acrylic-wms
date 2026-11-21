import { tonnes, type InboundReceipt } from '@wms/contracts';
import { detailCopy as text, detailValue } from './detail-copy';

export function receiptAmounts(lines: InboundReceipt['lines']) {
  return lines.reduce(
    (sum, line) => ({ packages: sum.packages + line.packages, grams: sum.grams + line.weightGrams }),
    { packages: 0, grams: 0 },
  );
}

export function ReceiptFacts({ receipt }: { receipt: InboundReceipt }) {
  const sum = receiptAmounts(receipt.lines);
  const rows = [
    [
      [text.supplier, receipt.supplierName],
      [text.warehouse, receipt.warehouseName],
      [text.date, receipt.effectiveBusinessDate],
      [text.vehicleNo, receipt.vehicleNo],
    ],
    [
      [text.rows, String(receipt.lines.length)],
      [text.packages, String(sum.packages)],
      [text.tonnes, tonnes(sum.grams)],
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
                  <dd title={value ?? undefined}>{value}</dd>
                </div>
              ),
          )}
        </dl>
      ))}
    </section>
  );
}
