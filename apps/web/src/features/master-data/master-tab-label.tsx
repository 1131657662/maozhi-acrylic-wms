import { theme } from 'antd';
import { fontSize } from '../../theme/design-tokens';

/**
 * 页签标签 = 名称 + 启用数（`—` 表示未取到）。
 * 计数视觉上等宽右对齐，但不进入页签可访问名称：页签语义仍是「商品」「货主」等资料名。
 */
export function MasterTabLabel({ name, count }: { name: string; count?: number | null }) {
  const { token } = theme.useToken();
  return (
    <span style={{ display: 'inline-flex', alignItems: 'baseline', gap: 4 }}>
      {name}
      {count !== undefined && (
        <span
          aria-hidden
          style={{
            color: token.colorTextSecondary,
            fontSize: fontSize.auxiliary,
            fontVariantNumeric: 'tabular-nums',
            minWidth: 12,
            textAlign: 'right',
          }}
        >
          {count ?? '—'}
        </span>
      )}
    </span>
  );
}
