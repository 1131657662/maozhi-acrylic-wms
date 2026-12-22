import { useSubmitLock } from '../../components/form-protection/use-submit-lock';
import { useFormErrors } from '../../components/use-form-errors';
import { useFormDraft } from '../../components/form-protection/use-form-draft';
import { businessCopy } from '../../business-copy';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Form, Alert, Button, Checkbox, Drawer, Space, Typography } from 'antd';
import { ProForm, ProFormTextArea, ProTable, type ProColumns } from '@ant-design/pro-components';
import {
  publicStocktakePreviewSchema,
  tonnes,
  type PublicStocktakeLine,
  type PublicStocktakePreview,
} from '@wms/contracts';
import { request } from '../../api/client';
import { usePostStocktake } from './use-post-stocktake';
import { UnpostedTable } from './unposted-table';
import { stocktakeBucketCopy, signed, signedTonnes } from './bucket-copy';
import { stocktakeKeys } from './keys';
import { stocktakePageCopy as copy } from './copy';
import { isInternalProductCode } from '../../lib/product-label';

type VisibleLine = Extract<PublicStocktakeLine, { visibility: 'visible' }>;

const changedRows = (rows: PublicStocktakeLine[]): VisibleLine[] =>
  rows.filter((row): row is VisibleLine => row.visibility === 'visible');

function ChangedLines({ id, bucket }: { id: string; bucket: boolean }) {
  const query = useQuery(stocktakeKeys.lines(id, { page: '1', pageSize: '200', filter: 'changed' }));
  const rows = changedRows(query.data?.items ?? []);
  const columns: ProColumns<VisibleLine>[] = bucket
    ? [
        {
          key: 'product',
          title: '商品',
          width: 240,
          render: (_, row) => (
            <span>
              {row.productName}
              <br />
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                {row.productModel ?? (isInternalProductCode(row.productCode) ? '—' : row.productCode)}
              </Typography.Text>
            </span>
          ),
        },
        { key: 'actual', title: '实盘件数', width: 90, align: 'right', render: (_, row) => row.actual?.packages ?? '—' },
        {
          key: 'delta',
          title: '差异件数',
          width: 90,
          align: 'right',
          render: (_, row) => (row.packagesDelta === null ? '—' : signed(row.packagesDelta)),
        },
        {
          key: 'tonnes',
          title: '折吨',
          width: 110,
          align: 'right',
          render: (_, row) => (row.actual ? tonnes(row.actual.weightGrams) : '—'),
        },
      ]
    : [
        {
          key: 'product',
          title: '商品',
          width: 240,
          render: (_, row) => (
            <span>
              {row.productName}
              <br />
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                {isInternalProductCode(row.productCode) ? '—' : row.productCode}
              </Typography.Text>
            </span>
          ),
        },
        {
          key: 'actual',
          title: '实盘',
          width: 150,
          align: 'right',
          render: (_, row) => (row.actual ? `${row.actual.packages} 包 / ${tonnes(row.actual.weightGrams)} 吨` : '—'),
        },
        {
          key: 'delta',
          title: '差异',
          width: 170,
          align: 'right',
          render: (_, row) =>
            row.weightDeltaGrams === null
              ? '—'
              : `${signed(row.packagesDelta ?? 0)} 包 / ${tonnes(row.weightDeltaGrams)} 吨`,
        },
      ];
  return (
    <div data-testid="stocktake-post-changed">
      <ProTable<VisibleLine>
        rowKey={(row) =>
          JSON.stringify([row.productCode, row.bucket?.ownerCode, row.bucket?.batchId, row.bucket?.grade])
        }
        headerTitle={bucket ? copy.postPreview.bucketChangedTitle : copy.postPreview.changedTitle}
        dataSource={rows}
        loading={query.isFetching}
        search={false}
        options={false}
        size="small"
        tableLayout="fixed"
        scroll={{ x: 520 }}
        pagination={{ pageSize: 5, showSizeChanger: false }}
        locale={{ emptyText: copy.postPreview.noChanged }}
        columns={columns}
      />
      {(query.data?.total ?? 0) > 200 && (
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {copy.postPreview.truncated(query.data?.total ?? 0)}
        </Typography.Text>
      )}
    </div>
  );
}

