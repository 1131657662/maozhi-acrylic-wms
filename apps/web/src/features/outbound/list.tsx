import { useEffect, useMemo, useRef, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link } from '@umijs/max';
import { Alert, Button, Tooltip } from 'antd';
import { ExportOutlined, WarningOutlined } from '@ant-design/icons';
import {
  billTypeText,
  documentExtraCopy,
  statusText,
  tonnes,
  type WebOutboundRow,
  type WebOutboundSummary,
} from '@wms/contracts';
import { DraftBadge } from '../../components/form-protection/DraftBadge';
import { BusinessList } from '../../components/BusinessList';
import { listFeedback } from '../../components/BusinessList/list-feedback';
import { ListDetailButton, ListDetailLink } from '../../components/BusinessList/navigation';
import { HintTooltip } from '../../components/HintTooltip';
import { ListPreviewDrawer, previewQuantityCopy } from '../../components/BusinessList/preview-drawer';
import { StatusTabs } from '../../components/BusinessList/status-tabs';
import { OwnerEmpty } from '../../components/owner-filter/owner-state';
import { DocumentConditions } from '../../components/BusinessList/document-conditions';
import { DocumentListLayout } from '../../components/BusinessList/document-layout';
import { DocumentViewMenu } from '../../components/BusinessList/document-view-menu';
import type { ListState } from '../../components/BusinessList/use-list-state';
import { OutboundFilters } from './list-filters';
import {
  dispatchAnchor,
  outboundListCopy as text,
  outboundQuickOnlyLabels,
  outboundStatusChoices as choices,
  receiptAnchor,
} from './list-copy';
import './list.css';
import { objectCopy } from './object-copy';
import { useListState } from '../../components/BusinessList/use-list-state';
import { webListKeys } from '../web-lists/keys';
import { outboundColumns } from './list-columns';
import { useTripHints } from './p5-1/list-hints';
import { outboundKeys } from './keys';
import { shipmentLines, shipmentTotals } from './use-shipments';
import { formatTime } from '../../lib/format-time';
import { OutboundTripsBlock, outboundTripDisplay } from './trip-summary';
import { PrintPanelTrigger } from '../print/print-panel';
import { printCopy } from '../print/copy';
import { isDocumentPrintable } from '../print/options';

const NO_ROWS: WebOutboundRow[] = [];
const minute = (iso?: string | null) => (iso ? formatTime(iso).slice(0, 16) : '—');

/** P8-L：出库 status tabs + 计数；未识别作为独立 warning 入口（statusMissing=1）。 */
function OutboundStatusTabs({
  state,
  counts,
  unknownCount,
  activeCount,
}: {
  state: ListState;
  counts?: Record<string, number> | null;
  unknownCount?: number;
  activeCount?: number;
}) {
  const missing = state.params.statusMissing === 'true';
  const quick = state.params.quickStatus ?? '';
  const extra = quick && !choices.some((choice) => choice.value === quick);
  const active = missing ? '__missing' : quick;
  const list = extra
    ? [
        choices[0]!,
        { value: quick, label: outboundQuickOnlyLabels[quick] ?? statusText(quick, 'outbound') },
        ...choices.slice(1),
      ]
    : choices;
  const total = counts ? Object.values(counts).reduce((sum, value) => sum + value, 0) + (unknownCount ?? 0) : undefined;
  const select = (value: string) => {
    const next = { ...state.params };
    delete next.statusMissing;
    delete next.stale;
    if (value && value !== quick) next.quickStatus = value;
    if (!value) delete next.quickStatus;
    state.searchFor(next);
  };
  return (
    <StatusTabs
      ariaLabel={text.statusTabs}
      choices={list}
      active={active}
      counts={counts}
      total={total}
      onChange={select}
      extra={
        unknownCount == null ? null : (
          <Tooltip title={text.unknownHint} trigger={['hover', 'focus']}>
            <Button
              type="link"
              color={missing ? 'primary' : 'default'}
              aria-pressed={missing}
              className="outbound-unknown-entry"
              icon={<WarningOutlined aria-hidden />}
              onClick={() => {
                const next = { ...state.params };
                delete next.quickStatus;
                delete next.status;
                next.statusMissing = 'true';
                state.searchFor(next);
              }}
            >
              {`${text.unknownStatus} ${unknownCount}`}
            </Button>
          </Tooltip>
        )
      }
      activeCount={extra ? activeCount : undefined}
    />
  );
}

