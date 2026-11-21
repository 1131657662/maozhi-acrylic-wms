import { PageShell } from '../../components/ui';
import type { BusinessListLayoutProps } from '../../components/BusinessList/layout';

export function InboundListLayout({
  title,
  icon,
  description,
  actions,
  filters,
  beforeResults,
  results,
}: BusinessListLayoutProps) {
  return (
    <PageShell title={title} icon={icon} description={description} actions={actions}>
      <div className="business-list inbound-list-layout">
        {filters}
        {beforeResults}
        {results}
      </div>
    </PageShell>
  );
}
