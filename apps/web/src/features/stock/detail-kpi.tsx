import type { CSSProperties, ReactNode } from 'react';
import { theme } from 'antd';
import { Card } from '../../components/ui';
import { fontSize, fontWeight, lineHeight, spacing } from '../../theme/design-tokens';

/** P6-5 KPI 卡：数值由详情响应提供，卡片只做展示，不重算。 */
export function DetailKpi({
  testId,
  label,
  value,
  sub,
  tone = 'default',
}: {
  testId: string;
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: 'default' | 'error';
}) {
  const { token } = theme.useToken();
  return (
    <div data-testid={testId}>
      <Card padding="compact">
        <div style={styles.stack}>
          <span style={{ ...styles.label, color: token.colorTextSecondary }}>{label}</span>
          <strong
            data-testid={`${testId}-value`}
            style={{ ...styles.value, color: tone === 'error' ? token.colorError : token.colorText }}
          >
            {value}
          </strong>
          {sub && (
            <span data-testid={`${testId}-sub`} style={{ ...styles.sub, color: token.colorTextSecondary }}>
              {sub}
            </span>
          )}
        </div>
      </Card>
    </div>
  );
}

export const detailKpiStyles = {
  grid: {
    display: 'grid',
    gap: spacing[16],
    gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
    minWidth: 0,
  } satisfies CSSProperties,
};

const styles = {
  stack: { display: 'flex', flexDirection: 'column', gap: spacing[4], minWidth: 0 },
  label: { fontSize: fontSize.auxiliary, lineHeight: `${lineHeight.auxiliary}px` },
  value: {
    fontSize: fontSize.cardTitle,
    fontWeight: fontWeight.semibold,
    lineHeight: `${lineHeight.cardTitle}px`,
    fontVariantNumeric: 'tabular-nums',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  sub: { fontSize: fontSize.auxiliary, lineHeight: `${lineHeight.auxiliary}px` },
} satisfies Record<string, CSSProperties>;
