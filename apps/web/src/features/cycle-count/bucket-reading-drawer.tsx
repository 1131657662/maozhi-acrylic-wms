import { useState } from 'react';
import { Alert, Button, Drawer, Form } from 'antd';
import { ProDescriptions, ProForm, ProFormDigit } from '@ant-design/pro-components';
import { cycleCountLinesSchema, type CycleCountLine } from '@wms/contracts';
import { useSubmitLock } from '../../components/form-protection/use-submit-lock';
import { useFormDraft } from '../../components/form-protection/use-form-draft';
import { useFormErrors } from '../../components/use-form-errors';
import { RequestError } from '../../components/RequestError';
import { request } from '../../api/client';
import { gramsToKilograms } from '../document-lines/measure-format';
import { useSaveCycleBucketReading } from './keys';
import { cyclePageCopy as copy } from './copy';

function sameBucket(a: NonNullable<CycleCountLine['bucket']>, b: NonNullable<CycleCountLine['bucket']>) {
  return (
    a.batchId === b.batchId && a.grade === b.grade && a.pieceWeightGrams === b.pieceWeightGrams
  );
}

export function CycleBucketReadingDrawer({
  id,
  line,
  onClose,
}: {
  id: string;
  line: CycleCountLine;
  onClose: () => void;
}) {
  const bucket = line.bucket;
  const [current, setCurrent] = useState(line);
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
  async function refresh() {
    try {
      const data = await request(
        `/cycle-counts/${id}/lines?keyword=${encodeURIComponent(line.productCode)}&pageSize=100`,
        cycleCountLinesSchema,
      );
      const found = data.items.find(
        (row) =>
          row.ownerCode === line.ownerCode &&
          row.productCode === line.productCode &&
          row.bucket !== undefined &&
          sameBucket(row.bucket, bucket!),
      );
      if (found) setCurrent(found);
    } catch {
      // 刷新失败时保留输入；保存时会再次校验行版本。
    }
  }
  async function submit(values: { pieces: number }) {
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
      onClose();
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
      <Alert type="info" showIcon title={copy.detail.bucketLineHint} />
      {save.error && (
        <RequestError
          error={save.error}
          description={copy.reading.staleHint}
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
