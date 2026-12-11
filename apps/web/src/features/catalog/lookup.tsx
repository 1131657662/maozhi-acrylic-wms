import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Descriptions, Input, Skeleton, Space, Tag } from 'antd';
import { CATALOG_BARCODE_MAX_LENGTH, type CatalogLookupResult } from '@wms/contracts';
import { RequestError } from '../../components/RequestError';
import { Card, EmptyState, StatusTag } from '../../components/ui';
import { spacing } from '../../theme/design-tokens';
import { catalogKeys } from './keys';
import { catalogQueryCopy } from './query-copy';
import { formatCatalogWeight } from './query-display';

type Found = Extract<CatalogLookupResult, { found: true }>;

/**
 * 首屏主用途：扫码/输入完整条码查单包重量（P11）。
 * 只查当前货主当前已发布版本；不截码、不做前缀/大小写归一；查询只读，不写库存/扫码事实/审计。
 */
export function CatalogLookup({
  ownerCode,
  ownerVersionNo,
}: {
  ownerCode: string;
  ownerVersionNo?: number | null;
}) {
  const [draft, setDraft] = useState('');
  const [barcode, setBarcode] = useState('');
  const query = useQuery({ ...catalogKeys.lookup(ownerCode, barcode), enabled: Boolean(barcode) });
  return (
    <Card title={catalogQueryCopy.lookupTitle} testId="catalog-barcode-lookup">
      <Space orientation="vertical" size={spacing[16]} style={{ width: '100%' }}>
        <Alert
          type="info"
          showIcon
          title={catalogQueryCopy.lookupNoInventoryHint}
          description={catalogQueryCopy.lookupNoInventoryDetail}
        />
        <Input.Search
          aria-label={catalogQueryCopy.lookupLabel}
          placeholder={catalogQueryCopy.lookupPlaceholder}
          maxLength={CATALOG_BARCODE_MAX_LENGTH}
          allowClear
          loading={query.isLoading}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onSearch={(value) => setBarcode(value.trim())}
          style={{ width: 'min(520px, 100%)' }}
        />
        {query.isLoading && <Skeleton active title={false} paragraph={{ rows: 2 }} />}
        {query.error && (
          <RequestError
            type="error"
            error={query.error}
            action={<Button onClick={() => void query.refetch()}>{catalogQueryCopy.retryLookup}</Button>}
          />
        )}
        {query.data?.found && (
          <LookupResult
            barcode={query.data.barcode}
            spec={query.data.entry.sourceSpec}
            weight={query.data.entry.weightGrams}
            attribution={query.data.attribution}
            product={query.data.product}
            ownerVersionNo={ownerVersionNo}
          />
        )}
        {query.data && !query.data.found && (
          <EmptyState description={catalogQueryCopy.lookupNotFound} />
        )}
      </Space>
    </Card>
  );
}

function LookupResult({
  barcode,
  spec,
  weight,
  attribution,
  product,
  ownerVersionNo,
}: {
  barcode: string;
  spec: string | null;
  weight: number;
  attribution: Found['attribution'];
  product: Found['product'];
  ownerVersionNo?: number | null;
}) {
  return (
    <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
      <Space wrap>
        <StatusTag status={catalogQueryCopy.lookupFound} type="success" />
        <StatusTag status={catalogQueryCopy.lookupVersion(ownerVersionNo)} type="processing" />
        {attribution === 'unmapped' ? (
          <Tag color="warning">{catalogQueryCopy.lookupUnmapped}</Tag>
        ) : (
          <Tag color="processing">{catalogQueryCopy.lookupMapped}</Tag>
        )}
      </Space>
      <Descriptions
        size="small"
        column={2}
        items={[
          { key: 'barcode', label: catalogQueryCopy.barcode, children: barcode },
          { key: 'spec', label: catalogQueryCopy.spec, children: spec ?? catalogQueryCopy.noSpec },
          {
            key: 'weight',
            label: catalogQueryCopy.singlePackageWeight,
            children: formatCatalogWeight(weight),
          },
          {
            key: 'version',
            label: catalogQueryCopy.currentVersionLabel,
            children: catalogQueryCopy.lookupVersionValue(ownerVersionNo),
          },
          ...(product
            ? [
                {
                  key: 'product',
                  label: catalogQueryCopy.lookupProduct,
                  children: `${product.name}${product.externalCode ? ` · ${product.externalCode}` : ''}`,
                },
              ]
            : []),
        ]}
      />
    </Space>
  );
}
