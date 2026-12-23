import { App, AutoComplete, Drawer, Form } from 'antd';
import { ProForm } from '@ant-design/pro-components';
import { ROUGH_LOCATION_MAX, roughLocationCopy as copy } from '@wms/contracts';
import { useSubmitLock } from '../../../components/form-protection/use-submit-lock';
import { useFormDraft } from '../../../components/form-protection/use-form-draft';
import { useFormErrors } from '../../../components/use-form-errors';
import { RequestError } from '../../../components/RequestError';
import { useUpdateRoughLocation, useRoughLocationOptions } from './use-rough-location';
import type { RoughLocationTarget } from './types';
import { gramsToKilograms } from '../../document-lines/measure-format';

interface Values {
  roughArea?: string;
  packagingTrait?: string;
}

function targetLabel(target: RoughLocationTarget): string {
  if (target.layer === 'aggregate') return `${target.productName} · 按包数和吨数登记`;
  const bucket = target.bucket;
  const key = bucket
    ? [bucket.batchNo ?? '未分批', bucket.grade ?? '未分级', `${gramsToKilograms(bucket.pieceWeightGrams).toFixed(1)} kg`]
    : [];
  return `${target.productName} · 按件重登记（${key.join(' / ')}）`;
}

export function RoughLocationDrawer({ target, onClose }: { target: RoughLocationTarget; onClose: () => void }) {
  const [form] = Form.useForm<Values>();
  const draft = useFormDraft(
    form,
    'stock-rough-location',
    [
      target.layer,
      target.warehouseCode,
      target.ownerCode,
      target.productCode,
      target.bucket?.batchId ?? '',
      target.bucket?.grade ?? '',
      target.bucket?.pieceWeightGrams ?? '',
    ].join(':'),
  );
  const lock = useSubmitLock();
  const update = useUpdateRoughLocation();
  const options = useRoughLocationOptions(target.warehouseCode);
  const { message } = App.useApp();
  useFormErrors(update.error, form);
  async function submit(values: Values) {
    try {
      await update.mutateAsync({
        layer: target.layer,
        warehouseCode: target.warehouseCode,
        ownerCode: target.ownerCode,
        productCode: target.productCode,
        ...(target.bucket
          ? {
              bucket: {
                batchId: target.bucket.batchId,
                grade: target.bucket.grade,
                pieceWeightGrams: target.bucket.pieceWeightGrams,
              },
            }
          : {}),
        roughArea: values.roughArea?.trim() || null,
        packagingTrait: values.packagingTrait?.trim() || null,
      });
      draft.saved();
      message.success('粗位置已更新');
      onClose();
      return true;
    } catch {
      return false;
    }
  }
  return (
    <Drawer
      open
      title={copy.update}
      size={520}
      onClose={lock.busy || update.isPending ? undefined : () => void draft.leave(onClose)}
      closable={{ disabled: lock.busy || update.isPending }}
      mask={{ closable: false }}
      keyboard={!lock.busy && !update.isPending}
    >
      <p data-testid="rough-location-target">{targetLabel(target)}</p>
      <p>{copy.hint}</p>
      {update.error && (
        <RequestError type="error" error={update.error} description="已填内容保留，核对后可直接重试。" />
      )}
      <ProForm<Values>
        form={form}
        layout="vertical"
        onValuesChange={draft.change}
        onFinish={(values) => lock.run(() => submit(values))}
        loading={lock.busy || update.isPending}
        disabled={lock.busy || update.isPending}
        initialValues={{
          roughArea: target.roughArea ?? '',
          packagingTrait: target.packagingTrait ?? '',
        }}
        submitter={{
          submitButtonProps: lock.button,
          resetButtonProps: false,
          searchConfig: { submitText: lock.text('保存粗位置') },
        }}
      >
        <Form.Item
          name="roughArea"
          label={copy.area}
          rules={[{ max: ROUGH_LOCATION_MAX, message: copy.invalid }]}
        >
          <AutoComplete
            allowClear
            options={(options.data?.areas ?? []).map((value) => ({ value }))}
            placeholder="如 A 区 / 东侧"
            filterOption={(input, option) =>
              String(option?.value ?? '')
                .toLowerCase()
                .includes(input.trim().toLowerCase())
            }
          />
        </Form.Item>
        <Form.Item
          name="packagingTrait"
          label={copy.packagingTrait}
          rules={[{ max: ROUGH_LOCATION_MAX, message: copy.invalid }]}
        >
          <AutoComplete
            allowClear
            options={(options.data?.traits ?? []).map((value) => ({ value }))}
            placeholder="如 托盘 / 编织袋"
            filterOption={(input, option) =>
              String(option?.value ?? '')
                .toLowerCase()
                .includes(input.trim().toLowerCase())
            }
          />
        </Form.Item>
      </ProForm>
    </Drawer>
  );
}
