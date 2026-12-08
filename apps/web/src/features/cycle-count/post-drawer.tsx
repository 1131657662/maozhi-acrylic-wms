import { useState } from 'react';
import { Alert, Button, Drawer, Form } from 'antd';
import { ProForm, ProFormTextArea } from '@ant-design/pro-components';
import { cycleCountPreviewSchema, tonnes, type CycleCountPreview } from '@wms/contracts';
import { useSubmitLock } from '../../components/form-protection/use-submit-lock';
import { useFormDraft } from '../../components/form-protection/use-form-draft';
import { RequestError } from '../../components/RequestError';
import { request } from '../../api/client';
import { usePostCycleCount } from './keys';
import { cyclePageCopy as copy } from './copy';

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
        title={`差异 ${head.changedCount} ${bucket ? '桶' : '行'}：${head.packagesDelta} ${bucket ? '件' : '包'} / ${tonnes(head.weightDeltaGrams)} 吨`}
        description={
          bucket
            ? copy.postDescription
            : '只对差异行写入库存与流水；零差异不写流水；回写后释放本次抽中的库存格。'
        }
      />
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
