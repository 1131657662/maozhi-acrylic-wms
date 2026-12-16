import { useState, type CSSProperties } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useLocation, useNavigate, useParams } from '@umijs/max';
import { ArrowLeftOutlined, ScheduleOutlined } from '@ant-design/icons';
import { Alert, Button, Collapse, Result, Tag } from 'antd';
import { PageContainer, ProDescriptions } from '@ant-design/pro-components';
import {
  cycleCountStatusLabels,
  cycleTypeLabels,
  listTime,
  type CycleCountRow,
} from '@wms/contracts';
import { ApiError } from '../../api/client';
import { friendlyError } from '../../api/errors';
import { fontSize, fontWeight, spacing } from '../../theme/design-tokens';
import { PageDataSkeleton } from '../../components/loading/page-data-skeleton';
import { RequestError } from '../../components/RequestError';
import { ListBackLink } from '../../components/BusinessList/navigation';
import { ObjectAuditTimeline } from '../audit/events';
import { listDestination } from '../outbound/list-route';
import { cycleCountKeys } from './keys';
import { CycleCountKpi } from './kpi';
import { CycleCountLines } from './lines';
import { CycleCountActionBar } from './action-bar';
import { useFocusReturn } from '../stock/use-focus-return';
import { VoidCycleCountDrawer } from './void-drawer';
import { cyclePageCopy as copy } from './copy';
import './cycle-counts.css';
import '../../styles/p20-visual.css';

function statusColor(status: CycleCountRow['status']) {
  return status === 'counting' ? 'warning' : status === 'completed' ? 'success' : 'default';
}

function layerLabel(row: CycleCountRow) {
  return row.inventoryLayer === 'bucket' ? copy.layerBucket : copy.layerAggregate;
}

function scopeLabel(row: CycleCountRow) {
  if (row.scopeKind === 'area') return copy.scopeArea(row.scopeArea ?? '—');
  if (row.scopeKind === 'sample') return copy.scopeSample(row.samplePercent ?? 0);
  const unit = row.inventoryLayer === 'bucket' ? copy.detail.unitBucket : copy.detail.unitLine;
  return `指定商品 · ${row.lineCount} ${unit}`;
}

function statusBar(row: CycleCountRow): { type: 'info' | 'success' | 'warning'; title: string } {
  if (row.status === 'completed') return { type: 'success', title: copy.detail.statusCompleted };
  if (row.status === 'voided') return { type: 'warning', title: copy.detail.statusVoided };
  return { type: 'info', title: copy.detail.statusCounting };
}

function summaryColumns(row: CycleCountRow) {
  return [
    { title: copy.detail.warehouse, dataIndex: 'warehouseName' },
    { title: copy.detail.layer, render: () => layerLabel(row) },
    { title: copy.detail.cycleType, render: () => cycleTypeLabels[row.cycleType] },
    { title: copy.detail.scope, render: () => scopeLabel(row) },
    { title: copy.detail.businessDate, dataIndex: 'businessDate' },
    { title: copy.detail.status, render: () => cycleCountStatusLabels[row.status] },
    { title: copy.detail.snapshotAt, render: () => listTime(row.snapshotAt) },
    ...(row.status === 'counting'
      ? []
      : [
          { title: copy.detail.closedAt, render: () => (row.closedAt ? listTime(row.closedAt) : '—') },
          { title: copy.detail.closeReason, render: () => row.closeReason ?? '—' },
        ]),
    ...(row.nextDueOn ? [{ title: copy.detail.nextDueOn, dataIndex: 'nextDueOn' }] : []),
  ];
}

function backDestination(state: unknown) {
  const value =
    state && typeof state === 'object' && 'listReturn' in state
      ? (state as { listReturn?: unknown }).listReturn
      : undefined;
  return listDestination(value, '/cycle-counts');
}

export function CycleCountDetail() {
  const { id = '' } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const query = useQuery(cycleCountKeys.detail(id));
  const row = query.data;
  const [voiding, setVoiding] = useState(false);
  const voidFocus = useFocusReturn<HTMLElement>();
  const errorInfo = query.error ? friendlyError(query.error) : undefined;
  const notFound = query.error instanceof ApiError && query.error.status === 404;
  const migrated = errorInfo?.serverMessage.includes('049') ?? false;
  const backTo = backDestination(location.state);
  const counting = row?.status === 'counting';
  const bar = row ? statusBar(row) : undefined;
  return (
    <PageContainer
      title={
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: spacing[4] }}>
          <ScheduleOutlined style={{ fontSize: fontSize.cardTitle }} />
          {row?.number ?? copy.title}
        </span>
      }
      backIcon={<ArrowLeftOutlined />}
      onBack={() => navigate(backTo)}
      breadcrumb={{
        items: row
          ? [{ title: <Link to={backTo}>{copy.listTitle}</Link> }, { title: row.number }]
          : [{ title: <Link to={backTo}>{copy.listTitle}</Link> }],
      }}
      content={
        row ? (
          <span>
            {row.warehouseName} · {scopeLabel(row)} · 盘点日期 {row.businessDate}
          </span>
        ) : undefined
      }
      tags={
        row
          ? [
              <Tag key="status" color={statusColor(row.status)}>
                {cycleCountStatusLabels[row.status]}
              </Tag>,
              <Tag key="layer" color={row.inventoryLayer === 'bucket' ? 'processing' : 'default'}>
                {layerLabel(row)}
              </Tag>,
              <Tag key="cycle">{cycleTypeLabels[row.cycleType]}</Tag>,
            ]
          : undefined
      }
      className="business-list cycle-count-detail"
    >
      {query.error ? (
        notFound ? (
          <Result
            status="404"
            title={copy.detail.notFound}
            extra={
              <ListBackLink fallback="/cycle-counts">
                <Button>{copy.detail.back}</Button>
              </ListBackLink>
            }
          />
        ) : (
          <RequestError
            error={query.error}
            retry={query.refetch}
            title={migrated ? copy.detail.migrated : copy.loadFailed}
          />
        )
      ) : query.isPending || !row ? (
        <PageDataSkeleton label="循环盘点加载中" kind="detail" />
      ) : (
        <div className="cycle-count-detail-page" style={styles.page}>
          <CycleCountKpi row={row} />
          {bar && <Alert type={bar.type} showIcon title={bar.title} />}
          <CycleCountLines id={id} row={row} editable={counting} />
          <Collapse
            key={counting ? 'counting' : 'terminal'}
            defaultActiveKey={counting ? undefined : ['summary']}
            items={[
              {
                key: 'summary',
                label: (
                  <span style={{ fontSize: fontSize.cardTitle, fontWeight: fontWeight.semibold }}>
                    {copy.detail.summary}
                  </span>
                ),
                children: (
                  <ProDescriptions
                    column={3}
                    size="small"
                    dataSource={row}
                    columns={summaryColumns(row)}
                  />
                ),
              },
            ]}
          />
          <ObjectAuditTimeline kind="cycle-count" id={id} />
          {counting && (
            <CycleCountActionBar
              row={row}
              onVoid={(trigger) => {
                voidFocus.remember(trigger);
                setVoiding(true);
              }}
            />
          )}
          {voiding && (
            <VoidCycleCountDrawer
              row={row}
              onClose={() => {
                setVoiding(false);
                voidFocus.returnFocus();
              }}
            />
          )}
        </div>
      )}
    </PageContainer>
  );
}

const styles = {
  page: { display: 'flex', flexDirection: 'column', gap: spacing[8], minWidth: 0 },
} satisfies Record<string, CSSProperties>;
