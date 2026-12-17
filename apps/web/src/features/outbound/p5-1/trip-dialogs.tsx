import { App, Form, Input, Modal } from 'antd';
import { useState } from 'react';
import type { Trip } from '@wms/contracts';
import { useSubmitLock } from '../../../components/form-protection/use-submit-lock';
import { RequestError } from '../../../components/RequestError';
import { P51_UI, p51Copy as text } from './copy';
import { useCancelTrip, useChangeTripVehicle } from './use-trips';
import { ContainerNoField } from '../../inbound/container-field';
import { SchemaNotMigratedAlert, schemaNotMigratedMessage } from '../schema-migration-error';

interface Version {
  revision: number;
  digest: string;
}

interface BaseProps {
  open: boolean;
  orderId: string;
  trip: Trip;
  version: Version;
  close: () => void;
}

export function ChangeVehicleDialog({ open, orderId, trip, version, close }: BaseProps) {
  const { message } = App.useApp();
  const [form] = Form.useForm<{ vehicleNo: string; containerNo?: string; reason?: string }>();
  const lock = useSubmitLock();
  const change = useChangeTripVehicle(orderId, trip.id);
  const migrationError = schemaNotMigratedMessage(change.error);
  async function submit() {
    try {
      const values = await form.validateFields();
      if (values.vehicleNo.trim() === trip.vehicleNo) {
        void message.warning(text.vehicleSame);
        return;
      }
      await lock.run(async () => {
        await change.mutateAsync({
          ...version,
          vehicleNo: values.vehicleNo.trim(),
          containerNo: values.containerNo?.trim() || null,
          reason: values.reason?.trim() || null,
        });
        message.success(text.vehicleChanged);
        close();
      });
    } catch {
      /* 表单校验或接口失败：错误由表单/RequestError 呈现。 */
    }
  }
  return (
    <Modal
      open={open}
      title={text.vehicleDialogTitle}
      width={P51_UI.modalWidth}
      onCancel={close}
      onOk={() => void submit()}
      okText={lock.text(text.vehicleConfirm)}
      cancelText={text.back}
      okButtonProps={lock.button}
      cancelButtonProps={{ disabled: lock.busy }}
      destroyOnHidden
      data-testid="trip-vehicle-dialog"
    >
      <p>{text.vehicleDialogHint}</p>
      <Form form={form} layout="vertical" initialValues={{ vehicleNo: trip.vehicleNo }} disabled={lock.busy}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 'var(--wms-space-16, 16px)' }}>
          <Form.Item
            name="vehicleNo"
            label={text.vehicleLabel}
            rules={[{ required: true, whitespace: true, message: text.vehicleRequired }]}
          >
            <Input placeholder={text.vehiclePlaceholder} maxLength={32} />
          </Form.Item>
          <ContainerNoField label={text.containerField} placeholder={text.containerHint} />
        </div>
        <Form.Item name="reason" label={text.vehicleReason}>
          <Input placeholder={text.vehicleReasonPlaceholder} maxLength={P51_UI.reasonMax} />
        </Form.Item>
      </Form>
      {migrationError ? (
        <SchemaNotMigratedAlert error={change.error} />
      ) : (
        change.error && <RequestError error={change.error} />
      )}
    </Modal>
  );
}

export function CancelTripDialog({ open, orderId, trip, version, close }: BaseProps) {
  const { message } = App.useApp();
  const [form] = Form.useForm<{ reason: string }>();
  const lock = useSubmitLock();
  const cancel = useCancelTrip(orderId, trip.id);
  async function submit() {
    try {
      const values = await form.validateFields();
      await lock.run(async () => {
        await cancel.mutateAsync({ ...version, reason: values.reason.trim() });
        message.success(text.tripCancelled);
        close();
      });
    } catch {
      /* 错误由表单/RequestError 呈现。 */
    }
  }
  return (
    <Modal
      open={open}
      title={text.cancelDialogTitle}
      width={P51_UI.modalWidth}
      onCancel={close}
      onOk={() => void submit()}
      okText={lock.text(text.cancelConfirm)}
      cancelText={text.back}
      okButtonProps={{ ...lock.button, danger: true }}
      cancelButtonProps={{ disabled: lock.busy }}
      destroyOnHidden
      data-testid="trip-cancel-dialog"
    >
      <p>{text.cancelDialogHint}</p>
      <Form form={form} layout="vertical" disabled={lock.busy}>
        <Form.Item
          name="reason"
          label={text.cancelReason}
          rules={[{ required: true, whitespace: true, message: text.cancelReasonRequired }]}
        >
          <Input placeholder={text.cancelReasonPlaceholder} maxLength={P51_UI.reasonMax} />
        </Form.Item>
      </Form>
      {cancel.error && <RequestError error={cancel.error} />}
    </Modal>
  );
}

export function useTripDialogs() {
  const [vehicle, setVehicle] = useState(false);
  const [cancel, setCancel] = useState(false);
  return { vehicle, setVehicle, cancel, setCancel };
}
