import { useState } from 'react';
import { Alert, Button, Drawer, Form, Space, Typography } from 'antd';
import { ProDescriptions, ProForm, ProFormDigit } from '@ant-design/pro-components';
import { cycleCountLineSchema, type CycleCountLine } from '@wms/contracts';
import { useSubmitLock } from '../../components/form-protection/use-submit-lock';
import { useFormDraft } from '../../components/form-protection/use-form-draft';
import { useFormErrors } from '../../components/use-form-errors';
import { RequestError } from '../../components/RequestError';
import { request } from '../../api/client';
import { gramsToKilograms } from '../document-lines/measure-format';
import { cycleLineKeyPath, useSaveCycleBucketReading } from './keys';
import { cyclePageCopy as copy } from './copy';

export function CycleBucketReadingDrawer({
  id,
  line,
  onClose,
  onSaved,
}: {
  id: string;
  line: CycleCountLine;
  onClose: () => void;
  onSaved?: (advance: boolean) => void;
}) {
  const bucket = line.bucket;
  const [current, setCurrent] = useState(line);
  const [refreshError, setRefreshError] = useState<unknown>(null);
  const [form] = Form.useForm<{ pieces: number }>();
  const draft = useFormDraft(
    form,
    'cycle-count-bucket-reading',
    `${id}:${line.productCode}:${bucket?.batchId ?? ''}:${bucket?.grade ?? ''}:${bucket?.pieceWeightGrams ?? ''}`,
  );
  const lock = useSubmitLock();
  const save = useSaveCycleBucketReading();
  useFormErrors(save.error, form);
  if (!bucket) return null;
  const piecesValue = Form.useWatch('pieces', form);
  async function refresh() {
    try {
      setCurrent(await request(cycleLineKeyPath(id, line), cycleCountLineSchema));
      setRefreshError(null);
      save.reset();
    } catch (error) {
      // 刷新失败时保留输入；只更新“已保存值/版本”基准。
      setRefreshError(error);
    }
  }
  async function submit(values: { pieces: number }, advance = false) {
    try {
      await save.mutateAsync({
        id,
        input: {
          ownerCode: line.ownerCode,
          productCode: line.productCode,
          batchId: bucket!.batchId,
          grade: bucket!.grade,
          pieceWeightGrams: bucket!.pieceWeightGrams,
          pieces: Number(values.pieces),
          expectedRevision: current.revision,
        },
      });
      draft.saved();
      if (advance && onSaved) onSaved(true);
      else onClose();
      return true;
    } catch {
      return false;
    }
  }
  return (
    <Drawer
      open
      title={copy.reading.bucketTitle(line.productName)}
      size={520}
      onClose={lock.busy || save.isPending ? undefined : () => void draft.leave(onClose)}
      closable={{ disabled: lock.busy || save.isPending }}
      mask={{ closable: false }}
      keyboard={!lock.busy && !save.isPending}
    >
      <ProDescriptions
        column={1}
        title={copy.reading.bucketKey}
        dataSource={bucket}
        columns={[
          { title: '货主', render: () => line.ownerName },
          { title: '批号', render: () => bucket.batchNo ?? '未分批' },
          { title: '等级', render: () => bucket.grade ?? '未分级' },
          {
            title: '具体件重',
            render: () => `${gramsToKilograms(bucket.pieceWeightGrams).toFixed(1)} kg`,
          },
          { title: '系统件数', render: () => current.snapshot.packages },
        ]}
      />
      <p>
        {copy.reading.saved}：{current.actual ? `${current.actual.packages} 件` : '未录入'}
      </p>
      <Typography.Text type="secondary">
        {copy.detail.bucketTonnesReadonly}：
        <Typography.Text data-testid="cycle-bucket-tonnes" strong>
          {piecesValue === undefined || piecesValue === null
            ? '—'
            : `${((Number(piecesValue) * bucket.pieceWeightGrams) / 1_000_000).toFixed(4)} 吨`}
        </Typography.Text>{' '}
        {copy.detail.bucketTonnesHint}
      </Typography.Text>
      {piecesValue !== undefined && piecesValue !== null && (
        <div data-testid="cycle-bucket-delta-hint">
          <Alert
            type="info"
            showIcon
            title={`与账面相差 ${Number(piecesValue) - current.snapshot.packages} 件 / ${(((Number(piecesValue) - current.snapshot.packages) * bucket.pieceWeightGrams) / 1_000_000).toFixed(4)} 吨`}
          />
        </div>
      )}
      <Alert type="info" showIcon title={copy.detail.bucketLineHint} />
      {save.error && (
        <RequestError
          error={save.error}
          description={copy.reading.staleHint}
          action={<Button onClick={() => void refresh()}>{copy.reading.refresh}</Button>}
        />
      )}
      {refreshError !== null && (
        <RequestError
          error={refreshError}
          description={copy.reading.refreshFailed}
          action={<Button onClick={() => void refresh()}>{copy.reading.refresh}</Button>}
        />
      )}
      <ProForm<{ pieces: number }>
        form={form}
        onValuesChange={draft.change}
        onFinish={(values) => lock.run(() => submit(values))}
        loading={lock.busy || save.isPending}
        disabled={lock.busy || save.isPending}
        initialValues={current.actual ? { pieces: current.actual.packages } : {}}
        submitter={{
          submitButtonProps: lock.button,
          resetButtonProps: false,
          searchConfig: { submitText: lock.text('保存实盘') },
          render: (_, dom) => (
            <Space key="submitter" size={8}>
              {dom}
              <Button
                key="advance"
                disabled={lock.busy || save.isPending}
                onClick={() =>
                  void form
                    .validateFields()
                    .then((values) => lock.run(() => submit(values, true)))
                    .catch(() => undefined)
                }
              >
                {copy.reading.saveAndNext}
              </Button>
            </Space>
          ),
        }}
      >
        <ProFormDigit
          name="pieces"
          label={copy.reading.pieces}
          rules={[{ required: true, message: copy.reading.piecesRequired }]}
          fieldProps={{ min: 0, max: 2_147_483_647, precision: 0, autoFocus: true }}
        />
      </ProForm>
    </Drawer>
  );
}
