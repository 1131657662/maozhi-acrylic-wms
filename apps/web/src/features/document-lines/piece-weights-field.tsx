import { useState } from 'react';
import { DeleteOutlined } from '@ant-design/icons';
import { Button, InputNumber, Modal, Popconfirm, Typography } from 'antd';
import { tonnes } from '@wms/contracts';
import { lineMeasureCopy as copy } from './copy';
import { HintIconButton } from '../../components/HintIconButton';
import {
  expandPieceWeightGroups,
  gramsToKilograms,
  groupPieceWeights,
  kilogramsToGrams,
  pieceWeightGroupLabel,
  piecesTotalGrams,
  type PieceWeightGroup,
} from './measure-format';

const MAX_PIECES = 10_000;
const MAX_PIECE_KILOGRAMS = 2000;
const MIN_PIECE_KILOGRAMS = 0.1;

interface Props {
  value?: number[] | undefined;
  onChange?: (value: number[] | undefined) => void;
  disabled?: boolean;
}

/**
 * 入库行件重明细（P3-3a）：逐件录入具体单件重量，100 克精度；
 * 相同重量的件合并成一组显示（不是区间/档位），件数与总重量由逐件克数自动统计。
 */
export function PieceWeightsField({ value, onChange, disabled }: Props) {
  const grams = value ?? [];
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<PieceWeightGroup[]>([]);
  const [weightKg, setWeightKg] = useState<number | null>(null);
  const [count, setCount] = useState<number | null>(1);
  const [error, setError] = useState<string | null>(null);

  const draftPieces = draft.reduce((sum, group) => sum + group.count, 0);
  const draftGrams = draft.reduce((sum, group) => sum + group.grams * group.count, 0);
  // P15-B：重量已输入但没点「添加」时，确定按钮受控，避免丢掉这一件。
  const hasPendingInput = weightKg !== null;

  function start() {
    setDraft(groupPieceWeights(grams));
    setWeightKg(null);
    setCount(1);
    setError(null);
    setOpen(true);
  }

  function add() {
    if (weightKg === null || weightKg < MIN_PIECE_KILOGRAMS || weightKg > MAX_PIECE_KILOGRAMS) {
      setError(copy.weightRange);
      return;
    }
    const nextGrams = kilogramsToGrams(weightKg);
    if (nextGrams === null) {
      setError(copy.weightRange);
      return;
    }
    if (count === null || !Number.isInteger(count) || count < 1 || count > MAX_PIECES) {
      setError(copy.countRange);
      return;
    }
    if (draftPieces + count > MAX_PIECES) {
      setError(copy.piecesTooMany);
      return;
    }
    setError(null);
    const existing = draft.find((group) => group.grams === nextGrams);
    setDraft(
      existing
        ? draft.map((group) => (group.grams === nextGrams ? { ...group, count: group.count + count } : group))
        : [...draft, { grams: nextGrams, count }],
    );
    setWeightKg(null);
    setCount(1);
  }

  function remove(target: PieceWeightGroup) {
    setDraft(draft.filter((group) => group.grams !== target.grams));
  }

  function confirm() {
    onChange?.(draft.length ? expandPieceWeightGroups(draft) : undefined);
    setOpen(false);
  }

  return (
    <div className="piece-weight-field">
      <Typography.Text type={grams.length ? undefined : 'secondary'} className="piece-weight-summary">
        {grams.length
          ? copy.pieceWeightsSummary(grams.length, tonnes(piecesTotalGrams(grams)))
          : copy.pieceWeightsEmpty}
      </Typography.Text>
      <span className="piece-weight-actions">
        <Button size="small" onClick={start} disabled={disabled}>
          {grams.length ? copy.editPieceWeights : copy.recordPieceWeights}
        </Button>
        {grams.length > 0 && (
          <Popconfirm
            title={copy.clearConfirmTitle}
            description={copy.clearConfirmHint}
            okText={copy.clearConfirmOk}
            cancelText={copy.cancel}
            okButtonProps={{ danger: true }}
            onConfirm={() => onChange?.(undefined)}
            disabled={disabled}
          >
            <Button size="small" type="text" disabled={disabled}>
              {copy.clearAll}
            </Button>
          </Popconfirm>
        )}
      </span>
      <Modal
        open={open}
        title={copy.dialogTitle}
        onCancel={() => setOpen(false)}
        onOk={confirm}
        okText={copy.confirm}
        cancelText={copy.cancel}
        okButtonProps={{ 'aria-label': copy.confirm, disabled: hasPendingInput }}
        width={720}
      >
        <Typography.Paragraph type="secondary">{copy.dialogHint}</Typography.Paragraph>
        <div className="piece-weight-entry">
          <InputNumber
            aria-label={copy.singleWeight}
            value={weightKg}
            onChange={setWeightKg}
            min={MIN_PIECE_KILOGRAMS}
            max={MAX_PIECE_KILOGRAMS}
            step={0.1}
            precision={1}
            placeholder={copy.singleWeight}
            addonAfter="kg"
            onPressEnter={(event) => {
              // 回车 = 添加该件；阻止冒泡到外层单据表单的提交。
              event.preventDefault();
              event.stopPropagation();
              add();
            }}
          />
          <InputNumber
            aria-label={copy.pieceCount}
            value={count}
            onChange={setCount}
            min={1}
            max={MAX_PIECES}
            step={1}
            precision={0}
            placeholder={copy.pieceCount}
            addonAfter={copy.piecesUnit}
          />
          <Button onClick={add}>{copy.addPieces}</Button>
        </div>
        {hasPendingInput && (
          <Typography.Text type="secondary" role="status">
            {copy.pendingPieceHint}
          </Typography.Text>
        )}
        {error && <Typography.Text type="danger">{error}</Typography.Text>}
        {draft.length === 0 ? (
          <Typography.Text type="secondary">{copy.groupsEmpty}</Typography.Text>
        ) : (
          <ul className="piece-weight-groups">
            {draft.map((group) => (
              <li key={group.grams}>
                <span>{pieceWeightGroupLabel(group)}</span>
                <HintIconButton
                  type="text"
                  size="small"
                  icon={<DeleteOutlined />}
                  aria-label={copy.removeGroup(gramsToKilograms(group.grams).toString())}
                  onClick={() => remove(group)}
                />
              </li>
            ))}
          </ul>
        )}
        <div className="piece-weight-total" aria-live="polite">
          {copy.totalLabel}：{copy.groupTotal(draftPieces, tonnes(draftGrams))}
        </div>
      </Modal>
    </div>
  );
}
