import type { CSSProperties, ReactNode } from 'react';
import { theme } from 'antd';
import { color, createDesignCssVariables, fontSize, fontWeight, lineHeight, spacing } from '../../theme/design-tokens';
import '../../styles/p20-visual.css';

interface PageShellProps {
  title: ReactNode;
  icon?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  /** P18：报表壳压缩首屏 preamble 时使用更紧的页面内边距与页头间距（其他页面默认不变）。 */
  compact?: boolean;
  children: ReactNode;
}

export function PageShell({ title, icon, description, actions, compact = false, children }: PageShellProps) {
  const { token } = theme.useToken();
  const colors = color(token);
  return (
    <div
      className="wms-page-shell"
      style={{ ...createDesignCssVariables(token), ...styles.root, ...(compact ? styles.compactRoot : null) } as CSSProperties}
    >
      <header style={{ ...styles.header, ...(compact ? styles.compactHeader : null) }}>
        <div style={{ minWidth: 0 }}>
          <div className="wms-page-title-row" style={styles.titleRow}>
            {icon && (
              <span className="wms-page-title-icon" style={styles.icon}>
                {icon}
              </span>
            )}
            <h1 style={{ ...styles.title, color: colors.text }}>{title}</h1>
          </div>
          {description && (
            <div
              style={{
                ...styles.description,
                ...(compact ? styles.compactDescription : null),
                color: colors.textSecondary,
              }}
            >
              {description}
            </div>
          )}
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
  compactRoot: { paddingBlock: spacing[16] },
  header: {
    display: 'flex',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing[16],
    marginBottom: spacing[16],
  },
  compactHeader: { marginBottom: spacing[8] },
  titleRow: { display: 'flex', alignItems: 'center', gap: spacing[4] },
  icon: { display: 'inline-flex', fontSize: fontSize.cardTitle },
  title: {
    fontSize: fontSize.pageTitle,
    fontWeight: fontWeight.semibold,
    lineHeight: `${lineHeight.pageTitle}px`,
    margin: 0,
  },
  description: { fontSize: fontSize.body, lineHeight: `${lineHeight.body}px`, marginTop: spacing[4] },
  compactDescription: { marginTop: 0 },
  actions: { display: 'flex', alignItems: 'center', gap: spacing[8], flexShrink: 0 },
} satisfies Record<string, CSSProperties>;
