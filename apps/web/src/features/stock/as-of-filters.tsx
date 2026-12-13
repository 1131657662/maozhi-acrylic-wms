import { useQuery } from '@tanstack/react-query';
import { Button, DatePicker, Form, Input, Select, Space, Tag, Tooltip } from 'antd';
import { SearchOutlined } from '@ant-design/icons';
import dayjs, { type Dayjs } from 'dayjs';
import { masterItemSchema, stockAsOfCopy } from '@wms/contracts';
import { request } from '../../api/client';
import { OwnerSelect, useOwnerDirectory } from '../../components/owner-filter/owner-select';
import { spacing } from '../../theme/design-tokens';
import { asOfCopy } from './as-of-copy';
import { AS_OF_PRESETS, presetDate, presetEnabled, type AsOfPreset } from './as-of-dates';
import type { AsOfLayer, AsOfParams } from './as-of-keys';
import { useWarehouseOptions } from './stock-master-fields';

export interface AsOfFormValues {
  date: Dayjs;
  owner?: string[];
  warehouseCodes?: string[];
  productModel?: string[];
  keyword?: string;
  layer?: AsOfLayer;
}

const FIELD_DATE = spacing[24] * 7;
const FIELD_WIDE = spacing[24] * 8;
const FIELD_LAYER = spacing[16] * 7;
const MODEL_WIDTH = spacing[24] * 8;

/** 商品名称解析：界面只显示名称/型号，内部商品编码只在 URL 与请求里定位。 */
function useProductLabel(code?: string) {
  const query = useQuery({
    queryKey: ['stock-as-of-product-label', code],
    queryFn: () => request(`/master/products/${encodeURIComponent(code!)}`, masterItemSchema),
    enabled: Boolean(code),
    staleTime: 60_000,
    retry: false,
  });
  return query.data?.name;
}

function FieldLabel({ children }: { children: string }) {
  return <span>{children}</span>;
}

/**
 * 截止库存组合筛选（P17 §4.3）：截止日、货主多选、仓库多选、型号多选、关键词、层。
 * 提交即把全部条件写入 URL；重置回到今天 + 无筛选，不会扩大到别的货主。
 */
export function AsOfFilters(props: {
  today: string;
  params: AsOfParams;
  busy: boolean;
  submit: (values: AsOfFormValues) => void;
  patch: (values: Partial<AsOfParams>) => void;
  reset: () => void;
}) {
  // 表单按 URL 重建：条件变化（含清除单个条件）后控件永远与已生效条件一致。
  const [form] = Form.useForm<AsOfFormValues>();
  const warehouses = useWarehouseOptions();
  const owners = useOwnerDirectory();
  const productName = useProductLabel(props.params.product);
  const initial: AsOfFormValues = {
    date: dayjs(props.params.date),
    owner: props.params.owner,
    warehouseCodes: props.params.warehouseCodes,
    productModel: props.params.productModel,
    keyword: props.params.keyword,
    layer: props.params.layer,
  };
  const pick = (preset: AsOfPreset) => {
    form.setFieldsValue({ date: dayjs(presetDate(preset, props.today)) });
    form.submit();
  };
  const warehouseOptions = warehouses.options;
  const ownerName = (code: string) => owners.byCode.get(code)?.name ?? stockAsOfCopy.missingOwner;
  const warehouseName = (code: string) =>
    warehouseOptions.find((option) => option.value === code)?.label ?? stockAsOfCopy.missingOwner;
  const activeChips = chips(props.params, { ownerName, warehouseName, productName });
  return (
    <Form<AsOfFormValues> form={form} layout="vertical" initialValues={initial} onFinish={props.submit}>
      <div style={styles.row}>
        <Form.Item
          name="date"
          label={<FieldLabel>{asOfCopy.date}</FieldLabel>}
          extra={asOfCopy.dateHint}
          rules={[{ required: true, message: asOfCopy.dateRequired }]}
          style={{ marginBottom: 0, width: FIELD_DATE }}
        >
          <DatePicker
            aria-label={asOfCopy.date}
            allowClear={false}
            format="YYYY-MM-DD"
            disabledDate={(day) => day.isAfter(dayjs(props.today), 'day')}
            style={{ width: '100%' }}
          />
        </Form.Item>
        <Form.Item name="owner" label={<FieldLabel>{asOfCopy.owner}</FieldLabel>} style={{ marginBottom: 0, width: FIELD_WIDE }}>
          <OwnerSelect aria-label={asOfCopy.owner} placeholder={asOfCopy.ownerPlaceholder} />
        </Form.Item>
        <Form.Item
          name="warehouseCodes"
          label={<FieldLabel>{asOfCopy.warehouse}</FieldLabel>}
          style={{ marginBottom: 0, width: FIELD_WIDE }}
        >
          <Select
            mode="multiple"
            allowClear
            showSearch
            optionFilterProp="label"
            aria-label={asOfCopy.warehouse}
            placeholder={asOfCopy.warehousePlaceholder}
            loading={warehouses.query.isFetching}
            options={warehouseOptions}
            maxTagCount="responsive"
            style={{ width: '100%' }}
          />
        </Form.Item>
        <Form.Item
          name="productModel"
          label={<FieldLabel>{asOfCopy.model}</FieldLabel>}
          style={{ marginBottom: 0, width: MODEL_WIDTH }}
        >
          <Select
            mode="tags"
            allowClear
            aria-label={asOfCopy.model}
            placeholder={asOfCopy.modelPlaceholder}
            tokenSeparators={[',', '，']}
            maxTagCount="responsive"
            style={{ width: '100%' }}
          />
        </Form.Item>
        <Space size={spacing[8]} style={styles.end}>
          <Button onClick={props.reset} disabled={props.busy}>
            {asOfCopy.reset}
          </Button>
        </Space>
      </div>
      <div style={{ ...styles.row, marginBlockStart: spacing[16] }}>
        <Form.Item
          name="keyword"
          label={<FieldLabel>{asOfCopy.keyword}</FieldLabel>}
          style={{ flex: '1 1 260px', marginBottom: 0, minWidth: 220 }}
        >
          <Input
            allowClear
            aria-label={asOfCopy.keyword}
            placeholder={asOfCopy.keywordPlaceholder}
            prefix={<SearchOutlined />}
            onPressEnter={(event) => {
              event.preventDefault();
              form.submit();
            }}
          />
        </Form.Item>
        <Form.Item name="layer" label={<FieldLabel>{asOfCopy.layer}</FieldLabel>} style={{ marginBottom: 0, width: FIELD_LAYER }}>
          <Select<AsOfLayer>
            aria-label={asOfCopy.layer}
            style={{ width: '100%' }}
            options={(['all', 'aggregate', 'bucket'] as AsOfLayer[]).map((layer) => ({
              value: layer,
              label: asOfCopy.layerOptions[layer],
            }))}
          />
        </Form.Item>
        <Space size={spacing[8]} style={styles.end} wrap>
          {AS_OF_PRESETS.map((preset) => (
            <PresetButton
              key={preset}
              preset={preset}
              enabled={presetEnabled(preset, props.today)}
              onClick={() => pick(preset)}
            />
          ))}
          <Button type="primary" htmlType="submit" loading={props.busy}>
            {asOfCopy.query}
          </Button>
        </Space>
      </div>
      {activeChips.length > 0 && (
        <div data-testid="as-of-chips" style={styles.chips}>
          {activeChips.map((chip) => (
            <Tag key={chip.key} closable onClose={() => props.patch(chip.clear)}>
              {chip.label}
            </Tag>
          ))}
          <Button type="link" size="small" onClick={props.reset} data-testid="as-of-chips-clear">
            {asOfCopy.clearFilters}
          </Button>
        </div>
      )}
    </Form>
  );
}