export function StocktakePostDrawer({
  initial,
  onClose,
  onViewUnrecorded,
}: {
  initial: PublicStocktakePreview;
  onClose: () => void;
  onViewUnrecorded?: () => void;
}) {
  const [preview, setPreview] = useState(initial),
    [ackToken, setAckToken] = useState(''),
    [refreshError, setRefreshError] = useState('');
  const { mutateAsync: post, isPending: isPosting, error: postError } = usePostStocktake();
  const [form] = Form.useForm();
  const draft = useFormDraft(form, `stocktake-post`, initial.stocktake.id);
  const lock = useSubmitLock();
  useFormErrors(postError, form);
  const acknowledged = ackToken === preview.token,
    take = preview.stocktake,
    bucket = take.inventoryLayer === 'bucket';
  const incomplete = preview.blockers.find((blocker) => blocker.code === 'STOCKTAKE_INCOMPLETE');
  async function refresh() {
    try {
      setPreview(await request(`/stocktakes/${take.id}/preview`, publicStocktakePreviewSchema));
      setRefreshError('');
    } catch (e) {
      setRefreshError(e instanceof Error ? e.message : '刷新失败');
    }
  }
  async function submit(v: { reason: string }) {
    try {
      await post({
        id: take.id,
        input: { reason: v.reason.trim(), expectedToken: preview.token, acknowledgeSnapshotBasis: acknowledged },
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
      title={`人工核对并更新库存 · ${take.number}`}
      size={960}
      maxSize={1100}
      mask={{ closable: false }}
      keyboard={!isPosting}
      onClose={isPosting ? undefined : () => void draft.leave(onClose)}
    >
      <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
        <Alert
          type="info"
          showIcon
          title={
            bucket
              ? stocktakeBucketCopy.postSummary(take.changedCount, take.packagesDelta, take.weightDeltaGrams)
              : `差异 ${take.changedCount} 行：${signedTonnes(take.weightDeltaGrams)} 吨 / ${signed(take.packagesDelta)} 包`
          }
          description={
            bucket
              ? stocktakeBucketCopy.postDescription(take.recordedCount, take.lineCount)
              : `已录 ${take.recordedCount}/${take.lineCount} 行。差异始终按盘点开始时库存计算；包数与吨数分别核对。零差异也需人工完成，不写零变化流水。`
          }
        />
        <ChangedLines id={take.id} bucket={bucket} />
        {preview.blockers.map((b) => (
          <Alert
            key={b.code}
            type="error"
            showIcon
            title={b.message}
            action={
              b.code === 'STOCKTAKE_INCOMPLETE' && onViewUnrecorded ? (
                <Button size="small" onClick={onViewUnrecorded}>
                  {copy.postPreview.viewUnrecorded}
                </Button>
              ) : undefined
            }
          />
        ))}
        {incomplete && (
          <Alert
            type="warning"
            showIcon
            title={copy.postPreview.unrecordedBlocker}
            description="未录不等于零；补齐全部行后才能更新库存，筛选不会缩小本次更新范围。"
          />
        )}
        <UnpostedTable rows={preview.unposted} />
        {preview.unposted.length > 0 && (
          <Alert
            type="warning"
            showIcon
            title="还有收发记录未入账。请先核对未入账清单和盘点开始时的库存，再决定是否按实盘结果更新库存。"
            description={businessCopy.stocktakePostDrawer1}
          />
        )}
        {preview.unposted.length > 0 && (
          <Checkbox
            checked={acknowledged}
            disabled={lock.busy || isPosting}
            onChange={(e) => setAckToken(e.target.checked ? preview.token : '')}
          >
            {businessCopy.stocktakePostDrawer2}
          </Checkbox>
        )}
        {(postError || refreshError) && (
          <Alert
            type="error"
            title={refreshError || postError?.message}
            description="请先查看盘点单状态。若仍在盘点，请刷新差异预览，核对明细和实盘数量。"
          />
        )}
        <Button onClick={() => void refresh()} disabled={lock.busy || isPosting}>
          刷新差异预览
        </Button>
        <ProForm<{ reason: string }>
          form={form}
          onValuesChange={draft.change}
          onFinish={(values) => lock.run(() => submit(values))}
          loading={lock.busy || isPosting}
          disabled={lock.busy || isPosting}
          submitter={false}
        >
          <ProFormTextArea
            name="reason"
            label="更新库存原因"
            rules={[{ required: true, whitespace: true, message: '请填写更新库存原因' }]}
            fieldProps={{ maxLength: 500, rows: 3 }}
          />
          <Button
            type="primary"
            htmlType="submit"
            aria-label="人工确认并更新库存"
            aria-busy={isPosting}
            loading={lock.busy || isPosting}
            disabled={lock.busy || preview.blockers.length > 0 || (preview.unposted.length > 0 && !acknowledged)}
          >
            {lock.text('人工确认并更新库存')}
          </Button>
        </ProForm>
      </Space>
    </Drawer>
  );
}
