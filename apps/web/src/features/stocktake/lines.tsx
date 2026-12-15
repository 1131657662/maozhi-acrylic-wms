import { businessCopy } from '../../business-copy';
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { App, Button, Segmented, Tag, Tooltip, Typography } from 'antd';
import { ProTable, type ProColumns } from '@ant-design/pro-components';
import {
  tonnes,
  discoveryCopy,
  type Discovery,
  type PublicStocktake,
  type PublicStocktakeLine,
  type StockNextUnrecorded,
} from '@wms/contracts';
import { stocktakeKeys } from './keys';
import { StocktakeQueryState } from './query-state';
import { ReadingDrawer } from './reading-drawer';
import { BucketReadingDrawer } from './bucket-reading-drawer';
import { DiscoveryDrawer } from './discovery-drawer';
import { DiscoveryDelete } from './discovery-delete';
import { isInternalProductCode } from '../../lib/product-label';
import { gramsToKilograms } from '../document-lines/measure-format';
import { stocktakeBucketCopy as bucketCopy, signed } from './bucket-copy';
import { discoveryOwnerCopy } from './owner-copy';
import { stocktakePageCopy as copy } from './copy';

export type StocktakeLineFilter = 'all' | 'unrecorded' | 'changed';
type VisibleLine = Extract<PublicStocktakeLine, { visibility: 'visible' }>;
type LinesData = {
  items: PublicStocktakeLine[];
  total: number;
  filteredTotal: number;
  nextUnrecorded: StockNextUnrecorded | null;
};

/** 行状态：空 = 未盘、读数 = 已盘/有差异；零账面是附加标签，不是状态。 */
function lineStatusText(line: PublicStocktakeLine) {
  if (!line.actual) return { text: copy.lines.statusUnrecorded, color: 'default' as const };
  if (line.visibility === 'hidden') return { text: '已录', color: 'default' as const };
  const unchanged =
    line.actual.packages === line.snapshot.packages && line.actual.weightGrams === line.snapshot.weightGrams;
  if (unchanged) return { text: copy.lines.statusRecorded, color: 'success' as const };
  const gain =
    line.snapshot.packages === 0 &&
    line.snapshot.weightGrams === 0 &&
    (line.actual.packages > 0 || line.actual.weightGrams > 0);
  return { text: gain ? copy.lines.statusGain : copy.lines.statusChanged, color: 'warning' as const };
}

function StatusTag({ line }: { line: PublicStocktakeLine }) {
  const status = lineStatusText(line);
  return (
    <Tag data-testid="stocktake-line-status" color={status.color} bordered={false}>
      {status.text}
    </Tag>
  );
}

function ZeroBookTag({ line }: { line: PublicStocktakeLine }) {
  if (line.visibility === 'hidden') return null;
  if (line.snapshot.packages !== 0 || line.snapshot.weightGrams !== 0) return null;
  return (
    <Tooltip title={copy.lines.zeroBookHint} trigger={['hover', 'focus']}>
      <Tag bordered={false} tabIndex={0} data-testid="stocktake-line-zero-book">
        {copy.lines.zeroBook}
      </Tag>
    </Tooltip>
  );
}

