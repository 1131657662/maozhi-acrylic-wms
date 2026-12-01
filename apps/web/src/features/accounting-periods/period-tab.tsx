import { useState } from 'react';
import { Alert, App, Button, Typography } from 'antd';
import type { AccountingPeriodDetail, AccountingPeriodView } from '@wms/contracts';
import { RequestError } from '../../components/RequestError';
import { spacing } from '../../theme/design-tokens';
import { ClosePeriodModal } from './close-period-modal';
import { PERIOD_UI, periodCopy as t } from './copy';
import { useAccountingPeriod, useAccountingPeriods } from './hooks';
import { PeriodDetail } from './period-detail';
import { PeriodTable } from './period-table';
import { ReopenPeriodModal } from './reopen-period-modal';

/** 系统维护页「会计期间」页签：月份状态、关账/重开、待确认拦截原因与关账记录。 */
export function AccountingPeriodTab() {
  const { message } = App.useApp();
  const periods = useAccountingPeriods();
  const [selected, setSelected] = useState<string>();
  const [closing, setClosing] = useState<AccountingPeriodView>();
  const [reopening, setReopening] = useState<AccountingPeriodView>();
  const period = selected ?? periods.data?.current.period;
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
      {periods.error ? (
        <RequestError error={periods.error} retry={periods.refetch} />
      ) : (
        <PeriodTable
          items={periods.data?.items ?? []}
          loading={periods.isLoading}
          selected={period}
          select={setSelected}
          close={setClosing}
          reopen={setReopening}
        />
      )}
      {period && (
        <PeriodDetail
          period={period}
          detail={detail.data}
          loading={detail.isLoading}
          error={detail.error}
          retry={detail.refetch}
        />
      )}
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
