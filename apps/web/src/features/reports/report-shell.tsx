import { PrinterOutlined } from '@ant-design/icons';
import { Button, Tooltip, theme } from 'antd';
import type { BusinessListLayoutProps } from '../../components/BusinessList/layout';
import { PageShell } from '../../components/ui';
import { spacing } from '../../theme/design-tokens';
import { businessCopy } from '../../business-copy';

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
  results,
}: BusinessListLayoutProps) {
  const { token } = theme.useToken();
  return (
    <PageShell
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
      <div style={{ display: 'grid', gap: spacing[8], minWidth: 0 }}>
        {ownerBar}
        <section
          aria-label={businessCopy.reportsFiltersLabel}
          data-testid="report-filter-section"
          style={{
            background: token.colorBgContainer,
            border: `1px solid ${token.colorBorderSecondary}`,
            borderRadius: token.borderRadiusLG,
            padding: token.padding,
          }}
        >
          {/* 范围条与筛选合并为同一声明区，压缩 1440 首屏高度（F-03）。 */}
          {beforeResults && <div style={{ marginBottom: spacing[8] }}>{beforeResults}</div>}
          {filters}
        </section>
        {defaultBar}
        {chart && (
          <section aria-label={businessCopy.reportsChartLabel} data-testid="report-chart-slot">
            {chart}
          </section>
        )}
        {results}
      </div>
    </PageShell>
  );
}