function aggregateColumns(
  hidden: boolean,
  owners: ReadonlyMap<string, string | null>,
): ProColumns<PublicStocktakeLine>[] {
  const columns: ProColumns<PublicStocktakeLine>[] = [
    {
      key: 'product',
      title: '库存商品',
      dataIndex: 'productName',
      width: 220,
      fixed: 'left',
      render: (_, r) => (
        <span>
          {r.productName}
          <br />
          {isInternalProductCode(r.productCode) ? '—' : r.productCode}
          {r.discovery && (
            <>
              <br />
              <Tag>{discoveryCopy.label}</Tag>
              <br />
              <Typography.Text type="secondary">
                {discoveryOwnerCopy.owner}：{owners.get(r.discovery.id) ?? discoveryOwnerCopy.unknown}
              </Typography.Text>
            </>
          )}
        </span>
      ),
    },
    ...(!hidden
      ? [
          {
            key: 'snapshot',
            title: businessCopy.stocktakeLines1,
            width: 160,
            render: (_: unknown, r: PublicStocktakeLine) =>
              r.visibility === 'visible' ? `${r.snapshot.packages} / ${tonnes(r.snapshot.weightGrams)}` : null,
          } satisfies ProColumns<PublicStocktakeLine>,
        ]
      : []),
    {
      key: 'actual',
      title: '实盘（包 / 吨）',
      width: 160,
      render: (_, r) =>
        r.actual ? (
          <span>
            <span>{`${r.actual.packages} / ${tonnes(r.actual.weightGrams)}`}</span>
            {(r.weightSource === 'estimated' || r.weightSource === 'manual') && (
              <>
                <br />
                <Typography.Text type="secondary" data-testid="stocktake-line-weight-source">
                  {r.weightSource === 'estimated' ? copy.lines.weightEstimated : copy.lines.weightManual}
                </Typography.Text>
              </>
            )}
          </span>
        ) : (
          '未录'
        ),
    },
    ...(!hidden
      ? [
          {
            key: 'delta',
            title: '差异（包 / 吨）',
            width: 190,
            render: (_: unknown, r: PublicStocktakeLine) => (
              <span>
                {r.visibility === 'hidden' || r.weightDeltaGrams === null ? (
                  '未录'
                ) : (
                  <span>
                    {r.packagesDelta} / <span>{tonnes(r.weightDeltaGrams)}</span>
                  </span>
                )}
                <br />
                <StatusTag line={r} />
                <ZeroBookTag line={r} />
              </span>
            ),
          } satisfies ProColumns<PublicStocktakeLine>,
        ]
      : []),
  ];
  return columns;
}

/** 桶层行始终可见（桶层不支持盲盘）；这里收紧类型后再渲染桶键列。 */
const bucketRows = (rows: PublicStocktakeLine[]): VisibleLine[] =>
  rows.filter((row): row is VisibleLine => row.visibility === 'visible');

function bucketColumns(): ProColumns<VisibleLine>[] {
  return [
    {
      key: 'product',
      title: bucketCopy.columns.product,
      dataIndex: 'productName',
      width: 190,
      fixed: 'left',
      render: (_, r) => (
        <span>
          {r.productName}
          <br />
          {isInternalProductCode(r.productCode) ? '—' : r.productCode}
          {r.bucket && (
            <>
              <br />
              {bucketCopy.ownerLine(r.bucket.ownerName)}
            </>
          )}
        </span>
      ),
    },
    {
      key: 'model',
      title: bucketCopy.columns.model,
      width: 120,
      render: (_, r) => (
        <span style={{ overflowWrap: 'anywhere', whiteSpace: 'normal' }}>
          {r.productModel ?? bucketCopy.missing}
        </span>
      ),
    },
    {
      key: 'batch',
      title: bucketCopy.columns.batchNo,
      width: 110,
      render: (_, r) => r.bucket?.batchNo ?? bucketCopy.unbatched,
    },
    {
      key: 'grade',
      title: bucketCopy.columns.grade,
      width: 80,
      render: (_, r) => r.bucket?.grade ?? bucketCopy.ungraded,
    },
    {
      key: 'pieceWeight',
      title: bucketCopy.columns.pieceWeight,
      width: 120,
      align: 'right',
      render: (_, r) =>
        r.bucket ? `${gramsToKilograms(r.bucket.pieceWeightGrams).toFixed(1)} kg` : bucketCopy.missing,
    },
    {
      key: 'system',
      title: bucketCopy.columns.systemPieces,
      width: 90,
      align: 'right',
      render: (_, r) => <span data-testid="stocktake-bucket-system">{r.snapshot.packages}</span>,
    },
    {
      key: 'actual',
      title: bucketCopy.columns.actualPieces,
      width: 90,
      align: 'right',
      render: (_, r) => (
        <span data-testid="stocktake-bucket-actual">{r.actual ? r.actual.packages : bucketCopy.unrecorded}</span>
      ),
    },
    {
      key: 'delta',
      title: bucketCopy.columns.deltaPieces,
      width: 150,
      align: 'right',
      render: (_, r) => (
        <span>
          <span data-testid="stocktake-bucket-delta">
            {r.packagesDelta === null ? bucketCopy.unrecorded : signed(r.packagesDelta)}
          </span>
          <br />
          <StatusTag line={r} />
        </span>
      ),
    },
    {
      key: 'tonnes',
      title: bucketCopy.columns.tonnes,
      width: 110,
      align: 'right',
      render: (_, r) => (r.actual ? tonnes(r.actual.weightGrams) : bucketCopy.missing),
    },
  ];
}

