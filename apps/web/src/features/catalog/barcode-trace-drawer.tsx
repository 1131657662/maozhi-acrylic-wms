import { useQuery } from '@tanstack/react-query';
import { Button, Drawer, Empty, Table, type TableColumnsType } from 'antd';
import type { CatalogBarcodeTraceResult } from '@wms/contracts';
import { catalogBarcodeTraceResultSchema } from '@wms/contracts';
import { RequestError } from '../../components/RequestError';
import { EmptyState, StatusTag } from '../../components/ui';
import { request } from '../../api/client';
import { catalogQueryCopy, CATALOG_TRACE_DRAWER_SIZE } from './query-copy';
import { catalogStatusPresentation, formatCatalogWeight } from './query-display';

type TraceVersion = CatalogBarcodeTraceResult['versions'][number];

export function BarcodeTraceDrawer({
  ownerCode,
  barcode,
  onClose,
}: {
  ownerCode?: string;
  barcode: string | null;
  onClose: () => void;
}) {
  const query = useQuery({
    queryKey: ['catalog', 'barcodeTrace', ownerCode ?? 'legacy', barcode ?? ''],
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
      title={`${catalogQueryCopy.traceTitle} · ${barcode ?? ''}`}
      open={Boolean(barcode)}
      onClose={onClose}
      size={CATALOG_TRACE_DRAWER_SIZE}
      destroyOnHidden
    >
      {query.error && (
        <RequestError
          type="error"
          error={query.error}
          action={<Button onClick={() => void query.refetch()}>{catalogQueryCopy.retryTrace}</Button>}
        />
      )}
      {query.data && <TraceContent trace={query.data} loading={query.isLoading} ownerAware={Boolean(ownerCode)} />}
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
    <>
      <TraceRange first={trace.firstVersionId!} last={trace.lastVersionId!} ownerAware={ownerAware} />
      <Table<TraceVersion>
        rowKey="versionId"
        columns={traceColumns(ownerAware)}
        dataSource={trace.versions}
        loading={loading}
        pagination={false}
        locale={{ emptyText: <Empty description={catalogQueryCopy.traceEmpty} /> }}
      />
    </>
  );
}

function TraceRange({ first, last, ownerAware }: { first: number; last: number; ownerAware: boolean }) {
  return (
    <div>
      <StatusTag
        status={`${catalogQueryCopy.firstVersion} · ${ownerAware ? catalogQueryCopy.ownerVersion : `第 ${first} 版`}`}
        type="processing"
      />
      <StatusTag
        status={`${catalogQueryCopy.lastVersion} · ${ownerAware ? catalogQueryCopy.ownerVersion : `第 ${last} 版`}`}
        type="processing"
      />
    </div>
  );
}

function traceColumns(ownerAware: boolean): TableColumnsType<TraceVersion> {
  return [
    {
      title: catalogQueryCopy.version,
      dataIndex: 'versionId',
      render: (versionId: number) => (ownerAware ? catalogQueryCopy.ownerVersion : `第 ${versionId} 版`),
    },
    {
      title: catalogQueryCopy.status,
      dataIndex: 'status',
      render: (status: TraceVersion['status']) => {
        const view = catalogStatusPresentation(status);
        return <StatusTag status={view.label} type={view.tone} />;
      },
    },
    {
      title: catalogQueryCopy.spec,
      dataIndex: 'sourceSpec',
      render: (spec: string | null) => spec ?? catalogQueryCopy.noSpec,
    },
    { title: catalogQueryCopy.weight, dataIndex: 'weightGrams', align: 'right', render: formatCatalogWeight },
  ];
}
