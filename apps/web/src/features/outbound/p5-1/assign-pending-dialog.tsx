import { App, Button, Empty, List, Modal, Typography } from 'antd';
import type { PendingItem } from '@wms/contracts';
import { useSubmitLock } from '../../../components/form-protection/use-submit-lock';
import { RequestError } from '../../../components/RequestError';
import type { OutboundDocument } from '../object-header';
import { p51Copy as text, P51_UI } from './copy';
import { useAssignPendingItem } from './use-pending-items';

type OrderLine = OutboundDocument['lines'][number];

interface Props {
  open: boolean;
  order: OutboundDocument;
  tripId: string;
  line: OrderLine;
  items: PendingItem[];
  close: () => void;
}

export function AssignPendingDialog({ open, order, tripId, line, items, close }: Props) {
  const { message } = App.useApp();
  const lock = useSubmitLock();
  const assign = useAssignPendingItem(order.id, tripId);
  const pending = items.filter((item) => item.status === 'pending' && item.productCode === line.productCode);
  async function submit(item: PendingItem) {
    await lock.run(async () => {
      try {
        await assign.mutateAsync({ itemId: item.id, input: { lineId: line.id } });
        message.success(text.pendingAssignDone);
      } catch {
        /* 错误由 RequestError 呈现。 */
      }
    });
  }
  return (
    <Modal
      open={open}
      title={`${text.assignPending} · ${line.productName}`}
      width={P51_UI.modalWidth}
      onCancel={close}
      footer={<Button onClick={close}>{text.back}</Button>}
      destroyOnHidden
      data-testid="pending-assign-dialog"
    >
      {pending.length === 0 ? (
        <Empty description={text.pendingEmpty} />
      ) : (
        <List
          dataSource={pending}
          renderItem={(item) => (
            <List.Item
              actions={[
                <Button key="assign" size="small" loading={lock.busy} onClick={() => void submit(item)}>
                  {text.pendingAssign}
                </Button>,
              ]}
            >
              <List.Item.Meta
                title={item.barcode ?? text.piecesCount(item.pieces)}
                description={
                  <Typography.Text type="secondary">
                    {text.quantity(item.pieces, item.weightGrams)}
                  </Typography.Text>
                }
              />
            </List.Item>
          )}
        />
      )}
      {assign.error && <RequestError error={assign.error} />}
    </Modal>
  );
}