function aggregateLineKey(r: PublicStocktakeLine): string {
  return r.productCode;
}

function bucketLineKey(r: VisibleLine): string {
  if (!r.bucket) return r.productCode;
  return JSON.stringify([
    r.productCode,
    r.bucket.ownerCode,
    r.bucket.batchId,
    r.bucket.grade,
    r.bucket.pieceWeightGrams,
  ]);
}

/** P19：服务端整单下一未盘定位与当前行身份匹配（聚合层按商品，桶层按完整桶键）。 */
function matchesNextUnrecorded(row: PublicStocktakeLine, next: StockNextUnrecorded): boolean {
  if (row.productCode !== next.productCode) return false;
  if (next.layer !== 'bucket') return true;
  if (row.visibility !== 'visible' || !row.bucket) return false;
  return (
    row.bucket.ownerCode === next.ownerCode &&
    (row.bucket.batchId ?? null) === (next.batchId ?? null) &&
    (row.bucket.grade ?? null) === (next.grade ?? null) &&
    row.bucket.pieceWeightGrams === next.pieceWeightGrams
  );
}

function LineActions({
  editable,
  id,
  onEdit,
  line,
}: {
  editable: boolean;
  id: string;
  onEdit: (line: PublicStocktakeLine) => void;
  line: PublicStocktakeLine;
}) {
  if (!editable) return <>已终结</>;
  return (
    <span style={{ display: 'inline-flex', gap: 4, flexWrap: 'wrap' }}>
      <Button type="link" size="small" style={{ paddingInline: 0 }} onClick={() => onEdit(line)}>
        {line.discovery ? discoveryCopy.edit : line.actual ? '修改' : '录入'}
      </Button>
      {line.discovery && <DiscoveryDelete id={id} line={line} />}
    </span>
  );
}

