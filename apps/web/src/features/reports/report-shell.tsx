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
      <div style={{ display: 'grid', gap: spacing[16], minWidth: 0 }}>
        {ownerBar}
        {/* 统一报表壳：范围条（口径/水位）在筛选条之前（REPORTS_PAGE_SPEC §0.2）。 */}
        {beforeResults}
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
          {filters}
        </section>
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
