import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from 'antd';
import { ProTable, type ProColumns } from '@ant-design/pro-components';
import { tonnes, type CycleCountLine, type CycleCountRow } from '@wms/contracts';
import { RequestError } from '../../components/RequestError';
import { EmptyState } from '../../components/ui';
import { gramsToKilograms } from '../document-lines/measure-format';
import { CycleReadingDrawer } from './reading-drawer';
import { CycleBucketReadingDrawer } from './bucket-reading-drawer';
import { cycleCountKeys } from './keys';
import { cyclePageCopy as copy } from './copy';

const PAGE_SIZES = [20, 50, 100, 200];

function statusText(line: CycleCountLine): string {
  if (!line.actual) return '未盘';
  if (line.zeroBook) return '零账面';
  return line.packagesDelta === 0 && line.weightDeltaGrams === 0 ? '已盘' : '有差异';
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
    { title: '货主', dataIndex: 'ownerName', width: 130 },
    {
      title: '商品',
      dataIndex: 'productName',
      width: 240,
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
      width: 100,
      align: 'right',
      render: (_, row) => row.snapshot.packages,
    },
    {
      title: '系统吨数',
      dataIndex: 'snapshot',
      width: 120,
      align: 'right',
      render: (_, row) => tonnes(row.snapshot.weightGrams),
    },
    {
      title: '实盘包数',
      dataIndex: 'actual',
      width: 110,
      align: 'right',
      render: (_, row) => (row.actual ? row.actual.packages : '—'),
    },
    {
      title: '实盘吨数',
      dataIndex: 'actual',
      width: 130,
      align: 'right',
      render: (_, row) => (row.actual ? tonnes(row.actual.weightGrams) : '—'),
    },
    {
      title: '差异（包 / 吨）',
      key: 'delta',
      width: 170,
      align: 'right',
      render: (_, row) =>
        row.actual ? (
          <span data-testid="cycle-line-delta">
            {row.packagesDelta} / {tonnes(row.weightDeltaGrams ?? 0)}
          </span>
        ) : (
          '—'
        ),
    },
    {
      title: '状态',
      key: 'status',
      width: 100,
      render: (_, row) => <span data-testid="cycle-line-status">{statusText(row)}</span>,
    },
    {
      title: '操作',
      key: 'action',
      width: 90,
      fixed: 'right',
      hideInSetting: true,
      render: (_, row) =>
        editable ? (
          <Button type="link" onClick={() => onEdit(row)}>
            {copy.detail.record}
          </Button>
        ) : (
          copy.detail.readonly
        ),
    },
  ];
}

function bucketColumns(onEdit: (line: CycleCountLine) => void, editable: boolean): ProColumns<CycleCountLine>[] {
  return [
    { title: '货主', dataIndex: 'ownerName', width: 120 },
    {
      title: '商品',
      dataIndex: 'productName',
      width: 220,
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
      width: 120,
      render: (_, row) => row.bucket?.batchNo ?? '未分批',
    },
    {
      title: '等级',
      key: 'grade',
      width: 90,
      render: (_, row) => row.bucket?.grade ?? '未分级',
    },
    {
      title: '具体件重（kg）',
      key: 'pieceWeight',
      width: 130,
      align: 'right',
      render: (_, row) =>
        row.bucket ? `${gramsToKilograms(row.bucket.pieceWeightGrams).toFixed(1)} kg` : '—',
    },
    {
      title: '系统件数',
      dataIndex: 'snapshot',
      width: 100,
      align: 'right',
      render: (_, row) => row.snapshot.packages,
    },
    {
      title: '实盘件数',
      dataIndex: 'actual',
      width: 100,
      align: 'right',
      render: (_, row) => (row.actual ? row.actual.packages : '—'),
    },
    {
      title: '差异件数',
      key: 'delta',
      width: 100,
      align: 'right',
      render: (_, row) => (row.packagesDelta === null ? '—' : row.packagesDelta),
    },
    {
      title: '折吨',
      dataIndex: 'actual',
      width: 110,
      align: 'right',
      render: (_, row) => (row.actual ? tonnes(row.actual.weightGrams) : '—'),
    },
    {
      title: '状态',
      key: 'status',
      width: 100,
      render: (_, row) => <span data-testid="cycle-line-status">{statusText(row)}</span>,
    },
    {
      title: '操作',
      key: 'action',
      width: 90,
      fixed: 'right',
      hideInSetting: true,
      render: (_, row) =>
        editable ? (
          <Button type="link" onClick={() => onEdit(row)}>
            {copy.detail.record}
          </Button>
        ) : (
          copy.detail.readonly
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
      <ProTable<CycleCountLine>
        rowKey={lineKey}
        headerTitle={copy.detail.lines}
        search={false}
        options={false}
        scroll={{ x: bucket ? 1380 : 1180 }}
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
      {editing &&
        (bucket ? (
          <CycleBucketReadingDrawer id={id} line={editing} onClose={() => setEditing(null)} />
        ) : (
          <CycleReadingDrawer id={id} line={editing} onClose={() => setEditing(null)} />
        ))}
    </>
  );
}
