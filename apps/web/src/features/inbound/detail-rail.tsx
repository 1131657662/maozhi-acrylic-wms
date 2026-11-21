import { useState } from 'react';
import { Button, Drawer, Skeleton } from 'antd';
import { useQuery } from '@tanstack/react-query';
import type { InboundReceipt } from '@wms/contracts';
import { RequestError } from '../../components/RequestError';
import { AuditEvents, ObjectAuditTimeline } from '../audit/events';
import { auditKeys } from '../audit/keys';
import { auditCopy } from '../audit/text';
import { CorrectionDetailActions } from '../corrections/detail-actions';
import { CorrectionSummaryPanel } from '../corrections/summary';
import { DateCorrectionPanel } from '../date-corrections/panel';
import { DateHistory } from '../date-corrections/history';
import { LifecyclePanel } from '../document-lifecycle/panel';
import { detailCopy as text } from './detail-copy';
import { ReceiptInformation } from './detail-information';

function AuditSummary({ id }: { id: string }) {
  const [all, setAll] = useState(false);
  const query = useQuery(auditKeys.object('inbound', id, ''));
  return (
    <section data-testid="object-audit-timeline">
      <h2>{auditCopy.title}</h2>
      {query.error ? (
        <RequestError error={query.error} action={<Button onClick={() => void query.refetch()}>{text.retry}</Button>} />
      ) : !query.data ? (
        <Skeleton active />
      ) : (
        <>
          <AuditEvents items={query.data.items.slice(0, 3)} />
          {query.data.items.length > 0 && (
            <Button size="small" onClick={() => setAll(true)}>
              查看全部
            </Button>
          )}
        </>
      )}
      <Drawer open={all} onClose={() => setAll(false)} title={auditCopy.title} destroyOnHidden>
        {all && <ObjectAuditTimeline kind="inbound" id={id} />}
      </Drawer>
    </section>
  );
}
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
      <h2>单据操作</h2>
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
export function ReceiptRail({ receipt }: { receipt: InboundReceipt }) {
  return (
    <aside className="object-rail">
      <ReceiptInformation receipt={receipt} />
      {receipt.postingState !== 'legacy' && <Changes receipt={receipt} />}
      <Actions receipt={receipt} />
      <AuditSummary key={receipt.postingState} id={receipt.id} />
    </aside>
  );
}
