import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Flex, Popover, Typography } from 'antd';
import { billTypeText, documentExtraCopy, type LifecyclePreview, type ShipmentList } from '@wms/contracts';
import { DateCorrectionPanel } from '../date-corrections/panel';
import { CorrectionSummaryPanel } from '../corrections/summary';
import { CorrectionDrawer } from '../corrections/drawer';
import { useOpenCorrection } from '../corrections/use-open-correction';
import { LifecycleDrawer } from '../document-lifecycle/drawer';
import { lifecycleKeys } from '../document-lifecycle/keys';
import { blockerSummary } from '../document-lifecycle/reason-copy';
import { useIsAdmin } from '../auth/role-gate';
import { formatTime } from '../../lib/format-time';
import { spacing } from '../../theme/design-tokens';
import { detailCopy as text } from '../inbound/detail-copy';
import { objectCopy as t } from './object-copy';
import { Facts } from './facts';
import { ShortCloseDialog } from './short-close-dialog';
import { shipmentCopy } from './shipment-copy';
import { OwnerCapabilityTag } from '../master-data/owner-capability';
import type { OutboundDocument } from './object-header';

type Props = { order: OutboundDocument; readOnly: boolean };
type MoreProps = Props & { data?: ShipmentList };

const MORE_ACTIONS = ['open', 'partially_shipped', 'confirmed', 'short_closed'];

/**
 * P8-D：短关/数量更正/撤销-作废统一收进「更多」，各自保留原有二次确认与资格，
 * 危险动作不与吸底主操作并排；无可用动作时不渲染入口。
 */
export function ShipmentMoreActions({ order, readOnly, data }: MoreProps) {
  const admin = useIsAdmin();
  const [open, setOpen] = useState(false);
  const [shortOpen, setShortOpen] = useState(false);
  const [closure, setClosure] = useState<LifecyclePreview | null>(null);
  const target = { kind: 'outbound' as const, id: order.id };
  const correction = useOpenCorrection(target);
  const lifecycle = useQuery(lifecycleKeys.detail('outbound', order.id));
  const status = order.status;
  if (!admin || readOnly || !MORE_ACTIONS.includes(status)) return null;
  const preview = lifecycle.data;
  const canShort = status === 'partially_shipped' && !!data;
  const canCorrect = status !== 'open' && (order.corrections?.allowed ?? false);
  const canClose = !!preview && !preview.closure && preview.blockers.length === 0;
  const actionStyle = { display: 'flex', flexDirection: 'column' as const, gap: 4, alignItems: 'flex-start' as const };
  const actions = [
    canShort ? (
      <div key="short" style={actionStyle}>
        <Button
          danger
          onClick={() => {
            setOpen(false);
            setShortOpen(true);
          }}
        >
          {shipmentCopy.short}
        </Button>
        <Typography.Text type="secondary">{shipmentCopy.moreShortHint}</Typography.Text>
      </div>
    ) : null,
    canCorrect ? (
      <div key="correct" data-testid="more-correction" style={actionStyle}>
        <Button
          loading={correction.loading}
          onClick={() => {
            setOpen(false);
            void correction.open();
          }}
        >
          {shipmentCopy.moreCorrect}
        </Button>
        <Typography.Text type="secondary">{shipmentCopy.moreCorrectHint}</Typography.Text>
      </div>
    ) : null,
    canClose ? (
      <div key="close" data-testid="more-lifecycle" style={actionStyle}>
        <Button
          danger
          onClick={() => {
            setOpen(false);
            setClosure(preview!);
          }}
        >
          {preview!.action === 'reverse' ? shipmentCopy.moreReverse : shipmentCopy.moreVoid}
        </Button>
        <Typography.Text type="secondary">
          {preview!.action === 'reverse' ? shipmentCopy.moreReverseHint : shipmentCopy.moreVoidHint}
        </Typography.Text>
      </div>
    ) : null,
  ].filter(Boolean);
  // P15-B2：阻断原因按 code 走 document-lifecycle 的共用中文映射，不直拼服务端 message
  // （message 可能带仓库/货主/商品内部标识与流水号）。
  const blocked = preview?.blockers.length ? blockerSummary(preview.blockers) : '';
  return (
    <>
      <Popover
        open={open}
        onOpenChange={setOpen}
        trigger="click"
        placement="topRight"
        title={shipmentCopy.moreTitle}
        destroyOnHidden
        getPopupContainer={(node) =>
          (node.parentElement?.closest('[data-testid="document-bottom-actions"]') as HTMLElement | null) ??
          document.body
        }
        content={
          <Flex vertical gap="small" style={{ maxWidth: 360 }}>
            {actions.length ? actions : <Typography.Text type="secondary">{shipmentCopy.moreEmpty}</Typography.Text>}
            {blocked && <Typography.Text type="secondary">{blocked}</Typography.Text>}
          </Flex>
        }
      >
        <Button autoInsertSpace={false}>{shipmentCopy.more}</Button>
      </Popover>
      {shortOpen && data && (
        <ShortCloseDialog id={order.id} number={order.orderNo} snapshot={data} close={() => setShortOpen(false)} />
      )}
      {correction.snapshot && (
        <CorrectionDrawer
          target={target}
          number={order.orderNo}
          initial={correction.snapshot}
          onClose={correction.close}
        />
      )}
      {closure && <LifecycleDrawer initial={closure} onClose={() => setClosure(null)} />}
    </>
  );
}

