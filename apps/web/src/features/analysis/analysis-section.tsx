import { createContext, useContext, type ReactNode } from 'react';
import { Alert, Button, theme, Tooltip, Typography } from 'antd';
import { InfoCircleOutlined, ReloadOutlined } from '@ant-design/icons';
import { Link } from '@umijs/max';
import type { Analysis } from '@wms/contracts';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { dashboardCopy as copy } from './dashboard-copy';
import { periodText, unitText } from './dashboard-format';

export type AnalysisBlock<T> = Omit<Analysis['monthly'], 'data'> & { data: T | null };

const RetryContext = createContext<(() => void) | undefined>(undefined);

export function AnalysisRetryProvider({ onRetry, children }: { onRetry: () => void; children: ReactNode }) {
  return <RetryContext.Provider value={onRetry}>{children}</RetryContext.Provider>;
}

function useRetry() {
  return useContext(RetryContext);
}

function statusColor(verification: Analysis['monthly']['verification'], token: ReturnType<typeof theme.useToken>['token']) {
  if (verification === 'verified') return token.colorSuccess;
  if (verification === 'failed') return token.colorError;
  return token.colorWarning;
}

export function SectionMeta({
  block,
  scope,
  showStatus = true,
}: {
  block: AnalysisBlock<unknown>;
  scope?: string;
  showStatus?: boolean;
}) {
  const { token } = theme.useToken();
  return (
    <div className="an-meta" data-testid="analysis-meta">
      <span>
        {[scope, periodText(block.period.fromDay, block.period.toDay), unitText(block.unit)]
          .filter(Boolean)
          .join(copy.basisJoin)}
      </span>
      <span>{block.basis === 'posted' ? copy.basisPosted : copy.basisRestated}</span>
      {showStatus && (
        <>
          <span style={{ color: statusColor(block.verification, token) }}>
            {copy.verification}：{copy[block.verification]}
          </span>
          {block.reason && <ReasonTip reason={block.reason} />}
        </>
      )}
    </div>
  );
}

export function SectionStatus({ block, extra }: { block: AnalysisBlock<unknown>; extra?: ReactNode }) {
  const { token } = theme.useToken();
  return (
    <div className="an-head-extra">
      <span style={{ color: statusColor(block.verification, token) }}>
        {copy.verification}：{copy[block.verification]}
      </span>
      {block.reason && <ReasonTip reason={block.reason} />}
      {extra}
    </div>
  );
}

export function ReasonTip({ reason }: { reason: string }) {
  return (
    <Tooltip title={reason} trigger={['hover', 'focus']}>
      <button type="button" className="an-meta-info" aria-label={`${copy.viewReason}：${reason}`}>
        <InfoCircleOutlined /> {copy.viewReason}
      </button>
    </Tooltip>
  );
}

export function FailureNotice({
  reason,
  onRetry,
}: {
  reason: string | null;
  onRetry?: () => void;
}) {
  return (
    <Alert
      type="error"
      showIcon
      title={reason ?? copy.dataFailed}
      action={
        onRetry ? (
          <Button size="small" icon={<ReloadOutlined />} onClick={onRetry}>
            {copy.retry}
          </Button>
        ) : undefined
      }
    />
  );
}

export function CompactNote({
  values,
  message,
  reason,
  href,
  linkLabel = copy.viewReport,
}: {
  values?: ReactNode;
  message: string;
  reason?: string | null;
  href?: string;
  linkLabel?: string;
}) {
  return (
    <div className="an-compact">
      {values && <div className="an-compact-values">{values}</div>}
      <Typography.Text type="secondary">{message}</Typography.Text>
      <div className="an-compact-actions">
        {reason && <ReasonTip reason={reason} />}
        {href && <Link to={href}>{linkLabel}</Link>}
      </div>
    </div>
  );
}

export function AnalysisSection<T>({
  title,
  block,
  scope,
  extra,
  children,
}: {
  title: string;
  block: AnalysisBlock<T>;
  scope?: string;
  extra?: ReactNode;
  children: (data: T) => ReactNode;
}) {
  const retry = useRetry();
  return (
    <section data-testid={`analysis-${title}`} className="an-section">
      <Card title={title} extra={<SectionStatus block={block} extra={extra} />}>
        <SectionMeta block={block} scope={scope} showStatus={false} />
        {block.data !== null && block.verification !== 'failed' ? (
          children(block.data)
        ) : block.verification === 'failed' ? (
          <FailureNotice reason={block.reason} onRetry={retry} />
        ) : (
          <EmptyState description={block.reason ?? copy.noData} />
        )}
      </Card>
    </section>
  );
}

export function CompactSection({
  title,
  block,
  scope,
  values,
  message,
  href,
}: {
  title: string;
  block: AnalysisBlock<unknown>;
  scope?: string;
  values?: ReactNode;
  message: string;
  href?: string;
}) {
  const retry = useRetry();
  return (
    <section data-testid={`analysis-${title}`} className="an-section an-section--compact">
      <Card title={title} extra={<SectionStatus block={block} />}>
        <SectionMeta block={block} scope={scope} showStatus={false} />
        {block.verification === 'failed' ? (
          <FailureNotice reason={block.reason} onRetry={retry} />
        ) : (
          <CompactNote values={values} message={message} reason={block.reason} href={href} />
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
