import { useState } from 'react';
import { RequestError } from '../../components/RequestError';
import { Button, Modal, Space, Typography } from 'antd';
import { type InboundReceipt } from '@wms/contracts';
import { useConfirmReceipt } from './use-confirm-receipt';
import { useSubmitLock } from '../../components/form-protection/use-submit-lock';

/**
 * OVR-8 A5：确认入库影响大（增库存、写审计、几乎不可逆），由锚定 Popconfirm 改为 Dialog。
 * 确认前零写入；取消/Esc 不提交；确认后的写链、幂等键、提交锁与失败反馈保持原样。
 */
export function InboundConfirmation({ receipt }: { receipt: InboundReceipt }) {
  const confirm = useConfirmReceipt(receipt.id);
  const lock = useSubmitLock();
  const [open, setOpen] = useState(false);
  const busy = lock.busy || confirm.isPending;
  function close() {
    if (busy) return;
    setOpen(false);
  }
  function submit() {
    // 与原 Popconfirm 一致：点击确认即收起对话框，写请求由提交锁保护，失败原因在页面保留。
    setOpen(false);
    void lock.run(() => confirm.mutateAsync()).catch(() => undefined);
  }
  return (
    <Space orientation="vertical" size="middle">
      <Button type="primary" loading={lock.busy} disabled={busy} onClick={() => setOpen(true)}>
        {lock.text('核对并确认入库')}
      </Button>
      <Modal
        open={open}
        title="确认本单实物及总重量已核对？"
        width={520}
        okText={lock.text('确认入账')}
        cancelText="返回核对"
        onOk={submit}
        onCancel={close}
        okButtonProps={lock.button}
        cancelButtonProps={{ disabled: busy }}
        closable={!busy}
        keyboard={!busy}
        mask={{ closable: false }}
      >
        <Typography.Paragraph style={{ marginBlockEnd: 0 }}>
          确认后增加库存并保存审计记录；仅误确认可核对依赖后撤销，更正与退货另行处理。
        </Typography.Paragraph>
      </Modal>
      {confirm.error && (
        <RequestError type="error" showIcon error={confirm.error} />
      )}
    </Space>
  );
}
