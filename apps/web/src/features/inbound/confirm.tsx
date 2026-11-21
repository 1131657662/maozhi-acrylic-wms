import { RequestError } from '../../components/RequestError';
import { Button, Popconfirm, Space } from 'antd';
import { type InboundReceipt } from '@wms/contracts';
import { useConfirmReceipt } from './use-confirm-receipt';
import { useSubmitLock } from '../../components/form-protection/use-submit-lock';

export function InboundConfirmation({ receipt }: { receipt: InboundReceipt }) {
  const confirm = useConfirmReceipt(receipt.id);
  const lock = useSubmitLock();
  return (
    <Space orientation="vertical" size="middle">
      <Popconfirm
        title="确认本单实物及总重量已核对？"
        description="确认后增加库存并保存审计记录；仅误确认可核对依赖后撤销，更正与退货另行处理。"
        okText={lock.text('确认入账')}
        okButtonProps={lock.button}
        cancelButtonProps={{ disabled: lock.busy }}
        cancelText="返回核对"
        onConfirm={() => lock.run(() => confirm.mutateAsync()).catch(() => undefined)}
        disabled={confirm.isPending}
      >
        <Button type="primary" loading={lock.busy} disabled={lock.busy}>
          {lock.text('核对并确认入库')}
        </Button>
      </Popconfirm>
      {confirm.error && (
        <RequestError
          type="error"
          showIcon
          error={confirm.error}
          description="操作失败可重试；重复提交不会重复入账。"
        />
      )}
    </Space>
  );
}
