import { Flex, theme } from 'antd';
import type { InboundReceipt } from '@wms/contracts';
import { StatusNotice } from '../../components/StatusTag';
import { ObjectAuditTimeline } from '../audit/events';
import { CorrectionDetailActions } from '../corrections/detail-actions';
import { CorrectionSummaryPanel } from '../corrections/summary';
import { DateCorrectionPanel } from '../date-corrections/panel';
import { LifecyclePanel } from '../document-lifecycle/panel';
import { ConfirmationRegion } from './confirmation-region';
import { ReceiptInformation } from './detail-information';
import { ReceiptLines } from './detail-lines';

export function ReceiptBody({ receipt }: { receipt: InboundReceipt }) {
  const { token } = theme.useToken();
  return (
    <Flex vertical gap={token.margin}>
      <StatusNotice status={receipt.status} kind="inbound" />
      <ReceiptInformation receipt={receipt} />
      <ReceiptLines lines={receipt.lines} />
      <ConfirmationRegion receipt={receipt} />
      {receipt.corrections && (
        <CorrectionSummaryPanel
          summary={receipt.corrections}
          number={receipt.receiptNo}
          createdAt={receipt.createdAt}
        />
      )}
      <CorrectionDetailActions
        kind="inbound"
        id={receipt.id}
        number={receipt.receiptNo}
        allowed={receipt.corrections?.allowed ?? false}
      />
      <DateCorrectionPanel target={{ kind: 'inbound', id: receipt.id }} />
      <LifecyclePanel kind="inbound" id={receipt.id} />
      <ObjectAuditTimeline kind="inbound" id={receipt.id} />
    </Flex>
  );
}
