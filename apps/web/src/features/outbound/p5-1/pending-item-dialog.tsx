import { Alert, App, Form, Input, InputNumber, Modal } from 'antd';
import { useState } from 'react';
import type { PendingItemInput } from '@wms/contracts';
import { useSubmitLock } from '../../../components/form-protection/use-submit-lock';
import { RequestError } from '../../../components/RequestError';
import { MasterSelect } from '../../master-data/select';
import type { OutboundDocument } from '../object-header';
import { p51Copy as text, P51_UI } from './copy';
import { useAddPendingItem } from './use-pending-items';

interface Props {
  open: boolean;
  order: OutboundDocument;
  tripId: string;
  close: () => void;
}

export function PendingItemDialog({ open, order, tripId, close }: Props) {
  const { message } = App.useApp();
  const [form] = Form.useForm<{
    productCode: string;
    barcode?: string;
    unitWeightKg?: number;
    pieces: number;
    batchNo?: string;
  }>();
  const [items, setItems] = useState<string | null>(null);
  const lock = useSubmitLock();
  const add = useAddPendingItem(order.id, tripId);
  async function submit() {
    setItems(null);
    try {
      const values = await form.validateFields();
      const barcode = values.barcode?.trim() || null;
      const unitWeightKg = values.unitWeightKg ?? null;
      if (!barcode && unitWeightKg == null) {
        setItems(text.pendingUnitWeightRequired);
        return;
      }
      const input: PendingItemInput = {
        productCode: values.productCode,
        barcode,
        unitWeightGrams: unitWeightKg == null ? null : Math.round(unitWeightKg * 1000),
        pieces: values.pieces ?? 1,
        batchNo: values.batchNo?.trim() || null,
        grade: null,
        measureMode: 'package_tonne',
        clientKey: crypto.randomUUID(),
        entryMethod: barcode ? 'scan' : 'manual',
      };
      await lock.run(async () => {
        await add.mutateAsync({ input });
        message.success(text.pendingAddDone);
        close();
      });
    } catch {
      /* 表单校验或接口失败：错误由表单/RequestError 呈现。 */
    }
  }
  return (
    <Modal
      open={open}
      title={text.pendingAdd}
      width={P51_UI.modalWidth}
      onCancel={close}
      onOk={() => void submit()}
      okText={lock.text(text.pendingAdd)}
      cancelText={text.back}
      okButtonProps={lock.button}
      cancelButtonProps={{ disabled: lock.busy }}
      destroyOnHidden
      data-testid="pending-item-dialog"
    >
      <Alert type="info" showIcon title={text.pendingHint} />
      <Form form={form} layout="vertical" disabled={lock.busy} initialValues={{ pieces: 1 }}>
        <Form.Item
          name="productCode"
          label={text.pendingProduct}
          rules={[{ required: true, message: text.pendingProductRequired }]}
        >
          <MasterSelect
            catalog="products"
            owner={order.ownerCode ? [order.ownerCode] : undefined}
            placeholder={text.pendingProduct}
          />
        </Form.Item>
        <Form.Item name="barcode" label={text.pendingBarcode}>
          <Input placeholder={text.pendingBarcodePlaceholder} maxLength={80} />
        </Form.Item>
        <Form.Item name="unitWeightKg" label={text.pendingUnitWeight}>
          <InputNumber min={0} precision={2} step={0.1} style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="pieces" label={text.pendingPieces}>
          <InputNumber min={1} precision={0} style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="batchNo" label={text.pendingBatchNo}>
          <Input maxLength={64} />
        </Form.Item>
      </Form>
      {items && <Alert type="warning" showIcon title={items} />}
      {add.error && <RequestError error={add.error} />}
    </Modal>
  );
}
