import { useEffect, useRef } from 'react';
import { useLocation } from '@umijs/max';
import { Card, Flex, Alert, theme } from 'antd';
import { detailCopy as text } from './detail-copy';
import { ReceiptTotals } from './detail-lines';
import { tonnes, type InboundReceipt } from '@wms/contracts';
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
  const pending = receipt.status === 'pending' && receipt.postingState === 'pending';
  return (
    <section ref={region} tabIndex={-1} id={confirmationAnchor} aria-label={inboundListCopy.confirmRegion}>
      <Card size="small">
        <Flex vertical align="start" gap={token.marginXS}>
          {pending && (
            <Alert
              type="info"
              showIcon
              title={text.pendingTitle}
              description={text.pendingImpact(receipt.warehouseName, receipt.packages, tonnes(receipt.weightGrams))}
            />
          )}
          <ReceiptTotals receipt={receipt} />
          {pending && <InboundConfirmation receipt={receipt} />}
        </Flex>
      </Card>
    </section>
  );
}
