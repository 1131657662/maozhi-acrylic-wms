import { useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from '@umijs/max';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeftOutlined, DownloadOutlined, ProfileOutlined, ReloadOutlined } from '@ant-design/icons';
import { Alert, Breadcrumb, Button, Result, Skeleton, Space, Tag, theme } from 'antd';
import { tonnes, webStockQueryListSchema } from '@wms/contracts';
import { ApiError, request } from '../../api/client';
import { RequestError } from '../../components/RequestError';
import { HintIconButton } from '../../components/HintIconButton';
import { Card, SectionTitle } from '../../components/ui';
import { useIsAdmin } from '../auth/role-gate';
import { masterDataKeys } from '../master-data/keys';
import { spacing } from '../../theme/design-tokens';
import { AdjustmentDrawer, type AdjustmentTarget } from './adjustment-drawer';
import { useFocusReturn } from './use-focus-return';
import { AgingComposition, agingExportText } from './detail-aging';
import { DetailGapNotice } from './detail-gap';
import { parseProductDetailParams, type ProductDetailParams } from './detail-params';
import { overviewTime } from './overview-format';
import { ProductBuckets } from './product-buckets';
import { ProductDetailKpi } from './product-detail-kpi';
import { ProductPending } from './product-pending';
import { ProductWarehouseTable } from './product-warehouse-table';
import { RecentStockMovements } from './recent-movements';
import { stockDetailCopy } from './stock-detail-copy';
import { StockDetailBackArrow, useStockDetailReturn } from './stock-detail-back';
import { StockDetailShell } from './stock-detail-shell';
import { downloadCsv } from './stock-detail-export';
import { useStockProductDetail } from './use-stock-detail';
import { stockDetailLedgerHref } from './ledger-links';

