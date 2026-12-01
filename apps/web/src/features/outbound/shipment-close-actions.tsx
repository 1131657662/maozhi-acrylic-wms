import { useState } from 'react';
import { Button, Flex, Tooltip, Typography } from 'antd';
import type { ShipmentList } from '@wms/contracts';
import { useLockedConfirm } from '../../components/form-protection/use-locked-confirm';
import { RequestError } from '../../components/RequestError';
import { useIsAdmin } from '../auth/role-gate';
import { useCompleteShipment } from './use-complete-shipment';
import { ShortCloseDialog } from './short-close-dialog';
import { shipmentCopy as text } from './shipment-copy';

export function ShipmentCloseActions({ id, number, data }: { id: string; number: string; data: ShipmentList }) {
  const admin = useIsAdmin();
  const [shortSnapshot, setShortSnapshot] = useState<ShipmentList | null>(null);
  const modal = useLockedConfirm();
  const { mutateAsync: complete, error: completeError } = useCompleteShipment(id);
  const hasRemaining = data.remainingPackages !== 0 || data.remainingWeightGrams !== 0;
  if (data.status !== 'partially_shipped' && data.status !== 'open') return null;
  function askComplete() {
    modal.confirm({
      title: `${text.completeTitle} · ${number}`,
      content: text.completeHint,
      okText: text.complete,
      cancelText: text.cancel,
      onOk: () => complete(data),
    });
  }
  return (
    <>
      <Flex wrap align="center" gap="small">
        <Tooltip trigger={['hover', 'focus']} title={hasRemaining ? text.pendingHint : undefined}>
          <span tabIndex={hasRemaining ? 0 : undefined}>
            <Button disabled={hasRemaining || modal.busy || !!shortSnapshot} onClick={askComplete}>
              {text.complete}
            </Button>
          </span>
        </Tooltip>
        {hasRemaining && <Typography.Text type="secondary">{text.pendingHint}</Typography.Text>}
        {/* 短关（提前关单）会造成少发结案，仅管理员可操作；完成发货仍是仓管作业。 */}
        {admin && data.status === 'partially_shipped' && (
          <div>
            <Button danger disabled={modal.busy} onClick={() => setShortSnapshot(data)}>
              {text.short}
            </Button>
          </div>
        )}
        {completeError && <RequestError error={completeError} />}
      </Flex>
      {shortSnapshot && (
        <ShortCloseDialog id={id} number={number} snapshot={shortSnapshot} close={() => setShortSnapshot(null)} />
      )}
    </>
  );
}
