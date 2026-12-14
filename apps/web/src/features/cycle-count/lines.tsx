import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { App, Button, Segmented, Tag, Typography } from 'antd';
import { ProTable, type ProColumns } from '@ant-design/pro-components';
import {
  tonnes,
  type CycleCountLine,
  type CycleCountRow,
  type StockNextUnrecorded,
} from '@wms/contracts';
import { RequestError } from '../../components/RequestError';
import { EmptyState } from '../../components/ui';
import { gramsToKilograms } from '../document-lines/measure-format';
import { CycleReadingDrawer } from './reading-drawer';
import { CycleBucketReadingDrawer } from './bucket-reading-drawer';
import { cycleCountKeys } from './keys';
import { signedPackages, signedTonnes, cyclePageCopy as copy } from './copy';

const PAGE_SIZES = [20, 50, 100, 200];
type LinesData = {
  items: CycleCountLine[];
  total: number;
  filteredTotal: number;
  nextUnrecorded: StockNextUnrecorded | null;
};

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
    {
      title: '货主',
      dataIndex: 'ownerName',
      width: 120,
      fixed: 'left',
      render: (_, row) => (
        <span data-testid="cycle-line-owner" style={{ overflowWrap: 'anywhere', whiteSpace: 'normal' }}>
          {row.ownerName}
        </span>
      ),
    },
    {
      title: '商品',
      dataIndex: 'productName',
      width: 124,
      fixed: 'left',
      render: (_, row) => (
        <span style={{ overflowWrap: 'anywhere', whiteSpace: 'normal' }}>
          {row.productName}
          {row.productModel && (
            <>
              <br />
              {row.productModel}
            </>
          )}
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
      width: 88,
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
      width: 88,
      align: 'right',
      render: (_, row) =>
        row.actual ? (
          <span>
            <span>{tonnes(row.actual.weightGrams)}</span>
            {(row.weightSource === 'estimated' || row.weightSource === 'manual') && (
              <>
                <br />
                <Typography.Text type="secondary" data-testid="cycle-line-weight-source">
                  {row.weightSource === 'estimated' ? copy.detail.weightEstimated : copy.detail.weightManual}
                </Typography.Text>
              </>
            )}
          </span>
        ) : (
          '—'
        ),
    },
    {
      title: '差异（包 / 吨）',
      key: 'delta',
      width: 124,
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
      width: 68,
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
    {
      title: '货主',
      dataIndex: 'ownerName',
      width: 120,
      fixed: 'left',
      render: (_, row) => (
        <span data-testid="cycle-line-owner" style={{ overflowWrap: 'anywhere', whiteSpace: 'normal' }}>
          {row.ownerName}
        </span>
      ),
    },
    {
      title: '商品',
      dataIndex: 'productName',
      width: 180,
      fixed: 'left',
      render: (_, row) => (
        <span style={{ overflowWrap: 'anywhere', whiteSpace: 'normal' }}>
          {row.productName}
          {row.productModel && (
            <>
              <br />
              {row.productModel}
            </>
          )}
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

export type CycleLineFilter = 'all' | 'unrecorded' | 'changed';

/** P19：服务端整单下一未盘定位与当前行身份匹配（聚合层按货主+商品，桶层按完整桶键）。 */
function matchesNextUnrecorded(row: CycleCountLine, next: StockNextUnrecorded): boolean {
  if (row.ownerCode !== next.ownerCode || row.productCode !== next.productCode) return false;
  if (next.layer !== 'bucket') return true;
  if (!row.bucket) return false;
  return (
    (row.bucket.batchId ?? null) === (next.batchId ?? null) &&
    (row.bucket.grade ?? null) === (next.grade ?? null) &&
    row.bucket.pieceWeightGrams === next.pieceWeightGrams
  );
}

export function CycleCountLines({
  id,
  row,
  editable,
}: {
  id: string;
  row: CycleCountRow;
  editable: boolean;
}) {
  const { message } = App.useApp();
  const client = useQueryClient();
  const [params, setParams] = useState({ page: '1', pageSize: '50' });
  const [filter, setFilter] = useState<CycleLineFilter>('all');
  const queryParams = { ...params, ...(filter === 'all' ? {} : { filter }) };
  const query = useQuery(cycleCountKeys.lines(id, queryParams));
  const [editing, setEditing] = useState<CycleCountLine | null>(null);
  if (query.error) return <RequestError error={query.error} retry={query.refetch} />;
  const bucket = row.inventoryLayer === 'bucket';
  const unit = bucket ? copy.detail.unitBucket : copy.detail.unitLine;
  const rows = query.data?.items ?? [];
  const unrecorded = Math.max(row.lineCount - row.recordedCount, 0);
  const shown = query.data?.filteredTotal ?? rows.length;
  const header = (
    <div className="cycle-lines-header">
      <span>
        <Typography.Text strong>{copy.detail.lines}</Typography.Text>
        <Typography.Text type="secondary" style={{ marginInlineStart: 8 }}>
          {copy.detail.linesShown(shown, row.lineCount, unit)}
        </Typography.Text>
      </span>
      {editable && (
        <Button size="small" type="link" data-testid="cycle-locate-unrecorded" onClick={locateUnrecorded}>
          {copy.detail.locateUnrecorded}
        </Button>
      )}
      <span data-testid="cycle-line-filter">
        <Segmented
          size="small"
          value={filter}
          options={[
            { label: `${copy.detail.filterAll} ${row.lineCount}`, value: 'all' },
            { label: `${copy.detail.filterUnrecorded} ${unrecorded}`, value: 'unrecorded' },
            { label: `${copy.detail.filterChanged} ${row.changedCount}`, value: 'changed' },
          ]}
          onChange={(value) => {
            setFilter(value as CycleLineFilter);
            setParams((previous) => ({ ...previous, page: '1' }));
          }}
        />
      </span>
    </div>
  );
  function locateUnrecorded() {
    setFilter('unrecorded');
    setParams((prev) => ({ ...prev, page: '1' }));
  }
  /**
   * P19（P19_SPEC §4.7.8）：保存后按服务端返回的整单 `nextUnrecorded` 判断下一行；
   * 本页找不到时切到「未盘」筛选第 1 页并重新获取；仅整单 remaining=0 才提示无未盘行。
   */
  async function afterSave(advanceRequested: boolean) {
    if (!advanceRequested || !editing) {
      setEditing(null);
      return;
    }
    setEditing(null);
    const pageSize = params.pageSize;
    let currentData = client.getQueryData<LinesData>(cycleCountKeys.lines(id, queryParams).queryKey);
    // 缓存若仍是保存前数据（下一未盘仍是刚保存的行），显式重新获取后再判断。
    if (
      !currentData ||
      (currentData.nextUnrecorded &&
        matchesNextUnrecorded(editing, currentData.nextUnrecorded) &&
        !editing.actual)
    ) {
      currentData = (await query.refetch()).data ?? currentData;
    }
    if (!currentData) {
      void message.error('读取下一未盘行失败，请重试');
      return;
    }
    const next = currentData.nextUnrecorded;
    if (!next) {
      setFilter('unrecorded');
      setParams((prev) => ({ ...prev, page: '1' }));
      void message.info(copy.detail.nextMissing);
      return;
    }
    const inPage = currentData.items.find((line) => matchesNextUnrecorded(line, next));
    if (inPage) {
      setEditing(inPage);
      return;
    }
    setFilter('unrecorded');
    setParams({ page: '1', pageSize });
    const nextKey = cycleCountKeys.lines(id, { page: '1', pageSize, filter: 'unrecorded' });
    const nextData = client.getQueryData<LinesData>(nextKey.queryKey) ?? (await client.fetchQuery(nextKey));
    if (!nextData) return;
    const target = nextData.items.find((line) => matchesNextUnrecorded(line, next)) ?? nextData.items[0];
    if (target) setEditing(target);
  }
  return (
    <>
      <div style={{ minWidth: 0, overflow: 'hidden' }}>
        <ProTable<CycleCountLine>
          rowKey={lineKey}
          className="cycle-count-detail"
          headerTitle={header}
          search={false}
          options={false}
          tableLayout="fixed"
          scroll={{ x: bucket ? 1132 : 940 }}
          dataSource={rows}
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
          <CycleBucketReadingDrawer
            key={lineKey(editing)}
            id={id}
            line={editing}
            onClose={() => setEditing(null)}
            onSaved={afterSave}
          />
        ) : (
          <CycleReadingDrawer
            key={lineKey(editing)}
            id={id}
            line={editing}
            onClose={() => setEditing(null)}
            onSaved={afterSave}
          />
        ))}
    </>
  );
}
