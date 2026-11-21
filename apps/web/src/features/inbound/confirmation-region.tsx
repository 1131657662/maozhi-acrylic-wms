import { useEffect, useRef } from 'react';
import { useLocation } from '@umijs/max';
import { tonnes, type InboundReceipt } from '@wms/contracts';
import { detailCopy as text, detailValue } from './detail-copy';
import { receiptAmounts } from './detail-facts';
import { InboundConfirmation } from './confirm';
import { confirmationAnchor, inboundListCopy } from './list-copy';

export function ConfirmationRegion({ receipt }: { receipt: InboundReceipt }) {
  const { hash } = useLocation();
  const region = useRef<HTMLElement>(null);
  useEffect(() => {
    if (hash === '#' + confirmationAnchor) region.current?.focus({ preventScroll: true });
  }, [hash, receipt.id]);
  if (receipt.status !== 'pending' || receipt.postingState !== 'pending') return null;
  const sum = receiptAmounts(receipt.lines);
  return (
    <section
      className="object-confirm"
      ref={region}
      tabIndex={-1}
      id={confirmationAnchor}
      aria-label={inboundListCopy.confirmRegion}
    >
      <span>{receipt.lines.length} 行</span>
      <strong aria-label={text.totals}>
        {text.confirmImpact(detailValue(receipt.warehouseName), text.quantity(sum.packages, tonnes(sum.grams)))}
      </strong>
      <InboundConfirmation receipt={receipt} />
    </section>
  );
}
