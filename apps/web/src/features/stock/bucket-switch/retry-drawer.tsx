import { useRef, useState } from 'react';
import { Alert, App, Button, Checkbox, Descriptions, Drawer, Input, Space, Typography } from 'antd';
import { tonnes, type BucketSwitchRun } from '@wms/contracts';
import { spacing } from '../../../theme/design-tokens';
import { formCopy } from '../../../components/form-protection/copy';
import { useBatches } from '../../master-data/batches/use-batches';
import { CandidateEditor, type BatchOption } from './candidate-editor';
import {
  candidateRowsDirty,
  completeCandidates,
  emptyCandidate,
  hasIncompleteRow,
  type CandidateDraft,
} from './candidate-model';
import { BUCKET_SWITCH_UI, switchCopy as t } from './copy';
import { switchActionError } from './error-text';
import { useRetrySwitch } from './use-switch';

interface Props {
  run: BucketSwitchRun;
  close: () => void;
  done: (run: BucketSwitchRun) => void;
}

/**
 * 接管抽屉：旧运行置「已被接管」，新运行按当前聚合库存重算 expected 与水位。
 * 接管时该商品已有影子桶，按证据重建无法区分来源，因此只提供逐桶实盘候选。
 */
export function RetrySwitchDrawer({ run, close, done }: Props) {
  const { message, modal } = App.useApp();
  const retry = useRetrySwitch();
  const [rows, setRows] = useState<CandidateDraft[]>([emptyCandidate()]);
  const initialRows = useRef(rows);
  const closing = useRef(false);
  const [reason, setReason] = useState('');
  const [abandon, setAbandon] = useState(false);
  const [rowError, setRowError] = useState('');
  const abandonRequired = run.status === 'shadow';
  const batches = useBatches({
    owner: [run.ownerCode],
    keyword: run.productName,
    pageSize: BUCKET_SWITCH_UI.batchPageSize,
    status: 'all',
  });
  const batchOptions: BatchOption[] = (batches.data?.items ?? [])
    .filter(
      (item) =>
        item.productName === run.productName &&
        (run.productModel == null || (item.productModel ?? null) === run.productModel),
    )
    .map((item) => ({ id: item.id, batchNo: item.batchNo, active: item.active }));
  const valid =
    Boolean(reason.trim()) &&
    (!abandonRequired || abandon) &&
    rows.length > 0 &&
    !hasIncompleteRow(rows) &&
    !retry.isPending;
  const dirty = candidateRowsDirty(rows, initialRows.current) || Boolean(reason.trim()) || abandon;
  // OVR-5 L：候选行/原因/放弃勾选任一被编辑，关闭前确认；取消留在抽屉且输入保留；提交中不可关闭。
  async function requestClose() {
    if (retry.isPending) return;
    if (!dirty) {
      close();
      return;
    }
    if (closing.current) return;
    closing.current = true;
    try {
      const discard = await modal.confirm({
        title: formCopy.unsaved,
        content: t.leaveHint,
        okText: formCopy.abandon,
        cancelText: formCopy.keep,
        autoFocusButton: 'cancel',
      });
      if (discard) close();
    } finally {
      closing.current = false;
    }
  }
  async function submit() {
    if (rows.length === 0 || hasIncompleteRow(rows)) {
      setRowError(t.incompleteRow);
      return;
    }
    if (!valid) return;
    try {
      const detail = await retry.mutateAsync({
        id: run.id,
        input: {
          sourceType: 'count',
          candidates: completeCandidates(rows),
          abandonShadow: abandonRequired ? abandon : false,
          reason: reason.trim(),
        },
      });
      void message.success(t.retry.done(run.productName));
      done(detail.run);
      close();
    } catch {
      /* 失败原因在抽屉内显示，候选与原因保留。 */
    }
  }
  return (
    <Drawer
      open
      size={BUCKET_SWITCH_UI.drawerWidth}
      title={t.retry.title(run.productName)}
      onClose={retry.isPending ? undefined : () => void requestClose()}
      mask={{ closable: false }}
      closable={!retry.isPending}
      footer={
        <Space style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <Button onClick={() => void requestClose()} disabled={retry.isPending}>
            取消
          </Button>
          <Button type="primary" onClick={() => void submit()} loading={retry.isPending} disabled={!valid}>
            {retry.isPending ? t.retry.submitting : t.retry.submit}
          </Button>
        </Space>
      }
    >
      <div style={{ display: 'grid', gap: spacing[16] }}>
        <Alert type="info" showIcon title={t.retry.intro} />
        <Descriptions
          size="small"
          column={2}
          items={[
            { key: 'warehouse', label: t.detail.warehouse, children: run.warehouseName },
            { key: 'owner', label: t.detail.owner, children: run.ownerName },
            { key: 'product', label: t.cellInfo.product, children: run.productName },
            { key: 'status', label: t.detail.status, children: t.status[run.status] },
            {
              key: 'expected',
              label: t.detail.expected,
              children: `${run.expectedPackages} 包 / ${tonnes(run.expectedWeightGrams)} 吨`,
            },
            {
              key: 'shadow',
              label: t.detail.shadow,
              children: `${run.shadow.pieces} 件 / ${tonnes(run.shadow.weightGrams)} 吨`,
            },
          ]}
        />
        {abandonRequired && (
          <Alert
            type="warning"
            showIcon
            title={t.retry.abandon}
            description={
              <Checkbox
                checked={abandon}
                disabled={retry.isPending}
                onChange={(event) => setAbandon(event.target.checked)}
              >
                {t.retry.abandonLabel}
              </Checkbox>
            }
          />
        )}
        <CandidateEditor
          rows={rows}
          onChange={(next) => {
            setRows(next);
            setRowError('');
          }}
          batches={batchOptions}
          batchesLoading={batches.isLoading}
          expectedPieces={run.expectedPackages}
          expectedGrams={run.expectedWeightGrams}
        />
        {rowError && <Alert type="warning" showIcon title={rowError} />}
        <Typography.Text type="secondary">{t.retry.countHint}</Typography.Text>
        {retry.error && <Alert type="error" showIcon title={switchActionError(retry.error, 'retry')} />}
        <div>
          <Typography.Text strong>{t.retry.reason}</Typography.Text>
          <Input.TextArea
            aria-label={t.retry.reason}
            style={{ marginTop: spacing[8] }}
            value={reason}
            maxLength={BUCKET_SWITCH_UI.reasonMax}
            showCount
            rows={3}
            disabled={retry.isPending}
            placeholder={t.retry.reasonPlaceholder}
            onChange={(event) => setReason(event.target.value)}
          />
        </div>
      </div>
    </Drawer>
  );
}
