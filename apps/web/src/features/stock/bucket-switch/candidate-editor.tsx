import { AutoComplete, Button, InputNumber, Select, Table, Typography } from 'antd';
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { batchGradeSuggestions, tonnes } from '@wms/contracts';
import { HintIconButton } from '../../../components/HintIconButton';
import { candidateTotals, draftWeightGrams, emptyCandidate, type CandidateDraft } from './candidate-model';
import { BUCKET_SWITCH_UI, switchCopy as t } from './copy';

export interface BatchOption {
  id: string;
  batchNo: string;
  active: boolean;
}

interface Props {
  rows: CandidateDraft[];
  onChange: (rows: CandidateDraft[]) => void;
  batches: BatchOption[];
  batchesLoading: boolean;
  expectedPieces: number;
  expectedGrams: number;
}

/** 实盘候选编辑：完整桶键 = 批号（可空）+ 等级（随批号）+ 具体件重 + 件数。 */
export function CandidateEditor({ rows, onChange, batches, batchesLoading, expectedPieces, expectedGrams }: Props) {
  const update = (key: string, patch: Partial<CandidateDraft>) =>
    onChange(rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  const remove = (key: string) => onChange(rows.filter((row) => row.key !== key));
  const totals = candidateTotals(rows);
  const matches = totals.pieces === expectedPieces && totals.weightGrams === expectedGrams;
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <Table<CandidateDraft>
        data-testid="switch-candidate-editor"
        rowKey="key"
        size="small"
        pagination={false}
        dataSource={rows}
        scroll={{ x: 620 }}
        locale={{ emptyText: t.countHint }}
        columns={[
          {
            title: t.candidateColumns.batchNo,
            width: 150,
            render: (_, row) => (
              <Select<string>
                aria-label={t.candidateColumns.batchNo}
                style={{ width: '100%' }}
                allowClear
                showSearch
                virtual={false}
                loading={batchesLoading}
                placeholder={t.noBatch}
                value={row.batchId ?? undefined}
                optionFilterProp="label"
                options={batches.map((batch) => ({
                  value: batch.id,
                  label: batch.active ? batch.batchNo : `${batch.batchNo}（${t.batchInactive}）`,
                }))}
                onChange={(value) => update(row.key, { batchId: value ?? null, grade: value ? row.grade : '' })}
              />
            ),
          },
          {
            title: t.candidateColumns.grade,
            width: 120,
            render: (_, row) => (
              <AutoComplete
                aria-label={t.candidateColumns.grade}
                style={{ width: '100%' }}
                value={row.grade}
                disabled={!row.batchId}
                placeholder={row.batchId ? t.noGrade : t.batchRequiredForGrade}
                options={batchGradeSuggestions.map((grade) => ({ value: grade }))}
                onChange={(value) => update(row.key, { grade: String(value) })}
              />
            ),
          },
          {
            title: t.candidateColumns.kilograms,
            width: 130,
            render: (_, row) => {
              const invalid = row.kilograms !== null && draftWeightGrams(row) === null;
              return (
                <InputNumber
                  aria-label={t.candidateColumns.kilograms}
                  style={{ width: '100%' }}
                  min={0.1}
                  step={0.1}
                  precision={1}
                  status={invalid ? 'error' : undefined}
                  value={row.kilograms}
                  onChange={(value) => update(row.key, { kilograms: typeof value === 'number' ? value : null })}
                />
              );
            },
          },
          {
            title: t.candidateColumns.pieces,
            width: 100,
            render: (_, row) => (
              <InputNumber
                aria-label={t.candidateColumns.pieces}
                style={{ width: '100%' }}
                min={1}
                precision={0}
                value={row.pieces}
                onChange={(value) => update(row.key, { pieces: typeof value === 'number' ? value : null })}
              />
            ),
          },
          {
            title: t.candidateColumns.subtotal,
            width: 100,
            align: 'right',
            render: (_, row) => {
              const grams = draftWeightGrams(row);
              return grams !== null && row.pieces ? tonnes(grams * row.pieces) : t.dash;
            },
          },
          {
            title: t.candidateColumns.actions,
            width: 70,
            render: (_, row) => (
              <HintIconButton
                type="link"
                size="small"
                aria-label={t.removeCandidate}
                icon={<DeleteOutlined />}
                onClick={() => remove(row.key)}
              />
            ),
          },
        ]}
      />
      <Button
        type="dashed"
        block
        icon={<PlusOutlined />}
        disabled={rows.length >= BUCKET_SWITCH_UI.maxCandidates}
        onClick={() => onChange([...rows, emptyCandidate()])}
      >
        {t.addCandidate}
      </Button>
      <Typography.Text type={matches ? 'success' : 'warning'} data-testid="switch-candidate-totals">
        {t.candidateTotals(totals.pieces, totals.weightGrams, expectedPieces, expectedGrams)}
      </Typography.Text>
      <Typography.Text type="secondary">{t.countHint}</Typography.Text>
      {rows.some((row) => row.kilograms !== null && draftWeightGrams(row) === null) && (
        <Typography.Text type="danger">{t.invalidWeight}</Typography.Text>
      )}
    </div>
  );
}
