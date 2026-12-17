import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Pagination, Skeleton, Space } from 'antd';
import { auditKeys } from './keys';
import { AuditEvents, AuditEventContinuation } from './events';
import { AuditEmpty } from './empty';
import { RequestError } from '../../components/RequestError';
import { Card, SectionTitle } from '../../components/ui';
import { spacing } from '../../theme/design-tokens';
import { auditCopy as t } from './text';
export function AuditTimelineView({
  params,
  onPage,
  actions,
}: {
  params: Record<string, string>;
  onPage: (page: number) => void;
  actions?: ReactNode;
}) {
  const query = useQuery(auditKeys.timeline(params));
  return (
    <Space orientation="vertical" data-testid="audit-timeline" size={spacing[16]} style={{ width: '100%' }}>
      <div className="audit-result-bar">
        <span className="audit-timeline-count">
          {query.data ? t.timelineObjects(query.data.total) : null}
        </span>
        {actions}
      </div>
      {query.error ? (
        <RequestError error={query.error} retry={() => void query.refetch()} />
      ) : !query.data ? (
        <Skeleton active />
      ) : (
        <>
          {!query.data.items.length && <AuditEmpty />}
          {query.data.items.map((group) => (
            <Card key={group.id} title={<SectionTitle title={`${group.objectLabel} · ${group.objectType}`} />}>
              <AuditEvents items={group.events.items} design />
              {group.events.nextCursor && <AuditEventContinuation id={group.id} cursor={group.events.nextCursor} design />}
            </Card>
          ))}
          <Pagination
            current={query.data.page}
            total={query.data.total}
            pageSize={query.data.pageSize}
            showSizeChanger={false}
            onChange={onPage}
          />
        </>
      )}
    </Space>
  );
}