export function ProductDetailPage() {
  const { token } = theme.useToken();
  const { code = '' } = useParams();
  const location = useLocation();
  const [search, setSearch] = useSearchParams();
  const returnTo = useStockDetailReturn();
  const params = parseProductDetailParams(search);
  const query = useStockProductDetail(code, params);
  const master = useQuery({ ...masterDataKeys.detail('products', code), enabled: code.length > 0, staleTime: 60_000, retry: false });
  const admin = useIsAdmin();
  const [adjust, setAdjust] = useState<AdjustmentTarget | null>(null);
  const adjustFocus = useFocusReturn<HTMLElement>();
  const [adjusting, setAdjusting] = useState('');
  const [adjustError, setAdjustError] = useState('');
  const data = query.data;
  const notFound = query.error instanceof ApiError && query.error.status === 404;
  const change = (patch: Partial<ProductDetailParams>) => {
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
    downloadCsv(`${data.product.name}_库存详情`, [
      ['仓库', '库存吨数', '库存包数', '待发吨数', '待发包数', '可发吨数', '可发包数', stockDetailCopy.agingColumn, '最近变动'],
      ...data.warehouses.map((row) => [
        row.warehouseName,
        tonnes(row.onHand.weightGrams),
        row.onHand.packages,
        tonnes(row.pending.weightGrams),
        row.pending.packages,
        tonnes(row.available.weightGrams),
        row.available.packages,
        agingExportText(row.aging),
        row.lastMovementAt ? overviewTime(row.lastMovementAt) : '',
      ]),
    ]);
  };
  /** 调整聚合层前先按「仓库×货主×商品」取库存行，用其聚合层前值；不能拿含件重桶的合计冒充。 */
  async function openAdjust(row: NonNullable<typeof data>['warehouses'][number]) {
    if (!data) return;
    setAdjusting(row.warehouseCode);
    setAdjustError('');
    const searchParams = new URLSearchParams({
      scope: 'inventory',
      warehouseCodes: row.warehouseCode,
      productCode: data.product.code,
      owner: data.product.ownerCode,
      page: '1',
      pageSize: '20',
    });
    try {
      // P20 U-01-07：/web/lists/stock 的库存查询响应为 webStockQueryListSchema（含 view/split/layer/summary 等扩展），
      // 旧 webStockListSchema 为 strictObject，解析会抛 DATA_INVALID（“数据异常，已记录”），抽屉永远打不开。
      const result = await request(`/web/lists/stock?${searchParams}`, webStockQueryListSchema);
      const found = result.items.find(
        (item) =>
          item.warehouseCode === row.warehouseCode &&
          item.productCode === data.product.code &&
          item.ownerCode === data.product.ownerCode,
      );
      if (found) setAdjust(found);
      else setAdjustError(stockDetailCopy.loadStockRowMissing);
    } catch (cause) {
      setAdjustError(cause instanceof Error ? cause.message : stockDetailCopy.loadStockRowFailed);
    } finally {
      setAdjusting('');
    }
  }
  const filtered = Boolean(params.warehouse) || params.owner.length > 0;
  const scopedWarehouseName = params.warehouse
    ? (data?.warehouses.find((row) => row.warehouseCode === params.warehouse)?.warehouseName ??
      stockDetailCopy.productScopeWarehouseUnknown)
    : undefined;
  const externalCode = master.data?.externalCode ?? null;
  const bucketExtra =
    data?.bucketCountStatus === 'unavailable'
      ? stockDetailCopy.bucketCountUnknown
      : data
        ? stockDetailCopy.bucketCountText(data.bucketTotal ?? 0)
        : undefined;
  const pendingExtra =
    data?.pendingCountStatus === 'unavailable'
      ? stockDetailCopy.pendingCountUnknown
      : data
        ? stockDetailCopy.pendingCountText(data.pendingTotal ?? 0)
        : undefined;
  return (
    <StockDetailShell
      back={<StockDetailBackArrow label={stockDetailCopy.back} />}
      icon={<ProfileOutlined />}
      title={
        <Space size={spacing[8]} wrap>
          <span>{data?.product.name ?? stockDetailCopy.productTitle}</span>
          {data && !data.product.active && <Tag>{stockDetailCopy.inactive}</Tag>}
          {data && <span style={{ color: token.colorTextSecondary, fontSize: token.fontSizeSM }}>{data.product.model ?? stockDetailCopy.missing}</span>}
          {data && (
            <span data-testid="product-detail-owner" style={{ color: token.colorTextSecondary, fontSize: token.fontSizeSM }}>
              {stockDetailCopy.productOwnerOnly(data.product.ownerName)}
            </span>
          )}
          {data && (
            <span data-testid="product-detail-code" style={{ color: token.colorTextSecondary, fontSize: token.fontSizeSM }}>
              {`${stockDetailCopy.codeLabel} ${externalCode ?? stockDetailCopy.codeMissing}`}
            </span>
          )}
        </Space>
      }
      description={
        data
          ? stockDetailCopy.productSummary(
              data.totals.warehouseCount,
              data.totals.onHand.packages,
              tonnes(data.totals.onHand.weightGrams),
              overviewTime(data.asOf),
            )
          : '查看该商品在各仓库的库存、件重明细、待发数量和最近变动。'
      }
      actions={
        <Space size={spacing[8]} wrap>
          <Link to={returnTo} data-testid="product-detail-return">
            {stockDetailCopy.returnSource}
          </Link>
          <Button
            icon={<DownloadOutlined />}
            onClick={exportCurrent}
            disabled={!data || data.warehouses.length === 0}
          >
            {stockDetailCopy.exportProduct}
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
        data-testid="product-detail-breadcrumb"
        items={[
          { title: <Link to="/stock/query">{stockDetailCopy.breadcrumb}</Link> },
          { title: data?.product.name ?? stockDetailCopy.productTitle },
        ]}
        style={{ marginBlockEnd: spacing[16] }}
      />
      {notFound ? (
        <Result
          status="404"
          title={stockDetailCopy.notFoundProduct}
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
        <div data-testid="product-detail-loading" role="status" aria-busy="true">
          <Skeleton active paragraph={{ rows: 8 }} />
        </div>
      ) : (
        <div data-testid="product-detail" style={styles.content}>
          {filtered && (
            <Alert
              type="info"
              showIcon
              data-testid="product-detail-scope"
              title={stockDetailCopy.productScope(scopedWarehouseName, params.owner.length)}
              action={<Button onClick={() => change({ warehouse: undefined, owner: [], page: 1 })}>查看全部仓库</Button>}
            />
          )}
          <DetailGapNotice
            warehouseCount={data.totals.gapWarehouseCount}
            packages={data.totals.gap.packages}
            weightGrams={data.totals.gap.weightGrams}
            href={`/stock/query?owner=${encodeURIComponent(data.product.ownerCode)}&productCode=${encodeURIComponent(data.product.code)}&planGap=1`}
            testId="product-detail-gap"
          />
          <span data-testid="product-detail-kpi-scope" style={{ color: token.colorTextSecondary }}>
            {stockDetailCopy.productKpiScope}
          </span>
          <ProductDetailKpi totals={data.totals} />
          {data.totals.onHand.packages === 0 && data.totals.onHand.weightGrams === 0 && (
            <Alert type="info" showIcon title={stockDetailCopy.productEmptyHistory} />
          )}
          {adjustError && <Alert type="warning" showIcon title={adjustError} closable onClose={() => setAdjustError('')} />}
          <Card padding="large">
            <Space orientation="vertical" size={spacing[16]} style={{ width: '100%' }}>
              <SectionTitle
                title={stockDetailCopy.warehouseDistribution}
                extra={`${stockDetailCopy.warehouseCountText(data.totals.warehouseCount)} · ${stockDetailCopy.warehouseSortHint}`}
              />
              <ProductWarehouseTable
                data={data}
                params={params}
                admin={admin}
                change={change}
                onAdjust={(row, trigger) => {
                  adjustFocus.remember(trigger);
                  void openAdjust(row);
                }}
              />
              {adjusting && <span>{stockDetailCopy.readingStockRow}</span>}
            </Space>
          </Card>
          <Card padding="large">
            <SectionTitle title={stockDetailCopy.agingSection} extra={stockDetailCopy.agingCompositionNote} />
            <AgingComposition
              aging={data.totals.aging}
              onHandGrams={data.totals.onHand.weightGrams}
              testId="product-detail-aging"
            />
          </Card>
          <Card padding="large">
            <SectionTitle title={stockDetailCopy.bucketSection} extra={bucketExtra} />
            <ProductBuckets data={data} admin={admin} filtered={filtered} onRetry={() => void query.refetch()} />
          </Card>
          <Card padding="large">
            <SectionTitle title={stockDetailCopy.pendingSection} extra={pendingExtra} />
            <ProductPending data={data} onRetry={() => void query.refetch()} />
          </Card>
          <RecentStockMovements
            rows={data.recentMovements}
            mode="product"
            journalHref={journalHref(data.product.code, params.warehouse, data.product.ownerCode)}
            returnTo={location.pathname + location.search}
            emptyText={stockDetailCopy.movements.emptyProduct}
            testId="product-detail-movements"
          />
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
    </StockDetailShell>
  );
}

function journalHref(productCode: string, warehouseCode: string | undefined, ownerCode: string): string {
  // S10/N05：详情→流水保留 owner/warehouse/product 精确条件。
  return stockDetailLedgerHref({ owner: ownerCode, product: productCode, warehouse: warehouseCode });
}

const styles = {
  content: { display: 'grid', gap: spacing[16], gridTemplateColumns: 'minmax(0, 1fr)', minWidth: 0 },
} as const;
