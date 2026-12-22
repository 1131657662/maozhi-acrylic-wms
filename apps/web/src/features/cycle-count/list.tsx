import { useMemo, useState } from 'react';
import { ScheduleOutlined } from '@ant-design/icons';
import { useSearchParams } from '@umijs/max';
import { useQuery } from '@tanstack/react-query';
import { Button, Tabs } from 'antd';
import type { CycleCountRow } from '@wms/contracts';
import { friendlyError } from '../../api/errors';
import { PageDataSkeleton } from '../../components/loading/page-data-skeleton';
import { RequestError } from '../../components/RequestError';
import { PageShell } from '../../components/ui';
import { spacing } from '../../theme/design-tokens';
import { masterDataKeys } from '../master-data/keys';
import { CycleAdvancedFilters } from './advanced-filters';
import { cyclePageCopy as copy } from './copy';
import { CycleEmpty } from './empty-state';
import { CycleFilters, type CycleFilterValues } from './filters';
import { useCycleCounts } from './keys';
import {
  clearCycleFilters,
  cycleQuery,
  patchCycleSearch,
  readCycleList,
  type CycleListState,
} from './list-params';
import { CycleChips } from './query-chips';
import { CycleCountSchedule } from './schedule';
import { CycleTable } from './table';
import { CreateCycleCountDrawer } from './create-drawer';
import { VoidCycleCountDrawer } from './void-drawer';
import { useFocusReturn } from '../stock/use-focus-return';
import './cycle-counts.css';
import '../../styles/p20-visual.css';

const TAB_ITEMS = [
  { key: 'all', label: copy.tabs.all },
  { key: 'counting', label: copy.tabs.counting },
  { key: 'completed', label: copy.tabs.completed },
  { key: 'voided', label: copy.tabs.voided },
];

export function CycleCountList() {
  const [search, setSearch] = useSearchParams();
  const state = readCycleList(search);
  const query = useCycleCounts(cycleQuery(state));
  const warehouses = useQuery({
    ...masterDataKeys.list('warehouses', { page: 1, pageSize: 200, status: 'all' }),
    staleTime: 60_000,
  });
  const warehouseActive = useMemo(
    () => new Map((warehouses.data?.items ?? []).map((item) => [item.code, item.active])),
    [warehouses.data],
  );
  const [creating, setCreating] = useState<{ warehouseCode?: string } | null>(null);
  const [advanced, setAdvanced] = useState(false);
  const [voiding, setVoiding] = useState<CycleCountRow | null>(null);
  const createFocus = useFocusReturn<HTMLElement>();
  const voidFocus = useFocusReturn<HTMLElement>();
  const openCreate = (warehouseCode?: string, trigger?: HTMLElement) => {
    createFocus.remember(trigger ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null));
    setCreating(warehouseCode ? { warehouseCode } : {});
  };
  const closeCreate = () => {
    setCreating(null);
    createFocus.returnFocus();
  };
  const closeVoid = () => {
    setVoiding(null);
    voidFocus.returnFocus();
  };

  const change = (values: Record<string, string | undefined>) => setSearch(patchCycleSearch(search, values));
  const clear = () => setSearch(clearCycleFilters(search));
  const changeTab = (key: string) =>
    change({ status: key === 'all' ? undefined : key, page: '1' });
  const submitFilters = (values: CycleFilterValues) =>
    change({
      warehouseCode: values.warehouseCode,
      inventoryLayer: values.inventoryLayer,
      cycleType: values.cycleType,
      page: '1',
    });
  const applyAdvanced = (values: {
    dateFrom?: string;
    dateTo?: string;
    keyword?: string;
    filter?: CycleListState['filter'];
  }) =>
    change({ ...values, page: '1' });

  const errorInfo = query.error ? friendlyError(query.error) : undefined;
  const migrated = errorInfo?.code === 'SCHEMA_NOT_MIGRATED';
  return (
    <PageShell
      title={copy.title}
      icon={<ScheduleOutlined />}
      description={copy.description}
      actions={
        <Button
          type="primary"
          data-testid="cycle-create"
          onClick={(event) => openCreate(undefined, event.currentTarget)}
        >
          {copy.create}
        </Button>
      }
    >
      <div
        className="cycle-counts"
        style={{ display: 'grid', gap: spacing[16], gridTemplateColumns: 'minmax(0,1fr)', minWidth: 0 }}
      >
        <CycleCountSchedule onCreate={(warehouseCode) => openCreate(warehouseCode)} />
        <Tabs activeKey={state.tab} onChange={changeTab} items={TAB_ITEMS} />
        <CycleFilters
          key={JSON.stringify([state.warehouseCode, state.inventoryLayer, state.cycleType])}
          state={state}
          busy={query.isFetching}
          submit={submitFilters}
          reset={clear}
          advanced={() => setAdvanced(true)}
        />
        <CycleChips state={state} remove={change} clear={clear} />
        {query.error ? (
          <RequestError
            error={query.error}
            retry={query.refetch}
            title={migrated ? '数据库未应用 P6-3 迁移（049），循环盘点暂不可用' : copy.loadFailed}
          />
        ) : query.isPending ? (
          <PageDataSkeleton />
        ) : (
          <CycleTable
            rows={query.data?.items ?? []}
            total={query.data?.total ?? 0}
            loading={query.isFetching}
            state={state}
            warehouseActive={warehouseActive}
            emptyText={
              <CycleEmpty state={state} create={() => openCreate()} clear={clear} />
            }
            onVoid={(row) => {
              voidFocus.rememberActive();
              setVoiding(row);
            }}
            change={change}
          />
        )}
        <CycleAdvancedFilters
          open={advanced}
          state={state}
          close={() => setAdvanced(false)}
          apply={applyAdvanced}
        />
        {creating && (
          <CreateCycleCountDrawer
            initialWarehouseCode={creating.warehouseCode}
            onClose={closeCreate}
          />
        )}
        {voiding && <VoidCycleCountDrawer row={voiding} onClose={closeVoid} />}
      </div>
    </PageShell>
  );
}
