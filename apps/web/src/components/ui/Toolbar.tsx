import type { ReactNode } from 'react';
import { spacing } from '../../theme/design-tokens';

/** `wrap`：筛选控件较多时换行显示，避免 1280/1440 下被压缩到不可用（P2-1 T2-2）。 */
export function Toolbar({ children, wrap }: { children: ReactNode; wrap?: boolean }) {
  return (
    <div
      style={{
        alignItems: 'center',
        display: 'flex',
        flexWrap: wrap ? 'wrap' : undefined,
        gap: spacing[8],
        minWidth: 0,
        whiteSpace: wrap ? 'normal' : 'nowrap',
      }}
    >
      {children}
    </div>
  );
}
