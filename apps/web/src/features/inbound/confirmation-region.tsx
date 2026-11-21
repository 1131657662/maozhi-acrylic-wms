import { useEffect, useRef } from 'react';
import { useLocation } from '@umijs/max';
import type { InboundReceipt } from '@wms/contracts';
import { ReceiptTotals } from './detail-lines';
import { InboundConfirmation } from './confirm';
import { confirmationAnchor, inboundListCopy } from './list-copy';

export function ConfirmationRegion({ receipt }: { receipt: InboundReceipt }) {
  const { hash } = useLocation();
  const region = useRef<HTMLElement>(null);
  useEffect(() => {
    if (hash === '#' + confirmationAnchor) region.current?.focus({ preventScroll: true });
  }, [hash, receipt.id]);
  if (receipt.status !== 'pending' || receipt.postingState !== 'pending') return null;
  return (
    <section
      className="object-confirm"
      ref={region}
      tabIndex={-1}
      id={confirmationAnchor}
      aria-label={inboundListCopy.confirmRegion}
    >
      <ReceiptTotals receipt={receipt} />
      <InboundConfirmation receipt={receipt} />
    </section>
  );
}
