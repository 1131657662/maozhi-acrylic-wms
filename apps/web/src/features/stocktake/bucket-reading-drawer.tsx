import { useSubmitLock } from '../../components/form-protection/use-submit-lock';
import { useFormErrors } from '../../components/use-form-errors';
import { useFormDraft } from '../../components/form-protection/use-form-draft';
import { useState } from 'react';
import { Form, Alert, Button, Checkbox, Drawer, Space } from 'antd';
import { ProDescriptions, ProForm, ProFormDigit } from '@ant-design/pro-components';
import { publicStocktakeLinesSchema, type PublicStocktakeLine, type SaveBucketReading } from '@wms/contracts';
import { gramsToKilograms } from '../document-lines/measure-format';
import { request } from '../../api/client';
import { stocktakeBucketCopy as copy } from './bucket-copy';
import { useSaveBucketReading } from './use-save-bucket-reading';

type VisibleLine = Extract<PublicStocktakeLine, { visibility: 'visible' }>;
type BucketKey = NonNullable<VisibleLine['bucket']>;

function sameBucket(row: BucketKey, bucket: BucketKey) {
  return (
    row.ownerCode === bucket.ownerCode &&
    row.batchId === bucket.batchId &&
    row.grade === bucket.grade &&
    row.pieceWeightGrams === bucket.pieceWeightGrams
  );
}

function BucketReadingForm({
  id,
  line,
  bucket,
  onClose,
  onSaved,
}: {
  id: string;
  line: VisibleLine;
  bucket: BucketKey;
  onClose: () => void;
  onSaved?: (advance: boolean) => void;
}) {
  const [current, setCurrent] = useState<VisibleLine>(line);
  const [reloadError, setReloadError] = useState('');
  const [zeroConfirmed, setZeroConfirmed] = useState(false);
  const { mutateAsync: save, isPending: isSaving, error: saveError } = useSaveBucketReading();
  const [form] = Form.useForm();
  const draft = useFormDraft(
    form,
    'stocktake-bucket-reading',
    `${id}:${line.productCode}:${bucket.batchId ?? ''}:${bucket.grade ?? ''}:${bucket.pieceWeightGrams}`,
  );
  const lock = useSubmitLock();
  useFormErrors(saveError, form);
  const pieces = Form.useWatch('pieces', form);
  const zeroEntered = pieces !== undefined && pieces !== null && Number(pieces) === 0;

  async function refresh() {
    try {
      const data = await request(
        `/stocktakes/${id}/lines?keyword=${encodeURIComponent(line.productCode)}&pageSize=200`,
        publicStocktakeLinesSchema,
      );
      const found = data.items.find(
        (row) =>
          row.visibility === 'visible' &&
          row.productCode === line.productCode &&
          row.bucket !== undefined &&
          sameBucket(row.bucket, bucket),
      );
      if (found && found.visibility === 'visible') setCurrent(found);
      setReloadError('');
    } catch (e) {
      setReloadError(e instanceof Error ? e.message : '刷新失败，请重试');
    }
  }

  async function submit(v: { pieces: number }, advance = false) {
    try {
      const input: SaveBucketReading = {
        ownerCode: bucket.ownerCode,
        productCode: line.productCode,
        batchId: bucket.batchId,
        grade: bucket.grade,
        pieceWeightGrams: bucket.pieceWeightGrams,
        pieces: v.pieces,
        expectedRevision: current.revision,
      };
      await save({ id, input });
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
      title={copy.readingTitle(line.productName)}
      size={520}
      onClose={isSaving ? undefined : () => void draft.leave(onClose)}
      keyboard={!isSaving}
      mask={{ closable: false }}
    >
      <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
        <ProDescriptions
          column={1}
          title={copy.bucketKeyTitle}
          dataSource={bucket}
          columns={[
            { title: '货主', dataIndex: 'ownerName' },
            { title: '批号', render: () => bucket.batchNo ?? copy.unbatched },
            { title: '等级', render: () => bucket.grade ?? copy.ungraded },
            { title: '具体件重', render: () => `${gramsToKilograms(bucket.pieceWeightGrams).toFixed(1)} kg` },
            { title: copy.systemPieces, render: () => current.snapshot.packages },
          ]}
        />
        <p>
          {copy.currentSaved}：
          {current.actual ? `${current.actual.packages} 件` : copy.noReading}
        </p>
        <Alert type="info" showIcon title={copy.readingHint} />
        {(saveError || reloadError) && (
          <Alert
            type="error"
            title={reloadError || saveError?.message}
            description="输入保留。数据冲突时先刷新已保存值，核对后再重试。"
            action={<Button onClick={() => void refresh()}>刷新已保存值</Button>}
          />
        )}
        <ProForm<{ pieces: number }>
          form={form}
          onValuesChange={draft.change}
          onFinish={(values) => lock.run(() => submit(values))}
          loading={lock.busy || isSaving}
          disabled={lock.busy || isSaving}
          initialValues={line.actual ? { pieces: line.actual.packages } : {}}
          submitter={{
            submitButtonProps: { ...lock.button, disabled: lock.busy || isSaving || (zeroEntered && !zeroConfirmed) },
            resetButtonProps: false,
            searchConfig: { submitText: lock.text('保存实盘') },
            render: (_, dom) => (
              <Space key="submitter" size={8}>
                {dom}
                <Button
                  key="advance"
                  disabled={lock.busy || isSaving || (zeroEntered && !zeroConfirmed)}
                  onClick={() =>
                    void form
                      .validateFields()
                      .then((values) => lock.run(() => submit(values, true)))
                      .catch(() => undefined)
                  }
                >
                  保存并录下一行
                </Button>
              </Space>
            ),
          }}
        >
          <ProFormDigit
            name="pieces"
            label={copy.piecesLabel}
            rules={[{ required: true }]}
            fieldProps={{ min: 0, max: 2147483647, precision: 0, autoFocus: true }}
          />
        </ProForm>
        {zeroEntered && (
          <div data-testid="stocktake-bucket-zero-confirm" style={{ display: 'grid', gap: 8 }}>
            <Alert type="warning" showIcon title="请先核对该桶实盘件数为零。" />
            <Checkbox checked={zeroConfirmed} onChange={(event) => setZeroConfirmed(event.target.checked)}>
              已确认该桶现场为零
            </Checkbox>
          </div>
        )}
      </Space>
    </Drawer>
  );
}

export function BucketReadingDrawer({
  id,
  line,
  onClose,
  onSaved,
}: {
  id: string;
  line: PublicStocktakeLine;
  onClose: () => void;
  onSaved?: (advance: boolean) => void;
}) {
  if (line.visibility !== 'visible' || !line.bucket) return null;
  return <BucketReadingForm id={id} line={line} bucket={line.bucket} onClose={onClose} onSaved={onSaved} />;
}
