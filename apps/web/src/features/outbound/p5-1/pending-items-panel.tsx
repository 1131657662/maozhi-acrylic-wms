import { Alert, App, Button, Flex, Popconfirm, Select, Table, Tag, Typography } from 'antd';
import { pendingItemStatusLabels, type PendingItem, type PendingItemList } from '@wms/contracts';
import { useState } from 'react';
import { RequestError } from '../../../components/RequestError';
import type { OutboundDocument } from '../object-header';
import { p51Copy as text, P51_UI } from './copy';
import { useAssignPendingItem, useRevokePendingItem } from './use-pending-items';

type OrderLine = OutboundDocument['lines'][number];

const sourceLabels: Record<PendingItem['source'], string> = {
  web: text.sourceWeb,
  pda: text.sourcePda,
  miniapp: text.sourceMiniapp,
};
const statusColor: Record<PendingItem['status'], string> = {
  pending: 'warning',
  assigned: 'success',
  revoked: 'default',
};

interface Props {
  order: OutboundDocument;
  tripId: string;
  data: PendingItemList;
  editable: boolean;
  onAdd: () => void;
}

export function PendingItemsPanel({ order, tripId, data, editable, onAdd }: Props) {
  const { message } = App.useApp();
  const assign = useAssignPendingItem(order.id, tripId);
  const revoke = useRevokePendingItem(order.id, tripId);
  const [targets, setTargets] = useState<Record<string, string | undefined>>({});
  const groups = new Map<string, PendingItem[]>();
  for (const item of data.items) groups.set(item.productCode, [...(groups.get(item.productCode) ?? []), item]);

  async function submitAssign(item: PendingItem) {
    const lineId = targets[item.id];
    if (!lineId) {
      void message.warning(text.pendingAssignRequired);
      return;
    }
    try {
      await assign.mutateAsync({ itemId: item.id, input: { lineId } });
      message.success(text.pendingAssignDone);
    } catch {
      /* 错误由页面下方 RequestError 呈现。 */
    }
  }
  async function submitRevoke(item: PendingItem) {
    try {
      await revoke.mutateAsync({ itemId: item.id, input: { reason: null } });
      message.success(text.pendingRevokeDone);
    } catch {
      /* 错误由页面下方 RequestError 呈现。 */
    }
  }

  return (
    <section className="p51-pending" aria-label={text.pendingTitle} data-testid="pending-items-panel">
      <Flex align="center" justify="space-between" gap="small" wrap>
        <Typography.Title level={4}>{text.pendingTitle}</Typography.Title>
        {editable && (
          <Button size="small" onClick={onAdd}>
            {text.pendingAdd}
          </Button>
        )}
      </Flex>
      <Alert type="info" showIcon title={text.pendingHint} />
      {data.items.length === 0 && <Typography.Text type="secondary">{text.pendingEmpty}</Typography.Text>}
      {[...groups.entries()].map(([productCode, items]) => {
        const total = data.totals.find((entry) => entry.productCode === productCode);
        const lines = order.lines.filter((line) => line.productCode === productCode && !line.pendingClosed);
        return (
          <div key={productCode} className="p51-pending-group">
            <Flex gap="small" wrap align="baseline">
              <Typography.Text strong>{items[0]?.productName}</Typography.Text>
              {total && (
                <Typography.Text type="secondary">
                  {text.pendingTotals(total.pendingPieces, total.pendingWeightGrams)} ·{' '}
                  {text.pendingAssignedTotals(total.assignedPieces, total.assignedWeightGrams)}
                </Typography.Text>
              )}
            </Flex>
            <Table<PendingItem>
              rowKey="id"
              size="small"
              pagination={false}
              dataSource={items}
              scroll={{ x: P51_UI.pendingTableWidth }}
              columns={[
                { title: text.sourceBarcode, width: 150, render: (_, item) => item.barcode ?? '—' },
                {
                  title: text.pendingItemWeight,
                  width: 120,
                  align: 'right',
                  render: (_, item) => text.pieceWeightKg(item.unitWeightGrams),
                },
                { title: text.pendingPieces, width: 80, align: 'right', dataIndex: 'pieces' },
                {
                  title: text.pendingWeight,
                  width: 130,
                  align: 'right',
                  render: (_, item) => text.weightTonnes(item.weightGrams),
                },
                { title: text.pendingSource, width: 100, render: (_, item) => sourceLabels[item.source] },
                {
                  title: text.pendingStatus,
                  width: 110,
                  render: (_, item) => (
                    <Tag color={statusColor[item.status]}>{pendingItemStatusLabels[item.status]}</Tag>
                  ),
                },
                {
                  title: text.lineActions,
                  width: P51_UI.pendingAssignColumnWidth,
                  render: (_, item) => {
                    if (item.status === 'revoked')
                      return <Typography.Text type="secondary">{item.revokeReason || text.sourceRevoked}</Typography.Text>;
                    if (item.status === 'assigned')
                      return (
                        <Flex gap="small">
                          <Typography.Text type="secondary">
                            {text.pendingAssignedTo(lineNo(order.lines, item.assignedLineId))}
                          </Typography.Text>
                          <Button size="small" type="link" onClick={() => void submitRevoke(item)}>
                            {text.pendingRevoke}
                          </Button>
                        </Flex>
                      );
                    return (
                      <Flex gap="small" wrap>
                        {lines.length === 0 ? (
                          <Typography.Text type="secondary">{text.pendingAssignNoLine}</Typography.Text>
                        ) : (
                          <>
                            <Select<string>
                              size="small"
                              aria-label={`${text.pendingAssignTo} ${item.id}`}
                              placeholder={text.pendingAssignTo}
                              style={{ minWidth: P51_UI.assignLineSelectWidth, flex: 1 }}
                              popupMatchSelectWidth={P51_UI.assignLinePopupWidth}
                              value={targets[item.id]}
                              onChange={(lineId) => setTargets((current) => ({ ...current, [item.id]: lineId }))}
                              options={lines.map((line) => ({
                                value: line.id,
                                label: text.lineOption(
                                  lineNo(order.lines, line.id),
                                  line.productModel ?? null,
                                  text.quantity(line.plannedPackages, line.plannedWeightGrams),
                                ),
                              }))}
                            />
                            <Button size="small" onClick={() => void submitAssign(item)}>
                              {text.pendingAssign}
                            </Button>
                          </>
                        )}
                        <Popconfirm
                          title={text.pendingRevokeConfirm}
                          okText={text.pendingRevokeConfirm}
                          cancelText={text.back}
                          onConfirm={() => void submitRevoke(item)}
                        >
                          <Button size="small" type="link" danger>
                            {text.pendingRevoke}
                          </Button>
                        </Popconfirm>
                      </Flex>
                    );
                  },
                },
              ]}
            />
          </div>
        );
      })}
      {assign.error && <RequestError error={assign.error} />}
      {revoke.error && <RequestError error={revoke.error} />}
    </section>
  );
}

function lineNo(lines: OrderLine[], lineId: string | null): number {
  if (!lineId) return 0;
  const index = lines.findIndex((line) => line.id === lineId);
  return index < 0 ? 0 : index + 1;
}
