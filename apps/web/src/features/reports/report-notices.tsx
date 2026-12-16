import { theme } from 'antd';
import type { ReportNotice } from './report-params';

/**
 * 旧参数/范围变化的中文提示（P20）：URL 规范化后提示仍在本页保留，
 * 刷新/分享得到的规范化 URL 不再重复提示。related 缺失提示另见 ReportRelatedLinks。
 */
export function ReportNotices({
  notices,
  kind,
}: {
  notices: readonly ReportNotice[];
  kind?: string;
}) {
  const { token } = theme.useToken();
  if (!notices.length) return null;
  return (
    <div style={{ display: 'grid', gap: 2 }}>
      {notices.map((notice) => {
        const testId =
          notice.code === 'ignored-conditions' && kind === 'stock-journal'
            ? 'ledger-dropped-conditions'
            : `report-notice-${notice.code}`;
        return (
          <p
            key={`${notice.code}-${notice.message}`}
            role="status"
            data-testid={testId}
            style={{ margin: 0, color: token.colorTextSecondary, fontSize: token.fontSizeSM }}
          >
            {notice.message}
          </p>
        );
      })}
    </div>
  );
}
