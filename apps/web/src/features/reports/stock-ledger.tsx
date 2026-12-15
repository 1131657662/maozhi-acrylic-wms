import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { SwapOutlined } from '@ant-design/icons';
import {
  WEB_LIST_PAGE_SIZES,
  stockJournalLayerSchema,
  type ReportView,
  type StockJournalReportRow,
} from '@wms/contracts';
import { BusinessList } from '../../components/BusinessList';
import { useListState } from '../../components/BusinessList/use-list-state';
import { ReportShell } from './report-shell';
import { ReportContextBar } from './context-bar';
import { ReportOwnerBar } from './owner-bar';
import { ReportMetricBand, journalMetricCards } from './report-kpis';
import { ReportRelatedLinks } from './related-analysis';
import { LedgerFilters } from './ledger-filters';
import { LedgerDrawer } from './ledger-drawer';
import { ledgerColumns } from './columns';
import { reportKeys } from './queries';
import { stockLedgerDefaults } from './date-presets';
import { reportDisplayQuery } from './display-query';
import { reportPageCopy } from './report-page-copy';
import { reportInteractionCopy as copy } from './interaction-copy';
import type { ListParams } from '../web-lists/keys';

const JOURNAL_KEYS = [
  'fromDay',
  'toDay',
  'owner',
  'warehouse',
  'product',
  'layer',
  'types',
  'sourceNo',
  'page',
  'pageSize',
  'sortBy',
  'direction',
  'asOf',
] as const;
const JOURNAL_KEY_SET = new Set<string>(JOURNAL_KEYS);
const DROPPED_LABELS: Record<string, string> = {
  basis: '统计方式',
  cutoffDay: '库龄截止日',
  movement: '方向',
  movements: '方向',
  warehouseCodes: '仓库多选',
  productCode: '商品编码',
  groupBy: '分组方式',
  source: '数据来源',
  drilldown: '下钻来源',
  sourceMovement: '下钻来源',
  scope: '库存范围',
};

/**
 * 流水读模型只接受报表条件；旧页面/相关分析可能带 basis、cutoffDay 等目标页不支持的参数，
 * 这里丢弃并在页内提示，不静默改条件，也不把内部 token 传给接口。
 */
function journalParams(params: ListParams): ListParams {
  const next: ListParams = {};
  for (const key of JOURNAL_KEYS) {
    const value = params[key];
    if (value !== undefined && value !== '') next[key] = value;
  }
  if (!['createdAt', 'id'].includes(String(next.sortBy))) delete next.sortBy;
  if (!['asc', 'desc'].includes(String(next.direction))) delete next.direction;
  if (!(stockJournalLayerSchema.options as readonly string[]).includes(String(next.layer))) delete next.layer;
  if (!(WEB_LIST_PAGE_SIZES as readonly number[]).includes(Number(next.pageSize))) delete next.pageSize;
  if (!/^\d+$/.test(String(next.page ?? '1'))) delete next.page;
  return next;
}

function droppedLabels(params: ListParams): string[] {
  const labels = Object.keys(params)
    .filter((key) => !JOURNAL_KEY_SET.has(key) && params[key] !== undefined && params[key] !== '')
    .map((key) => DROPPED_LABELS[key] ?? key);
  return [...new Set(labels)];
}

function ledgerReportHref(path: string, params: ListParams, patch: ListParams): string {
  const next: ListParams = {
    fromDay: params.fromDay!,
    toDay: params.toDay!,
    basis: 'posted',
    ...Object.fromEntries(
      (['owner', 'warehouse', 'product'] as const)
        .filter((key) => params[key] !== undefined && params[key] !== '')
        .map((key) => [key, params[key]!]),
    ),
    ...patch,
    page: '1',
  };
  return path + '?' + new URLSearchParams(next);
}

/** 库存流水报表：复用 `/web/stock/journal` 读模型与统一报表壳，行点击只读抽屉查看前后值与依据。 */
export function ReportStockLedger() {
  const [selected, setSelected] = useState<StockJournalReportRow | null>(null);
  const state = useListState('createdAt', {}, stockLedgerDefaults(), [], { kind: 'stock-journal' }),
    params = journalParams(state.params),
    query = reportDisplayQuery(useQuery(reportKeys.stockJournal(params))),
    columns = useMemo(() => ledgerColumns(), []);
  const dropped = droppedLabels(state.params),
    hrefs = {
      inbound: ledgerReportHref('/reports/details', state.params, { movement: 'inbound' }),
      outbound: ledgerReportHref('/reports/details', state.params, { movement: 'outbound' }),
      closing: ledgerReportHref('/reports/aging', state.params, { cutoffDay: String(state.params.toDay ?? '') }),
    },
    snapshot: Pick<ReportView, 'basis' | 'inventoryBasis' | 'balanceMode' | 'watermarks'> | undefined = query.data
      ? {
          basis: 'posted',
          inventoryBasis: 'posted',
          balanceMode: 'posted',
          watermarks: query.data.watermarks,
        }
      : undefined;
  const openRow = (row: StockJournalReportRow) => setSelected(row);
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
        filters={<LedgerFilters state={state} />}
        beforeResults={
          <>
            <ReportContextBar
              view={snapshot}
              basis="posted"
              pending={query.isPending || query.isPlaceholderData}
              unavailable={Boolean(query.error) && !query.data}
            />
            {dropped.length > 0 && (
              <p data-testid="ledger-dropped-conditions" style={{ margin: 0 }}>
                {copy.ledgerDroppedPrefix}
                {dropped.join('、')}
                {copy.ledgerDroppedSuffix}
              </p>
            )}
          </>
        }
      >
        {query.data && <ReportRelatedLinks related={query.data.related} />}
      </BusinessList>
      <LedgerDrawer row={selected} open={selected !== null} onClose={() => setSelected(null)} />
    </>
  );
}
