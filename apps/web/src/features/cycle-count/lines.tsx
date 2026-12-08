import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Tag } from 'antd';
import { ProTable, type ProColumns } from '@ant-design/pro-components';
import { tonnes, type CycleCountLine, type CycleCountRow } from '@wms/contracts';
import { RequestError } from '../../components/RequestError';
import { EmptyState } from '../../components/ui';
import { gramsToKilograms } from '../document-lines/measure-format';
import { CycleReadingDrawer } from './reading-drawer';
import { CycleBucketReadingDrawer } from './bucket-reading-drawer';
import { cycleCountKeys } from './keys';
import { signedPackages, signedTonnes, cyclePageCopy as copy } from './copy';

const PAGE_SIZES = [20, 50, 100, 200];

function statusText(line: CycleCountLine): string {
  if (!line.actual) return copy.detail.statusUnrecorded;
  const unchanged =
    line.actual.packages === line.snapshot.packages &&
    line.actual.weightGrams === line.snapshot.weightGrams;
  if (unchanged) return copy.detail.statusRecorded;
  const gain =
    line.zeroBook && (line.actual.packages > 0 || line.actual.weightGrams > 0);
  return gain ? copy.detail.statusGain : copy.detail.statusChanged;
}

function StatusText({ line }: { line: CycleCountLine }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap' }}>
      <span data-testid="cycle-line-status">{statusText(line)}</span>
      {line.zeroBook && (
        <Tag bordered={false} style={{ marginInlineEnd: 0 }} data-testid="cycle-line-zero-book">
          {copy.detail.zeroBook}
        </Tag>
      )}
    </span>
  );
}

function actionText(line: CycleCountLine): string {
  return line.actual ? copy.detail.modify : copy.detail.record;
}

function lineKey(line: CycleCountLine): string {
  return JSON.stringify([
    line.ownerCode,
    line.productCode,
    line.bucket?.batchId ?? '',
    line.bucket?.grade ?? '',
    line.bucket?.pieceWeightGrams ?? '',
  ]);
}

function aggregateColumns(onEdit: (line: CycleCountLine) => void, editable: boolean): ProColumns<CycleCountLine>[] {
  return [
    { title: '货主', dataIndex: 'ownerName', width: 96, fixed: 'left', ellipsis: true },
    {
      title: '商品',
      dataIndex: 'productName',
      width: 148,
      fixed: 'left',
      ellipsis: { showTitle: false },
      render: (_, row) => (
        <span>
          {row.productName}
          {row.productModel ? ` · ${row.productModel}` : ''}
        </span>
      ),
    },
    {
      title: '系统包数',
      dataIndex: 'snapshot',
      width: 76,
      align: 'right',
      render: (_, row) => row.snapshot.packages,
    },
    {
      title: '系统吨数',
      dataIndex: 'snapshot',
      width: 92,
      align: 'right',
      render: (_, row) => tonnes(row.snapshot.weightGrams),
    },
    {
      title: '实盘包数',
      dataIndex: 'actual',
      width: 76,
      align: 'right',
      render: (_, row) => (row.actual ? row.actual.packages : '—'),
    },
    {
      title: '实盘吨数',
      dataIndex: 'actual',
      width: 92,
      align: 'right',
      render: (_, row) => (row.actual ? tonnes(row.actual.weightGrams) : '—'),
    },
    {
      title: '差异（包 / 吨）',
      key: 'delta',
      width: 128,
      align: 'right',
      render: (_, row) =>
        row.actual ? (
          <span data-testid="cycle-line-delta">
            {signedPackages(row.packagesDelta ?? 0)} / {signedTonnes(row.weightDeltaGrams ?? 0)}
          </span>
        ) : (
          '—'
        ),
    },
    {
      title: '状态',
      key: 'status',
      width: 176,
      render: (_, row) => <StatusText line={row} />,
    },
    {
      title: '操作',
      key: 'action',
      width: 76,
      hideInSetting: true,
      render: (_, row) =>
        editable ? (
          <Button type="link" onClick={() => onEdit(row)}>
            {actionText(row)}
          </Button>
        ) : (
          <span data-testid="cycle-line-readonly">{copy.detail.readonly}</span>
        ),
    },
  ];
}

