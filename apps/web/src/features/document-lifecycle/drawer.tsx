import { useSubmitLock } from '../../components/form-protection/use-submit-lock';
import { useFormErrors } from '../../components/use-form-errors';
import { useFormDraft } from '../../components/form-protection/use-form-draft';
import { errorMessage } from '../../api/errors';
import { useRef, useState } from 'react';
import dayjs from 'dayjs';
import { Form, Alert, Button, Drawer, Space } from 'antd';
import { ProForm, ProFormTextArea } from '@ant-design/pro-components';
import { lifecyclePreviewSchema, type LifecyclePreview } from '@wms/contracts';
import { request } from '../../api/client';
import { BookingDateField, type BookingDateValues } from '../business-date/booking-date-field';
import { CompensationPreview } from './preview';
import { useCloseDocument } from './use-close-document';

type Values = BookingDateValues & { reason: string };

export function LifecycleDrawer({ initial, onClose }: { initial: LifecyclePreview; onClose: () => void }) {
  const [preview, setPreview] = useState(initial),
    [refreshError, setRefreshError] = useState('');
  const { mutateAsync: closeDocument, isPending: isClosing, error: closeError } = useCloseDocument();
  const [form] = Form.useForm<Values>();
  const draft = useFormDraft(form, `lifecycle-${initial.kind}-${initial.action}`, initial.id);
  const dateTouched = useRef(false);
  const lock = useSubmitLock();
  useFormErrors(closeError, form);
  async function refresh() {
    try {
      const next = await request(`/${initial.kind}/${initial.id}/lifecycle`, lifecyclePreviewSchema);
      setPreview(next);
      setRefreshError('');
      // 预览刷新后若用户未改日期，默认值跟随新的原业务日；已改选则保留用户选择。
      if (!dateTouched.current)
        form.setFieldValue(
          'effectiveBusinessDate',
          next.effectiveBusinessDate ? dayjs(next.effectiveBusinessDate) : undefined,
        );
    } catch (error) {
      setRefreshError(errorMessage(error));
    }
  }
  async function submit(values: Values) {
    const picked = values.effectiveBusinessDate?.format('YYYY-MM-DD');
    try {
      await closeDocument({
        preview,
        reason: values.reason,
        // 未改选时不显式传日期，服务端按原流水/原单据业务日归集（审计 basis=original_journal）。
        effectiveBusinessDate: picked && picked !== preview.effectiveBusinessDate ? picked : undefined,
      });
      draft.saved();
      onClose();
      return true;
    } catch {
      return false;
    }
  }
  const reverse = preview.action === 'reverse';
  return (
    <Drawer
      open
      title={`${initial.action === 'reverse' ? '撤销误确认' : '作废未入账单据'} · ${initial.number}`}
      size={560}
      onClose={isClosing ? undefined : () => void draft.leave(onClose)}
      mask={{ closable: false }}
      keyboard={!isClosing}
    >
      <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
        <CompensationPreview preview={preview} />
        {(closeError || refreshError) && (
          <Alert
            type="error"
            showIcon
            title={refreshError || closeError?.message}
            description="原因与原请求已保留。网络失败可重试；数据变化时请刷新预览，核对后再提交。"
            action={
              <Button disabled={lock.busy || isClosing} onClick={() => void refresh()}>
                刷新预览
              </Button>
            }
          />
        )}
        <ProForm<Values>
          form={form}
          initialValues={{
            effectiveBusinessDate: preview.effectiveBusinessDate ? dayjs(preview.effectiveBusinessDate) : undefined,
          }}
          onValuesChange={(changed) => {
            if ('effectiveBusinessDate' in changed) dateTouched.current = true;
            draft.change();
          }}
          onFinish={(values) => lock.run(() => submit(values))}
          disabled={lock.busy || isClosing}
          submitter={{
            resetButtonProps: false,
            searchConfig: { submitText: lock.text(initial.action === 'reverse' ? '确认撤销入账' : '确认作废') },
            submitButtonProps: {
              ...lock.button,
              type: 'default',
              danger: true,
              disabled: lock.busy || !preview.allowed || preview.action !== initial.action,
            },
          }}
        >
          {reverse && (
            <BookingDateField
              originalDates={preview.originalEffectiveDates}
              scope="reverse"
              disabled={lock.busy || isClosing}
            />
          )}
          <ProFormTextArea
            name="reason"
            label={initial.action === 'reverse' ? '误确认原因' : '作废原因'}
            rules={[{ required: true, whitespace: true, message: '请填写原因，便于事后核对' }, { max: 500 }]}
            fieldProps={{ maxLength: 500, showCount: true, autoSize: { minRows: 3, maxRows: 6 } }}
          />
        </ProForm>
      </Space>
    </Drawer>
  );
}
