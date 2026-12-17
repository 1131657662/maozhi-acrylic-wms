import { useState } from 'react';
import { Alert, App, Button, Skeleton, Typography } from 'antd';
import type { AccountingPeriodDetail, AccountingPeriodView } from '@wms/contracts';
import { RequestError } from '../../components/RequestError';
import { EmptyState } from '../../components/ui';
import { spacing } from '../../theme/design-tokens';
import { ClosePeriodModal } from './close-period-modal';
import { PERIOD_UI, periodCopy as t } from './copy';
import { useAccountingPeriod, useAccountingPeriods } from './hooks';
import { PeriodDetail } from './period-detail';
import { PeriodList } from './period-list';
import { ReopenPeriodModal } from './reopen-period-modal';
import './period.css';

/**
 * 系统维护页「会计期间」页签：月份列表与所选期间详情并排。
 * 保留月份状态、阻断关账与余量待提提示、关账/重开确认与全部详情；不改写链。
 */
export function AccountingPeriodTab() {
  const { message } = App.useApp();
  const periods = useAccountingPeriods();
  const [selected, setSelected] = useState<string>();
  const [closing, setClosing] = useState<AccountingPeriodView>();
  const [reopening, setReopening] = useState<AccountingPeriodView>();
  const period = selected ?? periods.data?.current.period;
  const activeRow = periods.data?.items.find((row) => row.period === period);
  const detail = useAccountingPeriod(period);
  const closed = (data: AccountingPeriodDetail) => {
    setClosing(undefined);
    setSelected(data.period);
    void message.success(t.closeForm.success(data.period, data.version));
  };
  const reopened = (data: AccountingPeriodDetail) => {
    setReopening(undefined);
    setSelected(data.period);
    void message.success(t.reopenForm.success(data.period));
  };
  return (
    <div style={{ display: 'grid', gap: spacing[16] }}>
      <Alert type="info" showIcon title={t.description} />
      <div style={{ alignItems: 'center', display: 'flex', gap: spacing[8], justifyContent: 'space-between' }}>
        <Typography.Text type="secondary">{t.listHint(PERIOD_UI.listMonths)}</Typography.Text>
        <Button loading={periods.isFetching} onClick={() => void periods.refetch()}>
          {t.refresh}
        </Button>
      </div>
      <div className="period-workspace" data-testid="period-workspace">
        {periods.error ? (
          <div className="period-list-pane">
            <RequestError error={periods.error} retry={periods.refetch} />
          </div>
        ) : (
          <PeriodList
            items={periods.data?.items ?? []}
            loading={periods.isLoading}
            selected={period}
            select={setSelected}
          />
        )}
        <div className="period-detail-pane" style={{ minWidth: 0 }}>
          {period ? (
            <PeriodDetail
              period={period}
              detail={detail.data}
              loading={detail.isLoading}
              error={detail.error}
              retry={detail.refetch}
              actions={
                activeRow &&
                (activeRow.status === 'closed' ? (
                  <Button danger onClick={() => setReopening(activeRow)}>
                    {t.reopen}
                  </Button>
                ) : (
                  <Button type="primary" onClick={() => setClosing(activeRow)}>
                    {t.close}
                  </Button>
                ))
              }
            />
          ) : periods.error ? null : periods.data ? (
            <EmptyState description={t.empty} />
          ) : (
            <Skeleton active paragraph={{ rows: 6 }} />
          )}
        </div>
      </div>
      {closing && (
        <ClosePeriodModal key={closing.period} row={closing} close={() => setClosing(undefined)} done={closed} />
      )}
      {reopening && (
        <ReopenPeriodModal
          key={reopening.period}
          row={reopening}
          close={() => setReopening(undefined)}
          done={reopened}
        />
      )}
    </div>
  );
}
