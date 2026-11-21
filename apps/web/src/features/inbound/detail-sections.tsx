import type { InboundReceipt } from '@wms/contracts';
import { CorrectionDetailActions } from '../corrections/detail-actions';
import { CorrectionSummaryPanel } from '../corrections/summary';
import { DateCorrectionPanel } from '../date-corrections/panel';
import { DateHistory } from '../date-corrections/history';
import { LifecyclePanel } from '../document-lifecycle/panel';
import { detailCopy as text } from './detail-copy';
import { ReceiptInformation } from './detail-information';
import { ReceiptAudit } from './receipt-audit';
function Changes({ receipt: r }: { receipt: InboundReceipt }) {
  return (
    <DateCorrectionPanel
      target={{ kind: 'inbound', id: r.id }}
      readOnly={r.postingState !== 'confirmed'}
      renderHistory={(history, action) => (
        <details>
          <summary>
            {text.changes}
            {!history.records.length && !r.corrections?.records.length && ' · ' + text.noChanges}
          </summary>
          {r.corrections && (
            <CorrectionSummaryPanel inline summary={r.corrections} number={r.receiptNo} createdAt={r.createdAt} />
          )}
          <DateHistory data={history} />
          {action}
        </details>
      )}
    />
  );
}
function Actions({ receipt: r }: { receipt: InboundReceipt }) {
  const confirmed = r.postingState === 'confirmed',
    allowed = confirmed && !!r.corrections?.allowed;
  const terminal = r.postingState === 'voided' || r.postingState === 'reversed';
  return (
    <section data-testid="document-bottom-actions">
      <h2>{text.actions}</h2>
      {confirmed && (
        <CorrectionDetailActions
          inline
          kind="inbound"
          id={r.id}
          number={r.receiptNo}
          primary={false}
          hideUnavailable
          allowed={allowed}
        />
      )}
      {r.postingState === 'legacy' ? (
        <p>{text.noAction}</p>
      ) : (
        <LifecyclePanel
          kind="inbound"
          id={r.id}
          readOnly={terminal}
          inline={{ emptyLabel: allowed ? undefined : text.noAction }}
        />
      )}
    </section>
  );
}

export function ReceiptSections({ receipt }: { receipt: InboundReceipt }) {
  return (
    <div className="object-sections">
      <Actions receipt={receipt} />
      {receipt.postingState !== 'legacy' && <Changes receipt={receipt} />}
      <ReceiptInformation receipt={receipt} />
      <ReceiptAudit key={receipt.postingState} id={receipt.id} />
    </div>
  );
}
