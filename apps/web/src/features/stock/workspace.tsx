import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { InboxOutlined } from '@ant-design/icons';
import { ProFormText } from '@ant-design/pro-components';
import { Button, Segmented, Space } from 'antd';
import type { StockBucketRow, WebStockRow } from '@wms/contracts';
import { BusinessList } from '../../components/BusinessList';
import { ListFilters } from '../../components/BusinessList/filters';
import { OwnerFormField } from '../../components/owner-filter/owner-field';
import { OwnerEmpty } from '../../components/owner-filter/owner-state';
import { EmptyState, StatusTag, Toolbar } from '../../components/ui';
import { useListState, type ListState } from '../../components/BusinessList/use-list-state';
import { businessCopy } from '../../business-copy';
import { useIsAdmin } from '../auth/role-gate';
import { webListKeys } from '../web-lists/keys';
import { AdjustmentDrawer } from './adjustment-drawer';
import { StockBucketPanel } from './bucket-panel';
import { bucketCopy } from './bucket-copy';
import { bucketPieceWeightGrams } from './bucket-params';
import { stockListColumns } from './list-columns';
import { StockListSubtotal } from './list-subtotal';
import { stockPageCopy } from './stock-copy';
import { stockTableSummary } from './table-summary';
import { StockQueryChips } from './query-chips';
import { StockWarehouseBar } from './query-warehouse-bar';
import { useStockPeek } from './use-stock-peek';
import { MovementDrawer } from './movement-drawer';
import { Link, useLocation, useSearchParams } from '@umijs/max';
import { reportInteractionCopy } from '../reports/interaction-copy';
import { stockLedgerHref } from '../reports/stock-ledger-link';
import { RoughLocationDrawer } from './rough-location/drawer';
import type { RoughLocationTarget } from './rough-location/types';
import { ProductMasterField, WarehouseMasterField } from './stock-master-fields';

type StockLayer = 'all' | 'aggregate' | 'bucket';

const LAYER_PARAM = 'layer';
const ALL_LAYER = 'all';
const AGGREGATE_LAYER = 'aggregate';
const BUCKET_LAYER = 'bucket';
const EMPTY_STOCK_LIST = { items: [] as WebStockRow[], total: 0, page: 1, pageSize: 50 };
const AGGREGATE_SORT_FIELDS = ['warehouseCode', 'productCode', 'productName', 'packages', 'weightGrams'];

/** 库存层视图：缺省 = 全部层合并视图；`layer=bucket` 仍走件重桶面板。 */
function stockLayerFrom(search: URLSearchParams): StockLayer {
  const value = search.get(LAYER_PARAM);
  if (value === BUCKET_LAYER) return BUCKET_LAYER;
  if (value === AGGREGATE_LAYER) return AGGREGATE_LAYER;
  return ALL_LAYER;
}

/** 桶层筛选/排序键只用于 `/stock/buckets`，不能透传给 `/web/lists/stock`（后者严格校验未知参数）。 */
function stockQueryParams(params: Record<string, string>, layer: StockLayer): Record<string, string> {
  const { batchNo: _batchNo, grade: _grade, pieceWeight: _pieceWeight, layer: _layer, ...rest } = params;
  if (layer === BUCKET_LAYER) return rest;
  const next = layer === AGGREGATE_LAYER ? { ...rest, [LAYER_PARAM]: AGGREGATE_LAYER } : rest;
  if (!AGGREGATE_SORT_FIELDS.includes(next.sortBy ?? '')) return { ...next, sortBy: 'warehouseCode', direction: 'asc' };
  return next;
}

