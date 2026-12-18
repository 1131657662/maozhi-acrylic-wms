import type { BusinessListLayoutProps } from '../../components/BusinessList/layout';
import { Card, PageShell } from '../../components/ui';
import { spacing } from '../../theme/design-tokens';
import './audit.css';

/**
 * P22 操作记录 B 布局：页头（唯一导出入口）→ 统计条 → 分类/紧凑筛选卡（含 P10 视图工具条）→ 默认视图提示 → 结果。
 * 列表/时间线切换不通过 tableLabels（避免 resultBar 关闭 ProTable 选择告警与「清空选择」）；
 * 列表视图通过 chart 槽位把切换放在结果区上方，时间线视图由 AuditTimelineView 结果栏承载。
 */
export function AuditLayout({
  title,
  icon,
  description,
  actions,
  filters,
  defaultBar,
  beforeResults,
  chart,
  results,
  afterResults,
}: BusinessListLayoutProps) {
  return (
    <PageShell title={title} icon={icon} description={description} actions={actions}>
      <div className="business-list audit-page" style={{ display: 'grid', gap: spacing[8], minWidth: 0 }}>
        {beforeResults}
        <Card padding="large" testId="list-filters">
          {filters}
        </Card>
        {defaultBar}
        {chart && (
          <div className="audit-result-bar audit-result-toolbar" data-testid="audit-result-toolbar">
            {chart}
          </div>
        )}
        {results}
        {afterResults}
      </div>
    </PageShell>
  );
}
