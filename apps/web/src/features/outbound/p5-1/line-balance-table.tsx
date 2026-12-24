import { Button, Flex, Space, Table, Tag, Typography } from 'antd';
import type { Trip } from '@wms/contracts';
import { HintTooltip } from '../../../components/HintTooltip';
import { OverflowText } from '../../../components/OverflowText';
import { lineMeasureMeta } from '../../document-lines/measure-format';
import type { OutboundDocument } from '../object-header';
import { p51Copy as text, P51_UI } from './copy';
import { effectiveShipped, type LineLoad } from './loads';

type OrderLine = OutboundDocument['lines'][number];

interface Props {
  order: OutboundDocument;
  trip: Trip | null;
  loads: Map<string, LineLoad>;
  pendingByProduct: Map<string, number>;
  editable: boolean;
  onEnd: (line: OrderLine) => void;
  onAssign: (line: OrderLine) => void;
  onSource: (line: OrderLine) => void;
}

export function LineBalanceTable({ order, trip, loads, pendingByProduct, editable, onEnd, onAssign, onSource }: Props) {
  return (
    <Table<OrderLine>
      rowKey="id"
      size="small"
      className="p51-lines"
      dataSource={order.lines}
      pagination={false}
      scroll={{ x: P51_UI.tableWidth }}
      data-testid="p51-line-balance"
      columns={[
        {
          title: text.lineProduct,
          minWidth: 200,
          render: (_, line) => {
            const measure = lineMeasureMeta(line);
            return (
              <div>
                <OverflowText text={line.productName} />
                {measure && (
                  <Typography.Text type="secondary">
                    <OverflowText text={measure} />
                  </Typography.Text>
                )}
              </div>
            );
          },
        },
        {
          title: text.linePlan,
          width: 160,
          align: 'right',
          render: (_, line) => text.quantity(line.plannedPackages, line.plannedWeightGrams),
        },
        {
          title: text.lineLoaded,
          width: 160,
          align: 'right',
          render: (_, line) => {
            const load = loads.get(line.id) ?? { packages: 0, weightGrams: 0 };
            return text.quantity(load.packages, load.weightGrams);
          },
        },
        {
          title: text.lineEffective,
          width: 160,
          align: 'right',
          render: (_, line) => {
            const shipped = effectiveShipped(order, line);
            return text.quantity(shipped.packages, shipped.weightGrams);
          },
        },
        {
          title: text.lineRemaining,
          width: 160,
          align: 'right',
          render: (_, line) => text.quantity(line.remainingPackages, line.remainingWeightGrams),
        },
        {
          title: text.tripStatus,
          width: 190,
          render: (_, line) => {
            const load = loads.get(line.id) ?? { packages: 0, weightGrams: 0 };
            return (
              <Space size={[0, 4]} wrap>
                {line.origin === 'added' && <Tag color="processing">{text.lineAdded}</Tag>}
                {line.pendingClosed && <Tag>{text.lineClosed}</Tag>}
                {line.cancelledPackages > 0 && (
                  <Tag>
                    {text.lineCancelled(line.cancelledPackages, line.cancelledWeightGrams)}
                  </Tag>
                )}
                {load.packages > 0 && <Tag color="warning">{text.lineLoaded}</Tag>}
              </Space>
            );
          },
        },
        {
          title: text.lineActions,
          width: 250,
          render: (_, line) => {
            const load = loads.get(line.id) ?? { packages: 0, weightGrams: 0 };
            const loaded = load.packages > 0 || load.weightGrams > 0;
            const canEnd =
              editable && !line.pendingClosed && (line.remainingPackages > 0 || line.remainingWeightGrams > 0);
            const pending = pendingByProduct.get(line.productCode) ?? 0;
            return (
              <Flex gap="small" wrap>
                {canEnd && (
                  <HintTooltip title={loaded ? text.endLoadedBlocked : undefined} wrapperLabel={text.endLine}>
                    <Button size="small" disabled={loaded} onClick={() => onEnd(line)}>
                      {text.endLine}
                    </Button>
                  </HintTooltip>
                )}
                {editable && trip && pending > 0 && !line.pendingClosed && (
                  <Button size="small" onClick={() => onAssign(line)}>
                    {text.assignPending}（{pending}）
                  </Button>
                )}
                <Button size="small" type="link" onClick={() => onSource(line)}>
                  {text.viewSource}
                </Button>
              </Flex>
            );
          },
        },
      ]}
      locale={{ emptyText: text.lineEmpty }}
    />
  );
}