export function StockWorkspace() {
  const location = useLocation();
  const [search, setSearch] = useSearchParams();
  const layer = stockLayerFrom(search);
  const bucketView = layer === BUCKET_LAYER;
  const admin = useIsAdmin();
  const state = useListState(
    'warehouseCode',
    { scope: 'inventory', ...(bucketView ? { [LAYER_PARAM]: BUCKET_LAYER } : {}) },
    {},
    ['source', 'drilldown', 'fromDay', 'toDay', 'cutoffDay', 'basis', 'movement', 'movements', 'types'],
    { kind: 'stock' },
  );
  const stockParams = stockQueryParams(state.params, layer);
  const stockListQuery = useQuery({
    ...webListKeys.stock(stockParams),
    placeholderData: keepPreviousData,
    enabled: !bucketView,
  });
  const [selected, setSelected] = useState<WebStockRow | null>(null);
  const [journalRow, setJournalRow] = useState<WebStockRow | null>(null);
  const [roughTarget, setRoughTarget] = useState<RoughLocationTarget | null>(null);
  const scope = JSON.stringify({
    params: stockParams,
    watermark: stockListQuery.data?.watermark,
    refreshedAt: stockListQuery.dataUpdatedAt,
    rows: stockListQuery.data?.items.map((row) => row.id),
  });
  const expandable = useStockPeek({
    rows: stockListQuery.data?.items ?? [],
    scope,
    disabled: bucketView || (stockListQuery.isPlaceholderData ?? false),
    open: setJournalRow,
    showLayers: layer === ALL_LAYER,
    onRoughLocation: setRoughTarget,
  });
  // 桶层视图不渲染聚合列表，但 BusinessList 仍需要一份已完成的 query；不要让聚合请求在桶层触发。
  const listQuery = bucketView
    ? {
        data: EMPTY_STOCK_LIST,
        error: null,
        isPending: false,
        isFetching: false,
        isPlaceholderData: false,
        refetch: () => undefined,
      }
    : stockListQuery;
  function switchLayer(next: StockLayer) {
    const params = new URLSearchParams(search);
    if (next === ALL_LAYER) params.delete(LAYER_PARAM);
    else params.set(LAYER_PARAM, next);
    for (const key of ['page', 'pageSize', 'sortBy', 'direction', 'batchNo', 'grade', 'pieceWeight'])
      params.delete(key);
    setSearch(params);
  }
  return (
    <>
      <BusinessList
        state={state}
        query={listQuery}
        config={stockListConfig(
          state,
          setSelected,
          admin,
          layer,
          () => switchLayer(BUCKET_LAYER),
          (row) =>
            setRoughTarget({
              layer: 'aggregate',
              warehouseCode: row.warehouseCode,
              warehouseName: row.warehouseName,
              ownerCode: row.ownerCode,
              ownerName: row.ownerName,
              productCode: row.productCode,
              productName: row.productName,
              roughArea: row.roughArea ?? null,
              packagingTrait: row.packagingTrait ?? null,
            }),
        )}
        filters={<StockFilters state={state} layer={layer} />}
        beforeResults={
          <>
            <StockQueryChips state={state} facets={stockListQuery.data?.warehouseFacets ?? []} />
            <StockWarehouseBar
              facets={stockListQuery.data?.warehouseFacets ?? []}
              params={state.params}
              change={state.change}
            />
            <Toolbar>
              <Segmented
                aria-label={bucketCopy.layerLabel}
                value={layer}
                onChange={(value) => switchLayer(value as StockLayer)}
                options={[
                  { label: bucketCopy.layerAll, value: ALL_LAYER },
                  { label: bucketCopy.layerAggregate, value: AGGREGATE_LAYER },
                  { label: bucketCopy.layerBucket, value: BUCKET_LAYER },
                ]}
              />
            </Toolbar>
          </>
        }
        summary={
          bucketView ? undefined : (
            <>
              {new URLSearchParams(location.search).get('drilldown') === 'aging' && (
                <p>{reportInteractionCopy.currentStock}</p>
              )}
              <StockListSubtotal
                subtotal={stockListQuery.data?.subtotal}
                bucketSubtotal={stockListQuery.data?.bucketSubtotal}
                summary={stockListQuery.data?.summary}
              />
            </>
          )
        }
        resultView={
          bucketView ? (
            <StockBucketPanel
              params={state.params}
              change={state.change}
              explicitSort={state.hasExplicitSort}
              onRoughLocation={(row: StockBucketRow) =>
                setRoughTarget({
                  layer: 'bucket',
                  warehouseCode: row.warehouseCode,
                  warehouseName: row.warehouseName,
                  ownerCode: row.ownerCode,
                  ownerName: row.ownerName,
                  productCode: row.productCode,
                  productName: row.productName,
                  roughArea: row.roughArea ?? null,
                  packagingTrait: row.packagingTrait ?? null,
                  bucket: {
                    batchId: row.batchId,
                    batchNo: row.batchNo,
                    grade: row.grade,
                    pieceWeightGrams: row.pieceWeightGrams,
                  },
                })
              }
            />
          ) : undefined
        }
        tableSummary={bucketView ? undefined : stockTableSummary}
        expandable={expandable}
      />
      {selected && <AdjustmentDrawer row={selected} onClose={() => setSelected(null)} />}
      {journalRow && (
        <MovementDrawer
          row={journalRow}
          scope={scope}
          returnTo={location.pathname + location.search}
          open
          close={() => setJournalRow(null)}
        />
      )}
      {roughTarget && <RoughLocationDrawer target={roughTarget} onClose={() => setRoughTarget(null)} />}
    </>
  );
}

