import { Alert, Button, Input, Space, Table, Tooltip, Typography, type TableColumnsType } from 'antd';
import { HistoryOutlined } from '@ant-design/icons';
import type { CatalogSearchQuery, CatalogSearchResult } from '@wms/contracts';
import { RequestError } from '../../components/RequestError';
import { EmptyState, SectionTitle, StatusTag } from '../../components/ui';
import { spacing } from '../../theme/design-tokens';
import { catalogQueryCopy as copy, CATALOG_QUERY_MAX_LENGTH, CATALOG_QUERY_PAGE_SIZE_OPTIONS } from './query-copy';
import {
  catalogEntryScanState,
  catalogMappingStatusLabel,
  catalogPublishKindLabel,
  formatCatalogWeight,
} from './query-display';
import { CatalogExportButton } from './export-button';
import { catalogReadCopy } from './export-copy';
import { catalogProductDisplayText } from './product-display';

type SearchItem = CatalogSearchResult['items'][number];

interface SearchTableProps {
  query: CatalogSearchQuery;
  draft: string;
  result?: CatalogSearchResult;
  loading: boolean;
  error: unknown;
  conflict: boolean;
  unpublished: boolean;
  onDraftChange: (value: string) => void;
  onSearch: (query: string) => void;
  onClear: () => void;
  onPage: (page: number, pageSize: number) => void;
  onTrace: (barcode: string, trigger?: HTMLElement) => void;
  onRetry: () => void;
  onRefresh: () => void | Promise<void>;
  refreshing: boolean;
  ownerCode: string;
  ownerVersionNo?: number | null;
}

export function DirectorySearchTable(props: SearchTableProps) {
  const versionLabel = props.ownerVersionNo
    ? copy.currentOwnerVersion(props.ownerVersionNo)
    : copy.currentOwnerStanding(props.ownerVersionNo);
  const exportQuery =
    !props.unpublished && !props.conflict && !props.error && props.result?.version && props.result.total > 0
      ? {
          q: props.query.q,
          versionId: props.result.version.versionId,
          ownerCode: props.ownerCode,
        }
      : null;
  return (
    <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
      <div>
        <SectionTitle title={copy.searchTitle} />
        <Typography.Text type="secondary">{copy.searchSubtitle}</Typography.Text>
      </div>
      <Space wrap size={spacing[8]} style={{ width: '100%' }}>
        <Input.Search
          aria-label={copy.searchLabel}
          placeholder={copy.searchPlaceholder}
          maxLength={CATALOG_QUERY_MAX_LENGTH}
          value={props.draft}
          disabled={props.unpublished}
          allowClear
          loading={props.loading}
          onChange={(event) => props.onDraftChange(event.target.value)}
          onSearch={props.onSearch}
          style={{ width: 'min(480px, 100%)' }}
        />
        {!props.unpublished && props.result && !props.conflict && !props.error && (
          <>
            <StatusTag status={versionLabel} type="processing" />
            {props.result.version?.publishKind && (
              <StatusTag
                status={catalogPublishKindLabel(props.result.version.publishKind)}
                type={props.result.version.publishKind === 'scan_ready' ? 'success' : 'processing'}
              />
            )}
          </>
        )}
        <CatalogExportButton
          query={exportQuery}
          disabled={
            props.unpublished || props.loading || Boolean(props.error) || props.conflict || !props.result?.total
          }
        />
      </Space>
      <Typography.Text type="secondary">{copy.searchMappingHint}</Typography.Text>
      {props.unpublished && <EmptyState description={copy.searchUnpublished} />}
      {Boolean(props.error) && (
        <RequestError
          type="error"
          error={props.error}
          action={<Button onClick={props.onRetry}>{copy.retrySearch}</Button>}
        />
      )}
      {props.conflict && (
        <Alert
          type="warning"
          showIcon
          title={copy.lookupConflict}
          description={copy.lookupConflictHint}
          action={
            <Button loading={props.refreshing} onClick={() => void props.onRefresh()}>
              {copy.refreshAndQuery}
            </Button>
          }
        />
      )}
      {!props.unpublished && !props.error && !props.conflict && (
        <Table<SearchItem>
          rowKey="barcode"
          columns={searchColumns(
            props.onTrace,
            props.ownerVersionNo,
            props.result?.version?.versionId,
          )}
          dataSource={props.result?.items ?? []}
          scroll={{ x: 1080 }}
          loading={props.loading}
          locale={{
            emptyText: props.loading
              ? ' '
              : props.result?.total === 0
                ? props.query.q.trim()
                  ? (
                      <EmptyState
                        description={copy.searchEmpty}
                        action={
                          <Button size="small" onClick={props.onClear}>
                            {copy.searchClear}
                          </Button>
                        }
                      />
                    )
                  : <EmptyState description={copy.searchNoEntries} />
                : null,
          }}
          pagination={
            props.result
              ? {
                  current: props.query.page,
                  pageSize: props.query.pageSize,
                  pageSizeOptions: [...CATALOG_QUERY_PAGE_SIZE_OPTIONS],
                  showSizeChanger: true,
                  showTotal: copy.total,
                  total: props.result.total,
                  onChange: props.onPage,
                }
              : false
          }
        />
      )}
    </Space>
  );
}

function searchColumns(
  onTrace: (barcode: string, trigger?: HTMLElement) => void,
  ownerVersionNo?: number | null,
  versionId?: number,
): TableColumnsType<SearchItem> {
  return [
    {
      title: copy.barcode,
      dataIndex: 'barcode',
      render: (_: string, row) => (
        <Space size={spacing[4]}>
          <span style={{ overflowWrap: 'anywhere', wordBreak: 'break-all' }}>{row.barcode}</span>
          <Tooltip trigger={['hover', 'focus']} title={`${copy.traceAction} ${row.barcode}`}>
            <Button
              aria-label={`${copy.traceAction} ${row.barcode}`}
              icon={<HistoryOutlined />}
              onClick={(event) => onTrace(row.barcode, event.currentTarget)}
              type="text"
            />
          </Tooltip>
        </Space>
      ),
    },
    {
      title: copy.spec,
      dataIndex: 'sourceSpec',
      render: (spec: string | null) => <span style={{ overflowWrap: 'anywhere' }}>{spec ?? copy.noSpec}</span>,
    },
    { title: catalogReadCopy.weight, dataIndex: 'weightGrams', render: formatCatalogWeight, align: 'right' },
    {
      title: copy.productColumn,
      dataIndex: 'productName',
      width: 240,
      render: (_: unknown, row) => {
        const text = catalogProductDisplayText({
          code: row.productCode,
          name: row.productName,
          model: row.productModel,
          externalCode: row.productExternalCode,
        });
        if (!text) return copy.productNotMapped;
        return <span style={{ overflowWrap: 'anywhere' }}>{text}</span>;
      },
    },
    {
      title: copy.mappingStatus,
      dataIndex: 'mappingStatus',
      width: 100,
      render: (_: unknown, row) => (
        <StatusTag
          status={catalogMappingStatusLabel(row.mappingStatus)}
          type={row.mappingStatus === 'mapped' ? 'success' : row.mappingStatus ? 'warning' : 'default'}
        />
      ),
    },
    {
      title: copy.scanAvailability,
      width: 190,
      render: (_: unknown, row) => {
        const state = catalogEntryScanState(row.mappingStatus);
        return <StatusTag status={state.label} type={state.tone} />;
      },
    },
    {
      title: catalogReadCopy.version,
      render: () =>
        ownerVersionNo ? `v${ownerVersionNo}` : versionId ? copy.versionUnknown : '—',
    },
  ];
}