export function OrderLookups({ order, readOnly, tripCount = 0 }: Props & { tripCount?: number }) {
  const admin = useIsAdmin();
  const bound = order as OutboundDocument & { capabilityVersionNo?: number | null };
  const multipleTrips = tripCount >= 2;
  const dateChanged = Boolean(
    order.businessDate && order.effectiveBusinessDate && order.businessDate !== order.effectiveBusinessDate,
  );
  const fields = [
    [t.owner, order.ownerName ?? '历史未记录'],
    [t.customer, order.customerName],
    [t.warehouse, order.warehouseName],
    [t.plate, order.vehicleNo],
    [t.date, order.effectiveBusinessDate ?? order.businessDate ?? t.noDate],
    ...(dateChanged ? [[t.originalDate, order.businessDate as string]] : []),
    [documentExtraCopy.billType, billTypeText('outbound', order.billType)],
    [t.planContainer, order.containerNo],
    ['收货人', order.shipToName],
    ['电话', order.shipToPhone],
    ['地址', order.shipToAddress],
    ['备注', order.memo],
    ['建单人', order.createdBy],
    ['建单时间', formatTime(order.createdAt)],
  ];
  return (
    <div className="receipt-lookups">
      {multipleTrips ? (
        <Alert
          type="info"
          showIcon
          title={t.multiTripDateHint}
          style={{ marginBottom: spacing[8] }}
          data-testid="multi-trip-date-hint"
        />
      ) : null}
      <DateCorrectionPanel
        target={{ kind: 'outbound', id: order.id }}
        readOnly={readOnly || !admin || multipleTrips}
        renderHistory={(history, content) => (
          <details>
            <summary>
              {text.changes}
              {order.corrections?.records.length
                ? ' · ' + text.quantityChanges
                : history?.records.length
                  ? ' · ' + text.dateChanges
                  : history && order.corrections
                    ? ' · ' + text.noChanges
                    : ''}
            </summary>
            {order.corrections && (
              <CorrectionSummaryPanel
                inline
                summary={order.corrections}
                number={order.orderNo}
                createdAt={order.createdAt}
              />
            )}
            {content}
          </details>
        )}
      />
      <details className="object-information">
        <summary>
          {t.metadata}
          {' · '}
          {t.fieldCount(fields.length)}
        </summary>
        <dl className="object-meta">
          {fields.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{label === t.planContainer ? value?.trim() || '—' : value || text.missing}</dd>
            </div>
          ))}
        </dl>
        <Facts order={order} />
        <div style={{ marginTop: spacing[8] }}>
          <OwnerCapabilityTag
            ownerCode={order.ownerCode}
            boundVersionNo={bound.capabilityVersionNo}
            boundVersionProvided={'capabilityVersionNo' in order}
          />
        </div>
      </details>
    </div>
  );
}
