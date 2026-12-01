import { useMemo, useState } from 'react';
import { Alert, Button, Drawer, Form, Skeleton, Space, Typography } from 'antd';
import { CalendarOutlined } from '@ant-design/icons';
import { shanghaiToday, tonnes, type StockAsOf } from '@wms/contracts';
import { RequestError } from '../../components/RequestError';
import { SectionTitle } from '../../components/ui';
import { asOfCopy } from './as-of-copy';
import { AsOfExport } from './as-of-export';
import { AsOfFilters, type AsOfFormValues } from './as-of-filters';
import type { AsOfParams } from './as-of-keys';
import { AsOfPending } from './as-of-pending';
import { AsOfSummaryTable } from './as-of-table';
import { useStockAsOf } from './use-as-of';

/** 库存页右上角的「截止日查询」入口：打开只读抽屉，不新增路由或侧栏。 */
export function StockAsOfEntry() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button icon={<CalendarOutlined />} onClick={() => setOpen(true)}>
        {asOfCopy.entry}
      </Button>
      {open && <StockAsOfPanel close={() => setOpen(false)} />}
    </>
  );
}

function StockAsOfPanel({ close }: { close: () => void }) {
  const today = useMemo(() => shanghaiToday(), []);
  const [form] = Form.useForm<AsOfFormValues>();
  const [params, setParams] = useState<AsOfParams>({ date: today });
  const query = useStockAsOf(params);
  const reset = () => {
    form.resetFields();
    form.submit();
  };
  return (
    <Drawer open title={asOfCopy.title} onClose={close} size={1080} styles={{ wrapper: { maxWidth: '100vw' } }}>
      <Space orientation="vertical" size={16} style={{ width: '100%' }}>
        <Alert type="info" showIcon title={asOfCopy.description} />
        <AsOfFilters
          form={form}
          today={today}
          busy={query.isFetching}
          submit={(values) => setParams(toParams(values, today))}
          reset={reset}
        />
        {query.error ? (
          <RequestError error={query.error} retry={query.refetch} />
        ) : query.data ? (
          <AsOfResults data={query.data} params={params} loading={query.isFetching} />
        ) : (
          <Skeleton active paragraph={{ rows: 4 }} />
        )}
      </Space>
    </Drawer>
  );
}

function toParams(values: AsOfFormValues, today: string): AsOfParams {
  const date = values.date ? values.date.format('YYYY-MM-DD') : today;
  const warehouse = values.warehouse?.trim();
  const product = values.product?.trim();
  return {
    date,
    ...(warehouse ? { warehouse } : {}),
    ...(product ? { product } : {}),
    ...(values.owner?.length ? { owner: values.owner } : {}),
  };
}

function AsOfResults({ data, params, loading }: { data: StockAsOf; params: AsOfParams; loading: boolean }) {
  return (
    <Space orientation="vertical" size={16} style={{ width: '100%' }}>
      <SectionTitle title={asOfCopy.resultTitle} extra={<AsOfExport params={params} disabled={loading} />} />
      <Space wrap size={16} align="center">
        <Typography.Text strong data-testid="as-of-totals">
          {`${asOfCopy.totals} ${data.totals.packages} 包 / ${tonnes(data.totals.weightGrams)} 吨`}
        </Typography.Text>
        <Typography.Text type="secondary" data-testid="as-of-cutoff">
          {asOfCopy.cutoff(data.date)}
        </Typography.Text>
      </Space>
      {data.negativeRows > 0 && (
        <div data-testid="as-of-negative-hint">
          <Alert type="warning" showIcon title={asOfCopy.negativeHint(data.negativeRows)} />
        </div>
      )}
      <AsOfSummaryTable data={data} loading={loading} />
      <AsOfPending pending={data.pending} loading={loading} />
    </Space>
  );
}
