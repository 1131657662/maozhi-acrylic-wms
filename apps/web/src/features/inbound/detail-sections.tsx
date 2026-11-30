import type { DateCorrectionHistory, InboundReceipt } from '@wms/contracts';
import { CorrectionDetailActions } from '../corrections/detail-actions';
import { CorrectionSummaryPanel } from '../corrections/summary';
import { DateCorrectionPanel } from '../date-corrections/panel';
import { LifecyclePanel } from '../document-lifecycle/panel';
import { detailCopy as text } from './detail-copy';
import { ReceiptInformation } from './detail-information';
import { DocumentAudit } from './receipt-audit';
import { CustomFieldReadonlySection } from '../custom-fields/values';

function changesLabel(receipt: InboundReceipt, history?: DateCorrectionHistory) {
  const labels: string[] = [];
  if (!receipt.corrections) labels.push(text.missingQuantities);
  else if (receipt.corrections.records.length) labels.push(text.quantityChanges);
  if (!history) labels.push(text.dateUnavailable);
  else if (history.records.length) labels.push(text.dateChanges);
  return labels.join('、') || text.noChanges;
}
function Changes({ receipt: r }: { receipt: InboundReceipt }) {
  return (
    <DateCorrectionPanel
      target={{ kind: 'inbound', id: r.id }}
      readOnly={r.postingState !== 'confirmed'}
      renderHistory={(history, dateContent) => (
        <details>
          <summary>
            {text.changes}
            {' · ' + changesLabel(r, history)}
          </summary>
          {r.corrections && (
            <CorrectionSummaryPanel inline summary={r.corrections} number={r.receiptNo} createdAt={r.createdAt} />
          )}
          {dateContent}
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
      <div className="receipt-lookups">
        {receipt.postingState !== 'legacy' && <Changes receipt={receipt} />}
        <ReceiptInformation receipt={receipt} />
      </div>
      <CustomFieldReadonlySection objectType="inbound_header" values={receipt.customFields} />
      <DocumentAudit kind="inbound" key={receipt.postingState} id={receipt.id} />
    </div>
  );
}
