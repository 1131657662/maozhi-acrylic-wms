import { Alert } from 'antd';
import { InfoCircleOutlined } from '@ant-design/icons';
import { useState } from 'react';
import { tonnes, type WebInboundRow } from '@wms/contracts';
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
