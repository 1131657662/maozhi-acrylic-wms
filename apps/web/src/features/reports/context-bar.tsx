import { Alert, Button, Popover, theme } from 'antd';
import type { ReactNode } from 'react';
import type { ReportMeta, ReportView } from '@wms/contracts';
import { businessCopy } from '../../business-copy';
import { reportPageCopy } from './report-page-copy';

type ReportSnapshot = Pick<ReportView, 'basis' | 'balanceMode' | 'watermarks' | 'restatedBalance'> & {
  report?: Pick<ReportMeta, 'reconciliation'>;
};
type ReportBasis = ReportView['basis'];

function localTimestamp(asOf: string): string {
  const timestamp = Date.parse(asOf);
  if (Number.isNaN(timestamp)) return asOf;
  return new Date(timestamp + 8 * 60 * 60 * 1000).toISOString().slice(0, 19).replace('T', ' ');
}

function unverifiableReasons(view: ReportSnapshot): string[] {
  return view.restatedBalance?.reasons ?? view.report?.reconciliation.reasons ?? [];
}

function BalanceWarning({ view }: { view?: ReportSnapshot }) {
  if (!view || view.balanceMode !== 'unverifiable') return null;
  const reasons = unverifiableReasons(view);
  return (
    <Alert
      showIcon
      type="warning"
      title={businessCopy.reportsBalanceUnverifiable}
      description={reasons.length ? reasons.join('；') : businessCopy.reportsBalanceReasonMissing}
      data-testid="report-unverifiable-notice"
    />
  );
}

function ReportWatermarks({ view, status }: { view?: ReportSnapshot; status: string }) {
  const asOf = view ? localTimestamp(view.watermarks.asOf) : status,
    journalMaxId = view?.watermarks.journalMaxId ?? status,
    dateCorrections = view
      ? view.watermarks.dateCorrectionCount === 0
        ? businessCopy.reportsNoDateCorrections
        : businessCopy.reportsDateCorrectionCount(view.watermarks.dateCorrectionCount)
      : `${businessCopy.reportsDateCorrectionLabel}${status}`;
  return (
    <span data-testid="report-watermarks" className="report-watermarks">
      <span>
        {businessCopy.reportsAsOf} {asOf}（{businessCopy.reportsShanghaiTime}）
      </span>
      <span>
        {businessCopy.reportsJournalWatermark} {journalMaxId}
      </span>
      <span>{dateCorrections}</span>
    </span>
  );
}

/**
 * P18 口径条：当前口径、数据截至、流水水位、日期更正压成一行（1280 可折行）；
 * 公式/层口径说明收进「口径说明」popover，异常余额告警仍显式展示。
 */
export function ReportContextBar({
  view,
  basis,
  pending = false,
  unavailable = false,
  basisControl,
}: {
  view?: ReportSnapshot;
  basis: ReportBasis;
  pending?: boolean;
  unavailable?: boolean;
  basisControl?: ReactNode;
}) {
  const { token } = theme.useToken();
  const currentBasis = view?.basis ?? basis,
    basisLabel = currentBasis === 'restated' ? businessCopy.reportsBasisRestated : businessCopy.reportsBasisPosted,
    status = pending
      ? businessCopy.reportsSnapshotLoading
      : unavailable
        ? businessCopy.reportsSnapshotUnavailable
        : businessCopy.reportsSnapshotUnknown;

  return (
    <>
      <div
        aria-label={businessCopy.reportsContextLabel}
        data-testid="report-context-bar"
        className="report-context-bar"
      >
        <span data-testid="report-basis-label">
          <strong style={{ color: token.colorTextSecondary }}>{businessCopy.reportsCurrentBasis}</strong>
          {basisLabel}
        </span>
        <ReportWatermarks view={view} status={status} />
        {basisControl}
        <Popover
          trigger="click"
          title={reportPageCopy.basisHelp}
          content={
            <div style={{ maxWidth: 420, fontSize: token.fontSizeSM, lineHeight: token.lineHeightSM }}>
              {businessCopy.reportsLayerBasis}
            </div>
          }
        >
          <Button type="link" size="small" style={{ paddingInline: 0, height: 'auto' }}>
            {reportPageCopy.basisHelp}
          </Button>
        </Popover>
        <span data-testid="report-layer-basis" className="report-visually-hidden">
          {businessCopy.reportsLayerBasis}
        </span>
      </div>
      <BalanceWarning view={view} />
    </>
  );
}
