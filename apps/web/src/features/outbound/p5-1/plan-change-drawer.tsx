import { Alert, App, Button, Drawer, Flex, Form, Input, InputNumber, Select, Space, Table, Typography } from 'antd';
import { useRef, useState } from 'react';
import type { PlanChangeLine } from '@wms/contracts';
import { formCopy } from '../../../components/form-protection/copy';
import { useSubmitLock } from '../../../components/form-protection/use-submit-lock';
import { RequestError } from '../../../components/RequestError';
import { OverflowText } from '../../../components/OverflowText';
import { gramsToTonnes } from '../../../lib/weight-input';
import { MasterSelect } from '../../master-data/select';
import type { OutboundDocument } from '../object-header';
import { p51Copy as text, P51_UI } from './copy';
import type { LineLoad } from './loads';
import { effectiveShipped } from './loads';
import {
  buildPlanChange,
  emptyAddedLine,
  initialRows,
  planChangeDirty,
  type AddedLineState,
  type PlanMode,
  type PlanRowState,
} from './plan-change-model';
import { usePlanChange } from './use-plan-changes';

type OrderLine = OutboundDocument['lines'][number];

interface Props {
  open: boolean;
  order: OutboundDocument;
  loads: Map<string, LineLoad>;
  close: () => void;
}

const modes: { value: PlanMode; label: string }[] = [
  { value: 'keep', label: text.planKeep },
  { value: 'increase', label: text.planIncrease },
  { value: 'decrease', label: text.planDecrease },
  { value: 'end', label: text.planEnd },
];

