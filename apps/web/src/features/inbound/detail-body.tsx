import type { InboundReceipt } from '@wms/contracts';
import { ReceiptFacts } from './detail-facts';
import { ObjectAuditTimeline } from '../audit/events';
import { CorrectionDetailActions } from '../corrections/detail-actions';
import { CorrectionSummaryPanel } from '../corrections/summary';
import { DateCorrectionPanel } from '../date-corrections/panel';
import { LifecyclePanel } from '../document-lifecycle/panel';
import { ConfirmationRegion } from './confirmation-region';
import { ReceiptInformation } from './detail-information';
import { ReceiptLines } from './detail-lines';
import { detailCopy as text } from './detail-copy';

export function ReceiptBody({ receipt }: { receipt: InboundReceipt }) {
  const historical = receipt.postingState === 'legacy';
  const confirmed = receipt.postingState === 'confirmed';
  return (
    <>
      <ReceiptFacts receipt={receipt} />
      <div className="object-columns">
        <div className="object-main">
          <ReceiptLines lines={receipt.lines} />
        </div>
        <aside className="object-rail">
          <ReceiptInformation receipt={receipt} />
          {(confirmed || receipt.postingState === 'reversed') && receipt.corrections && (
            <CorrectionSummaryPanel
              title={text.correctionTitle}
              emptyLabel={text.emptyCorrections}
              summary={receipt.corrections}
              number={receipt.receiptNo}
              createdAt={receipt.createdAt}
            />
          )}
          <CorrectionDetailActions
            kind="inbound"
            id={receipt.id}
            number={receipt.receiptNo}
            primary={false}
            hideUnavailable
            allowed={confirmed && !!receipt.corrections?.allowed}
          />
          {!historical && <DateCorrectionPanel collapseEmpty target={{ kind: 'inbound', id: receipt.id }} />}
          {!historical && <LifecyclePanel compactBlocked kind="inbound" id={receipt.id} />}
          <ObjectAuditTimeline key={receipt.postingState} kind="inbound" id={receipt.id} />
        </aside>
      </div>
      <ConfirmationRegion receipt={receipt} />
    </>
  );
}
