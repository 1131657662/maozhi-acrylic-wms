import { useEffect, useRef } from 'react';
import { useLocation } from '@umijs/max';
import { Card, Flex, theme } from 'antd';
import { ReceiptTotals } from './detail-lines';
import type { InboundReceipt } from '@wms/contracts';
import { InboundConfirmation } from './confirm';
import { confirmationAnchor, inboundListCopy } from './list-copy';

export function ConfirmationRegion({ receipt }: { receipt: InboundReceipt }) {
  const { hash } = useLocation();
  const region = useRef<HTMLElement>(null);
  const { token } = theme.useToken();
  useEffect(() => {
    if (hash !== `#${confirmationAnchor}`) return;
    region.current?.focus({ preventScroll: true });
    region.current?.scrollIntoView({ block: 'center' });
  }, [hash, receipt.id]);
  return (
    <section ref={region} tabIndex={-1} id={confirmationAnchor} aria-label={inboundListCopy.confirmRegion}>
      <Card size="small">
        <Flex vertical gap={token.margin}>
          <ReceiptTotals receipt={receipt} />
          {receipt.status === 'pending' && receipt.postingState === 'pending' && (
            <InboundConfirmation receipt={receipt} />
          )}
        </Flex>
      </Card>
    </section>
  );
}
