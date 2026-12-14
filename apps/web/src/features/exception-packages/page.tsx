import { useEffect, useState } from 'react';
import { WarningOutlined } from '@ant-design/icons';
import { useSearchParams } from '@umijs/max';
import { Alert, Button, Tabs, Typography } from 'antd';
import { type ExceptionPackageRow } from '@wms/contracts';
import { friendlyError } from '../../api/errors';
import { PageDataSkeleton } from '../../components/loading/page-data-skeleton';
import { RequestError } from '../../components/RequestError';
import { PageShell } from '../../components/ui';
import { spacing } from '../../theme/design-tokens';
import { useIsAdmin } from '../auth/role-gate';
import { LedgerAdvancedFilters, type LedgerAdvancedValues } from './advanced-filters';
import { exceptionPageCopy as copy } from './copy';
import { CreateExceptionPackageDrawer } from './create-drawer';
import { LedgerEmpty } from './empty-state';
import { LedgerFilters, type LedgerFilterValues } from './filters';
import { useExceptionPackageStatusCounts, useExceptionPackages } from './keys';
import {
  defaultLedgerSearch,
  ledgerQuery,
  monthRange,
  patchLedger,
  readLedger,
} from './ledger-params';
import { LedgerChips } from './query-chips';
import { LedgerTable } from './table';
import { VoidExceptionPackageDrawer } from './void-drawer';
import './ledger.css';

const TAB_ITEMS = [
  { key: 'all', label: copy.tabs.all },
  { key: 'active', label: copy.tabs.active },
  { key: 'voided', label: copy.tabs.voided },
];

export function ExceptionPackageList() {
  const [search, setSearch] = useSearchParams();
  const [creating, setCreating] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const [voiding, setVoiding] = useState<ExceptionPackageRow | null>(null);
  const state = readLedger(search);
  const query = useExceptionPackages(ledgerQuery(state));
  const counts = useExceptionPackageStatusCounts(ledgerQuery(state));
  const admin = useIsAdmin();
  const range = monthRange();

  // 首次打开补默认本月；URL 中明确带空日期表示「全部时间」，不再补。
  useEffect(() => {
    if (search.has('dateFrom') || search.has('dateTo')) return;
    const next = new URLSearchParams(search);
    next.set('dateFrom', range.from);
    next.set('dateTo', range.to);
    setSearch(next, { replace: true });
  }, [search, setSearch, range.from, range.to]);

  const change = (values: Record<string, string | undefined>) => setSearch(patchLedger(search, values));
  const clear = () => setSearch(defaultLedgerSearch(undefined, { tab: state.tab, pageSize: state.pageSize }));
  const resetFilters = () => clear();
  const viewAllTime = () => change({ dateFrom: '', dateTo: '', page: '1' });
  const changeTab = (key: string) => change({ status: key === 'all' ? undefined : key, page: '1' });
  const submitFilters = (values: LedgerFilterValues) =>
    change({
      dateFrom: values.range?.[0]?.format('YYYY-MM-DD') ?? '',
      dateTo: values.range?.[1]?.format('YYYY-MM-DD') ?? '',
      ownerCode: values.ownerCode,
      warehouseCode: values.warehouseCode,
      reason: values.reason,
      productKeyword: values.productKeyword?.trim() || undefined,
      page: '1',
    });
  const applyAdvanced = (values: LedgerAdvancedValues) =>
    change({ ownerCode: values.ownerCode, productKeyword: values.productKeyword || undefined, page: '1' });

  const errorInfo = query.error ? friendlyError(query.error) : undefined;
  const migrated = errorInfo?.serverMessage.includes('057');
  return (
    <PageShell
      title={copy.pageTitle}
      icon={<WarningOutlined />}
      description={copy.description}
      actions={
        <Button type="primary" data-testid="exception-create" onClick={() => setCreating(true)}>
          {copy.create}
        </Button>
      }
    >
      <div
        className="exceptions-ledger"
        style={{ display: 'grid', gap: spacing[16], gridTemplateColumns: 'minmax(0,1fr)', minWidth: 0 }}
      >
        <Alert type="info" showIcon title={copy.hint} />
        {state.invalidRange && (
          <div data-testid="exception-bad-range">
            <Alert type="warning" showIcon title={copy.badRange} />
          </div>
        )}
        <LedgerFilters
          key={JSON.stringify([
            state.dateFrom,
            state.dateTo,
            state.allTime,
            state.warehouseCode,
            state.ownerCode,
            state.reason,
            state.productKeyword,
          ])}
          state={state}
          busy={query.isFetching}
          submit={submitFilters}
          reset={resetFilters}
          advanced={() => setAdvanced(true)}
        />
        <LedgerChips state={state} remove={change} clear={clear} />
        {query.error ? (
          <RequestError
            error={query.error}
            retry={query.refetch}
            title={migrated ? '数据库未应用 P6-2 迁移（057），异常包台账暂不可用' : copy.loadFailed}
          />
        ) : query.isPending ? (
          <PageDataSkeleton />
        ) : (
          <>
            <div className="exceptions-summary" data-testid="exception-summary-bar">
              <Typography.Text data-testid="exception-summary">
                {copy.summary(query.data?.summary.packages ?? 0, query.data?.total ?? 0)}
              </Typography.Text>
              <Typography.Text type="secondary" data-testid="exception-status-counts">
                {copy.statusCounts(counts.active, counts.voided)}
              </Typography.Text>
            </div>
            <Tabs activeKey={state.tab} onChange={changeTab} items={TAB_ITEMS} />
            <LedgerTable
              rows={query.data?.items ?? []}
              total={query.data?.total ?? 0}
              loading={query.isFetching}
              state={state}
              canVoid={admin}
              emptyText={
                <LedgerEmpty state={state} create={() => setCreating(true)} viewAllTime={viewAllTime} clear={clear} />
              }
              onVoid={setVoiding}
              change={change}
            />
          </>
        )}
        <LedgerAdvancedFilters open={advanced} state={state} close={() => setAdvanced(false)} apply={applyAdvanced} />
        {creating && <CreateExceptionPackageDrawer onClose={() => setCreating(false)} />}
        {voiding && <VoidExceptionPackageDrawer row={voiding} onClose={() => setVoiding(null)} />}
      </div>
    </PageShell>
  );
}
