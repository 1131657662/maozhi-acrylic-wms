import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, DatePicker, Form, Input, InputNumber, Select, Space, Switch, Tag, Tooltip } from 'antd';
import { SearchOutlined } from '@ant-design/icons';
import dayjs, { type Dayjs } from 'dayjs';
import { masterItemSchema, masterPageSchema, stockAsOfCopy, type MasterItem } from '@wms/contracts';
import { request } from '../../api/client';
import { OwnerSelect, useOwnerDirectory } from '../../components/owner-filter/owner-select';
import { spacing } from '../../theme/design-tokens';
import { asOfCopy } from './as-of-copy';
import { AS_OF_PRESETS, presetDate, presetEnabled, type AsOfPreset } from './as-of-dates';
import type { AsOfBasis, AsOfLayer, AsOfParams } from './as-of-keys';
import { useWarehouseOptions } from './stock-master-fields';

export interface AsOfFormValues {
  date: Dayjs;
  owner?: string[];
  warehouseCodes?: string[];
  productModel?: string[];
  keyword?: string;
  layer?: AsOfLayer;
  basis?: AsOfBasis;
  product?: string;
  packagesMin?: number;
  packagesMax?: number;
  /** 界面按吨录入；提交时换算成整数克（服务端参数 weightGramsMin/Max）。 */
  weightTonnesMin?: number;
  weightTonnesMax?: number;
  negativeOnly?: boolean;
}

const FIELD_DATE = spacing[24] * 7;
const FIELD_WIDE = spacing[24] * 8;
const FIELD_LAYER = spacing[16] * 7;
const FIELD_BASIS = spacing[24] * 7;
const MODEL_WIDTH = spacing[24] * 8;
const RANGE_WIDTH = spacing[24] * 9;
const PRODUCT_WIDTH = spacing[24] * 9;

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

function productLabel(product: MasterItem): string {
  return [product.name, product.model].filter(Boolean).join(' · ');
}

/** 商品单选：选中写商品编码；返回时按编码解析名称，界面不出现内部编码。 */
function ProductField({ value, onChange }: { value?: string; onChange?: (value?: string) => void }) {
  const [keyword, setKeyword] = useState('');
  const label = useProductLabel(value);
  const query = useQuery({
    queryKey: ['stock-as-of-products', keyword],
    queryFn: async () => {
      const search = new URLSearchParams({ page: '1', pageSize: '20', status: 'active', q: keyword });
      const page = await request(`/master/products?${search}`, masterPageSchema);
      return page.items.map((product) => ({ value: product.code, label: productLabel(product) }));
    },
    enabled: keyword.trim().length > 0,
    staleTime: 30_000,
    retry: false,
  });
  const options = useMemo(() => {
    const list = [...(query.data ?? [])];
    if (value && !list.some((option) => option.value === value))
      list.unshift({ value, label: label ?? asOfCopy.summaryOwnerUnknown });
    return list;
  }, [query.data, value, label]);
  return (
    <Select<string>
      showSearch
      allowClear
      aria-label={asOfCopy.product}
      placeholder={asOfCopy.productPlaceholder}
      value={value}
      options={options}
      filterOption={false}
      loading={query.isFetching}
      onSearch={setKeyword}
      onChange={(next) => onChange?.(next)}
      style={{ width: '100%' }}
    />
  );
}

