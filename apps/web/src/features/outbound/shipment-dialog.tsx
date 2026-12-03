import { ApiError } from '../../api/client';
import { Alert, Button, Form, Modal } from 'antd';
import type { ActualQuantity, ShipmentList } from '@wms/contracts';
import { useSubmitLock } from '../../components/form-protection/use-submit-lock';
import { useFormErrors } from '../../components/use-form-errors';
import { RequestError } from '../../components/RequestError';
import { ActualConfirmContent } from './actual-confirm-content';
import { useConfirm } from './use-confirm';
import { shipmentCopy as text, SHIPMENT_UI as ui } from './shipment-copy';

interface Props {
  open: boolean;
  id: string;
  data: ShipmentList;
  lines: ActualQuantity[];
  saved: () => void;
  awaitingResult: boolean;
  stale: boolean;
  trackResult: (pending: boolean) => void;
  /** P3-3b2a：本单是否含按件重行（含则 409 提示可用量/单据已变化）。 */
  hasBuckets: boolean;
  refreshBuckets: () => void;
  close: () => void;
}
interface Reasons {
  vehicleNo: string;
}

export function ShipmentDialog({
  open,
  id,
  data,
  lines,
  saved,
  close,
  awaitingResult,
  stale,
  trackResult,
  hasBuckets,
  refreshBuckets,
}: Props) {
  const [form] = Form.useForm<Reasons>();
  const lock = useSubmitLock();
  const { mutateAsync: confirm, error: confirmError, reset } = useConfirm(saved);
  useFormErrors(confirmError, form);
  const bucketConflict = hasBuckets && confirmError instanceof ApiError && confirmError.status === 409;
  async function submit() {
    try {
      await lock.run(async () => {
        const values = await form.validateFields();
        trackResult(true);
        await confirm({
          id,
          input: {
            revision: data.revision,
            digest: data.digest,
            vehicleNo: values.vehicleNo,
            lines,
          },
        });
      });
    } catch (error) {
      if (error instanceof ApiError && error.status >= 400 && error.status < 500) trackResult(false);
    }
  }
  return (
    <Modal
      open={open}
      title={text.review}
      width={ui.modalWidth}
      onCancel={close}
      onOk={() => void submit()}
      okText={lock.text(text.confirm)}
      okButtonProps={{
        ...lock.button,
        disabled: lock.busy || (stale && !awaitingResult),
        'aria-label': lock.text(text.confirm),
        'aria-busy': lock.busy,
      }}
      cancelText={text.cancel}
      cancelButtonProps={{ disabled: lock.busy }}
      keyboard={!lock.busy}
      closable={!lock.busy}
      mask={{ closable: false }}
    >
      <Form
        form={form}
        layout="vertical"
        disabled={lock.busy || awaitingResult}
        initialValues={{ vehicleNo: data.vehicleNo }}
        onValuesChange={reset}
      >
        <ActualConfirmContent data={data} lines={lines} />
        {bucketConflict ? (
          <Alert
            type="warning"
            showIcon
            title={text.bucketConflict}
            action={
              <Button onClick={refreshBuckets} disabled={lock.busy}>
                {text.bucketRefresh}
              </Button>
            }
          />
        ) : (
          confirmError && <RequestError error={confirmError} />
        )}
      </Form>
    </Modal>
  );
}
