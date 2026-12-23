import { useRef, useState } from 'react';
import { Alert, App, Button, Checkbox, Descriptions, Drawer, Input, Radio, Space, Table, Typography } from 'antd';
import { tonnes, type BucketSwitchCell, type BucketSwitchPreview } from '@wms/contracts';
import { formCopy } from '../../../components/form-protection/copy';
import { RequestError } from '../../../components/RequestError';
import { spacing } from '../../../theme/design-tokens';
import { useBatches } from '../../master-data/batches/use-batches';
import { CandidateEditor, type BatchOption } from './candidate-editor';
import {
  candidateRowsDirty,
  candidateTotals,
  completeCandidates,
  emptyCandidate,
  hasIncompleteRow,
  type CandidateDraft,
} from './candidate-model';
import { BUCKET_SWITCH_UI, switchCopy as t } from './copy';
import { switchActionError } from './error-text';
import { useCreateSwitchRun, usePreviewSwitch } from './use-switch';

interface Props {
  cell: BucketSwitchCell;
  onClose: () => void;
  onCreated: (productName: string) => void;
}

/** 发起切换抽屉：选来源 → 预检（expected/候选/差额/阻断）→ 原因与确认 → 建影子运行。 */
export function CreateSwitchDrawer({ cell, onClose, onCreated }: Props) {
  const { message, modal } = App.useApp();
  const create = useCreateSwitchRun();
  const preview = usePreviewSwitch();
  const [sourceType, setSourceType] = useState<'rebuild' | 'count'>(cell.canRebuild ? 'rebuild' : 'count');
  const [rows, setRows] = useState<CandidateDraft[]>(() => (cell.canRebuild ? [] : [emptyCandidate()]));
  const initial = useRef({ sourceType: cell.canRebuild ? 'rebuild' : 'count', rows });
  const closing = useRef(false);
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [rowError, setRowError] = useState('');
  const batches = useBatches({
    owner: [cell.ownerCode],
    keyword: cell.productName,
    pageSize: BUCKET_SWITCH_UI.batchPageSize,
    status: 'all',
  });
  const batchOptions: BatchOption[] = (batches.data?.items ?? [])
    // 型号来自库存接口的 source_model，本地新建商品可能为空；为空时按唯一品名匹配，批次归属仍由服务端校验。
    .filter(
      (item) =>
        item.productName === cell.productName &&
        (cell.productModel == null || (item.productModel ?? null) === cell.productModel),
    )
    .map((item) => ({ id: item.id, batchNo: item.batchNo, active: item.active }));
  const data = preview.data;
  const blockers = data?.blockers ?? [];
  const ready = Boolean(data && data.reconciliation.matches && blockers.length === 0);
  const canSubmit = ready && confirmed && Boolean(reason.trim()) && !create.isPending;
  const totals = data?.totals ?? candidateTotals(rows);
  const dirty =
    sourceType !== initial.current.sourceType ||
    candidateRowsDirty(rows, initial.current.rows) ||
    Boolean(reason.trim()) ||
    confirmed;
  // OVR-5 L：候选行/原因/来源/确认勾选任一被编辑，关闭前确认；取消留在抽屉且输入保留；提交中不可关闭。
  async function requestClose() {
    if (create.isPending) return;
    if (!dirty) {
      onClose();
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
      if (discard) onClose();
    } finally {
      closing.current = false;
    }
  }

  const edit = (next: CandidateDraft[]) => {
    setRows(next);
    setRowError('');
    preview.reset();
  };
  const changeSource = (value: 'rebuild' | 'count') => {
    setSourceType(value);
    if (value === 'count' && rows.length === 0) setRows([emptyCandidate()]);
    preview.reset();
  };
  async function runPreview() {
    if (sourceType === 'count' && (rows.length === 0 || hasIncompleteRow(rows))) {
      setRowError(t.incompleteRow);
      return;
    }
    setRowError('');
    try {
      await preview.mutateAsync({
        warehouseCode: cell.warehouseCode,
        ownerCode: cell.ownerCode,
        productCode: cell.productCode,
        sourceType,
        candidates: sourceType === 'count' ? completeCandidates(rows) : [],
      });
    } catch {
      /* 预检失败原因在抽屉内显示，候选与原因保留。 */
    }
  }
  async function submit() {
    if (!data || !canSubmit) return;
    try {
      await create.mutateAsync({
        warehouseCode: cell.warehouseCode,
        ownerCode: cell.ownerCode,
        productCode: cell.productCode,
        sourceType,
        candidates: sourceType === 'count' ? completeCandidates(rows) : [],
        expectedPackages: data.cell.packages,
        expectedWeightGrams: data.cell.weightGrams,
        reason: reason.trim(),
      });
      void message.success(t.created(cell.productName));
      onCreated(cell.productName);
      onClose();
    } catch {
      /* 失败提示保留在按钮上方，原因与确认状态不丢。 */
    }
  }

  return (
    <Drawer
      open
      size={BUCKET_SWITCH_UI.drawerWidth}
      title={t.createTitle(cell.productName)}
      onClose={create.isPending ? undefined : () => void requestClose()}
      mask={{ closable: false }}
      closable={!create.isPending}
      footer={
        <Space style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <Button onClick={() => void requestClose()} disabled={create.isPending}>
            取消
          </Button>
          <Button onClick={() => void runPreview()} loading={preview.isPending} disabled={create.isPending}>
            {preview.isPending ? t.previewing : t.preview}
          </Button>
          <Button type="primary" onClick={() => void submit()} loading={create.isPending} disabled={!canSubmit}>
            {create.isPending ? t.submitting : t.submit}
          </Button>
        </Space>
      }
    >
      <div style={{ display: 'grid', gap: spacing[16] }}>
        <Descriptions
          size="small"
          column={2}
          data-testid="switch-create-cell"
          items={[
            { key: 'warehouse', label: t.cellInfo.warehouse, children: cell.warehouseName },
            { key: 'owner', label: t.cellInfo.owner, children: cell.ownerName },
            { key: 'product', label: t.cellInfo.product, children: cell.productName },
            { key: 'model', label: t.cellInfo.model, children: cell.productModel ?? t.dash },
            {
              key: 'packages',
              label: t.cellInfo.packages,
              children: <span data-testid="switch-create-packages">{cell.packages}</span>,
            },
            {
              key: 'tonnes',
              label: t.cellInfo.tonnes,
              children: <span data-testid="switch-create-tonnes">{tonnes(cell.weightGrams)}</span>,
            },
          ]}
        />
        <div>
          <Typography.Text strong>{t.source}</Typography.Text>
          <Radio.Group
            style={{ display: 'flex', gap: spacing[16], marginTop: spacing[8] }}
            value={sourceType}
            onChange={(event) => changeSource(event.target.value as 'rebuild' | 'count')}
            options={[
              { value: 'rebuild', label: t.sourceLabels.rebuild, disabled: !cell.canRebuild },
              { value: 'count', label: t.sourceLabels.count },
            ]}
          />
          {!cell.canRebuild && (
            <Alert
              style={{ marginTop: spacing[8] }}
              type="info"
              showIcon
              title={t.sourceRebuildDisabled}
              description={
                <ul style={{ margin: 0, paddingInlineStart: spacing[16] }}>
                  {cell.rebuildBlockers.map((blocker) => (
                    <li key={blocker}>{blocker}</li>
                  ))}
                </ul>
              }
            />
          )}
        </div>
        {sourceType === 'rebuild' ? (
          <Alert type="info" showIcon title={t.rebuildPreviewHint} />
        ) : (
          <CandidateEditor
            rows={rows}
            onChange={edit}
            batches={batchOptions}
            batchesLoading={batches.isLoading}
            expectedPieces={cell.packages}
            expectedGrams={cell.weightGrams}
          />
        )}
        {rowError && <Alert type="warning" showIcon title={rowError} />}
        {preview.error && <RequestError error={preview.error} description="候选与原因已保留，可修正后重新预检。" />}
        {data && <PreviewResult preview={data} blockers={blockers} />}
        {create.error && <Alert type="error" showIcon title={switchActionError(create.error, 'create')} />}
        <div>
          <Typography.Text strong>{t.reason}</Typography.Text>
          <Input.TextArea
            aria-label={t.reason}
            style={{ marginTop: spacing[8] }}
            value={reason}
            maxLength={BUCKET_SWITCH_UI.reasonMax}
            showCount
            rows={3}
            disabled={create.isPending}
            placeholder={t.reasonPlaceholder}
            onChange={(event) => setReason(event.target.value)}
          />
        </div>
        <Checkbox
          checked={confirmed}
          disabled={create.isPending}
          onChange={(event) => setConfirmed(event.target.checked)}
        >
          {t.saveConfirm}
        </Checkbox>
        {data && !ready && (
          <Typography.Text type="warning">
            {data.reconciliation.matches ? t.previewBlockers : t.previewMismatch}
          </Typography.Text>
        )}
        <Typography.Text type="secondary">
          候选合计 {totals.pieces} 件 / {tonnes(totals.weightGrams)} 吨
        </Typography.Text>
      </div>
    </Drawer>
  );
}

