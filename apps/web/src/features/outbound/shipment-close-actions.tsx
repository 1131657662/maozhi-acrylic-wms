import { Button } from 'antd';
import type { ShipmentList } from '@wms/contracts';
import { useLockedConfirm } from '../../components/form-protection/use-locked-confirm';
import { RequestError } from '../../components/RequestError';
import { useCompleteShipment } from './use-complete-shipment';
import { shipmentCopy as text } from './shipment-copy';

/**
 * P8-D：完成发货只在待发为零时出现，是此时吸底栏的唯一主操作。
 * 待发不为零时不再渲染禁用按钮占位，改为提示继续发货/短关。
 */
export function CompleteShipmentAction({
  id,
  number,
  data,
}: {
  id: string;
  number: string;
  data: ShipmentList;
}) {
  const modal = useLockedConfirm();
  const { mutateAsync: complete, error: completeError } = useCompleteShipment(id);
  const remaining = data.remainingPackages !== 0 || data.remainingWeightGrams !== 0;
  if (remaining || !['open', 'partially_shipped'].includes(data.status)) return null;
  const askComplete = () =>
    modal.confirm({
      title: `${text.completeTitle} · ${number}`,
      content: text.completeHint,
      okText: text.complete,
      cancelText: text.cancel,
      onOk: () => complete(data),
    });
  return (
    <>
      <Button type="primary" loading={modal.busy} disabled={modal.busy} onClick={askComplete}>
        {text.complete}
      </Button>
      {completeError && <RequestError error={completeError} />}
    </>
  );
}
