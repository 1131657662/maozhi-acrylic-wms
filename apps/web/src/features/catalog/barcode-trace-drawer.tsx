import { useQuery } from '@tanstack/react-query';
import { Button, Drawer, Skeleton, Space, Table, Typography, type TableColumnsType } from 'antd';
import { listTime, type CatalogBarcodeTraceResult } from '@wms/contracts';
import { catalogBarcodeTraceResultSchema } from '@wms/contracts';
import { RequestError } from '../../components/RequestError';
import { EmptyState, StatusTag } from '../../components/ui';
import { request } from '../../api/client';
import { spacing } from '../../theme/design-tokens';
import { catalogQueryCopy, CATALOG_TRACE_DRAWER_SIZE } from './query-copy';
import { catalogProductCodeChanged, catalogProductDisplayText } from './product-display';
import {
  catalogEntryScanState,
  catalogMappingStatusLabel,
  catalogPublishKindLabel,
  catalogStatusPresentation,
  catalogTraceRangeLabel,
  catalogTraceVersionLabel,
  formatCatalogWeight,
} from './query-display';

type TraceVersion = CatalogBarcodeTraceResult['versions'][number];

export function BarcodeTraceDrawer({
  ownerCode,
  barcode,
  onClose,
  returnFocusTo,
  versionKey,
}: {
  ownerCode?: string;
  barcode: string | null;
  onClose: () => void;
  returnFocusTo?: HTMLElement | null;
  versionKey?: string;
}) {
  const query = useQuery({
    queryKey: ['catalog', 'barcodeTrace', ownerCode ?? 'legacy', versionKey ?? '', barcode ?? ''],
    queryFn: () => {
      const params = new URLSearchParams({ barcode: barcode ?? '' });
      if (ownerCode) params.set('ownerCode', ownerCode);
      return request(
        `${ownerCode ? '/catalog/barcode-trace' : '/catalog/legacy/barcode-trace'}?${params}`,
        catalogBarcodeTraceResultSchema,
      );
    },
    enabled: Boolean(barcode),
  });
  return (
    <Drawer
      title={
        <span style={{ overflowWrap: 'anywhere', wordBreak: 'break-all' }}>
          {`${catalogQueryCopy.traceTitle} · ${barcode ?? ''}`}
        </span>
      }
      open={Boolean(barcode)}
      onClose={onClose}
      size={CATALOG_TRACE_DRAWER_SIZE}
      destroyOnHidden
      focusable={{ focusTriggerAfterClose: false }}
      afterOpenChange={(open) => {
        if (open) return;
        // 等关闭动画/焦点陷阱释放后再回焦触发按钮，避免被 Drawer 自带回焦覆盖。
        window.setTimeout(() => {
          if (returnFocusTo?.isConnected) returnFocusTo.focus({ preventScroll: true });
        }, 0);
      }}
    >
      {query.isLoading && <Skeleton active paragraph={{ rows: 3 }} />}
      {Boolean(query.error) && !query.isLoading && (
        <RequestError
          type="error"
          error={query.error}
          action={<Button onClick={() => void query.refetch()}>{catalogQueryCopy.retryTrace}</Button>}
        />
      )}
      {query.data && !query.error && (
        <TraceContent trace={query.data} loading={query.isFetching} ownerAware={Boolean(ownerCode)} />
      )}
    </Drawer>
  );
}

function TraceContent({
  trace,
  loading,
  ownerAware,
}: {
  trace: CatalogBarcodeTraceResult;
  loading: boolean;
  ownerAware: boolean;
}) {
  if (!trace.versions.length) return <EmptyState description={catalogQueryCopy.traceEmpty} />;
  return (
    <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
      <Space wrap size={spacing[8]}>
        <StatusTag
          status={catalogTraceRangeLabel('first', trace.versions[0]!, ownerAware)}
          type="processing"
        />
        <StatusTag
          status={catalogTraceRangeLabel('last', trace.versions.at(-1)!, ownerAware)}
          type="processing"
        />
      </Space>
      <Table<TraceVersion>
        rowKey="versionId"
        size="small"
        columns={traceColumns(ownerAware)}
        dataSource={trace.versions}
        loading={loading}
        pagination={false}
        scroll={{ x: 1200 }}
        locale={{ emptyText: <EmptyState description={catalogQueryCopy.traceEmpty} /> }}
      />
    </Space>
  );
}