interface Chip {
  key: string;
  label: string;
  clear: Partial<AsOfParams>;
}

function chips(
  params: AsOfParams,
  names: { ownerName: (code: string) => string; warehouseName: (code: string) => string; productName?: string },
): Chip[] {
  const list: Chip[] = [];
  for (const code of params.owner) list.push({ key: `owner-${code}`, label: names.ownerName(code), clear: { owner: params.owner.filter((item) => item !== code) } });
  for (const code of params.warehouseCodes)
    list.push({
      key: `warehouse-${code}`,
      label: names.warehouseName(code),
      clear: { warehouseCodes: params.warehouseCodes.filter((item) => item !== code) },
    });
  for (const model of params.productModel)
    list.push({
      key: `model-${model}`,
      label: `型号 ${model}`,
      clear: { productModel: params.productModel.filter((item) => item !== model) },
    });
  if (params.product)
    list.push({
      key: 'product',
      label: `商品 ${names.productName ?? stockAsOfCopy.missingProduct}`,
      clear: { product: undefined },
    });
  if (params.keyword) list.push({ key: 'keyword', label: `关键词 ${params.keyword}`, clear: { keyword: undefined } });
  if (params.warehouse) list.push({ key: 'warehouse-text', label: asOfCopy.warehouseText(params.warehouse), clear: { warehouse: undefined } });
  if (params.layer !== 'all')
    list.push({ key: 'layer', label: asOfCopy.layerOptions[params.layer], clear: { layer: 'all' } });
  if (params.negativeOnly) list.push({ key: 'negative', label: '仅负库存', clear: { negativeOnly: false } });
  return list;
}

function PresetButton({ preset, enabled, onClick }: { preset: AsOfPreset; enabled: boolean; onClick: () => void }) {
  const button = (
    <Button size="small" disabled={!enabled} onClick={onClick}>
      {asOfCopy.preset[preset]}
    </Button>
  );
  if (enabled) return button;
  return (
    <Tooltip title={asOfCopy.presetUnavailable}>
      <span style={{ display: 'inline-flex' }}>{button}</span>
    </Tooltip>
  );
}

const styles = {
  row: { alignItems: 'flex-end', display: 'flex', flexWrap: 'wrap', gap: spacing[16], minWidth: 0, width: '100%' },
  end: { marginInlineStart: 'auto' },
  chips: { alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: spacing[8], marginBlockStart: spacing[16] },
} as const;
