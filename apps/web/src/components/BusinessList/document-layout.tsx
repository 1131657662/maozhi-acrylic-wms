import './document-toolbar.css';
import { PageShell } from '../ui';
import type { BusinessListLayoutProps } from './layout';

export function DocumentListLayout({
  title,
  icon,
  description,
  actions,
  filters,
  defaultBar,
  beforeResults,
  results,
}: BusinessListLayoutProps) {
  return (
    <PageShell title={title} icon={icon} description={description} actions={actions}>
      <div className="business-list document-list-layout">
        {filters}
        {defaultBar}
        {beforeResults}
        {results}
      </div>
    </PageShell>
  );
}
