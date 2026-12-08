import { useEffect, useMemo } from 'react';
import { Link, useSearchParams } from '@umijs/max';
import { CalendarOutlined } from '@ant-design/icons';
import { Alert, Button, Form, Skeleton, Space, Tabs, Tooltip } from 'antd';
import dayjs from 'dayjs';
import {
  STOCK_AS_OF_SORT_FIELDS,
  shanghaiToday,
} from '@wms/contracts';
import { Card, PageShell } from '../../components/ui';
import { RequestError } from '../../components/RequestError';
import { spacing } from '../../theme/design-tokens';
import { AsOfExport } from './as-of-export';
import { AsOfFilters, type AsOfFormValues } from './as-of-filters';
import { AsOfKpi } from './as-of-kpi';
import { asOfCopy } from './as-of-copy';
import type { AsOfParams } from './as-of-keys';
import { AsOfPendingSection } from './as-of-pending';
import { AsOfSummaryTable, type AsOfSort } from './as-of-table';
import { AsOfWarehouseTotals } from './as-of-warehouse-totals';
import { useStockAsOf } from './use-as-of';

type TabKey = 'result' | 'pending-inbound' | 'pending-outbound';
const TABS: TabKey[] = ['result', 'pending-inbound', 'pending-outbound'];
const DEFAULT_PAGE_SIZE = 50;

function pageSizeValue(value: string | null): number {
  const parsed = Number(value);
  return [50, 100, 200].includes(parsed) ? parsed : DEFAULT_PAGE_SIZE;
}

function sortValue(value: string | null): AsOfSort {
  return STOCK_AS_OF_SORT_FIELDS.includes(value as AsOfSort) ? (value as AsOfSort) : 'warehouseCode';
}

function directionValue(value: string | null): 'asc' | 'desc' {
  return value === 'desc' ? 'desc' : 'asc';
}

function tabValue(value: string | null): TabKey {
  return TABS.includes(value as TabKey) ? (value as TabKey) : 'result';
}

function parseParams(search: URLSearchParams, today: string): AsOfParams {
  const owner = (search.get('owner') ?? '')
    .split(',')
    .map((code) => code.trim())
    .filter(Boolean);
  return {
    date: search.get('date') ?? today,
    warehouse: search.get('warehouse') ?? undefined,
    product: search.get('product') ?? undefined,
    ...(owner.length ? { owner } : {}),
    page: Number(search.get('page')) >= 1 ? Number(search.get('page')) : 1,
    pageSize: pageSizeValue(search.get('pageSize')),
    sortBy: sortValue(search.get('sortBy')),
    direction: directionValue(search.get('direction')),
  };
}

export function StockAsOfPage() {
  const today = useMemo(() => shanghaiToday(), []);
  const [search, setSearch] = useSearchParams();
  const params = parseParams(search, today);
  const tab = tabValue(search.get('tab'));
  const query = useStockAsOf(params);
  const [form] = Form.useForm<AsOfFormValues>();

  useEffect(() => {
    if (search.has('date')) return;
    const next = new URLSearchParams(search);
    next.set('date', today);
    next.set('tab', 'result');
    setSearch(next, { replace: true });
  }, [search, setSearch, today]);

  const patch = (values: Record<string, string | number | undefined>) => {
    const next = new URLSearchParams(search);
    for (const [key, value] of Object.entries(values)) {
      if (value === undefined || value === '' || value === 'all') next.delete(key);
      else next.set(key, String(value));
    }
    if (!next.has('date')) next.set('date', today);
    setSearch(next);
  };
  const initial: AsOfFormValues = {
    date: dayjs(params.date),
    warehouse: params.warehouse,
    owner: params.owner ?? [],
    product: params.product,
  };
  const submit = (values: AsOfFormValues) => {
    patch({
      date: values.date.format('YYYY-MM-DD'),
      warehouse: values.warehouse?.trim(),
      product: values.product?.trim(),
      owner: values.owner?.length ? values.owner.join(',') : undefined,
      tab: 'result',
      page: 1,
    });
  };
  const reset = () => {
    form.resetFields();
    patch({ date: today, warehouse: undefined, product: undefined, owner: undefined, tab: 'result', page: 1 });
  };
  const openTab = (next: TabKey) => patch({ tab: next });

  return (
    <PageShell
      title={asOfCopy.title}
      icon={<CalendarOutlined />}
      description={asOfCopy.description}
      actions={
        <Space size={spacing[8]}>
          <Link to="/stock/query">
            <Button>{asOfCopy.backToQuery}</Button>
          </Link>
          <AsOfExport params={params} disabled={!query.data || query.isFetching} />
        </Space>
      }
    >
      <div
        data-testid="stock-as-of"
        style={{ display: 'grid', gap: spacing[16], gridTemplateColumns: 'minmax(0, 1fr)', minWidth: 0 }}
      >
        <Alert type="info" showIcon title={asOfCopy.todayHint} />
        <Card padding="large">
          <AsOfFilters
            key={JSON.stringify([params.date, params.warehouse, params.owner, params.product])}
            form={form}
            today={today}
            initial={initial}
            busy={query.isFetching}
            submit={submit}
            reset={reset}
          />
        </Card>
        {query.error ? (
          <RequestError error={query.error} retry={query.refetch} />
        ) : !query.data ? (
          <Skeleton data-testid="as-of-loading" active paragraph={{ rows: 6 }} />
        ) : (
          <>
            <div data-testid="as-of-cutoff-line">
              <Tooltip title={asOfCopy.asOfTooltip}>
                <span>{asOfCopy.asOfText(query.data.date)}</span>
              </Tooltip>
            </div>
            <AsOfKpi data={query.data} openTab={openTab} />
            <AsOfWarehouseTotals
              data={query.data}
              loading={query.isFetching}
              pick={(warehouseCode) => patch({ warehouse: warehouseCode, tab: 'result', page: 1 })}
            />
            <Tabs
              data-testid="as-of-tabs"
              activeKey={tab}
              onChange={(key) => openTab(key as TabKey)}
              items={[
                {
                  key: 'result',
                  label: `${asOfCopy.resultTab}（${query.data.total}）`,
                  children: (
                    <>
                      {query.data.negativeRows > 0 && (
                        <Alert
                          data-testid="as-of-negative-hint"
                          type="warning"
                          showIcon
                          title={asOfCopy.negativeHint(query.data.negativeRows)}
                          style={{ marginBlockEnd: 8 }}
                        />
                      )}
                      <AsOfSummaryTable
                        data={query.data}
                        loading={query.isFetching}
                        sortBy={params.sortBy ?? 'warehouseCode'}
                        direction={params.direction ?? 'asc'}
                        change={(values) => patch({ ...values })}
                      />
                    </>
                  ),
                },
                {
                  key: 'pending-inbound',
                  label: `${asOfCopy.pendingInbound}（${query.data.pending.inbound.total}）`,
                  children: (
                    <AsOfPendingSection kind="inbound" pending={query.data.pending} loading={query.isFetching} />
                  ),
                },
                {
                  key: 'pending-outbound',
                  label: `${asOfCopy.pendingOutbound}（${query.data.pending.outbound.total}）`,
                  children: (
                    <AsOfPendingSection kind="outbound" pending={query.data.pending} loading={query.isFetching} />
                  ),
                },
              ]}
            />
          </>
        )}
      </div>
    </PageShell>
  );
}
