import { Skeleton, Tag } from 'antd';
import type { AccountingPeriodView } from '@wms/contracts';
import { EmptyState, StatusTag } from '../../components/ui';
import { PERIOD_UI, periodCopy as t } from './copy';
import { periodStatus } from './period-status';

interface Props {
  items: AccountingPeriodView[];
  loading: boolean;
  selected: string | undefined;
  select: (period: string) => void;
}

/**
 * P22：月份列表与所选期间详情并排。整行是原生按钮，键盘可用 Enter/空格逐月选择；
 * 列表内部滚动，24 个月保留。阻断关账与余量待提仅提示的语义逐行可见。
 */
export function PeriodList({ items, loading, selected, select }: Props) {
  const selectable = items.length > 0;
  return (
    <section className="period-list-pane" data-testid="period-table" aria-label={t.listLabel(PERIOD_UI.listMonths)}>
      <header className="period-list-header">
        <strong>{t.listTitle}</strong>
        <span className="period-list-hint">{t.listMonthsHint(PERIOD_UI.listMonths)}</span>
      </header>
      {!selectable ? (
        loading ? (
          <Skeleton active paragraph={{ rows: 6 }} />
        ) : (
          <EmptyState description={t.empty} />
        )
      ) : (
        <div className="period-list-body">
          {items.map((row) => {
            const status = periodStatus(row.status);
            return (
              <button
                key={row.period}
                type="button"
                className="period-list-item"
                data-testid="period-row"
                data-period={row.period}
                aria-pressed={row.period === selected}
                onClick={() => select(row.period)}
              >
                <span className="period-list-main">
                  <span className="period-list-month">
                    <strong>{row.period}</strong>
                    {row.isCurrent && <Tag data-testid="period-current">{t.currentMonth}</Tag>}
                  </span>
                  <span className="period-list-counts">
                    {t.listBlocking}{' '}
                    <span
                      data-testid="period-unposted"
                      className={row.unpostedCount > 0 ? 'period-list-blocking' : undefined}
                    >
                      {row.unpostedCount}
                    </span>
                    {' · '}
                    {t.listCarryover} <span data-testid="period-carryover">{row.carryoverCount}</span>
                  </span>
                </span>
                <span className="period-list-meta">
                  <span data-testid="period-status">
                    <StatusTag status={status.text} type={status.type} />
                  </span>
                  <span className="period-list-version">
                    {t.columns.version}{' '}
                    <span data-testid="period-version">{row.version > 0 ? `v${row.version}` : t.dash}</span>
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
