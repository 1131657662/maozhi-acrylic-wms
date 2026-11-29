import { Skeleton } from 'antd';
import { spacing } from '../../theme/design-tokens';
import { loadingCopy } from './copy';
import { FieldGrid, FormFields, Surface, TableBlock } from './primitives';
import './style.css';

type DataKind = 'plain' | 'detail' | 'form';

interface PageDataSkeletonProps {
  label?: string;
  /** Shape of the pending content; detail pages keep their summary and detail table. */
  kind?: DataKind;
}

function DataShape({ kind }: { kind: DataKind }) {
  if (kind === 'detail')
    return (
      <div style={{ display: 'grid', gap: spacing[16] }}>
        <Surface style={{ padding: spacing[16] }}>
          <FieldGrid fields={6} />
        </Surface>
        <TableBlock columns={5} />
      </div>
    );
  if (kind === 'form')
    return (
      <Surface style={{ padding: spacing[16] }}>
        <FormFields fields={8} />
      </Surface>
    );
  return <Skeleton active />;
}

/**
 * In-page placeholder for detail / form data that is still loading.
 * Adds the shared status semantics and keeps the page shape instead of a blank block.
 */
export function PageDataSkeleton({ label = loadingCopy.page, kind = 'plain' }: PageDataSkeletonProps) {
  return (
    <div role="status" aria-busy="true" aria-label={label} data-testid="page-data-loading">
      <span className="wms-loading-visually-hidden">{label}</span>
      <DataShape kind={kind} />
    </div>
  );
}