export function StocktakeLines({
  id,
  take,
  discoveries,
  editable,
  filter,
  onFilterChange,
}: {
  id: string;
  take: PublicStocktake;
  discoveries: Discovery[];
  editable: boolean;
  filter: StocktakeLineFilter;
  onFilterChange: (filter: StocktakeLineFilter) => void;
}) {
  const { message } = App.useApp();
  const client = useQueryClient();
  const [params, setParams] = useState({ page: '1', pageSize: '20' }),
    [editing, setEditing] = useState<PublicStocktakeLine | null>(null);
  const queryParams = { ...params, ...(filter === 'all' ? {} : { filter }) };
  const query = useQuery(stocktakeKeys.lines(id, queryParams));
  // P19：筛选变化（含操作条「继续录入」/「定位未盘」）后回到第 1 页，避免落在空页。
  useEffect(() => {
    setParams((prev) => (prev.page === '1' ? prev : { ...prev, page: '1' }));
  }, [filter]);
  const layer = take.inventoryLayer;
  const bucket = layer === 'bucket';
  const unit = bucket ? '桶' : '行';
  const hidden = take.visibility === 'hidden';
  const visible = take.visibility === 'visible' ? take : undefined;
  const owners = new Map<string, string | null>((discoveries ?? []).map((item) => [item.id, item.ownerName]));
  const rows = query.data?.items ?? [];
  const shown = query.data?.filteredTotal ?? rows.length;
  const pagination = {
    current: Number(params.page),
    pageSize: Number(params.pageSize),
    total: query.data?.total,
    showSizeChanger: true,
    pageSizeOptions: [20, 50, 100, 200],
    onChange: (p: number, s: number) => setParams({ page: String(p), pageSize: String(s) }),
  };
  const unrecorded = Math.max(take.lineCount - take.recordedCount, 0);
  const options = [
    { label: `${copy.lines.filterAll} ${take.lineCount}`, value: 'all' },
    { label: `${copy.lines.filterUnrecorded} ${unrecorded}`, value: 'unrecorded' },
    ...(visible ? [{ label: `${copy.lines.filterChanged} ${visible.changedCount}`, value: 'changed' }] : []),
  ];
  const header = (
    <div className="stocktake-lines-header">
      <span>
        <Typography.Text strong>{bucket ? bucketCopy.linesTitle : businessCopy.stocktakeLines2}</Typography.Text>
        <Typography.Text type="secondary" style={{ marginInlineStart: 8 }}>
          {copy.lines.shown(shown, take.lineCount, unit)}
        </Typography.Text>
      </span>
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
        {hidden && (
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {copy.lines.blindFilterUnsupported}
          </Typography.Text>
        )}
        {editable && (
          <Button size="small" type="link" data-testid="stocktake-locate-unrecorded" onClick={locateUnrecorded}>
            {copy.lines.locateUnrecorded}
          </Button>
        )}
        <span data-testid="stocktake-line-filter">
          <Segmented
            size="small"
            value={filter}
            options={options}
            onChange={(value) => {
              onFilterChange(value as StocktakeLineFilter);
              setParams((prev) => ({ ...prev, page: '1' }));
            }}
          />
        </span>
      </span>
    </div>
  );
  function locateUnrecorded() {
    onFilterChange('unrecorded');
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
    let currentData = client.getQueryData<LinesData>(stocktakeKeys.lines(id, queryParams).queryKey);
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
      onFilterChange('unrecorded');
      setParams((prev) => ({ ...prev, page: '1' }));
      void message.info(copy.reading.nextMissing);
      return;
    }
    const inPage = currentData.items.find((row) => matchesNextUnrecorded(row, next));
    if (inPage) {
      setEditing(inPage);
      return;
    }
    onFilterChange('unrecorded');
    setParams({ page: '1', pageSize });
    const nextKey = stocktakeKeys.lines(id, { page: '1', pageSize, filter: 'unrecorded' });
    const nextData = client.getQueryData<LinesData>(nextKey.queryKey) ?? (await client.fetchQuery(nextKey));
    if (!nextData) return;
    const target = nextData.items.find((row) => matchesNextUnrecorded(row, next)) ?? nextData.items[0];
    if (target) setEditing(target);
  }
  return (
    <StocktakeQueryState query={query}>
      <div data-testid="stocktake-lines">
        {bucket ? (
          <ProTable<VisibleLine>
            rowKey={bucketLineKey}
            headerTitle={header}
            search={false}
            options={false}
            scroll={{ x: 1160 }}
            dataSource={bucketRows(rows)}
            loading={query.isFetching}
            columns={[
              ...bucketColumns(),
              {
                key: 'actions',
                title: '操作',
                width: editable ? 100 : 88,
                fixed: 'right',
                render: (_, r) => <LineActions editable={editable} id={id} onEdit={setEditing} line={r} />,
              },
            ]}
            pagination={pagination}
          />
        ) : (
          <ProTable<PublicStocktakeLine>
            rowKey={aggregateLineKey}
            headerTitle={header}
            search={false}
            options={false}
            scroll={{ x: 910 }}
            dataSource={rows}
            loading={query.isFetching}
            columns={[
              ...aggregateColumns(hidden, owners),
              {
                key: 'actions',
                title: '操作',
                width: editable ? 150 : 88,
                fixed: 'right',
                render: (_, r) => <LineActions editable={editable} id={id} onEdit={setEditing} line={r} />,
              },
            ]}
            pagination={pagination}
          />
        )}
      </div>
      {editing &&
        (editing.discovery ? (
          <DiscoveryDrawer id={id} line={editing} ownerName={owners.get(editing.discovery.id)} onClose={() => setEditing(null)} />
        ) : editing.visibility === 'visible' && editing.bucket ? (
          <BucketReadingDrawer
            key={bucketLineKey(editing)}
            id={id}
            line={editing}
            onClose={() => setEditing(null)}
            onSaved={afterSave}
          />
        ) : (
          <ReadingDrawer
            key={editing.productCode}
            id={id}
            line={editing}
            onClose={() => setEditing(null)}
            onSaved={afterSave}
          />
        ))}
    </StocktakeQueryState>
  );
}
