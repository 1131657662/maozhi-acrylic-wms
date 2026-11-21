import type { InboundReceipt } from '@wms/contracts';
import { ReceiptFacts } from './detail-facts';
import { ConfirmationRegion } from './confirmation-region';
import { ReceiptLines } from './detail-lines';
import { ReceiptSections } from './detail-sections';

export function ReceiptBody({ receipt }: { receipt: InboundReceipt }) {
  return (
    <>
      <ReceiptFacts receipt={receipt} />

      <div className="object-main">
        <ReceiptLines lines={receipt.lines} />
      </div>
      <ReceiptSections receipt={receipt} />
      <ConfirmationRegion receipt={receipt} />
    </>
  );
}
