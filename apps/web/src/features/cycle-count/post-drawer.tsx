import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Drawer, Form, Typography } from 'antd';
import { ProForm, ProFormTextArea, ProTable, type ProColumns } from '@ant-design/pro-components';
import { cycleCountPreviewSchema, tonnes, type CycleCountLine, type CycleCountPreview } from '@wms/contracts';
import { useSubmitLock } from '../../components/form-protection/use-submit-lock';
import { useFormDraft } from '../../components/form-protection/use-form-draft';
import { RequestError } from '../../components/RequestError';
import { request } from '../../api/client';
import { cycleCountKeys, usePostCycleCount } from './keys';
import { cyclePageCopy as copy, signedPackages, signedTonnes } from './copy';
import { gramsToKilograms } from '../document-lines/measure-format';
import { isInternalProductCode } from '../../lib/product-label';

const changedColumns = (bucket: boolean): ProColumns<CycleCountLine>[] =>
  bucket
    ? [
        {
          key: 'product',
          title: '商品',
          width: 210,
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
        { key: 'batchNo', title: '批号', width: 110, render: (_, row) => row.bucket?.batchNo ?? '未分批' },
        { key: 'grade', title: '等级', width: 90, render: (_, row) => row.bucket?.grade ?? '未分级' },
        {
          key: 'pieceWeight',
          title: '具体件重',
          width: 110,
          align: 'right',
          render: (_, row) => (row.bucket ? `${gramsToKilograms(row.bucket.pieceWeightGrams).toFixed(1)} kg` : '—'),
        },
        {
          key: 'actualPieces',
          title: '实盘件数',
          width: 90,
          align: 'right',
          render: (_, row) => row.actual?.packages ?? '—',
        },
        {
          key: 'deltaPieces',
          title: '差异件数',
          width: 90,
          align: 'right',
          render: (_, row) => (row.packagesDelta === null ? '—' : signedPackages(row.packagesDelta)),
        },
        {
          key: 'tonnes',
          title: '折吨',
          width: 100,
          align: 'right',
          render: (_, row) => (row.actual ? tonnes(row.actual.weightGrams) : '—'),
        },
      ]
    : [
        {
          key: 'product',
          title: '商品',
          width: 230,
          render: (_, row) => (
            <span>
              {row.productName}
              <br />
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                {row.ownerName} · {isInternalProductCode(row.productCode) ? '—' : row.productCode}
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
          width: 160,
          align: 'right',
          render: (_, row) =>
            row.weightDeltaGrams === null
              ? '—'
              : `${signedPackages(row.packagesDelta ?? 0)} 包 / ${tonnes(row.weightDeltaGrams)} 吨`,
        },
      ];

function ChangedLines({ id, bucket }: { id: string; bucket: boolean }) {
  const query = useQuery(cycleCountKeys.lines(id, { page: '1', pageSize: '200', filter: 'changed' }));
  const rows = query.data?.items ?? [];
  const columns = changedColumns(bucket);
  return (
    <div data-testid="cycle-post-changed">
      <ProTable<CycleCountLine>
        rowKey={(row) =>
          JSON.stringify([row.ownerCode, row.productCode, row.bucket?.batchId, row.bucket?.grade, row.bucket?.pieceWeightGrams])
        }
        headerTitle={bucket ? copy.postForm.changedTitleBucket : copy.postForm.changedTitle}
        dataSource={rows}
        loading={query.isFetching}
        search={false}
        options={false}
        size="small"
        tableLayout="fixed"
        scroll={{ x: bucket ? 800 : 540 }}
        pagination={{ pageSize: 5, showSizeChanger: false }}
        locale={{ emptyText: copy.postForm.changedEmpty }}
        columns={columns}
      />
      {(query.data?.total ?? 0) > 200 && (
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {copy.postForm.changedTruncated(query.data?.total ?? 0)}
        </Typography.Text>
      )}
    </div>
  );
}

export function PostCycleCountDrawer({
  initial,
  onClose,
}: {
  initial: CycleCountPreview;
  onClose: () => void;
}) {
  const [preview, setPreview] = useState(initial);
  const [refreshError, setRefreshError] = useState('');
  const [form] = Form.useForm<{ reason: string }>();
  const draft = useFormDraft(form, 'cycle-count-post', initial.cycleCount.id);
  const lock = useSubmitLock();
  const post = usePostCycleCount();
  const head = preview.cycleCount;
  const bucket = head.inventoryLayer === 'bucket';
  async function refresh() {
    try {
      setPreview(await request(`/cycle-counts/${head.id}/preview`, cycleCountPreviewSchema));
      setRefreshError('');
    } catch (error) {
      setRefreshError(error instanceof Error ? error.message : '刷新失败，请重试');
    }
  }
  async function submit(values: { reason: string }) {
    try {
      await post.mutateAsync({
        id: head.id,
        input: {
          expectedToken: preview.token,
          expectedRevision: head.revision,
          reason: values.reason.trim(),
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
      title={copy.postForm.title(head.number)}
      size={720}
      onClose={lock.busy || post.isPending ? undefined : () => void draft.leave(onClose)}
      closable={{ disabled: lock.busy || post.isPending }}
      mask={{ closable: false }}
      keyboard={!lock.busy && !post.isPending}
    >
      <Alert
        type="info"
        showIcon
        title={`差异 ${head.changedCount} ${bucket ? '桶' : '行'}：${signedTonnes(head.weightDeltaGrams)} 吨 / ${signedPackages(head.packagesDelta)} ${bucket ? '件' : '包'}`}
        description={
          bucket
            ? copy.postDescription
            : '只对差异行写入库存与流水；零差异不写流水；记入库存后释放本次抽中的库存格。'
        }
      />
      <ChangedLines id={head.id} bucket={bucket} />
      <p>
        已录 {head.recordedCount} / {head.lineCount}
        {bucket ? ' 桶' : ' 行'}；差异始终按盘点开始时库存计算。
      </p>
      {preview.blockers.map((blocker, index) => (
        <Alert key={`${blocker.code}-${index}`} type="error" showIcon title={blocker.message} />
      ))}
      {(post.error || refreshError) && (
        <RequestError
          error={post.error ?? new Error(refreshError)}
          description={copy.postForm.staleHint}
          action={<Button onClick={() => void refresh()}>{copy.postForm.refresh}</Button>}
        />
      )}
      <Button onClick={() => void refresh()} disabled={lock.busy || post.isPending}>
        {copy.postForm.refresh}
      </Button>
      <ProForm<{ reason: string }>
        form={form}
        onValuesChange={draft.change}
        onFinish={(values) => lock.run(() => submit(values))}
        loading={lock.busy || post.isPending}
        disabled={lock.busy || post.isPending}
        submitter={false}
      >
        <ProFormTextArea
          name="reason"
          label={copy.postForm.reason}
          rules={[{ required: true, whitespace: true, message: copy.postForm.reasonRequired }]}
          fieldProps={{ maxLength: 500, rows: 3, showCount: true }}
        />
        <Button
          type="primary"
          htmlType="submit"
          loading={lock.busy || post.isPending}
          disabled={lock.busy || post.isPending || preview.blockers.length > 0}
        >
          {lock.text(copy.postForm.submit)}
        </Button>
      </ProForm>
    </Drawer>
  );
}
