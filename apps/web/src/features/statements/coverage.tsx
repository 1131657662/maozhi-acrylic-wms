import { useState } from 'react';
import { Alert, Button, Modal, Tag, theme, Typography } from 'antd';
import type {
  StatementCoverage,
  StatementCoverageGroup,
  StatementCoverageOwner,
} from '@wms/contracts';
import { EmptyState } from '../../components/ui';
import { color, fontSize, type DesignColors } from '../../theme/design-tokens';
import { statementCopy as t } from './copy';
import type { useStatementCoverage } from './keys';
import './statements.css';

export type CoverageKey = 'ownersWithData' | 'generated' | 'pending' | 'zeroLine';
export type CoverageStateKey = 'no-data' | 'pending' | 'all-generated';

export const COVERAGE_ITEMS: ReadonlyArray<{ key: CoverageKey; label: string }> = [
  { key: 'ownersWithData', label: t.coverage.ownersWithData },
  { key: 'generated', label: t.coverage.generated },
  { key: 'pending', label: t.coverage.pending },
  { key: 'zeroLine', label: t.coverage.zeroLine },
];

/** 四态归并：无收发 / 有收发未生成（含部分已生成）/ 已生成（含零行月单）。 */
export function coverageStateOf(coverage: StatementCoverage): CoverageStateKey {
  if (coverage.ownersWithData.count === 0) return 'no-data';
  if (coverage.pending.count > 0) return 'pending';
  return 'all-generated';
}

/** 状态行文案：零行月单作为补充说明，不替代「有无收发」的判断。 */
export function coverageStateText(coverage: StatementCoverage): string {
  const state = coverageStateOf(coverage);
  const zero = coverage.zeroLine.count;
  if (state === 'no-data') {
    return zero > 0 ? `${t.coverage.state.noData}；${t.coverage.state.zeroLineNoData(zero)}` : t.coverage.state.noData;
  }
  if (state === 'pending') {
    const base = t.coverage.state.pending(coverage.pending.count);
    return zero > 0 ? `${base}；${t.coverage.state.zeroLineNoData(zero)}` : base;
  }
  const base = t.coverage.state.allGenerated(coverage.ownersWithData.count);
  return zero > 0 ? `${base}；${t.coverage.state.zeroLine(zero)}` : base;
}

export function coverageLabel(key: CoverageKey): string {
  return COVERAGE_ITEMS.find((item) => item.key === key)?.label ?? key;
}

interface Props {
  coverage: ReturnType<typeof useStatementCoverage>;
}

/** 列表顶部覆盖条：数据来自只读 coverage，加载/失败都不把 0 当真实值。 */
export function StatementCoverageStrip({ coverage }: Props) {
  const { token } = theme.useToken();
  const colors = color(token);
  const [selected, setSelected] = useState<CoverageKey | null>(null);

  if (coverage.isError || (!coverage.data && !coverage.isPending)) {
    return (
      <section className="statement-coverage" data-testid="statement-coverage" data-state="error">
        <Alert
          data-testid="statement-coverage-error"
          type="warning"
          showIcon
          title={t.coverage.failedTitle}
          description={t.coverage.failedHint}
          action={
            <Button size="small" loading={coverage.isFetching} onClick={() => void coverage.refetch()}>
              {t.coverage.retry}
            </Button>
          }
        />
      </section>
    );
  }
  if (!coverage.data) {
    return (
      <section className="statement-coverage" data-testid="statement-coverage" data-state="loading" aria-busy>
        <Typography.Text type="secondary" data-testid="statement-coverage-loading">
          {t.coverage.loading}
        </Typography.Text>
      </section>
    );
  }
  const data = coverage.data;
  const state = coverageStateOf(data);
  const selectedGroup = selected ? data[selected] : null;
  return (
    <section className="statement-coverage" data-testid="statement-coverage" data-state="ready">
      <div className="statement-coverage-grid">
        {COVERAGE_ITEMS.map((item) => {
          const group = data[item.key];
          return (
            <button
              key={item.key}
              type="button"
              className="statement-coverage-item"
              data-testid={`coverage-${item.key}`}
              aria-label={`${item.label} ${group.count} 个货主`}
              onClick={() => setSelected(item.key)}
            >
              <span className="statement-coverage-label">{item.label}</span>
              <strong
                className="statement-coverage-count"
                data-testid={`coverage-${item.key}-count`}
                style={{ color: countColor(item.key, group.count, colors) }}
              >
                {group.count}
              </strong>
            </button>
          );
        })}
      </div>
      <div
        className="statement-coverage-state"
        data-testid="statement-coverage-state"
        data-state={state}
      >
        <Typography.Text type="secondary" data-testid="statement-coverage-state-text">
          {coverageStateText(data)}
        </Typography.Text>
        {state === 'pending' ? (
          <Button
            type="link"
            size="small"
            onClick={() => setSelected('pending')}
            data-testid="statement-coverage-view-pending"
          >
            {t.coverage.viewPending}
          </Button>
        ) : null}
      </div>
      {selected && selectedGroup ? (
        <CoverageOwnersModal
          label={coverageLabel(selected)}
          group={selectedGroup}
          totalOwners={data.totalOwners}
          onClose={() => setSelected(null)}
        />
      ) : null}
    </section>
  );
}

function countColor(
  key: CoverageKey,
  count: number,
  colors: DesignColors,
): string {
  if (count === 0) return colors.textSecondary;
  if (key === 'generated' || key === 'ownersWithData') return colors.text;
  return colors.warning;
}

function CoverageOwnersModal({
  label,
  group,
  totalOwners,
  onClose,
}: {
  label: string;
  group: StatementCoverageGroup;
  totalOwners: number;
  onClose: () => void;
}) {
  return (
    <Modal
      open
      title={
        <span data-testid="statement-coverage-owners-title">
          {t.coverage.ownerListTitle(label, group.count)}
        </span>
      }
      onCancel={onClose}
      footer={[
        <Button key="close" onClick={onClose}>
          {t.coverage.close}
        </Button>,
      ]}
    >
      <Typography.Paragraph type="secondary" style={{ marginTop: 0 }}>
        {t.coverage.ownerListHint(totalOwners)}
      </Typography.Paragraph>
      {group.owners.length === 0 ? (
        <EmptyState description={t.coverage.ownerListEmpty} />
      ) : (
        <OwnerNameList owners={group.owners} />
      )}
    </Modal>
  );
}

function OwnerNameList({ owners }: { owners: StatementCoverageOwner[] }) {
  return (
    <ul className="statement-coverage-owners" data-testid="statement-coverage-owners">
      {owners.map((owner) => (
        <li key={owner.code} data-testid="statement-coverage-owner">
          <Tag style={{ marginInlineEnd: 0, fontSize: fontSize.auxiliary }}>{owner.name}</Tag>
        </li>
      ))}
    </ul>
  );
}
