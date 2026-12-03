import { useSubmitLock } from '../../components/form-protection/use-submit-lock';
import { useFormErrors } from '../../components/use-form-errors';
import { useFormDraft } from '../../components/form-protection/use-form-draft';
import { useLockedConfirm } from '../../components/form-protection/use-locked-confirm';
import { RequestError } from '../../components/RequestError';
import { useState } from 'react';
import { Form, Alert, Button, Drawer, Space } from 'antd';
import { ProDescriptions, ProForm, ProFormDigit, ProFormTextArea } from '@ant-design/pro-components';
import { stockBucketListSchema, type StockBucketRow } from '@wms/contracts';
import { request } from '../../api/client';
import { gramsToKilograms } from '../document-lines/measure-format';
import { bucketCopy as copy, signedBucketDelta as signed } from './bucket-copy';
import { useAdjustBucket } from './use-adjust-bucket';

interface Values {
  piecesDelta: number;
  reason: string;
}

function draftKey(row: StockBucketRow): string {
  return [row.warehouseCode, row.ownerCode, row.productCode, row.batchId ?? '', row.grade ?? '', row.pieceWeightGrams].join(
    ':',
  );
}

export function BucketAdjustmentDrawer({ row, onClose }: { row: StockBucketRow; onClose: () => void }) {
  const [before, setBefore] = useState(row.pieces);
  const [reloadError, setReloadError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const adjust = useAdjustBucket();
  const [form] = Form.useForm<Values>();
  const draft = useFormDraft(form, 'stock-bucket-adjust', draftKey(row));
  const lock = useSubmitLock();
  const confirm = useLockedConfirm();
  useFormErrors(adjust.error, form);
  const delta = Form.useWatch('piecesDelta', form) ?? 0;
  const after = before + delta;
  const kg = `${gramsToKilograms(row.pieceWeightGrams).toFixed(1)} kg`;

  async function refresh() {
    setRefreshing(true);
    const params = new URLSearchParams({
      page: '1',
      pageSize: '200',
      owner: row.ownerCode,
      warehouse: row.warehouseCode,
      productCode: row.productCode,
      pieceWeightGrams: String(row.pieceWeightGrams),
      sortBy: 'warehouseCode',
      direction: 'asc',
    });
    if (row.grade) params.set('grade', row.grade);
    if (row.batchNo) params.set('batchNo', row.batchNo);
    try {
      const data = await request(`/stock/buckets?${params}`, stockBucketListSchema);
      const latest = data.items.find((item) => item.id === row.id);
      if (!latest) {
        setReloadError('该桶已不存在或不再是实桶，不能继续调整；请关闭后刷新列表。');
        return;
      }
      setBefore(latest.pieces);
      setReloadError('');
    } catch (e) {
      setReloadError(e instanceof Error ? e.message : '当前件数读取失败，输入已保留，请重试');
    } finally {
      setRefreshing(false);
    }
  }

  async function submit(values: Values) {
    if (before + values.piecesDelta < 0) return false;
    try {
      const accepted = await confirm.confirm({
        title: copy.adjustConfirmTitle,
        content: (
          <Space orientation="vertical">
            <span>
              {copy.adjustBefore}：{before} 件
            </span>
            <span>
              {copy.adjustAfterLabel}：{after} 件
            </span>
            <span>
              {copy.adjustDeltaLabel}：{signed(values.piecesDelta)} 件
            </span>
            <span>
              {copy.adjustReason}：{values.reason}
            </span>
          </Space>
        ),
        okText: copy.adjustConfirm,
        cancelText: copy.adjustCancel,
        onOk: async () => {
          await adjust.mutateAsync({
            warehouseCode: row.warehouseCode,
            ownerCode: row.ownerCode,
            productCode: row.productCode,
            batchId: row.batchId,
            grade: row.grade,
            pieceWeightGrams: row.pieceWeightGrams,
            piecesDelta: values.piecesDelta,
            expectedPieces: before,
            reason: values.reason,
          });
          draft.saved();
        },
      });
      if (accepted) onClose();
      return false;
    } catch {
      return false;
    }
  }

  return (
    <Drawer
      open
      title={copy.adjustTitle}
      size={560}
      onClose={lock.busy || adjust.isPending ? undefined : () => void draft.leave(onClose)}
      closable={{ disabled: adjust.isPending || lock.busy || confirm.busy }}
      mask={{ closable: false }}
      keyboard={!adjust.isPending && !lock.busy && !confirm.busy}
    >
      <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
        <ProDescriptions
          column={1}
          title={copy.adjustKeyTitle}
          dataSource={row}
          columns={[
            { title: '仓库', render: () => `${row.warehouseName}（${row.warehouseCode}）` },
            { title: '货主', dataIndex: 'ownerName' },
            { title: '商品', dataIndex: 'productName' },
            { title: '型号', render: () => row.productModel ?? copy.modelMissing },
            { title: '批号', render: () => row.batchNo ?? copy.unbatched },
            { title: '等级', render: () => row.grade ?? copy.ungraded },
            { title: '具体件重', render: () => kg },
            { title: copy.adjustCurrent, render: () => <span data-testid="bucket-adjust-before">{before}</span> },
          ]}
        />
        <Alert
          type="warning"
          showIcon
          title="提交将直接调整这个桶的件数"
          description={copy.adjustHint}
        />
        {adjust.error && (
          <RequestError
            type="error"
            error={adjust.error}
            description={copy.adjustStaleHint}
            action={
              <Button onClick={() => void refresh()} loading={refreshing}>
                刷新当前件数
              </Button>
            }
          />
        )}
        {reloadError && <Alert type="error" title={reloadError} />}
        <ProForm<Values>
          form={form}
          onValuesChange={draft.change}
          onFinish={(values) => lock.run(() => submit(values))}
          disabled={lock.busy || adjust.isPending || confirm.busy}
          initialValues={{ piecesDelta: 0 }}
          submitter={{
            submitButtonProps: lock.button,
            searchConfig: { submitText: lock.text('确认调整件数') },
            resetButtonProps: false,
          }}
        >
          <ProFormDigit
            name="piecesDelta"
            label={copy.adjustDelta}
            rules={[
              { required: true },
              {
                validator: async (_, value: number) => {
                  if (!value) throw new Error('调整量不能为零');
                  if (before + value < 0) throw new Error(copy.adjustNegative);
                },
              },
            ]}
            fieldProps={{ precision: 0, min: -2147483647, max: 2147483647 }}
            extra="增加填正数，减少填负数；调整后件数不能为负。"
          />
          <Alert
            type={after < 0 ? 'error' : 'info'}
            showIcon
            title={copy.adjustPreview}
            description={
              <span data-testid="bucket-adjust-after">
                {copy.adjustAfter}：{after} 件（{copy.adjustBefore} {before} 件，{copy.adjustDeltaLabel}{' '}
                {signed(Number.isFinite(delta) ? delta : 0)} 件）
              </span>
            }
          />
          <ProFormTextArea
            name="reason"
            label={copy.adjustReason}
            rules={[{ required: true, whitespace: true, message: '请填写调整原因' }]}
            fieldProps={{ maxLength: 500, rows: 3, showCount: true }}
          />
        </ProForm>
      </Space>
    </Drawer>
  );
}
