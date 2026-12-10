import { useMemo, useState, type MouseEvent } from 'react';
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
import { ReportKpiCards, journalKpiCards } from './report-kpis';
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

function isInteractive(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    Boolean(target.closest('a,button,input,select,textarea,[role="checkbox"],.ant-pagination'))
  );
}

/** 库存流水报表：复用 `/web/stock/journal` 读模型与统一报表壳，行点击只读抽屉查看前后值与依据。 */
export function ReportStockLedger() {
  const [selected, setSelected] = useState<StockJournalReportRow | null>(null);
  const state = useListState('createdAt', {}, stockLedgerDefaults(), []),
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
  const onListClick = (event: MouseEvent<HTMLDivElement>) => {
    if (isInteractive(event.target)) return;
    const element = event.target instanceof Element ? event.target.closest('tr[data-row-key]') : null;
    const id = element?.getAttribute('data-row-key');
    const row = id == null ? undefined : query.data?.items.find((item) => item.id === id);
    if (row) openRow(row);
  };
  return (
    <div onClick={onListClick} data-testid="ledger-list-host">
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
        summary={<ReportKpiCards cards={journalKpiCards(query.data?.summary, hrefs)} />}
      >
        {query.data && <ReportRelatedLinks related={query.data.related} />}
      </BusinessList>
      <LedgerDrawer row={selected} open={selected !== null} onClose={() => setSelected(null)} />
    </div>
  );
}
