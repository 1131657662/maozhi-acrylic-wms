import { InboundListFilters } from './list-filters';
import { DocumentConditions } from '../../components/BusinessList/document-conditions';
import { DocumentListLayout } from '../../components/BusinessList/document-layout';
import { DocumentViewMenu } from '../../components/BusinessList/document-view-menu';
import './list.css';
import { useMemo, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link } from '@umijs/max';
import { Button, Empty } from 'antd';
import { ImportOutlined } from '@ant-design/icons';
import { billTypeText, documentExtraCopy, tonnes, type WebInboundRow } from '@wms/contracts';
import { DraftBadge } from '../../components/form-protection/DraftBadge';
import { BusinessList } from '../../components/BusinessList';
import { ListDetailButton, ListDetailLink } from '../../components/BusinessList/navigation';
import { ListPreviewDrawer } from '../../components/BusinessList/preview-drawer';
import { useListState } from '../../components/BusinessList/use-list-state';
import { OwnerEmpty } from '../../components/owner-filter/owner-state';
import { webListKeys } from '../web-lists/keys';
import { inboundColumns } from './list-columns';
import { confirmationAnchor, inboundListCopy as text } from './list-copy';
import { InboundPageTotals, InboundResultSummary, useInboundGuidance } from './list-header';
import { InboundPostingStatus, InboundStatusTabs } from './list-status';
import { useReceipt } from './use-receipt';
import { formatTime } from '../../lib/format-time';
import { PrintPanelTrigger } from '../print/print-panel';
import { printCopy } from '../print/copy';
import { isDocumentPrintable } from '../print/options';

const minute = (iso?: string | null) => (iso ? formatTime(iso).slice(0, 16) : '—');

function InboundPreview({
  row,
  open,
  onClose,
  onClosed,
}: {
  row: WebInboundRow | null;
  open: boolean;
  onClose: () => void;
  onClosed: () => void;
}) {
  const { data, isLoading, error, refetch } = useReceipt(open && row ? row.id : '');
  const receipt = data ?? row;
  const pending = row?.status === 'pending' && row?.postingState === 'pending';
  return (
    <ListPreviewDrawer
      open={open}
      onClose={onClose}
      onClosed={onClosed}
      testId="inbound-preview"
      title={receipt?.receiptNo ?? text.previewTitle}
      status={receipt ? <InboundPostingStatus postingState={receipt.postingState} /> : undefined}
      loading={open && isLoading}
      error={error}
      onRetry={() => void refetch()}
      facts={
        receipt
          ? [
              { label: '货主', value: receipt.ownerName },
              { label: '仓库', value: receipt.warehouseName },
              { label: '车号', value: receipt.vehicleNo || text.missingVehicle },
              { label: documentExtraCopy.containerNo, value: receipt.containerNo?.trim() || '—' },
              { label: '登记时间', value: minute(receipt.createdAt) },
              { label: '业务日期', value: receipt.effectiveBusinessDate ?? '—' },
              { label: documentExtraCopy.billType, value: billTypeText('inbound', receipt.billType) },
              { label: '行数', value: String(data?.lines.length ?? 0) },
              { label: '合计', value: `${receipt.packages} 包 · ${tonnes(receipt.weightGrams)} 吨` },
            ]
          : []
      }
      lineTitle={text.previewLines}
      lineColumns={[
        { key: 'product', title: '商品/型号', width: 220 },
        { key: 'packages', title: '包数', width: 80, align: 'right' },
        { key: 'weight', title: '总重量（吨）', width: 110, align: 'right' },
      ]}
      lineRows={(data?.lines ?? []).map((line) => ({
        key: line.id,
        product: [line.productName, line.productModel].filter(Boolean).join(' / '),
        packages: line.packages,
        weight: tonnes(line.weightGrams),
      }))}
      memo={data?.memo}
      footer={
        <>
          <ListDetailLink to={`/inbound/${row?.id ?? ''}`}>{text.previewDetail}</ListDetailLink>
          {pending && (
            <ListDetailButton to={`/inbound/${row?.id ?? ''}#${confirmationAnchor}`}>
              {text.previewConfirm}
            </ListDetailButton>
          )}
        </>
      }
    />
  );
}

