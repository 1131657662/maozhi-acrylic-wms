import type { InboundReceipt } from '@wms/contracts';
import { ReceiptFacts } from './detail-facts';
import { ConfirmationRegion } from './confirmation-region';
import { ReceiptLines } from './detail-lines';
import { ReceiptRail } from './detail-rail';

export function ReceiptBody({ receipt }: { receipt: InboundReceipt }) {
  return (
    <>
      <ReceiptFacts receipt={receipt} />
      <div className="object-columns">
        <div className="object-main">
          <ReceiptLines lines={receipt.lines} />
        </div>
        <ReceiptRail receipt={receipt} />
      </div>
      <ConfirmationRegion receipt={receipt} />
    </>
  );
}
