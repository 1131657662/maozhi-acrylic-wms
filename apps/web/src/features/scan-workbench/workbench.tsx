import { useState } from 'react';
import { Alert, Button, Collapse, Drawer, Flex, Select, Typography } from 'antd';
import { BarcodeOutlined } from '@ant-design/icons';
import { tonnes, type Detail } from '@wms/contracts';
import { useCountingCommand } from './use-counting-command';
import { CountingProgress } from './progress';
import { CountingRecords } from './record-table';
import { CountingEntry } from './entry';
import { CountingPaste } from './paste';
import { CountingError } from './command-error';
import { CountingFooter } from './footer';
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
  const lineRows = order.lines.map((line, index) => ({
    line,
    lineNo: index + 1,
    remainingPackages: Math.max(0, line.plannedPackages - line.actualPackages),
    remainingWeightGrams: Math.max(0, line.plannedWeightGrams - line.actualWeightGrams),
  }));
  const [selected, setSelected] = useState(() => defaultLineId(lineRows));
  const current = lineRows.find((row) => row.line.id === selected) ?? null;
  const [expanded, setExpanded] = useState(false);
  const command = useCountingCommand(order.id);
  const editable = order.status === 'open';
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
        <CountingProgress id={order.id} />
        <label>{text.targetLine}</label>
        <Select
          aria-label={text.targetLine}
          value={current?.line.id}
          onChange={setSelected}
          disabled={command.busy}
          placeholder={text.targetLinePlaceholder}
          options={lineRows.map(({ line, lineNo, remainingPackages, remainingWeightGrams }) => ({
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
                <Typography.Text type="secondary">
                  {text.lineRemaining(remainingPackages, tonnes(remainingWeightGrams))}
                </Typography.Text>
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
function defaultLineId(rows: { line: Detail['lines'][number]; lineNo: number }[]): string {
  if (rows.length === 1) return rows[0]!.line.id;
  const counts = new Map<string, number>();
  for (const { line } of rows) counts.set(line.productCode, (counts.get(line.productCode) ?? 0) + 1);
  const pending = rows.find(
    ({ line }) => line.plannedPackages > line.actualPackages || line.plannedWeightGrams > line.actualWeightGrams,
  );
  const candidate = pending ?? rows[0];
  return candidate && counts.get(candidate.line.productCode) === 1 ? candidate.line.id : '';
}