/** P8-L：结果条上的当前查询全量合计（API summary），失败显示 `—` + 原因。 */
function OutboundResultSummary({
  summary,
  reason,
  loading,
  compact,
}: {
  summary?: WebOutboundSummary | null;
  reason?: string | null;
  loading?: boolean;
  compact?: boolean;
}) {
  if (loading) return <span className="business-list-summary" data-testid="outbound-summary">全量 —</span>;
  if (!summary)
    return (
      <HintTooltip title={reason ?? text.summaryUnavailable}>
        <span className="business-list-summary" data-testid="outbound-summary" tabIndex={0}>
          全量 —
        </span>
      </HintTooltip>
    );
  const full = `全量：计划 ${summary.plannedPackages} 包 / ${tonnes(summary.plannedWeightGrams)} 吨 · 已发 ${summary.actualPackages} 包 / ${tonnes(summary.actualWeightGrams)} 吨 · 待发 ${summary.remainingPackages} 包 / ${tonnes(summary.remainingWeightGrams)} 吨`;
  const narrow = `全量 计划 ${summary.plannedPackages} 包 · 已发 ${summary.actualPackages} 包 · 待发 ${summary.remainingPackages} 包`;
  return (
    <span className="business-list-summary" data-testid="outbound-summary">
      {compact ? narrow : full}
    </span>
  );
}