function bucketColumns(onEdit: (line: CycleCountLine) => void, editable: boolean): ProColumns<CycleCountLine>[] {
  return [
    { title: '货主', dataIndex: 'ownerName', width: 100, fixed: 'left', ellipsis: true },
    {
      title: '商品',
      dataIndex: 'productName',
      width: 180,
      fixed: 'left',
      ellipsis: { showTitle: false },
      render: (_, row) => (
        <span>
          {row.productName}
          {row.productModel ? ` · ${row.productModel}` : ''}
        </span>
      ),
    },
    {
      title: '批号',
      key: 'batchNo',
      width: 100,
      ellipsis: true,
      render: (_, row) => row.bucket?.batchNo ?? '未分批',
    },
    {
      title: '等级',
      key: 'grade',
      width: 80,
      render: (_, row) => row.bucket?.grade ?? '未分级',
    },
    {
      title: '具体件重（kg）',
      key: 'pieceWeight',
      width: 110,
      align: 'right',
      render: (_, row) =>
        row.bucket ? `${gramsToKilograms(row.bucket.pieceWeightGrams).toFixed(1)} kg` : '—',
    },
    {
      title: '系统件数',
      dataIndex: 'snapshot',
      width: 90,
      align: 'right',
      render: (_, row) => row.snapshot.packages,
    },
    {
      title: '实盘件数',
      dataIndex: 'actual',
      width: 90,
      align: 'right',
      render: (_, row) => (row.actual ? row.actual.packages : '—'),
    },
    {
      title: '差异件数',
      key: 'delta',
      width: 90,
      align: 'right',
      render: (_, row) =>
        row.packagesDelta === null ? '—' : signedPackages(row.packagesDelta),
    },
    {
      title: '折吨',
      dataIndex: 'actual',
      width: 100,
      align: 'right',
      render: (_, row) => (row.actual ? tonnes(row.actual.weightGrams) : '—'),
    },
    {
      title: '状态',
      key: 'status',
      width: 96,
      fixed: 'right',
      render: (_, row) => <StatusText line={row} />,
    },
    {
      title: '操作',
      key: 'action',
      width: 76,
      fixed: 'right',
      hideInSetting: true,
      render: (_, row) =>
        editable ? (
          <Button type="link" onClick={() => onEdit(row)}>
            {actionText(row)}
          </Button>
        ) : (
          <span data-testid="cycle-line-readonly">{copy.detail.readonly}</span>
        ),
    },
  ];
}

export function CycleCountLines({
  id,
  layer,
  editable,
}: {
  id: string;
  layer: CycleCountRow['inventoryLayer'];
  editable: boolean;
}) {
  const [params, setParams] = useState({ page: '1', pageSize: '50' });
  const query = useQuery(cycleCountKeys.lines(id, params));
  const [editing, setEditing] = useState<CycleCountLine | null>(null);
  if (query.error) return <RequestError error={query.error} retry={query.refetch} />;
  const bucket = layer === 'bucket';
  return (
    <>
      <div style={{ minWidth: 0, overflow: 'hidden' }}>
        <ProTable<CycleCountLine>
          rowKey={lineKey}
          className="cycle-count-detail"
          headerTitle={copy.detail.lines}
          search={false}
          options={false}
          tableLayout="fixed"
          scroll={{ x: bucket ? 1120 : 960 }}
          dataSource={query.data?.items ?? []}
          loading={query.isFetching}
          columns={bucket ? bucketColumns(setEditing, editable) : aggregateColumns(setEditing, editable)}
          pagination={{
            current: Number(params.page),
            pageSize: Number(params.pageSize),
            total: query.data?.total,
            showSizeChanger: true,
            pageSizeOptions: PAGE_SIZES.map(String),
            onChange: (page, pageSize) => setParams({ page: String(page), pageSize: String(pageSize) }),
          }}
          locale={{ emptyText: <EmptyState description={copy.detail.linesEmpty} /> }}
        />
      </div>
      {editing &&
        (bucket ? (
          <CycleBucketReadingDrawer id={id} line={editing} onClose={() => setEditing(null)} />
        ) : (
          <CycleReadingDrawer id={id} line={editing} onClose={() => setEditing(null)} />
        ))}
    </>
  );
}