/**
 * 截止库存组合筛选（P17 §4.3 / T28b）：
 * 截止日、货主/仓库/型号多选、关键词、层、统计方式，以及商品、包/吨范围、仅负库存高级条件。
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
    basis: props.params.basis,
    product: props.params.product,
    packagesMin: props.params.packagesMin,
    packagesMax: props.params.packagesMax,
    weightTonnesMin: props.params.weightGramsMin === undefined ? undefined : props.params.weightGramsMin / 1_000_000,
    weightTonnesMax: props.params.weightGramsMax === undefined ? undefined : props.params.weightGramsMax / 1_000_000,
    negativeOnly: props.params.negativeOnly,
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
          label={asOfCopy.date}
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
        <Space size={spacing[8]} wrap style={styles.presets}>
          {AS_OF_PRESETS.map((preset) => (
            <PresetButton
              key={preset}
              preset={preset}
              enabled={presetEnabled(preset, props.today)}
              onClick={() => pick(preset)}
            />
          ))}
        </Space>
        <Form.Item name="owner" label={asOfCopy.owner} style={{ marginBottom: 0, width: FIELD_WIDE }}>
          <OwnerSelect aria-label={asOfCopy.owner} placeholder={asOfCopy.ownerPlaceholder} />
        </Form.Item>
        <Form.Item name="warehouseCodes" label={asOfCopy.warehouse} style={{ marginBottom: 0, width: FIELD_WIDE }}>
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
        <Space size={spacing[8]} style={styles.end}>
          <Button onClick={props.reset} disabled={props.busy}>
            {asOfCopy.reset}
          </Button>
        </Space>
      </div>
      <div style={{ ...styles.row, marginBlockStart: spacing[16] }}>
        <Form.Item name="productModel" label={asOfCopy.model} style={{ marginBottom: 0, width: MODEL_WIDTH }}>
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
        <Form.Item
          name="keyword"
          label={asOfCopy.keyword}
          style={{ flex: '1 1 240px', marginBottom: 0, minWidth: 200 }}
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
        <Form.Item name="layer" label={asOfCopy.layer} style={{ marginBottom: 0, width: FIELD_LAYER }}>
          <Select<AsOfLayer>
            aria-label={asOfCopy.layer}
            options={(['all', 'aggregate', 'bucket'] as AsOfLayer[]).map((layer) => ({
              value: layer,
              label: asOfCopy.layerOptions[layer],
            }))}
          />
        </Form.Item>
        <Form.Item
          name="basis"
          label={asOfCopy.basisLabel}
          extra={asOfCopy.basisHint}
          style={{ marginBottom: 0, width: FIELD_BASIS }}
        >
          <Select<AsOfBasis>
            aria-label={asOfCopy.basisLabel}
            options={(['auto', 'recalc', 'close'] as AsOfBasis[]).map((basis) => ({
              value: basis,
              label: asOfCopy.basisOptions[basis],
            }))}
          />
        </Form.Item>
        <Space size={spacing[8]} style={styles.end}>
          <Button type="primary" htmlType="submit" loading={props.busy}>
            {asOfCopy.query}
          </Button>
        </Space>
      </div>
      <div style={{ ...styles.row, marginBlockStart: spacing[16] }}>
        <Form.Item name="product" label={asOfCopy.product} style={{ marginBottom: 0, width: PRODUCT_WIDTH }}>
          <ProductField />
        </Form.Item>
        <Form.Item label={asOfCopy.packagesRange} style={{ marginBottom: 0, width: RANGE_WIDTH }}>
          <Space size={spacing[8]} style={{ width: '100%' }}>
            <Form.Item name="packagesMin" noStyle>
              <InputNumber aria-label={`${asOfCopy.packagesRange}${asOfCopy.rangeMin}`} min={0} precision={0} placeholder={asOfCopy.rangeMin} style={{ width: '48%' }} />
            </Form.Item>
            <Form.Item name="packagesMax" noStyle>
              <InputNumber aria-label={`${asOfCopy.packagesRange}${asOfCopy.rangeMax}`} min={0} precision={0} placeholder={asOfCopy.rangeMax} style={{ width: '48%' }} />
            </Form.Item>
          </Space>
        </Form.Item>
        <Form.Item label={asOfCopy.tonnesRange} style={{ marginBottom: 0, width: RANGE_WIDTH }}>
          <Space size={spacing[8]} style={{ width: '100%' }}>
            <Form.Item name="weightTonnesMin" noStyle>
              <InputNumber aria-label={`${asOfCopy.tonnesRange}${asOfCopy.rangeMin}`} min={0} step={0.0001} placeholder={asOfCopy.rangeMin} style={{ width: '48%' }} />
            </Form.Item>
            <Form.Item name="weightTonnesMax" noStyle>
              <InputNumber aria-label={`${asOfCopy.tonnesRange}${asOfCopy.rangeMax}`} min={0} step={0.0001} placeholder={asOfCopy.rangeMax} style={{ width: '48%' }} />
            </Form.Item>
          </Space>
        </Form.Item>
        <Form.Item
          name="negativeOnly"
          label={<span>&nbsp;</span>}
          valuePropName="checked"
          style={{ marginBottom: 0, width: spacing[24] * 6 }}
        >
          <Switch checkedChildren={asOfCopy.negativeOnly} unCheckedChildren={asOfCopy.negativeOnly} aria-label={asOfCopy.negativeOnly} />
        </Form.Item>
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
  for (const code of params.owner)
    list.push({ key: `owner-${code}`, label: names.ownerName(code), clear: { owner: params.owner.filter((item) => item !== code) } });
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
  if (params.layer !== 'all') list.push({ key: 'layer', label: asOfCopy.layerOptions[params.layer], clear: { layer: 'all' } });
  if (params.basis !== 'auto')
    list.push({ key: 'basis', label: asOfCopy.basisOptions[params.basis], clear: { basis: 'auto' } });
  if (params.packagesMin !== undefined || params.packagesMax !== undefined)
    list.push({
      key: 'packages-range',
      label: `${asOfCopy.packagesRange} ${params.packagesMin ?? '不限'}–${params.packagesMax ?? '不限'}`,
      clear: { packagesMin: undefined, packagesMax: undefined },
    });
  if (params.weightGramsMin !== undefined || params.weightGramsMax !== undefined)
    list.push({
      key: 'weight-range',
      label: `${asOfCopy.tonnesRange} ${params.weightGramsMin === undefined ? '不限' : params.weightGramsMin / 1_000_000}–${
        params.weightGramsMax === undefined ? '不限' : params.weightGramsMax / 1_000_000
      } 吨`,
      clear: { weightGramsMin: undefined, weightGramsMax: undefined },
    });
  if (params.negativeOnly) list.push({ key: 'negative', label: asOfCopy.negativeOnly, clear: { negativeOnly: false } });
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
  presets: { marginBottom: spacing[4] },
  end: { marginInlineStart: 'auto' },
  chips: { alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: spacing[8], marginBlockStart: spacing[16] },
} as const;