export function PlanChangeDrawer({ open, order, loads, close }: Props) {
  const { message, modal } = App.useApp();
  const [rows, setRows] = useState(() => initialRows(order));
  const [added, setAdded] = useState<AddedLineState[]>([]);
  const [reason, setReason] = useState('');
  const [issues, setIssues] = useState<string[]>([]);
  const closing = useRef(false);
  const lock = useSubmitLock();
  const change = usePlanChange(order.id);
  const dirty = planChangeDirty(order, rows, added, reason);

  // OVR-5 L：计划变更多行编辑/新增行/原因离开前确认；取消留在抽屉且输入保留；提交中不可关闭。
  async function requestClose() {
    if (lock.busy || change.isPending) return;
    if (!dirty) {
      close();
      return;
    }
    if (closing.current) return;
    closing.current = true;
    try {
      const discard = await modal.confirm({
        title: formCopy.unsaved,
        content: text.planLeaveHint,
        okText: formCopy.abandon,
        cancelText: formCopy.keep,
        autoFocusButton: 'cancel',
      });
      if (discard) close();
    } finally {
      closing.current = false;
    }
  }

  function rowOf(line: OrderLine): PlanRowState {
    return (
      rows[line.id] ?? {
        mode: 'keep',
        packages: line.plannedPackages,
        weightTonnes: gramsToTonnes(line.plannedWeightGrams),
      }
    );
  }
  function updateRow(lineId: string, patch: Partial<PlanRowState>) {
    setRows((current) => ({ ...current, [lineId]: { ...current[lineId]!, ...patch } }));
  }
  function updateAdded(key: string, patch: Partial<AddedLineState>) {
    setAdded((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }
  async function submit() {
    const draft = buildPlanChange(order, rows, added, reason, loads);
    setIssues(draft.issues);
    if (draft.issues.length) return;
    try {
      await lock.run(async () => {
        const result = await change.mutateAsync({
          revision: order.revision,
          digest: order.digest,
          reason: reason.trim(),
          changes: draft.changes as PlanChangeLine[],
        });
        message.success(text.planSaved(result.changeNo));
        close();
      });
    } catch {
      /* 错误由 RequestError 呈现，抽屉内输入保留。 */
    }
  }

  return (
    <Drawer
      open={open}
      width={P51_UI.drawerWidth}
      title={text.planTitle}
      onClose={lock.busy ? undefined : () => void requestClose()}
      destroyOnHidden
      data-testid="plan-change-drawer"
      footer={
        <Flex justify="flex-end" gap="small">
          <Button onClick={() => void requestClose()} disabled={lock.busy}>
            {text.back}
          </Button>
          <Button type="primary" loading={lock.busy} onClick={() => void submit()}>
            {text.planSubmit}
          </Button>
        </Flex>
      }
    >
      <Flex vertical gap="middle">
        <Alert type="info" showIcon title={text.planHint} />
        <Table<OrderLine>
          rowKey="id"
          size="small"
          dataSource={order.lines}
          pagination={false}
          scroll={{ x: P51_UI.drawerWidth - 64 }}
          data-testid="plan-change-lines"
          columns={[
            {
              title: text.lineProduct,
              width: 170,
              render: (_, line) => <OverflowText text={line.productName} />,
            },
            {
              title: text.planOriginal,
              width: 130,
              align: 'right',
              render: (_, line) => text.quantity(line.plannedPackages, line.plannedWeightGrams),
            },
            {
              title: text.planShipped,
              width: 120,
              align: 'right',
              render: (_, line) => {
                const shipped = effectiveShipped(order, line);
                return text.quantity(shipped.packages, shipped.weightGrams);
              },
            },
            {
              title: text.planLoaded,
              width: 120,
              align: 'right',
              render: (_, line) => {
                const load = loads.get(line.id) ?? { packages: 0, weightGrams: 0 };
                return text.quantity(load.packages, load.weightGrams);
              },
            },
            {
              title: text.planChangeMode,
              width: 120,
              render: (_, line) => {
                const row = rowOf(line);
                return (
                  <Select<PlanMode>
                    aria-label={`${text.planChangeMode} ${line.productName}`}
                    value={row.mode}
                    onChange={(mode) => updateRow(line.id, { mode })}
                    style={{ width: '100%' }}
                    popupMatchSelectWidth={P51_UI.planModePopupWidth}
                    options={
                      line.pendingClosed
                        ? modes.filter((item) => item.value === 'keep')
                        : line.remainingPackages === 0 && line.remainingWeightGrams === 0
                        ? modes.filter((item) => item.value !== 'end')
                        : modes
                    }
                  />
                );
              },
            },
            {
              title: text.planNew,
              width: 190,
              render: (_, line) => {
                const row = rowOf(line);
                if (row.mode === 'keep') return <Typography.Text type="secondary">{text.noPending}</Typography.Text>;
                if (row.mode === 'end')
                  return (
                    <Typography.Text>
                      {text.planEndQuantity}：{text.quantity(line.remainingPackages, line.remainingWeightGrams)}
                    </Typography.Text>
                  );
                return (
                  <Space size={4} direction="vertical" style={{ width: '100%' }}>
                    <InputNumber
                      aria-label={`${text.planNewPackages} ${line.productName}`}
                      min={1}
                      precision={0}
                      value={row.packages}
                      onChange={(value) => updateRow(line.id, { packages: value ?? null })}
                      suffix={text.packagesUnit}
                      style={{ width: '100%' }}
                    />
                    <InputNumber
                      aria-label={`${text.planNewTonnes} ${line.productName}`}
                      min={0}
                      precision={P51_UI.tonnePrecision}
                      step={P51_UI.tonneStep}
                      value={row.weightTonnes}
                      onChange={(value) => updateRow(line.id, { weightTonnes: value ?? null })}
                      suffix={text.planUnitTonnes}
                      style={{ width: '100%' }}
                    />
                  </Space>
                );
              },
            },
          ]}
        />

        <section aria-label={text.planAddLine}>
          <Flex align="center" justify="space-between" gap="small">
            <Typography.Title level={5}>{text.planAddLine}</Typography.Title>
            <Button size="small" onClick={() => setAdded((current) => [...current, emptyAddedLine()])}>
              {text.planAdd}
            </Button>
          </Flex>
          <Typography.Paragraph type="secondary">{text.planAddLineHint}</Typography.Paragraph>
          <Form component={false} layout="vertical">
            <Flex vertical gap="small">
              {added.map((row) => (
              <div key={row.key} className="p51-added-line" data-testid="plan-added-line">
                <Flex gap="small" wrap align="end">
                  <Form.Item label={text.planProduct} required style={{ minWidth: 220, flex: 1 }}>
                    <MasterSelect
                      catalog="products"
                      owner={order.ownerCode ? [order.ownerCode] : undefined}
                      value={row.productCode ?? undefined}
                      onChange={(code) => updateAdded(row.key, { productCode: code ?? null })}
                      placeholder={text.planProduct}
                    />
                  </Form.Item>
                  <Form.Item label={text.planPackages} required>
                    <InputNumber
                      aria-label={`${text.planPackages} ${row.key}`}
                      min={1}
                      precision={0}
                      value={row.packages}
                      onChange={(value) => updateAdded(row.key, { packages: value ?? null })}
                      style={{ width: 110 }}
                    />
                  </Form.Item>
                  <Form.Item label={text.planTonnes} required>
                    <InputNumber
                      aria-label={`${text.planTonnes} ${row.key}`}
                      min={0}
                      precision={P51_UI.tonnePrecision}
                      step={P51_UI.tonneStep}
                      value={row.weightTonnes}
                      onChange={(value) => updateAdded(row.key, { weightTonnes: value ?? null })}
                      style={{ width: 130 }}
                    />
                  </Form.Item>
                  <Form.Item label={text.planContractNo}>
                    <Input
                      value={row.contractNo}
                      maxLength={P51_UI.contractMax}
                      onChange={(event) => updateAdded(row.key, { contractNo: event.target.value })}
                      style={{ width: 140 }}
                    />
                  </Form.Item>
                  <Form.Item label={text.planMemo}>
                    <Input
                      value={row.memo}
                      maxLength={P51_UI.memoMax}
                      onChange={(event) => updateAdded(row.key, { memo: event.target.value })}
                      style={{ width: 160 }}
                    />
                  </Form.Item>
                  <Button
                    danger
                    onClick={() => setAdded((current) => current.filter((item) => item.key !== row.key))}
                  >
                    {text.planRemove}
                  </Button>
                </Flex>
              </div>
              ))}
            </Flex>
          </Form>
        </section>

        <Form layout="vertical" disabled={lock.busy}>
          <Form.Item label={text.planReason} required>
            <Input.TextArea
              aria-label={text.planReason}
              value={reason}
              maxLength={P51_UI.reasonMax}
              rows={2}
              placeholder={text.planReasonPlaceholder}
              onChange={(event) => setReason(event.target.value)}
            />
          </Form.Item>
        </Form>
        {issues.length > 0 && (
          <Alert
            type="warning"
            showIcon
            title={text.planIssuesTitle}
            description={
              <ul>
                {issues.map((issue) => (
                  <li key={issue}>{issue}</li>
                ))}
              </ul>
            }
          />
        )}
        {change.error && <RequestError error={change.error} />}
      </Flex>
    </Drawer>
  );
}
