import { useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from '@umijs/max';
import { ArrowLeftOutlined, DatabaseOutlined, DownloadOutlined, ReloadOutlined } from '@ant-design/icons';
import { Breadcrumb, Button, Result, Skeleton, Space, Tag, theme } from 'antd';
import { tonnes, type WebStockQueryRow } from '@wms/contracts';
import { ApiError } from '../../api/client';
import { RequestError } from '../../components/RequestError';
import { HintIconButton } from '../../components/HintIconButton';
import { Card, EmptyState, SectionTitle } from '../../components/ui';
import { useIsAdmin } from '../auth/role-gate';
import { spacing } from '../../theme/design-tokens';
import { AdjustmentDrawer } from './adjustment-drawer';
import { AgingComposition, agingExportText } from './detail-aging';
import { parseWarehouseDetailParams, type WarehouseDetailParams } from './detail-params';
import { overviewTime } from './overview-format';
import { RecentStockMovements } from './recent-movements';
import { RoughLocationDrawer } from './rough-location/drawer';
import type { RoughLocationTarget } from './rough-location/types';
import { stockDetailCopy } from './stock-detail-copy';
import { StockDetailBackArrow, useStockDetailReturn } from './stock-detail-back';
import { StockDetailShell } from './stock-detail-shell';
import { stockDetailLedgerHref } from './ledger-links';
import { downloadCsv } from './stock-detail-export';
import { useStockWarehouseDetail } from './use-stock-detail';
import { WarehouseDetailFilters } from './warehouse-detail-filters';
import { WarehouseDetailKpi } from './warehouse-detail-kpi';
import { WarehouseDetailTable } from './warehouse-detail-table';
import { useFocusReturn } from './use-focus-return';

export function WarehouseDetailPage() {
  const { token } = theme.useToken();
  const { code = '' } = useParams();
  const location = useLocation();
  const [search, setSearch] = useSearchParams();
  const returnTo = useStockDetailReturn();
  const params = parseWarehouseDetailParams(search);
  const query = useStockWarehouseDetail(code, params);
  const admin = useIsAdmin();
  const [adjust, setAdjust] = useState<WebStockQueryRow | null>(null);
  const adjustFocus = useFocusReturn<HTMLElement>();
  const [rough, setRough] = useState<RoughLocationTarget | null>(null);
  const data = query.data;
  const notFound = query.error instanceof ApiError && query.error.status === 404;
  const change = (patch: Partial<WarehouseDetailParams>) => {
    const next = new URLSearchParams(search);
    for (const [key, value] of Object.entries(patch)) {
      if (key === 'owner') {
        const owner = (value as string[]).join(',');
        if (owner) next.set('owner', owner);
        else next.delete('owner');
      } else if (value === undefined || value === '') next.delete(key);
      else next.set(key, String(value));
    }
    setSearch(next);
  };
  const exportCurrent = () => {
    if (!data) return;
    downloadCsv(`${data.warehouse.name}_库存详情`, [
      ['商品', '规格', '货主', '库存吨数', '库存包数', '待发吨数', '待发包数', '可发吨数', '可发包数', stockDetailCopy.agingColumn],
      ...data.items.map((row) => [
        row.productName,
        row.productModel ?? '',
        row.ownerName,
        tonnes(row.weightGrams),
        row.packages,
        tonnes(row.pending.weightGrams),
        row.pending.packages,
        tonnes(row.available.weightGrams),
        row.available.packages,
        agingExportText({ buckets: row.agingBuckets, unagingGrams: row.unagingGrams }),
      ]),
    ]);
  };
  const filtered = params.product.length > 0 || params.owner.length > 0;
  const hasStock = data ? data.totals.onHand.packages !== 0 || data.totals.onHand.weightGrams !== 0 : false;
  return (
    <StockDetailShell
      back={<StockDetailBackArrow label={stockDetailCopy.back} />}
      icon={<DatabaseOutlined />}
      title={
        <Space size={spacing[8]} wrap>
          <span>{data?.warehouse.name ?? stockDetailCopy.warehouseTitle}</span>
          {data && !data.warehouse.active && <Tag>{stockDetailCopy.inactive}</Tag>}
          {data && (
            <span data-testid="warehouse-detail-owner-scope" style={{ color: token.colorTextSecondary, fontSize: token.fontSizeSM }}>
              {stockDetailCopy.ownerScope(data.totals.ownerCount)}
            </span>
          )}
        </Space>
      }
      description={
        data
          ? stockDetailCopy.warehouseSummary(
              data.totals.productCount,
              data.totals.ownerCount,
              data.totals.onHand.packages,
              tonnes(data.totals.onHand.weightGrams),
              overviewTime(data.asOf),
            )
          : '查看单仓库存、商品与货主、库龄与最近变动。'
      }
      actions={
        <Space size={spacing[8]} wrap>
          <Link to={returnTo} data-testid="warehouse-detail-return">
            {stockDetailCopy.returnSource}
          </Link>
          <Button icon={<DownloadOutlined />} onClick={exportCurrent} disabled={!data || data.items.length === 0}>
            {stockDetailCopy.exportWarehouse}
          </Button>
          <HintIconButton
            icon={<ReloadOutlined />}
            loading={query.isFetching}
            onClick={() => void query.refetch()}
            aria-label={stockDetailCopy.refresh}
          />
        </Space>
      }
    >
      <Breadcrumb
        data-testid="warehouse-detail-breadcrumb"
        items={[
          { title: <Link to="/stock/query">{stockDetailCopy.breadcrumb}</Link> },
          { title: data?.warehouse.name ?? stockDetailCopy.warehouseTitle },
        ]}
        style={{ marginBlockEnd: spacing[16] }}
      />
      {notFound ? (
        <Result
          status="404"
          title={stockDetailCopy.notFoundWarehouse}
          subTitle={stockDetailCopy.notFoundHint}
          extra={
            <Link to="/stock/query">
              <Button icon={<ArrowLeftOutlined />}>{stockDetailCopy.backToQuery}</Button>
            </Link>
          }
        />
      ) : query.error ? (
        <RequestError error={query.error} retry={query.refetch} description={stockDetailCopy.loadFailed} />
      ) : !data ? (
        <div data-testid="warehouse-detail-loading" role="status" aria-busy="true">
          <Skeleton active paragraph={{ rows: 8 }} />
        </div>
      ) : (
        <div data-testid="warehouse-detail" style={styles.content}>
          <span data-testid="warehouse-detail-kpi-scope" style={{ color: token.colorTextSecondary }}>
            {stockDetailCopy.warehouseKpiScope}
          </span>
          <WarehouseDetailKpi totals={data.totals} />
          <Card padding="large">
            <Space orientation="vertical" size={spacing[16]} style={{ width: '100%' }}>
              <SectionTitle
                title={stockDetailCopy.stockSection}
                extra={stockDetailCopy.productCountText(data.totals.productCount)}
              />
              <WarehouseDetailFilters params={params} change={change} disabled={query.isFetching} />
              {data.items.length === 0 ? (
                <EmptyState
                  description={
                    filtered
                      ? stockDetailCopy.filteredEmpty
                      : hasStock
                        ? stockDetailCopy.pageEmpty
                        : stockDetailCopy.warehouseEmpty
                  }
                  action={
                    <Space size={8} wrap>
                      {filtered && (
                        <Button onClick={() => change({ owner: [], product: '', productCode: undefined, page: 1 })}>
                          {stockDetailCopy.clearFilter}
                        </Button>
                      )}
                      <Link to="/stock/query">
                        <Button>{stockDetailCopy.viewAllStock}</Button>
                      </Link>
                      <Link to="/inbound/new">
                        <Button type="primary">{stockDetailCopy.registerInbound}</Button>
                      </Link>
                    </Space>
                  }
                />
              ) : (
                <WarehouseDetailTable
                  data={data}
                  params={params}
                  admin={admin}
                  change={change}
                  onAdjust={(row, trigger) => {
                    adjustFocus.remember(trigger);
                    setAdjust(row);
                  }}
                  onRetryCounts={() => void query.refetch()}
                  onRough={(row) =>
                    setRough({
                      layer: 'aggregate',
                      warehouseCode: row.warehouseCode,
                      warehouseName: row.warehouseName,
                      ownerCode: row.ownerCode,
                      ownerName: row.ownerName,
                      productCode: row.productCode,
                      productName: row.productName,
                      roughArea: row.roughArea ?? null,
                      packagingTrait: row.packagingTrait ?? null,
                    })
                  }
                />
              )}
            </Space>
          </Card>
          {hasStock && (
            <Card padding="large">
              <SectionTitle title={stockDetailCopy.agingSection} extra={stockDetailCopy.agingCompositionNote} />
              <AgingComposition
                aging={data.totals.aging}
                onHandGrams={data.totals.onHand.weightGrams}
                testId="warehouse-detail-aging"
              />
            </Card>
          )}
          {data.items.length > 0 && (
            <RecentStockMovements
              rows={data.recentMovements}
              mode="warehouse"
              journalHref={stockDetailLedgerHref({
                warehouse: data.warehouse.code,
                ...(params.productCode || params.product
                  ? { product: params.productCode || params.product }
                  : {}),
                ...(params.owner.length ? { owner: params.owner.join(',') } : {}),
              })}
              returnTo={location.pathname + location.search}
              emptyText={stockDetailCopy.movements.emptyWarehouse}
              testId="warehouse-detail-movements"
            />
          )}
        </div>
      )}
      {adjust && (
        <AdjustmentDrawer
          row={adjust}
          onClose={() => {
            setAdjust(null);
            adjustFocus.returnFocus();
          }}
        />
      )}
      {rough && <RoughLocationDrawer target={rough} onClose={() => setRough(null)} />}
    </StockDetailShell>
  );
}

const styles = {
  content: {
    display: 'grid',
    gap: spacing[16],
    gridTemplateColumns: 'minmax(0, 1fr)',
    minWidth: 0,
  },
} as const;
