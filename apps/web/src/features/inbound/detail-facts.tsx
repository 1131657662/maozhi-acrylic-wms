import { documentExtraCopy, tonnes, type InboundReceipt } from '@wms/contracts';
import { OverflowText } from '../../components/OverflowText';
import { detailCopy as text, detailValue } from './detail-copy';

/**
 * P15-D：往来方长值换行完整显示，不再一律省略；只有极端长值（>WRAP_MAX_CHARS）
 * 才退回单行省略 + 悬停/键盘查看，避免单个值把摘要撑高（摘要高度需 ≤ 90px）。
 */
const WRAP_MAX_CHARS = 40;

export function receiptAmounts(lines: InboundReceipt['lines']) {
  return lines.reduce(
    (sum, line) => ({ packages: sum.packages + line.packages, grams: sum.grams + line.weightGrams }),
    { packages: 0, grams: 0 },
  );
}

function FactValue({ value }: { value: string }) {
  return value.length > WRAP_MAX_CHARS ? <OverflowText text={value} /> : value;
}

export function ReceiptFacts({ receipt }: { receipt: InboundReceipt }) {
  const sum = receiptAmounts(receipt.lines);
  const corrected = receipt.corrections?.records.length ? receipt.corrections.effective : null;
  // P15-D B 顺序①：摘要先行；P21 在车号后新增柜号（空显示 `—`，不按 missing 过滤），其余仍按原口径；
  // 列宽由 object-page.css 的 .object-facts-grid 统一分配，货主与仓库同时完整可读、长值换行不省略。
  const row = [
    [text.owner, receipt.ownerName],
    [text.warehouse, receipt.warehouseName],
    [text.date, receipt.effectiveBusinessDate],
    [text.vehicleNo, receipt.vehicleNo],
    [documentExtraCopy.containerNo, receipt.containerNo?.trim() || '—'],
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
      <dl className="object-facts-grid">
        {row.map(
          ([label, value]) =>
            detailValue(value) !== text.missing && (
              <div key={label}>
                <dt>{label}</dt>
                <dd>
                  <FactValue value={value ?? ''} />
                </dd>
              </div>
            ),
        )}
      </dl>
    </section>
  );
}
