import { RequestError } from '../../components/RequestError';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Radio, Space } from 'antd';
import { ProTable, type ProColumns } from '@ant-design/pro-components';
import { CATALOG_DIFF_PAGE_SIZE, type CatalogDiffRow, type CatalogVersion } from '@wms/contracts';
import { catalogKeys } from './keys';
import { EmptyState } from '../../components/ui';
import { catalogReadCopy as copy } from './export-copy';
import { catalogVersionLabel, formatCatalogWeight } from './query-display';
import { catalogMappingStatusLabel } from './query-display';
import {
  catalogProductCodeChanged,
  catalogProductDisplayText,
} from './product-display';

const weight = (grams: number | null) =>
  grams === null ? '—' : formatCatalogWeight(grams);
const columns: ProColumns<CatalogDiffRow>[] = [
  { title: copy.barcode, dataIndex: 'barcode', fixed: 'left', width: 180 },
  {
    title: copy.change,
    dataIndex: 'kind',
    width: 80,
    render: (_, row) =>
      row.kind === 'changed'
        ? [row.weightChanged && copy.weightChanged, row.specChanged && copy.specChanged].filter(Boolean).join('、')
        : { added: copy.added, removed: copy.removed, unchanged: copy.unchanged }[row.kind],
  },
  {
    title: copy.specChange,
    width: 280,
    render: (_, row) => (
      <>
        {row.oldSpec ?? '—'}
        <br />→ {row.newSpec ?? '—'}
      </>
    ),
  },
  {
    title: copy.weightChange,
    width: 300,
    render: (_, row) => (
      <>
        {weight(row.oldWeightGrams)}
        <br />→ {weight(row.newWeightGrams)}
      </>
    ),
  },
  {
    title: copy.productChange,
    width: 300,
    render: (_, row) => {
      const oldText = catalogProductDisplayText({
        name: row.oldProductName,
        model: row.oldProductModel,
        code: row.oldProductCode,
        externalCode: row.oldProductExternalCode,
      });
      const newText = catalogProductDisplayText({
        name: row.newProductName,
        model: row.newProductModel,
        code: row.newProductCode,
        externalCode: row.newProductExternalCode,
      });
      const codeChanged = catalogProductCodeChanged(row.oldProductCode, row.newProductCode);
      if (!row.productChanged && !codeChanged && oldText === newText) return '—';
      return (
        <>
          <span style={{ overflowWrap: 'anywhere' }}>{oldText || copy.productUnmapped}</span>
          <br />→ <span style={{ overflowWrap: 'anywhere' }}>{newText || copy.productUnmapped}</span>
        </>
      );
    },
  },
  {
    title: copy.mappingChange,
    width: 220,
    render: (_, row) =>
      row.oldMappingStatus || row.newMappingStatus ? (
        <>
          {row.oldMappingStatus ? catalogMappingStatusLabel(row.oldMappingStatus) : '—'}
          <br />→ {row.newMappingStatus ? catalogMappingStatusLabel(row.newMappingStatus) : '—'}
        </>
      ) : (
        '—'
      ),
  },
];
export function DiffPreview({
  version,
  against,
  againstLabel,
}: {
  version: CatalogVersion;
  against?: number;
  againstLabel?: string | null;
}) {
  const [kind, setKind] = useState('all');
  const [cursors, setCursors] = useState(['']);
  const {
    data: diff,
    error,
    isFetching,
    refetch,
  } = useQuery(catalogKeys.diff(version.versionId, kind, cursors.at(-1)!, against));
  const options = [
    { label: copy.allDiff, value: 'all' },
    { label: copy.added, value: 'added' },
    { label: copy.removed, value: 'removed' },
    { label: copy.weightChanged, value: 'weight' },
    { label: copy.specChanged, value: 'spec' },
    { label: copy.unchanged, value: 'unchanged' },
  ];
  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <Radio.Group
        aria-label={copy.diffKind}
        options={options}
        value={kind}
        onChange={(e) => {
          setKind(e.target.value);
          setCursors(['']);
        }}
      />
      {error && (
        <RequestError
          type="error"
          error={error}
          action={<Button onClick={() => void refetch()}>{copy.retryDiff}</Button>}
        />
      )}
      {diff?.groupCounts && <div>{copy.groupDiff(diff.groupCounts)}</div>}
      {diff?.removedSamples && diff.removedSamples.length > 0 && (
        <Alert type="warning" showIcon title={copy.removedSamples(diff.removedSamples)} />
      )}
      {diff?.addedSamples && diff.addedSamples.length > 0 && (
        <Alert type="info" showIcon title={copy.addedSamples(diff.addedSamples)} />
      )}
      <ProTable<CatalogDiffRow>
        rowKey="barcode"
        headerTitle={copy.comparison(
          diff?.baseVersionId ? (againstLabel ?? '基准版本') : null,
          catalogVersionLabel(version),
        )}
        search={false}
        options={false}
        columns={columns}
        dataSource={diff?.items ?? []}
        loading={isFetching}
        pagination={false}
        scroll={{ x: 1400 }}
        locale={{ emptyText: <EmptyState description={copy.noDiff} /> }}
      />
      <Space wrap>
        <span>{copy.diffCount(diff?.total)}</span>
        <Button disabled={cursors.length === 1 || isFetching} onClick={() => setCursors(cursors.slice(0, -1))}>
          {copy.previous}
        </Button>
        <Button
          disabled={!diff?.items.length || cursors.length * CATALOG_DIFF_PAGE_SIZE >= diff.total || isFetching}
          onClick={() => setCursors([...cursors, diff!.items.at(-1)!.barcode])}
        >
          {copy.next}
        </Button>
      </Space>
    </Space>
  );
}