export function InboundList() {
  const state = useListState('createdAt', {}, {}, [], { kind: 'inbound' });
  const guidance = useInboundGuidance();
  const query = useQuery({ ...webListKeys.inbound(state.params), placeholderData: keepPreviousData });
  const offset = query.data ? (query.data.page - 1) * query.data.pageSize : 0;
  const columns = useMemo(() => inboundColumns(offset), [offset]);
  const [preview, setPreview] = useState<WebInboundRow | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const statusFiltered = Boolean(state.params.quickStatus || state.params.status || state.params.statusMissing);
  /**
   * P8W-1：选中状态 tab 后，非状态条件（关键词/日期等）仍可能变化。
   * 用一次同条件但去掉 status/quickStatus/statusMissing 的只读列表请求取可信 total，
   * 不复用可能过期的上一次 total。
   */
  const facetParams = useMemo(() => {
    const next = { ...state.params };
    delete next.status;
    delete next.quickStatus;
    delete next.statusMissing;
    return next;
  }, [state.params]);
  const facetQuery = useQuery({
    ...webListKeys.inbound(facetParams),
    enabled: statusFiltered,
    staleTime: 5_000,
  });
  const allCount = statusFiltered ? facetQuery.data?.total : query.data?.total;
  const loadingSummary = query.isPending || query.isPlaceholderData;
  return (
    <>
      <BusinessList
        state={state}
        query={query}
        config={{
          name: 'inbound',
          layout: DocumentListLayout,
          icon: <ImportOutlined />,
          title: '入库记录',
          columns,
          description: guidance,
          preview: (row) => {
            setPreview(row);
            setPreviewOpen(true);
          },
          tableLabels: {
            titleSuffix: loadingSummary ? <InboundPageTotals rows={undefined} /> : null,
            selection: text.selection,
            summary: (
              <InboundResultSummary
                summary={query.data?.summary}
                reason={query.data?.summaryReason}
                loading={loadingSummary}
              />
            ),
          },
          emptyText: (
            <OwnerEmpty
              state={state}
              fallback={
                <Empty description={text.empty}>
                  <Button onClick={state.reset}>{text.resetFilters}</Button>
                </Empty>
              }
              description="该货主暂无入库单"
            />
          ),
          selectionActions: (selection) => {
            const known = selection.keys
              .map((key) => query.data?.items.find((row) => row.id === String(key)))
              .filter((row): row is WebInboundRow => Boolean(row));
            const onlyOwner = known.length > 0 && known.every((row) => row.ownerCode === known[0]!.ownerCode);
            const fallbackOwner = onlyOwner ? known[0] : undefined;
            const documents = selection.keys.map((key) => {
              const row = query.data?.items.find((item) => item.id === String(key));
              if (row)
                return {
                  id: row.id,
                  targetLabel: row.receiptNo,
                  ownerCode: row.ownerCode,
                  ownerName: row.ownerName,
                  printable: isDocumentPrintable('inbound.list.print', row.status ?? '', row.postingState),
                  reason: printCopy.panel.documentStatus,
                };
              return {
                id: String(key),
                targetLabel: selection.rows[String(key)]?.number ?? '',
                ownerCode: fallbackOwner?.ownerCode ?? '',
                ownerName: fallbackOwner?.ownerName ?? '',
                printable: Boolean(fallbackOwner),
                reason: printCopy.panel.selectionStale,
              };
            });
            return <PrintPanelTrigger buttonKey="inbound.list.print" label="打印" testId="inbound-list-print" documents={documents} />;
          },
          extra: (
            <Link to="/inbound/new">
              <DraftBadge kind="inbound">
                <Button type="primary">登记入库</Button>
              </DraftBadge>
            </Link>
          ),
        }}
        filters={(views) => (
          <InboundListFilters state={state} viewMenu={<DocumentViewMenu model={views} state={state} />} />
        )}
        tableSummary={
          loadingSummary
            ? undefined
            : (pageRows) => ({
                __reconciliation: <InboundPageTotals rows={[...pageRows] as WebInboundRow[]} />,
              })
        }
        beforeResults={
          <>
            <InboundStatusTabs
              state={state}
              counts={query.data?.statusCounts}
              allCount={allCount}
            />
            <DocumentConditions state={state} kind="inbound" />
          </>
        }
      />
      <InboundPreview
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