/** 1280 结果条宽度有限：选中态用包数紧凑口径，吨数在 1440/详情/导出仍完整。 */
function useCompactSummary() {
  const query = '(max-width: 1439px)';
  const [compact, setCompact] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setCompact(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  return compact;
}

function OutboundPreview({
  row,
  open,
  onClose,
  onClosed,
}: {
  row: WebOutboundRow | null;
  open: boolean;
  onClose: () => void;
  onClosed: () => void;
}) {
  const id = row?.id ?? '';
  const enabled = open && Boolean(id);
  const detail = useQuery({ ...outboundKeys.detail(id), enabled, staleTime: 30_000 });
  // P15-A：计划/有效已发/待发只认 shipments（服务端已套用更正差额、结束待发与终态门禁）。
  // 详情接口的行/单 actualPackages 是原始批次量，不能充作有效已发。
  const shipments = useQuery({ ...outboundKeys.shipments(id), enabled, staleTime: 30_000 });
  const totals = shipmentTotals(shipments.data);
  const lines = shipmentLines(shipments.data);
  const order = detail.data ?? row;
  const trips = row?.trips ?? [];
  const vehicleText = outboundTripDisplay(trips, 'vehicleNo', order?.vehicleNo);
  const containerText = outboundTripDisplay(trips, 'containerNo', order?.containerNo);
  const pending = shipments.isPending ? previewQuantityCopy.verifying : previewQuantityCopy.unverifiable;
  const dispatch = Boolean(row && !row.historyReadOnly && ['open', 'partially_shipped'].includes(row.status));
  return (
    <ListPreviewDrawer
      open={open}
      onClose={onClose}
      onClosed={onClosed}
      testId="outbound-preview"
      title={order?.orderNo ?? text.previewTitle}
      loading={open && detail.isLoading}
      error={detail.error}
      onRetry={() => void detail.refetch()}
      notice={
        shipments.isError ? (
          <Alert
            type="warning"
            showIcon
            title={previewQuantityCopy.failed}
            action={<Button onClick={() => void shipments.refetch()}>{listFeedback.retry}</Button>}
          />
        ) : undefined
      }
      extra={<OutboundTripsBlock trips={trips} />}
      facts={
        order
          ? [
              { label: '客户', value: order.customerName },
              { label: '货主', value: order.ownerName },
              { label: '仓库', value: order.warehouseName },
              { label: '车号', value: vehicleText },
              { label: documentExtraCopy.containerNo, value: containerText },
              { label: '建单时间', value: minute(order.createdAt) },
              {
                label: objectCopy.date,
                value: (
                  <>
                    {order.effectiveBusinessDate ?? order.businessDate ?? '—'}
                    {order.effectiveBusinessDate &&
                    order.businessDate &&
                    order.effectiveBusinessDate !== order.businessDate
                      ? `（${objectCopy.originalDateValue(order.businessDate)}）`
                      : ''}
                  </>
                ),
              },
              { label: documentExtraCopy.billType, value: billTypeText('outbound', order.billType) },
              {
                label: '计划/有效已发/待发',
                value: totals
                  ? `${totals.plannedPackages} / ${totals.effectivePackages} / ${totals.remainingPackages} 包`
                  : pending,
              },
            ]
          : []
      }
      lineTitle={text.previewLines}
      lineColumns={[
        { key: 'product', title: '商品/型号', width: 200 },
        { key: 'planned', title: '计划', width: 90, align: 'right' },
        { key: 'actual', title: '有效已发', width: 90, align: 'right' },
        { key: 'remaining', title: '待发', width: 90, align: 'right' },
      ]}
      lineRows={(detail.data?.lines ?? []).map((line) => {
        const item = lines?.get(line.id);
        return {
          key: line.id,
          product: [line.productName, line.productModel].filter(Boolean).join(' / '),
          planned: item ? `${item.plannedPackages} 包 / ${tonnes(item.plannedWeightGrams)} 吨` : pending,
          actual: item ? `${item.effectivePackages} 包 / ${tonnes(item.effectiveWeightGrams)} 吨` : pending,
          remaining: item ? `${item.remainingPackages} 包 / ${tonnes(item.remainingWeightGrams)} 吨` : pending,
        };
      })}
      memo={detail.data?.memo}
      footer={
        <>
          <ListDetailLink to={`/outbound/${row?.id ?? ''}`}>{text.previewDetail}</ListDetailLink>
          {dispatch ? (
            <ListDetailButton to={`/outbound/${row?.id ?? ''}#${dispatchAnchor}`}>
              {text.previewDispatch}
            </ListDetailButton>
          ) : (
            <ListDetailLink to={`/outbound/${row?.id ?? ''}#${receiptAnchor}`}>{text.previewReceipt}</ListDetailLink>
          )}
        </>
      }
    />
  );
}

export function OrderList() {
  const state = useListState('createdAt', {}, {}, [], { kind: 'outbound' });
  const query = useQuery({ ...webListKeys.outbound(state.params), placeholderData: keepPreviousData });
  const offset = query.data ? (query.data.page - 1) * query.data.pageSize : 0;
  const hints = useTripHints(query.data?.items ?? NO_ROWS);
  // 数量列排序必须写回页面同一状态源：用 latest ref 保持列定义引用稳定，同时读到最新 state。
  const stateRef = useRef(state);
  stateRef.current = state;
  const columns = useMemo(() => outboundColumns(offset, hints, () => stateRef.current), [offset, hints]);
  const [preview, setPreview] = useState<WebOutboundRow | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const loadingSummary = query.isPending || query.isPlaceholderData;
  const compactSummary = useCompactSummary();
  return (
    <>
      <BusinessList
        state={state}
        query={query}
        config={{
          name: 'outbound',
          layout: DocumentListLayout,
          icon: <ExportOutlined />,
          title: text.title,
          columns,
          description: text.guidance,
          preview: (row) => {
            setPreview(row);
            setPreviewOpen(true);
          },
          tableLabels: {
            titleSuffix: <span className="business-list-page-hint">{`本页 ${query.data?.items.length ?? 0} 条`}</span>,
            selection: () => '',
            summary: (
              <OutboundResultSummary
                summary={query.data?.summary}
                reason={query.data?.summaryReason}
                loading={loadingSummary}
                compact={compactSummary}
              />
            ),
          },
          emptyText: <OwnerEmpty state={state} description="该货主暂无出库单" />,
          selectionActions: (selection) => {
            const known = selection.keys
              .map((key) => query.data?.items.find((row) => row.id === String(key)))
              .filter((row): row is WebOutboundRow => Boolean(row));
            const onlyOwner = known.length > 0 && known.every((row) => row.ownerCode === known[0]!.ownerCode);
            const fallbackOwner = onlyOwner ? known[0] : undefined;
            const documents = selection.keys.map((key) => {
              const row = query.data?.items.find((item) => item.id === String(key));
              if (row) {
                const printable = !row.historyReadOnly && isDocumentPrintable('outbound.list.print', row.status);
                return {
                  id: row.id,
                  targetLabel: row.orderNo,
                  ownerCode: row.ownerCode,
                  ownerName: row.ownerName,
                  printable,
                  reason: row.historyReadOnly ? printCopy.panel.outboundPaperOnly : printCopy.panel.documentStatus,
                };
              }
              return {
                id: String(key),
                targetLabel: selection.rows[String(key)]?.number ?? '',
                ownerCode: fallbackOwner?.ownerCode ?? '',
                ownerName: fallbackOwner?.ownerName ?? '',
                printable: Boolean(fallbackOwner),
                reason: printCopy.panel.selectionStale,
              };
            });
            return (
              <PrintPanelTrigger buttonKey="outbound.list.print" label="打印" testId="outbound-list-print" documents={documents} />
            );
          },
          extra: (
            <Link to="/outbound/new">
              <DraftBadge kind="outbound">
                <Button type="primary">{text.newPlan}</Button>
              </DraftBadge>
            </Link>
          ),
        }}
        beforeResults={
          <>
            <OutboundStatusTabs
              state={state}
              counts={query.data?.statusCounts}
              unknownCount={query.data?.unknownStatusCount}
              activeCount={query.data?.total}
            />
            <DocumentConditions state={state} kind="outbound" />
          </>
        }
        filters={(views) => (
          <OutboundFilters
            state={state}
            viewMenu={<DocumentViewMenu model={views} state={state} scope={text.viewScope} />}
          />
        )}
      />
      <OutboundPreview
        row={preview}
        open={previewOpen}
        onClose={() => {
          const id = preview?.id;
          setPreviewOpen(false);
          if (!id) return;
          const focus = () =>
            (document.querySelector(`tr[data-row-key="${CSS.escape(id)}"]`) as HTMLElement | null)?.focus({
              preventScroll: true,
            });
          for (const delay of [0, 80, 200, 400, 700]) setTimeout(focus, delay);
        }}
        onClosed={() => {
          const id = preview?.id;
          setPreviewOpen(false);
          setPreview(null);
          if (!id) return;
          const focus = () =>
            (document.querySelector(`tr[data-row-key="${CSS.escape(id)}"]`) as HTMLElement | null)?.focus({
              preventScroll: true,
            });
          for (const delay of [0, 120, 360, 700]) setTimeout(focus, delay);
        }}
      />
    </>
  );
}
