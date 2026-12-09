import { Alert, Tooltip } from 'antd';
import { InfoCircleOutlined } from '@ant-design/icons';
import { useState } from 'react';
import { tonnes, type WebInboundRow, type WebInboundSummary } from '@wms/contracts';
import { inboundListCopy as text } from './list-copy';

const dismissedKey = 'inbound-list:guidance-dismissed';

export function useInboundGuidance() {
  const [dismissed, setDismissed] = useState(() => sessionStorage.getItem(dismissedKey) === '1');
  if (dismissed) return null;
  return (
    <Alert
      className="inbound-list-guidance"
      type="info"
      showIcon
      icon={<InfoCircleOutlined />}
      description={text.guidance}
      closable={{
        'aria-label': text.closeGuidance,
        onClose: () => {
          sessionStorage.setItem(dismissedKey, '1');
          setDismissed(true);
        },
      }}
    />
  );
}

export function InboundPageTotals({ rows }: { rows?: WebInboundRow[] }) {
  const label = rows
    ? text.pageTotals(
        rows.reduce((sum, row) => sum + row.packages, 0),
        tonnes(rows.reduce((sum, row) => sum + row.weightGrams, 0)),
      )
    : text.pendingTotals;
  return (
    <span className="inbound-page-totals" data-testid="inbound-page-totals">
      {label}
    </span>
  );
}

/** P8-L：结果条上的当前查询全量合计（来自 API summary）；失败时显示 `—` + 原因，不显示 0。 */
export function InboundResultSummary({
  summary,
  reason,
  loading,
}: {
  summary?: WebInboundSummary | null;
  reason?: string | null;
  loading?: boolean;
}) {
  if (loading) return <span className="business-list-summary" data-testid="inbound-summary">全量 —</span>;
  if (!summary)
    return (
      <Tooltip title={reason ?? text.summaryUnavailable}>
        <span className="business-list-summary" data-testid="inbound-summary" tabIndex={0}>
          全量 —
        </span>
      </Tooltip>
    );
  return (
    <span className="business-list-summary" data-testid="inbound-summary">
      {`${text.summaryAll} ${summary.packages} 包 · ${tonnes(summary.weightGrams)} 吨`}
    </span>
  );
}
