import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { theme } from 'antd';
import { radius, spacing } from '../../theme/design-tokens';
import { loadingCopy } from './copy';
import { Bar, FieldGrid, FilterBar, FormFields, Surface, TableBlock, TitleRow } from './primitives';
import type { PageKind } from './route-kind';
import './style.css';

export const LOADING_APPEAR_DELAY_MS = 120;

function useDelayedAppear(delay = LOADING_APPEAR_DELAY_MS) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(true), delay);
    return () => window.clearTimeout(timer);
  }, [delay]);
  return visible;
}

function KpiCards() {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: spacing[16] }}>
      {Array.from({ length: 4 }, (_, index) => (
        <Surface key={index} style={{ display: 'grid', gap: spacing[16], padding: spacing[16] }}>
          <Bar width={64} height={12} />
          <Bar width={96} height={28} />
        </Surface>
      ))}
    </div>
  );
}

function ChartBlock({ height = 280 }: { height?: number }) {
  return (
    <Surface style={{ display: 'grid', gap: spacing[16], padding: spacing[16] }}>
      <Bar width={160} height={16} />
      <Bar width="100%" height={height} />
    </Surface>
  );
}

function ListSkeleton() {
  return (
    <div style={{ display: 'grid', gap: spacing[16] }}>
      <TitleRow />
      <Bar width={280} height={14} />
      <FilterBar />
      <TableBlock />
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div style={{ display: 'grid', gap: spacing[16] }}>
      <TitleRow back />
      <Surface style={{ padding: spacing[16] }}>
        <FieldGrid fields={6} />
      </Surface>
      <TableBlock columns={5} />
    </div>
  );
}

function FormSkeleton() {
  return (
    <div style={{ display: 'grid', gap: spacing[16] }}>
      <TitleRow />
      <Surface style={{ padding: spacing[16] }}>
        <FormFields fields={8} />
      </Surface>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: spacing[8] }}>
        <Bar width={88} height={32} />
        <Bar width={88} height={32} />
      </div>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div style={{ display: 'grid', gap: spacing[16] }}>
      <TitleRow />
      <KpiCards />
      <ChartBlock />
    </div>
  );
}

function LoginSkeleton() {
  return (
    <div
      style={{
        display: 'grid',
        placeItems: 'center',
        minHeight: '100vh',
        padding: spacing[24],
        boxSizing: 'border-box',
      }}
    >
      <Surface style={{ display: 'grid', gap: spacing[16], width: '100%', maxWidth: 420, padding: spacing[24] }}>
        <Bar width={180} height={24} />
        <Bar width={260} height={14} />
        <Bar width="100%" height={32} />
        <Bar width="100%" height={32} />
        <Bar width="100%" height={32} />
      </Surface>
    </div>
  );
}

function variant(kind: PageKind): ReactNode {
  if (kind === 'login') return <LoginSkeleton />;
  if (kind === 'dashboard') return <DashboardSkeleton />;
  if (kind === 'detail') return <DetailSkeleton />;
  if (kind === 'form') return <FormSkeleton />;
  return <ListSkeleton />;
}

export function RouteSkeleton({ kind, delay }: { kind: PageKind; delay?: number }) {
  const visible = useDelayedAppear(delay);
  const { token } = theme.useToken();
  if (!visible) return null;
  const root: CSSProperties =
    kind === 'login'
      ? { background: token.colorBgLayout }
      : {
          display: 'grid',
          gap: spacing[16],
          minWidth: 0,
          // Mirrors PageShell padding: the content page drops its own padding while this skeleton shows.
          padding: `${spacing[24]}px var(--wms-page-gutter, ${spacing[24]}px)`,
          borderRadius: radius.card,
        };
  return (
    <div data-testid="page-loading" role="status" aria-busy="true" aria-label={loadingCopy.page} style={root}>
      <span className="wms-loading-visually-hidden">{loadingCopy.page}</span>
      {variant(kind)}
    </div>
  );
}