function PreviewResult({
  preview,
  blockers,
}: {
  preview: BucketSwitchPreview;
  blockers: BucketSwitchPreview['blockers'];
}) {
  const { reconciliation: check } = preview;
  return (
    <div style={{ display: 'grid', gap: spacing[8] }} data-testid="switch-preview">
      <Typography.Text strong>{t.previewTitle}</Typography.Text>
      <Descriptions
        size="small"
        column={2}
        data-testid="switch-preview-reconciliation"
        items={[
          {
            key: 'expected',
            label: t.previewExpected,
            children: `${check.expectedPackages} 包 / ${tonnes(check.expectedWeightGrams)} 吨`,
          },
          {
            key: 'candidates',
            label: t.previewCandidates,
            children: `${check.candidatePieces} 件 / ${tonnes(check.candidateWeightGrams)} 吨`,
          },
          {
            key: 'matches',
            label: t.previewDiff,
            children: check.matches
              ? t.previewMatches
              : `${check.packagesDiff} 包 / ${tonnes(check.weightGramsDiff)} 吨`,
          },
        ]}
      />
      {blockers.length > 0 && (
        <Alert
          type="error"
          showIcon
          title={t.previewBlockers}
          description={
            <ul style={{ margin: 0, paddingInlineStart: spacing[16] }} data-testid="switch-preview-blockers">
              {blockers.map((blocker, index) => (
                <li key={`${blocker.code}-${index}`}>{blocker.message}</li>
              ))}
            </ul>
          }
        />
      )}
      <Table
        data-testid="switch-preview-candidates"
        rowKey={(row) => `${row.batchId ?? ''}-${row.grade ?? ''}-${row.pieceWeightGrams}`}
        size="small"
        pagination={false}
        dataSource={preview.candidates}
        locale={{ emptyText: t.dash }}
        columns={[
          { title: t.candidateColumns.batchNo, render: (_, row) => row.batchNo ?? t.noBatch },
          { title: t.candidateColumns.grade, render: (_, row) => row.grade ?? t.noGrade },
          {
            title: t.candidateColumns.kilograms,
            align: 'right',
            render: (_, row) => (row.pieceWeightGrams / 1000).toFixed(1),
          },
          { title: t.candidateColumns.pieces, align: 'right', render: (_, row) => row.pieces },
          { title: t.candidateColumns.subtotal, align: 'right', render: (_, row) => tonnes(row.weightGrams) },
        ]}
      />
    </div>
  );
}
