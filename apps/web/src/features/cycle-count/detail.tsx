import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useParams } from '@umijs/max';
import { ScheduleOutlined } from '@ant-design/icons';
import { Alert, Button, Space, Tag } from 'antd';
import { PageContainer, ProDescriptions } from '@ant-design/pro-components';
import {
  cycleCountStatusLabels,
  cycleTypeLabels,
  listTime,
  tonnes,
  type CycleCountRow,
} from '@wms/contracts';
import { fontSize, spacing } from '../../theme/design-tokens';
import { PageDataSkeleton } from '../../components/loading/page-data-skeleton';
import { RequestError } from '../../components/RequestError';
import { ListBackLink } from '../../components/BusinessList/navigation';
import { ObjectAuditTimeline } from '../audit/events';
import { cycleCountKeys } from './keys';
import { CycleCountLines } from './lines';
import { CycleCountPostPanel } from './post-panel';
import { VoidCycleCountDrawer } from './void-drawer';
import { cyclePageCopy as copy } from './copy';

function statusColor(status: CycleCountRow['status']) {
  return status === 'counting' ? 'warning' : status === 'completed' ? 'success' : 'default';
}

function summaryColumns(row: CycleCountRow) {
  const bucket = row.inventoryLayer === 'bucket';
  return [
    { title: copy.detail.warehouse, dataIndex: 'warehouseName' },
    {
      title: copy.detail.layer,
      render: () => (bucket ? copy.layerBucket : copy.layerAggregate),
    },
    { title: copy.detail.cycleType, render: () => cycleTypeLabels[row.cycleType] },
    {
      title: copy.detail.scope,
      render: () =>
        row.scopeKind === 'area'
          ? copy.scopeArea(row.scopeArea ?? '—')
          : row.scopeKind === 'sample'
            ? copy.scopeSample(row.samplePercent ?? 0)
            : `指定商品 · ${row.lineCount} 行`,
    },
    { title: copy.detail.businessDate, dataIndex: 'businessDate' },
    {
      title: copy.detail.progress,
      render: () => copy.progress(row.recordedCount, row.lineCount, bucket ? '桶' : '行'),
    },
    { title: copy.detail.locked, render: () => copy.lockedCells(row.lockedCellCount) },
    { title: copy.detail.snapshotAt, render: () => listTime(row.snapshotAt) },
    {
      title: copy.detail.changedCount,
      render: () => `${row.changedCount} ${bucket ? '桶' : '行'}`,
    },
    {
      title: copy.detail.packagesDelta,
      render: () => `${row.packagesDelta} ${bucket ? '件' : '包'}`,
    },
    { title: copy.detail.weightDelta, render: () => tonnes(row.weightDeltaGrams) },
    ...(row.status === 'counting'
      ? []
      : [
          { title: copy.detail.closedAt, render: () => (row.closedAt ? listTime(row.closedAt) : '—') },
          { title: copy.detail.closeReason, render: () => row.closeReason ?? '—' },
        ]),
    ...(row.nextDueOn ? [{ title: copy.detail.nextDueOn, dataIndex: 'nextDueOn' }] : []),
  ];
}

export function CycleCountDetail() {
  const { id = '' } = useParams();
  const query = useQuery(cycleCountKeys.detail(id));
  const row = query.data;
  const [voiding, setVoiding] = useState(false);
  return (
    <PageContainer
      title={
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: spacing[4] }}>
          <ScheduleOutlined style={{ fontSize: fontSize.cardTitle }} />
          {row?.number ?? copy.title}
        </span>
      }
      className="business-list"
      extra={
        <ListBackLink fallback="/cycle-counts">
          <Button>{copy.detail.back}</Button>
        </ListBackLink>
      }
    >
      {query.error ? (
        <RequestError error={query.error} retry={query.refetch} title="循环盘点加载失败" />
      ) : query.isPending || !row ? (
        <PageDataSkeleton />
      ) : (
        <>
          <Space wrap size={spacing[8]} style={{ marginBlockEnd: spacing[8] }}>
            <Tag color={statusColor(row.status)}>{cycleCountStatusLabels[row.status]}</Tag>
            <Tag color={row.inventoryLayer === 'bucket' ? 'processing' : 'default'}>
              {row.inventoryLayer === 'bucket' ? copy.layerBucket : copy.layerAggregate}
            </Tag>
            <Tag>{cycleTypeLabels[row.cycleType]}</Tag>
          </Space>
          <Alert type="info" showIcon title={copy.detail.lockedHint} />
          {row.status === 'counting' && (
            <Space wrap size={spacing[8]} style={{ display: 'flex', marginBlock: spacing[16] }}>
              <CycleCountPostPanel id={id} />
              <Button danger onClick={() => setVoiding(true)}>
                {copy.void}
              </Button>
            </Space>
          )}
          <ProDescriptions
            column={3}
            title={copy.detail.summary}
            dataSource={row}
            columns={summaryColumns(row)}
          />
          <CycleCountLines id={id} layer={row.inventoryLayer} editable={row.status === 'counting'} />
          <ObjectAuditTimeline kind="cycle-count" id={id} />
          {voiding && <VoidCycleCountDrawer row={row} onClose={() => setVoiding(false)} />}
        </>
      )}
    </PageContainer>
  );
}
