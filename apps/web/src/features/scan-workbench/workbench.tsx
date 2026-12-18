import { useState } from 'react';
import { Alert, Button, Collapse, Drawer, Flex, Select, Typography } from 'antd';
import { BarcodeOutlined } from '@ant-design/icons';
import { tonnes, type Detail, type ShipmentQuantity } from '@wms/contracts';
import { shipmentLines, useShipments } from '../outbound/use-shipments';
import { useCountingCommand } from './use-counting-command';
import { CountingProgress } from './progress';
import { CountingRecords } from './record-table';
import { CountingEntry } from './entry';
import { CountingPaste } from './paste';
import { CountingError } from './command-error';
import { CountingFooter } from './footer';
import { ReviewMarksEntry } from '../outbound/review-marks';
import { text, COUNTING_DRAWER_WIDTH } from './copy';

export function Workbench({ order, prefill }: { order: Detail; prefill: () => Promise<boolean> }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>{text.title}</Button>
      {open && <WorkbenchBody order={order} prefill={prefill} close={() => setOpen(false)} />}
    </>
  );
}
function WorkbenchBody({
  order,
  prefill,
  close,
}: {
  order: Detail;
  prefill: () => Promise<boolean>;
  close: () => void;
}) {
  const products = [...new Map(order.lines.map((l) => [l.productCode, l])).values()];
  // P15-A：目标行待发只认 shipments 有效量（计划 - 有效已发 - 已结束），不在前端用
  // planned - actualPackages 自行相减；未读到或读取失败一律显示「暂不可核验」。
  const shipments = useShipments(order.id);
  const effective = shipmentLines(shipments.data);
  const lineRows = order.lines.map((line, index) => ({
    line,
    lineNo: index + 1,
    quantity: effective?.get(line.id),
  }));
  const [selected, setSelected] = useState(() => defaultLineId(lineRows));
  const current = lineRows.find((row) => row.line.id === selected) ?? null;
  const [expanded, setExpanded] = useState(false);
  const command = useCountingCommand(order.id);
  const editable = order.status === 'open';
  const remainingText = (quantity: ShipmentQuantity | undefined) =>
    quantity
      ? text.lineRemaining(quantity.remainingPackages, tonnes(quantity.remainingWeightGrams))
      : shipments.isPending
        ? text.lineRemainingLoading
        : text.lineRemainingUnavailable;
  return (
    <Drawer
      title={
        <>
          <BarcodeOutlined /> {text.title} · {order.orderNo}
        </>
      }
      open
      size={expanded ? '100%' : COUNTING_DRAWER_WIDTH}
      onClose={close}
      extra={<Button onClick={() => setExpanded(!expanded)}>{expanded ? text.collapse : text.expand}</Button>}
      footer={<CountingFooter order={order} command={command} prefill={prefill} close={close} />}
    >
      <Flex vertical gap="middle">
        <Alert type="info" title={text.notice} />
        {!editable && <Alert type="info" title={text.readonly} />}
        {editable && order.scanClosedAt && <Alert type="warning" title={text.closed} />}
        {shipments.isError && (
          <Alert
            type="warning"
            showIcon
            title={text.effectiveUnavailable}
            action={<Button onClick={() => void shipments.refetch()}>{text.retry}</Button>}
          />
        )}
        <CountingProgress id={order.id} />
        <div>
          <ReviewMarksEntry orderId={order.id} testId="review-marks-entry-workbench" />
        </div>
        <label>{text.targetLine}</label>
        <Select
          aria-label={text.targetLine}
          value={current?.line.id}
          onChange={setSelected}
          disabled={command.busy}
          placeholder={text.targetLinePlaceholder}
          options={lineRows.map(({ line, lineNo, quantity }) => ({
            value: line.id,
            label: (
              <>
                <span>{text.lineOption(lineNo, line.productName)}</span>
                {(line.contractNo?.trim() || line.memo?.trim()) && (
                  <>
                    {' '}
                    <Typography.Text type="secondary">
                      {text.lineExtras(line.contractNo?.trim() ?? '', line.memo?.trim() ?? '')}
                    </Typography.Text>
                  </>
                )}
                <br />
                <Typography.Text type="secondary">{remainingText(quantity)}</Typography.Text>
              </>
            ),
          }))}
        />
        {!current && <Alert type="info" showIcon title={text.targetLineRequired} />}
        {editable && !order.scanClosedAt && current && (
          <>
            <CountingEntry
              key={current.line.id}
              id={order.id}
              lineId={current.line.id}
              productCode={current.line.productCode}
              ownerCode={order.ownerCode ?? undefined}
              command={command}
            />
            <Collapse
              items={[
                {
                  key: 'paste',
                  label: text.paste,
                  children: (
                    <CountingPaste
                      id={order.id}
                      lineId={current.line.id}
                      productCode={current.line.productCode}
                      command={command}
                      products={products}
                    />
                  ),
                },
              ]}
            />
          </>
        )}
        {command.error && <CountingError error={command.error} />}
        <CountingRecords order={order} />
      </Flex>
    </Drawer>
  );
}

/** 同品多行时不自动选首行；只有唯一商品行或唯一待发商品行才默认选中。 */
function defaultLineId(rows: { line: Detail['lines'][number]; lineNo: number; quantity?: ShipmentQuantity }[]): string {
  if (rows.length === 1) return rows[0]!.line.id;
  const counts = new Map<string, number>();
  for (const { line } of rows) counts.set(line.productCode, (counts.get(line.productCode) ?? 0) + 1);
  // 待发未核验时不猜哪一行还有余量，等同品多行按未选中处理。
  const pending = rows.find(
    ({ quantity }) => quantity && (quantity.remainingPackages > 0 || quantity.remainingWeightGrams > 0),
  );
  const candidate = pending ?? rows[0];
  return candidate && counts.get(candidate.line.productCode) === 1 ? candidate.line.id : '';
}
