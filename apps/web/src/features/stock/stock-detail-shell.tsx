import type { CSSProperties, ReactNode } from 'react';
import { theme } from 'antd';
import { color, createDesignCssVariables, fontSize, fontWeight, lineHeight, spacing } from '../../theme/design-tokens';
import '../../styles/p20-visual.css';

/**
 * 库存详情页壳：与 PageShell 同一版式，额外提供标题左侧返回箭头。
 * 详情页必须能回到来源列表并保留筛选，故返回箭头是页面骨架的一部分。
 */
export function StockDetailShell({
  title,
  back,
  icon,
  description,
  actions,
  children,
}: {
  title: ReactNode;
  back?: ReactNode;
  icon?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const { token } = theme.useToken();
  const colors = color(token);
  return (
    <div className="wms-page-shell" style={{ ...createDesignCssVariables(token), ...styles.root } as CSSProperties}>
      <header style={styles.header}>
        <div style={styles.heading}>
          <div className="wms-page-title-row" style={styles.titleRow}>
            {back}
            {icon && (
              <span data-testid="stock-detail-title-icon" style={styles.icon}>
                {icon}
              </span>
            )}
            <h1 style={{ ...styles.title, color: colors.text }}>{title}</h1>
          </div>
          {description && <div style={{ ...styles.description, color: colors.textSecondary }}>{description}</div>}
        </div>
        {actions && <div style={styles.actions}>{actions}</div>}
      </header>
      <section>{children}</section>
    </div>
  );
}

const styles = {
  root: {
    paddingBlock: spacing[24],
    paddingInline: 'var(--wms-page-gutter, var(--wms-space-24))',
    minWidth: 0,
    maxWidth: '100%',
  },
  header: {
    display: 'flex',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing[16],
    marginBottom: spacing[16],
  },
  heading: { flex: '1 1 320px', minWidth: 0 },
  titleRow: { display: 'flex', alignItems: 'center', gap: spacing[4] },
  icon: { display: 'inline-flex', flex: 'none', fontSize: fontSize.cardTitle },
  title: {
    fontSize: fontSize.pageTitle,
    fontWeight: fontWeight.semibold,
    lineHeight: `${lineHeight.pageTitle}px`,
    margin: 0,
  },
  description: { fontSize: fontSize.body, lineHeight: `${lineHeight.body}px`, marginTop: spacing[4] },
  actions: { alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: spacing[8], justifyContent: 'flex-end' },
} satisfies Record<string, CSSProperties>;