function traceColumns(ownerAware: boolean): TableColumnsType<TraceVersion> {
  return [
    {
      // 货主模式列标题保留“该货主目录版本”，每行用 vN 区分；legacy 保留全局版本号。
      title: ownerAware ? catalogQueryCopy.ownerVersion : catalogQueryCopy.version,
      dataIndex: 'ownerVersionNo',
      width: 130,
      render: (_: unknown, row) => catalogTraceVersionLabel(row, ownerAware),
    },
    {
      title: catalogQueryCopy.status,
      dataIndex: 'status',
      width: 88,
      render: (status: TraceVersion['status']) => {
        const view = catalogStatusPresentation(status);
        return <StatusTag status={view.label} type={view.tone} />;
      },
    },
    {
      title: catalogQueryCopy.spec,
      dataIndex: 'sourceSpec',
      render: (spec: string | null) => <span style={{ overflowWrap: 'anywhere' }}>{spec ?? catalogQueryCopy.noSpec}</span>,
    },
    {
      title: catalogQueryCopy.lookupPublishKind,
      dataIndex: 'publishKind',
      width: 120,
      render: (kind: TraceVersion['publishKind']) =>
        kind ? (
          <StatusTag status={catalogPublishKindLabel(kind)} type={kind === 'scan_ready' ? 'success' : 'processing'} />
        ) : (
          '—'
        ),
    },
    {
      title: catalogQueryCopy.productSnapshotLabel,
      width: 260,
      render: (_, row) => {
        const snapshot = catalogProductDisplayText({
          code: row.productCode,
          name: row.productName,
          model: row.productModel,
          externalCode: row.productExternalCode,
        });
        if (!snapshot) return catalogQueryCopy.productNotMapped;
        const changedName = row.currentProductName && row.currentProductName !== row.productName;
        const changedModel = row.currentProductModel && row.currentProductModel !== row.productModel;
        const changedCode =
          row.currentProductCode !== null &&
          row.currentProductCode !== undefined &&
          catalogProductCodeChanged(row.productCode, row.currentProductCode);
        const inactive = row.currentProductActive === false;
        const currentText = catalogProductDisplayText({
          code: row.currentProductCode ?? row.productCode,
          name: row.currentProductName ?? row.productName,
          model: row.currentProductModel ?? row.productModel,
          externalCode: row.productExternalCode,
        });
        return (
          <Space orientation="vertical" size={spacing[4]}>
            <span style={{ overflowWrap: 'anywhere' }}>{snapshot}</span>
            {(changedName || changedModel || changedCode || inactive) && (
              <Typography.Text type="secondary" style={{ overflowWrap: 'anywhere' }}>
                {`${catalogQueryCopy.currentProductLabel}：${currentText || catalogQueryCopy.notRecorded}${
                  inactive ? `（${catalogQueryCopy.currentProductInactive}）` : ''
                }${changedName || changedModel || changedCode ? `（${catalogQueryCopy.currentProductRenamed}）` : ''}`}
              </Typography.Text>
            )}
          </Space>
        );
      },
    },
    {
      title: catalogQueryCopy.mappingStatus,
      width: 200,
      render: (_, row) => {
        const scan = catalogEntryScanState(row.mappingStatus);
        return (
          <Space orientation="vertical" size={spacing[4]}>
            <StatusTag
              status={catalogMappingStatusLabel(row.mappingStatus)}
              type={row.mappingStatus === 'mapped' ? 'success' : row.mappingStatus ? 'warning' : 'default'}
            />
            {row.mappingStatus && <StatusTag status={scan.label} type={scan.tone} />}
          </Space>
        );
      },
    },
    {
      title: catalogQueryCopy.weight,
      dataIndex: 'weightGrams',
      align: 'right',
      width: 110,
      render: formatCatalogWeight,
    },
    {
      title: '上传 / 发布时间',
      width: 190,
      render: (_, row) => (
        <Space orientation="vertical" size={spacing[4]}>
          <Typography.Text type="secondary">上传：{listTime(row.createdAt)}</Typography.Text>
          <Typography.Text type="secondary">
            {row.publishedAt
              ? `发布：${listTime(row.publishedAt)}`
              : row.status === 'published'
                ? catalogQueryCopy.publishedUnknown
                : catalogQueryCopy.notPublished}
          </Typography.Text>
        </Space>
      ),
    },
  ];
}
