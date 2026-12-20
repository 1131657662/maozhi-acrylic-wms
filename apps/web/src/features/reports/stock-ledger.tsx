import { useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { SwapOutlined } from '@ant-design/icons';
import { type ReportView, type StockJournalReportRow } from '@wms/contracts';
import { BusinessList } from '../../components/BusinessList';
import { ReportShell } from './report-shell';
import { ReportContextBar } from './context-bar';
import { ReportOwnerBar } from './owner-bar';
import { ReportMetricBand, journalMetricCards } from './report-kpis';
import { ReportRelatedLinks } from './related-analysis';
import { ReportNotices } from './report-notices';
import { ReportAsOfNotice } from './report-as-of-notice';
import { LedgerFilters } from './ledger-filters';
import { LedgerDrawer } from './ledger-drawer';
import { ledgerColumns } from './columns';
import { reportKeys } from './queries';
import { stockLedgerDefaults } from './date-presets';
import { reportDisplayQuery } from './display-query';
import { reportPageCopy } from './report-page-copy';
import { detailDirectionParams } from './report-params';
import { useReportState } from './use-report-state';
import type { ListParams } from '../web-lists/keys';
import { ReportTemplateExportTrigger, reportTemplateExportContext } from '../print/report-export';

/**
 * 库存流水 KPI/相关链接到报表目标：只带目标 schema 支持的条件（N13 保留 asOf，S10/N05 保留精确仓库/商品），
 * 不带流水专属的 layer/types/sourceNo（目标明细/库龄不接受，避免 422）。
 */
function ledgerReportHref(path: string, params: ListParams, patch: ListParams): string {
  const next: ListParams = {
    fromDay: params.fromDay ?? '',
    toDay: params.toDay ?? '',
    basis: 'posted',
    ...(params.owner ? { owner: params.owner } : {}),
    ...(params.warehouse ? { warehouse: params.warehouse } : {}),
    ...(params.product ? { product: params.product } : {}),
    ...(params.warehouseCodes ? { warehouseCodes: params.warehouseCodes } : {}),
    ...(params.productCode ? { productCode: params.productCode } : {}),
    ...(params.asOf ? { asOf: params.asOf } : {}),
    ...patch,
    page: '1',
  };
  return path + '?' + new URLSearchParams(Object.entries(next).filter(([, value]) => value !== ''));
}

/** 库存流水报表：复用 `/web/stock/journal` 读模型与统一报表壳，行点击只读抽屉查看前后值与依据。 */
export function ReportStockLedger() {
  const [selected, setSelected] = useState<StockJournalReportRow | null>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const { state, params, notices } = useReportState(
      'stock-journal',
      'createdAt',
      {},
      stockLedgerDefaults(),
      [],
      { kind: 'stock-journal' },
    ),
    query = reportDisplayQuery(useQuery(reportKeys.stockJournal(state.params))),
    columns = useMemo(() => ledgerColumns(), []),
    hrefs = {
      inbound: ledgerReportHref('/reports/details', params, detailDirectionParams('inbound')),
      outbound: ledgerReportHref('/reports/details', params, detailDirectionParams('outbound')),
      closing: ledgerReportHref('/reports/aging', params, { cutoffDay: params.toDay ?? '' }),
    },
    snapshot: Pick<ReportView, 'basis' | 'inventoryBasis' | 'balanceMode' | 'watermarks'> | undefined = query.data
      ? {
          basis: 'posted',
          inventoryBasis: 'posted',
          balanceMode: 'posted',
          watermarks: query.data.watermarks,
        }
      : undefined;
  const openRow = (row: StockJournalReportRow) => {
    triggerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setSelected(row);
  };
  return (
    <>
      <BusinessList
        state={state}
        query={query}
        config={{
          name: 'stock-journal',
          title: '库存流水',
          icon: <SwapOutlined />,
          layout: ReportShell,
          exportInHeader: true,
          selectionActions: (selection) => (
            <ReportTemplateExportTrigger
              context={reportTemplateExportContext({
                buttonKey: 'reports.stock-ledger.template-export',
                reportLabel: '库存流水',
                params: state.params,
                data: query.data,
                selection,
              })}
            />
          ),
          columns,
          ownerBar: <ReportOwnerBar state={state} />,
          description: reportPageCopy.stockLedgerBasis,
          preview: openRow,
          // 行级只开抽屉：双击/Space 走 preview，不切换勾选（F-05）。
          rowHref: () => undefined,
          tableLabels: {
            titleSuffix: <span className="business-list-summary">{reportPageCopy.ledgerDoubleClickHint}</span>,
            selection: (count) => `已选 ${count} 条`,
          },
          chart: <ReportMetricBand metrics={journalMetricCards(query.data?.summary, hrefs)} />,
        }}
        filters={(views) => <LedgerFilters state={state} views={views} />}
        beforeResults={
          <>
            <ReportContextBar
              view={snapshot}
              basis="posted"
              pending={query.isPending || query.isPlaceholderData}
              unavailable={Boolean(query.error) && !query.data}
            />
            <ReportAsOfNotice state={state} />
            <ReportNotices notices={notices} kind="stock-journal" />
          </>
        }
      >
        {query.data && (
          <ReportRelatedLinks
            related={query.data.related}
            sourceKind="stock-journal"
            sourceParams={params}
          />
        )}
      </BusinessList>
      <LedgerDrawer
        row={selected}
        open={selected !== null}
        onClose={() => setSelected(null)}
        fixedSnapshot={Boolean(params.asOf)}
        returnFocus={triggerRef.current}
      />
    </>
  );
}
