import { useState } from 'react';
import { Button, Drawer, Skeleton, theme } from 'antd';
import type { CSSProperties } from 'react';
import { createDesignCssVariables } from '../../theme/design-tokens';
import { useQuery } from '@tanstack/react-query';
import { listTime, type AuditRow } from '@wms/contracts';
import { RequestError } from '../../components/RequestError';
import { AuditActionLabel, AuditResultLabel } from '../audit/labels';
import { auditKeys } from '../audit/keys';
import { auditCopy } from '../audit/text';
import { detailCopy as text } from './detail-copy';

const RECENT_EVENTS = 3;
function AuditRows({ rows }: { rows: AuditRow[] }) {
  const { token } = theme.useToken();
  if (!rows.length) return <p>{auditCopy.objectEmpty}</p>;
  return (
    <ol className="receipt-audit-rows" style={createDesignCssVariables(token) as CSSProperties}>
      {rows.map((row) => (
        <li key={row.id}>
          <time>{listTime(row.createdAt)}</time>
          <span>
            <AuditActionLabel row={row} design={false} /> <AuditResultLabel result={row.result} design={false} />
          </span>
          <span>
            {row.actor} · {row.channel}
          </span>
          <span>{row.summary}</span>
        </li>
      ))}
    </ol>
  );
}
type Target = { id: string; kind: 'inbound' | 'outbound' };
function AuditPage({ id, kind, all }: Target & { all?: boolean }) {
  const [cursor, setCursor] = useState('');
  const query = useQuery(auditKeys.object(kind, id, cursor));
  if (query.error)
    return (
      <RequestError error={query.error} action={<Button onClick={() => void query.refetch()}>{text.retry}</Button>} />
    );
  if (!query.data) return <Skeleton active />;
  return (
    <>
      <AuditRows rows={all ? query.data.items : query.data.items.slice(0, RECENT_EVENTS)} />
      {all && query.data.nextCursor && (
        <Button onClick={() => setCursor(query.data!.nextCursor!)}>{auditCopy.next}</Button>
      )}
    </>
  );
}
/** P15-D B 顺序③：操作记录收进可折叠区，默认展开最近 3 条；「查看全部」仍开本单抽屉。 */
export function DocumentAudit({ id, kind }: Target) {
  const [all, setAll] = useState(false);
  return (
    <section data-testid="object-audit-timeline">
      <details open className="object-audit-fold">
        <summary>{auditCopy.title}</summary>
        <div className="receipt-audit-actions">
          <Button size="small" onClick={() => setAll(true)}>
            {text.allEvents}
          </Button>
        </div>
        <AuditPage kind={kind} id={id} />
      </details>
      <Drawer
        open={all}
        onClose={() => setAll(false)}
        title={auditCopy.title}
        size="min(100vw, 1100px)"
        destroyOnHidden
      >
        {all && <AuditPage kind={kind} id={id} all />}
      </Drawer>
    </section>
  );
}