function StockFilters({ state, layer }: { state: ListState; layer: StockLayer }) {
  return (
    <ListFilters state={state} collapsed={false} primarySearch>
      <OwnerFormField />
      <ProFormText name="warehouse" hidden />
      <ProFormText name="product" hidden />
      <WarehouseMasterField
        name="warehouseCodes"
        initialValue={state.params.warehouseCodes}
        clearLegacy="warehouse"
      />
      <ProductMasterField name="productCode" initialValue={state.params.productCode} clearLegacy="product" />
      {layer === BUCKET_LAYER && (
        <>
          <ProFormText
            name="batchNo"
            label={bucketCopy.filterBatchNo}
            placeholder={bucketCopy.filterBatchNoPlaceholder}
          />
          <ProFormText name="grade" label={bucketCopy.filterGrade} placeholder={bucketCopy.filterGradePlaceholder} />
          <ProFormText
            name="pieceWeight"
            label={bucketCopy.filterPieceWeight}
            placeholder={bucketCopy.filterPieceWeightPlaceholder}
            rules={[
              {
                validator: async (_: unknown, value: string) => {
                  if (!value) return;
                  if (bucketPieceWeightGrams(value) === undefined) throw new Error(bucketCopy.pieceWeightInvalid);
                },
              },
            ]}
          />
        </>
      )}
    </ListFilters>
  );
}

function stockListConfig(
  state: ListState,
  onAdjust: (row: WebStockRow) => void,
  canAdjust: boolean,
  layer: StockLayer,
  onViewBucket: (row: WebStockRow) => void,
  onRoughLocation: (row: WebStockRow) => void,
) {
  return {
    name: 'stock' as const,
    title: stockPageCopy.queryTitle,
    icon: <InboxOutlined />,
    description: stockPageCopy.queryDescription,
    columns: stockListColumns(onAdjust, canAdjust, layer, onViewBucket, onRoughLocation),
    emptyText: (
      <OwnerEmpty
        state={state}
        fallback={<StockEmptyState state={state} />}
        description="该货主暂无库存"
      />
    ),
    extra: (
      <Toolbar>
        <Link to={stockLedgerHref()} data-testid="stock-all-movements">
          查看全部流水
        </Link>
        <span data-testid="stock-source-label">
          <StatusTag status={businessCopy.outboundStock1} />
        </span>
      </Toolbar>
    ),
    designShell: true,
    designViewToolbar: true,
    resultCardTitle: stockPageCopy.listSection,
  };
}

/** §0.3 空态：普通无结果与商品精确无结果分开，并提供清空/查看全部动作。 */
function StockEmptyState({ state }: { state: ListState }) {
  const productFiltered = Boolean(state.params.productCode || state.params.product);
  return (
    <EmptyState
      description={productFiltered ? '未找到该商品' : '没有符合条件的库存'}
      action={
        <Space size={8} wrap>
          <Button onClick={() => state.reset()}>清空条件</Button>
          <Button
            type="primary"
            onClick={() =>
              state.change({ product: '', productCode: '', warehouse: '', warehouseCodes: '', page: '1' })
            }
          >
            查看全部库存
          </Button>
        </Space>
      }
    />
  );
}
