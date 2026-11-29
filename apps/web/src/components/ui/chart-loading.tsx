import { Spin, theme } from 'antd';
import { fontSize, spacing } from '../../theme/design-tokens';
import { loadingCopy } from '../loading/copy';

interface ChartLoadingProps {
  height: number;
  message?: string;
}

/**
 * Suspense fallback while the chart chunk downloads: reserves the chart height inside its card
 * so the card does not collapse and the page does not jump.
 */
export function ChartLoading({ height, message = loadingCopy.chart }: ChartLoadingProps) {
  const { token } = theme.useToken();
  return (
    <div
      data-testid="chart-loading"
      role="status"
      aria-busy="true"
      aria-label={message}
      style={{
        height,
        minWidth: 0,
        display: 'grid',
        placeContent: 'center',
        justifyItems: 'center',
        gap: spacing[8],
        color: token.colorTextSecondary,
        fontSize: fontSize.body,
      }}
    >
      <Spin size="small" />
      <span>{message}</span>
    </div>
  );
}
