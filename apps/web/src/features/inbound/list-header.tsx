import { Tooltip } from 'antd';
import { InfoCircleOutlined } from '@ant-design/icons';
import { tonnes, type WebInboundRow, type WebInboundSummary } from '@wms/contracts';
import { HintTooltip } from '../../components/HintTooltip';
import { inboundListCopy as text } from './list-copy';

/** P8 H3：页头一句任务说明；技术口径收进 ⓘ，不再常驻 Alert。 */
export function useInboundGuidance() {
  return (
    <span className="inbound-list-description">
      入库单按登记时间倒序排列；核对明细后确认入账，才计入库存。
      <Tooltip title={text.guidance} trigger={['hover', 'focus']}>
        <span className="inbound-list-info" tabIndex={0} role="img" aria-label="入库计量与入账说明">
          <InfoCircleOutlined aria-hidden />
        </span>
      </Tooltip>
    </span>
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
      <HintTooltip title={reason ?? text.summaryUnavailable}>
        <span className="business-list-summary" data-testid="inbound-summary" tabIndex={0}>
          全量 —
        </span>
      </HintTooltip>
    );
  return (
    <span className="business-list-summary" data-testid="inbound-summary">
      {`${text.summaryAll} ${summary.packages} 包 · ${tonnes(summary.weightGrams)} 吨`}
    </span>
  );
}
