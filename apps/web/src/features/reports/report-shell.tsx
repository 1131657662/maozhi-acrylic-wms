import { PrinterOutlined } from '@ant-design/icons';
import { Button, Tooltip, theme } from 'antd';
import type { BusinessListLayoutProps } from '../../components/BusinessList/layout';
import { PageShell } from '../../components/ui';
import { spacing } from '../../theme/design-tokens';
import { businessCopy } from '../../business-copy';
import './reports.css';

export function ReportShell({
  title,
  icon,
  description,
  actions,
  filters,
  defaultBar,
  ownerBar,
  beforeResults,
  chart,
  afterResults,
  results,
}: BusinessListLayoutProps) {
  const { token } = theme.useToken();
  return (
    <PageShell
      compact
      title={title}
      icon={icon}
      description={description}
      actions={
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: spacing[8],
            flexWrap: 'wrap',
            flexShrink: 0,
          }}
        >
          <Tooltip trigger={['hover', 'focus']} title={businessCopy.reportsPrintUnavailable}>
            <span tabIndex={0}>
              <Button aria-label={businessCopy.reportsPrintUnavailable} disabled icon={<PrinterOutlined />} />
            </span>
          </Tooltip>
          {actions}
        </div>
      }
    >
      <div className="report-shell" style={{ display: 'grid', gap: spacing[8], minWidth: 0 }}>
        <div className="report-meta-row" data-testid="report-meta-row">
          {beforeResults}
          {ownerBar}
        </div>
        <section
          aria-label={businessCopy.reportsFiltersLabel}
          data-testid="report-filter-section"
          className="report-filter-card"
          style={{
            background: token.colorBgContainer,
            border: `1px solid ${token.colorBorderSecondary}`,
            borderRadius: token.borderRadiusLG,
            padding: spacing[8],
            minWidth: 0,
          }}
        >
          {filters}
        </section>
        {defaultBar}
        {chart && (
          <section
            aria-label={businessCopy.reportsChartLabel}
            data-testid="report-chart-slot"
            style={{ minWidth: 0 }}
          >
            {chart}
          </section>
        )}
        {results}
        {afterResults}
      </div>
    </PageShell>
  );
}
