import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Descriptions, Input, Space, Tag } from 'antd';
import { CATALOG_BARCODE_MAX_LENGTH, type CatalogLookupResult } from '@wms/contracts';
import { RequestError } from '../../components/RequestError';
import { Card, EmptyState, StatusTag } from '../../components/ui';
import { spacing } from '../../theme/design-tokens';
import { catalogKeys } from './keys';
import { catalogQueryCopy } from './query-copy';
import { formatCatalogWeight } from './query-display';

type Found = Extract<CatalogLookupResult, { found: true }>;

/** 按当前货主完整码查资料：不截码、不做前缀/大小写归一；只查该货主当前版。 */
export function CatalogLookup({ ownerCode }: { ownerCode: string }) {
  const [draft, setDraft] = useState('');
  const [barcode, setBarcode] = useState('');
  const query = useQuery({ ...catalogKeys.lookup(ownerCode, barcode), enabled: Boolean(barcode) });
  return (
    <Card title={catalogQueryCopy.lookupTitle} testId="catalog-barcode-lookup">
      <Space orientation="vertical" size={spacing[16]} style={{ width: '100%' }}>
        <Alert type="info" showIcon title={catalogQueryCopy.lookupNoInventoryHint} />
        <Input.Search
          aria-label={catalogQueryCopy.lookupLabel}
          placeholder={catalogQueryCopy.lookupPlaceholder}
          maxLength={CATALOG_BARCODE_MAX_LENGTH}
          allowClear
          loading={query.isLoading}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onSearch={(value) => setBarcode(value.trim())}
          style={{ width: 'min(480px, 100%)' }}
        />
        {query.error && (
          <RequestError
            type="error"
            error={query.error}
            action={<Button onClick={() => void query.refetch()}>{catalogQueryCopy.retryLookup}</Button>}
          />
        )}
        {query.data?.found && (
          <LookupResult
            spec={query.data.entry.sourceSpec}
            weight={query.data.entry.weightGrams}
            attribution={query.data.attribution}
            product={query.data.product}
          />
        )}
        {query.data && !query.data.found && <EmptyState description={catalogQueryCopy.lookupNotFound} />}
      </Space>
    </Card>
  );
}

function LookupResult({
  spec,
  weight,
  attribution,
  product,
}: {
  spec: string | null;
  weight: number;
  attribution: Found['attribution'];
  product: Found['product'];
}) {
  return (
    <Space orientation="vertical" size={spacing[8]}>
      <Space wrap>
        <StatusTag status={catalogQueryCopy.lookupFound} type="success" />
        {attribution === 'unmapped' ? (
          <Tag color="warning">{catalogQueryCopy.lookupUnmapped}</Tag>
        ) : (
          <Tag color="processing">{catalogQueryCopy.lookupMapped}</Tag>
        )}
      </Space>
      <Descriptions
        size="small"
        column={1}
        items={[
          { key: 'spec', label: catalogQueryCopy.spec, children: spec ?? catalogQueryCopy.noSpec },
          { key: 'weight', label: catalogQueryCopy.weight, children: formatCatalogWeight(weight) },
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
