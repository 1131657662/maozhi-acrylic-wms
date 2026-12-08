import { AutoComplete, Button, Drawer, Form, Space, Typography } from 'antd';
import { useQuery } from '@tanstack/react-query';
import { MasterSelect } from '../master-data/select';
import { masterDataKeys } from '../master-data/keys';
import { spacing } from '../../theme/design-tokens';
import { exceptionPageCopy as copy } from './copy';
import type { LedgerState } from './ledger-params';

export interface LedgerAdvancedValues {
  ownerCode?: string;
  productKeyword?: string;
}

interface ProductOption {
  value: string;
  label: string;
}

function useProductKeywordOptions(keyword: string): ProductOption[] {
  const q = keyword.trim();
  const query = useQuery({
    ...masterDataKeys.list('products', { q, pageSize: 20, status: 'active' }),
    enabled: q.length >= 1,
    staleTime: 30_000,
  });
  return (query.data?.items ?? []).map((item) => ({
    value: item.name,
    label: item.model ? `${item.name} · ${item.model}` : item.name,
  }));
}

export function LedgerAdvancedFilters(props: {
  open: boolean;
  state: LedgerState;
  close: () => void;
  apply: (values: LedgerAdvancedValues) => void;
}) {
  const [form] = Form.useForm<LedgerAdvancedValues>();
  const keyword = Form.useWatch('productKeyword', form) ?? '';
  const options = useProductKeywordOptions(keyword);
  const submit = (values: LedgerAdvancedValues) => {
    props.apply({ ownerCode: values.ownerCode, productKeyword: values.productKeyword?.trim() });
    props.close();
  };
  return (
    <Drawer
      open={props.open}
      title={copy.advancedTitle}
      size={420}
      onClose={props.close}
      destroyOnHidden
      footer={
        <Space size={spacing[8]}>
          <Button onClick={props.close}>{copy.advancedCancel}</Button>
          <Button type="primary" onClick={() => form.submit()}>
            {copy.advancedApply}
          </Button>
        </Space>
      }
    >
      <Typography.Paragraph type="secondary">{copy.filterProductPlaceholder}</Typography.Paragraph>
      <Form<LedgerAdvancedValues>
        form={form}
        layout="vertical"
        initialValues={{ ownerCode: props.state.ownerCode, productKeyword: props.state.productKeyword }}
        onFinish={submit}
      >
        <Form.Item name="ownerCode" label={copy.filterOwner}>
          <MasterSelect catalog="owners" canCreate={false} placeholder={copy.filterOwner} />
        </Form.Item>
        <Form.Item name="productKeyword" label={copy.filterProduct}>
          <AutoComplete
            aria-label={copy.filterProduct}
            allowClear
            filterOption={false}
            options={options}
            placeholder={copy.filterProductPlaceholder}
          />
        </Form.Item>
      </Form>
    </Drawer>
  );
}
