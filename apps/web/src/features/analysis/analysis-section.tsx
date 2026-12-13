import { createContext, useContext, type ReactNode, type CSSProperties } from 'react';
import { Alert, Button, Card, Tag, Tooltip, theme } from 'antd';
import { InfoCircleOutlined, ReloadOutlined } from '@ant-design/icons';
import type { Analysis } from '@wms/contracts';
import { EmptyState } from '../../components/ui/EmptyState';
import { dashboardCopy as copy } from './dashboard-copy';
import { analysisCopy as labels } from './analysis-copy';
import { periodText } from './dashboard-format';
import './analysis.css';

export type AnalysisBlock<T> = Omit<Analysis['monthly'], 'data'> & { data: T | null };
const RetryContext = createContext<(() => void) | undefined>(undefined);
export function AnalysisRetryProvider({ onRetry, children }: { onRetry: () => void; children: ReactNode }) {
  return <RetryContext.Provider value={onRetry}>{children}</RetryContext.Provider>;
}

export function ReasonTip({ reason }: { reason: string }) {
  return (
    <Tooltip title={reason} trigger={['hover', 'focus']}>
      <Button type="link" size="small" icon={<InfoCircleOutlined />} aria-label={copy.viewReason} />
    </Tooltip>
  );
}

export function FailureNotice({ reason, onRetry }: { reason: string | null; onRetry?: () => void }) {
  return (
    <Alert
      type="error"
      showIcon
      title={reason ?? copy.dataFailed}
      action={
        onRetry && (
          <Button size="small" icon={<ReloadOutlined />} onClick={onRetry}>
            {copy.retry}
          </Button>
        )
      }
    />
  );
}

export function blockMeta(block: AnalysisBlock<unknown>, ...extra: string[]) {
  return [
    periodText(block.period.fromDay, block.period.toDay),
    block.basis === 'posted' ? copy.basisPosted : copy.basisRestated,
    ...extra,
  ].join(copy.basisJoin);
}

export function AnalysisSection<T>({
  title,
  block,
  meta = blockMeta(block),
  inline = false,
  extra,
  children,
  compact = false,
}: {
  title: string;
  block: AnalysisBlock<T>;
  meta?: string;
  inline?: boolean;
  extra?: ReactNode;
  compact?: boolean;
  children: (data: T) => ReactNode;
}) {
  const retry = useContext(RetryContext);
  const { token } = theme.useToken();
  const style = { '--an-divider': token.colorBorderSecondary } as CSSProperties;
  const failed = block.verification === 'failed';
  const metadata = (
    <span className="an-panel-meta" data-testid="analysis-meta">
      {meta}
    </span>
  );
  return (
    <section data-testid={`analysis-${title}`} className={compact ? 'an-section an-section--compact' : 'an-section'}>
      <Card variant="borderless" className="an-panel" style={style}>
        <div className="an-panel-row">
          <h2>{title}</h2>
          <div className="an-panel-actions">
            {inline && metadata}
            {block.verification === 'unverifiable' && <Tag color="warning">{labels.pending}</Tag>}
            {!failed && block.reason && <ReasonTip reason={block.reason} />}
            {!failed && block.data !== null && extra}
          </div>
        </div>
        {!inline && metadata}
        {failed ? (
          <FailureNotice reason={block.reason} onRetry={retry} />
        ) : block.data !== null ? (
          children(block.data)
        ) : (
          <EmptyState description={block.reason ?? copy.noData} />
        )}
      </Card>
    </section>
  );
}

export function chartState(block: AnalysisBlock<unknown>, hasVisibleData: boolean) {
  if (block.verification === 'failed') return 'error' as const;
  if (!hasVisibleData && block.verification === 'unverifiable') return 'unverifiable' as const;
  return hasVisibleData ? ('ready' as const) : ('empty' as const);
}
