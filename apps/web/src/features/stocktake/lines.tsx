import { businessCopy } from '../../business-copy';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Tag, Space, Typography } from 'antd';
import { ProTable, type ProColumns } from '@ant-design/pro-components';
import { tonnes, stocktakeCopy, discoveryCopy, type Discovery, type PublicStocktakeLine } from '@wms/contracts';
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

type InventoryLayer = 'aggregate' | 'bucket';
type VisibleLine = Extract<PublicStocktakeLine, { visibility: 'visible' }>;

function aggregateColumns(
  hidden: boolean,
  owners: ReadonlyMap<string, string | null>,
): ProColumns<PublicStocktakeLine>[] {
  return [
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
          },
        ]
      : []),
    {
      key: 'actual',
      title: '实盘（包 / 吨）',
      width: 160,
      render: (_, r) => (r.actual ? `${r.actual.packages} / ${tonnes(r.actual.weightGrams)}` : '未录'),
    },
    ...(!hidden
      ? [
          {
            key: 'delta',
            title: '差异（包 / 吨）',
            width: 160,
            render: (_: unknown, r: PublicStocktakeLine) =>
              r.visibility === 'hidden' || r.weightDeltaGrams === null ? (
                '未录'
              ) : (
                <span>
                  {r.packagesDelta} / <span>{tonnes(r.weightDeltaGrams)}</span>
                </span>
              ),
          },
        ]
      : []),
  ];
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
      render: (_, r) => r.productModel ?? bucketCopy.missing,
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
      width: 90,
      align: 'right',
      render: (_, r) => (
        <span data-testid="stocktake-bucket-delta">
          {r.packagesDelta === null ? bucketCopy.unrecorded : signed(r.packagesDelta)}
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
    <Space wrap>
      <Button type="link" onClick={() => onEdit(line)}>
        {line.discovery ? discoveryCopy.edit : '录入'}
      </Button>
      {line.discovery && <DiscoveryDelete id={id} line={line} />}
    </Space>
  );
}

export function StocktakeLines({
  id,
  editable,
  hidden,
  layer,
  discoveries,
}: {
  id: string;
  editable: boolean;
  hidden: boolean;
  layer: InventoryLayer;
  /** 盘点详情里的盘盈行（含实际货主），用于行内与抽屉只读展示。 */
  discoveries?: Discovery[];
}) {
  const [params, setParams] = useState({ page: '1', pageSize: '20' }),
    [editing, setEditing] = useState<PublicStocktakeLine | null>(null);
  const query = useQuery(stocktakeKeys.lines(id, params));
  const bucket = layer === 'bucket';
  const owners = new Map((discoveries ?? []).map((item) => [item.id, item.ownerName]));
  const pagination = {
    current: Number(params.page),
    pageSize: Number(params.pageSize),
    total: query.data?.total,
    showSizeChanger: true,
    pageSizeOptions: [20, 50, 100, 200],
    onChange: (p: number, s: number) => setParams({ page: String(p), pageSize: String(s) }),
  };
  return (
    <StocktakeQueryState query={query}>
      {bucket ? (
        <ProTable<VisibleLine>
          rowKey={bucketLineKey}
          headerTitle={bucketCopy.linesTitle}
          search={false}
          options={false}
          scroll={{ x: 1100 }}
          dataSource={bucketRows(query.data?.items ?? [])}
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
          headerTitle={hidden ? stocktakeCopy.hiddenLines : businessCopy.stocktakeLines2}
          search={false}
          options={false}
          scroll={{ x: editable ? 900 : 788 }}
          dataSource={query.data?.items ?? []}
          loading={query.isFetching}
          columns={[
            ...aggregateColumns(hidden, owners),
            {
              key: 'actions',
              title: '操作',
              width: editable ? 200 : 88,
              fixed: 'right',
              render: (_, r) => <LineActions editable={editable} id={id} onEdit={setEditing} line={r} />,
            },
          ]}
          pagination={pagination}
        />
      )}
      {editing &&
        (editing.discovery ? (
          <DiscoveryDrawer
            id={id}
            line={editing}
            ownerName={editing.discovery ? owners.get(editing.discovery.id) : undefined}
            onClose={() => setEditing(null)}
          />
        ) : editing.visibility === 'visible' && editing.bucket ? (
          <BucketReadingDrawer id={id} line={editing} onClose={() => setEditing(null)} />
        ) : (
          <ReadingDrawer id={id} line={editing} onClose={() => setEditing(null)} />
        ))}
    </StocktakeQueryState>
  );
}
