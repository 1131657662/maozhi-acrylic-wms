import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Button,
  Checkbox,
  Drawer,
  Form,
  Input,
  InputNumber,
  Modal,
  Radio,
  Select,
  Space,
  theme,
} from 'antd';
import { ProForm, ProFormSelect, ProFormText, QueryFilter } from '@ant-design/pro-components';
import { tonnes, type MasterItem } from '@wms/contracts';
import { masterDataKeys } from '../master-data/keys';
import { displayProductCode } from '../../lib/product-label';
import { fontSize, spacing } from '../../theme/design-tokens';
import type { ListParams } from '../web-lists/keys';
import type { ListState } from '../../components/BusinessList/use-list-state';
import { OwnerFormField } from '../../components/owner-filter/owner-field';
import { bucketCopy } from './bucket-copy';
import { bucketPieceWeightGrams } from './bucket-params';
import { useOwnerCapabilityEffective } from '../master-data/owner-capability';
import { useCustomFieldDefinitions } from '../custom-fields/queries';
import { WarehouseMasterField, ProductMasterField } from './stock-master-fields';
import { stockPageCopy } from './stock-copy';

const copy = stockPageCopy;

/** 快捷条件与高级筛选共用的一组值；高级筛选单独在抽屉里应用。 */
export interface StockFilterForm {
  keyword?: string;
  match?: 'contains' | 'exact';
  owner?: string[];
  warehouseCodes?: string;
  productCode?: string;
  productCodes?: string[];
  productModel?: string;
  externalCode?: string;
  batchNo?: string;
  grade?: string;
  pieceWeight?: string;
  packagesMin?: number;
  packagesMax?: number;
  weightTonnesMin?: number;
  weightTonnesMax?: number;
  agingBucket?: string;
  hasUnaging?: boolean;
  lastMovementRange?: [string | null, string | null];
  hasPending?: boolean;
  hasStock?: boolean;
  zeroStock?: boolean;
  negativeStock?: boolean;
  planGap?: boolean;
  categoryCodes?: string[];
  packagingTraits?: string[];
  packageColors?: string[];
  units?: string[];
  attributes?: Record<string, string>;
}

/** 高级筛选管理的 URL 条件：快捷表单提交时必须原样保留。 */
export const ADVANCED_KEYS = [
  'productCodes',
  'productMode',
  'productModel',
  'externalCode',
  'batchNo',
  'grade',
  'packagesMin',
  'packagesMax',
  'weightGramsMin',
  'weightGramsMax',
  'agingBucket',
  'hasUnaging',
  'lastMovementFrom',
  'lastMovementTo',
  'hasPending',
  'hasStock',
  'zeroStock',
  'negativeStock',
  'planGap',
  'categoryCodes',
  'packagingTraits',
  'packageColors',
  'units',
  'attributes',
] as const;

const PRESERVED_KEYS = [
  'warehouse',
  'product',
  'view',
  'split',
  'show',
  'layer',
  'productList',
  'listMode',
  'source',
  'scope',
  'sortBy',
  'direction',
  'pageSize',
  'drilldown',
  'cutoffDay',
  'basis',
  'movement',
  'movements',
  'types',
  ...ADVANCED_KEYS,
] as const;

const flagOn = (value: string | undefined): boolean => value === '1' || value === 'true';
const splitCodes = (value: string | undefined): string[] =>
  (value ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
const gramsToTonnes = (grams: string | undefined): number | undefined => {
  const value = Number(grams);
  if (!Number.isFinite(value)) return undefined;
  return Number((value / 1_000_000).toFixed(4));
};

function parseAttributes(value: string | undefined): Record<string, string> | undefined {
  if (!value) return undefined;
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return undefined;
    const entries = Object.entries(parsed as Record<string, unknown>)
      .filter(([, item]) => typeof item === 'string' && item.trim() !== '')
      .map(([key, item]) => [key, String(item).trim()]);
    return entries.length ? Object.fromEntries(entries) : undefined;
  } catch {
    return undefined;
  }
}

/** URL → 表单回填：只映射本页管理的条件，其余条件原样保留在 URL。 */
export function stockFilterFormValues(params: ListParams): StockFilterForm {
  const range: [string | null, string | null] | undefined =
    params.lastMovementFrom || params.lastMovementTo
      ? [params.lastMovementFrom ?? null, params.lastMovementTo ?? null]
      : undefined;
  return {
    keyword: params.keyword ?? '',
    match: flagOn(params.exact) ? 'exact' : 'contains',
    owner: params.owner ? splitCodes(params.owner) : undefined,
    warehouseCodes: params.warehouseCodes ?? '',
    productCode: params.productCode ?? '',
    productCodes: params.productCodes ? splitCodes(params.productCodes) : undefined,
    productModel: params.productModel ?? '',
    externalCode: params.externalCode ?? '',
    batchNo: params.batchNo ?? '',
    grade: params.grade ?? '',
    pieceWeight: params.pieceWeight ?? '',
    packagesMin: params.packagesMin ? Number(params.packagesMin) : undefined,
    packagesMax: params.packagesMax ? Number(params.packagesMax) : undefined,
    weightTonnesMin: gramsToTonnes(params.weightGramsMin),
    weightTonnesMax: gramsToTonnes(params.weightGramsMax),
    agingBucket: params.agingBucket,
    hasUnaging: flagOn(params.hasUnaging),
    lastMovementRange: range,
    hasPending: flagOn(params.hasPending),
    hasStock: flagOn(params.hasStock),
    zeroStock: flagOn(params.zeroStock),
    negativeStock: flagOn(params.negativeStock),
    planGap: flagOn(params.planGap),
    categoryCodes: params.categoryCodes ? splitCodes(params.categoryCodes) : undefined,
    packagingTraits: params.packagingTraits ? splitCodes(params.packagingTraits) : undefined,
    packageColors: params.packageColors ? splitCodes(params.packageColors) : undefined,
    units: params.units ? splitCodes(params.units) : undefined,
    attributes: parseAttributes(params.attributes),
  };
}

/** 快捷表单 → URL（保留高级筛选、视图、层与清单条件）；精确按整值清单匹配处理。 */
export function quickFilterParams(values: StockFilterForm, params: ListParams, bucket = false): ListParams {
  const next: ListParams = {};
  for (const key of PRESERVED_KEYS) {
    const value = params[key];
    if (value !== undefined && value !== '') next[key] = value;
  }
  const put = (key: string, value: string | number | undefined) => {
    if (value === undefined) return;
    const text = String(value).trim();
    if (text === '') delete next[key];
    else next[key] = text;
  };
  put('owner', values.owner?.join(','));
  put('warehouseCodes', values.warehouseCodes);
  put('productCode', values.productCode);
  if (bucket) {
    put('batchNo', values.batchNo);
    put('grade', values.grade);
    put('pieceWeight', values.pieceWeight);
  }
  const keyword = values.keyword?.trim() ?? '';
  delete next.exact;
  if (keyword && values.match === 'exact') {
    const items = keyword
      .split(/[,\n，]/)
      .map((item) => item.trim())
      .filter(Boolean);
    put('productList', items.join(','));
    next.listMode = 'match';
    delete next.keyword;
  } else {
    put('keyword', keyword);
  }
  if (next.view && next.view !== 'rows') for (const key of ['hasPending', 'planGap', 'agingBucket', 'hasUnaging']) delete next[key];
  if (next.split) for (const key of ['hasPending', 'planGap', 'agingBucket', 'hasUnaging']) delete next[key];
  return next;
}

/** 高级筛选 → URL 增量；空值即删除该条件。 */
export function advancedFilterParams(values: StockFilterForm): ListParams {
  const next: ListParams = {};
  const put = (key: string, value: string | number | undefined) => {
    if (value === undefined) return;
    const text = String(value).trim();
    if (text !== '') next[key] = text;
  };
  put('productCodes', values.productCodes?.join(','));
  if (values.productCodes?.length) next.productMode = 'any';
  put('productModel', values.productModel);
  put('externalCode', values.externalCode);
  put('batchNo', values.batchNo);
  put('grade', values.grade);
  put('packagesMin', values.packagesMin);
  put('packagesMax', values.packagesMax);
  put('weightGramsMin', values.weightTonnesMin === undefined ? undefined : Math.round(values.weightTonnesMin * 1_000_000));
  put('weightGramsMax', values.weightTonnesMax === undefined ? undefined : Math.round(values.weightTonnesMax * 1_000_000));
  put('agingBucket', values.agingBucket);
  if (values.hasUnaging) next.hasUnaging = '1';
  if (values.lastMovementRange?.[0]) next.lastMovementFrom = values.lastMovementRange[0];
  if (values.lastMovementRange?.[1]) next.lastMovementTo = values.lastMovementRange[1];
  for (const key of ['hasPending', 'hasStock', 'zeroStock', 'negativeStock', 'planGap'] as const) {
    if (values[key]) next[key] = '1';
  }
  put('categoryCodes', values.categoryCodes?.join(','));
  put('packagingTraits', values.packagingTraits?.join(','));
  put('packageColors', values.packageColors?.join(','));
  put('units', values.units?.join(','));
  const attributes = Object.entries(values.attributes ?? {}).filter(([, text]) => text.trim() !== '');
  if (attributes.length) next.attributes = JSON.stringify(Object.fromEntries(attributes.map(([key, text]) => [key, text.trim()])));
  return next;
}

/** 查询条件区：综合搜索 + 货主/仓库/商品 + 匹配方式；其余条件走高级筛选抽屉。 */
export function StockQueryFilter({
  state,
  bucket = false,
  viewMenu,
}: {
  state: ListState;
  bucket?: boolean;
  /** 保存视图/常用查询入口：与查询按钮同一行，避免额外占一行。 */
  viewMenu?: ReactNode;
}) {
  const values = stockFilterFormValues(state.params);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  return (
    <>
      <QueryFilter<StockFilterForm>
        key={JSON.stringify({ ...values, productCodes: undefined, productModel: undefined, attributes: undefined })}
        initialValues={values}
        labelWidth="auto"
        span={{ xs: 24, sm: 12, md: 8, lg: 6, xl: 6, xxl: 6 }}
        defaultCollapsed={false}
        onFinish={async (form) => {
          state.searchFor(quickFilterParams(form, state.params, bucket));
          return true;
        }}
        onReset={state.reset}
        submitter={false}
      >
        <ProFormText
          name="keyword"
          label={copy.search.label}
          placeholder={copy.search.placeholder}
          fieldProps={{ allowClear: true, maxLength: 80, style: { width: 200 } }}
          width={200}
          tooltip={copy.search.hint}
        />
        <ProFormSelect
          name="match"
          label="匹配方式"
          options={[
            { value: 'contains', label: copy.search.contains },
            { value: 'exact', label: copy.search.exact },
          ]}
          width={120}
        />
        <OwnerFormField />
        <WarehouseMasterField
          name="warehouseCodes"
          initialValue={state.params.warehouseCodes}
          clearLegacy="warehouse"
          width={160}
        />
        <ProductMasterField name="productCode" initialValue={state.params.productCode} clearLegacy="product" width={180} />
        {bucket && (
          <>
            <ProFormText name="batchNo" label={bucketCopy.filterBatchNo} placeholder={bucketCopy.filterBatchNoPlaceholder} width={160} />
            <ProFormText name="grade" label={bucketCopy.filterGrade} placeholder={bucketCopy.filterGradePlaceholder} width={160} />
            <ProFormText
              name="pieceWeight"
              label={bucketCopy.filterPieceWeight}
              placeholder={bucketCopy.filterPieceWeightPlaceholder}
              width={200}
              rules={[
                {
                  validator: async (_: unknown, value: string) => {
                    if (!value) return;
                    if (bucketPieceWeightGrams(value) === undefined) throw new Error(bucketCopy.pieceWeightInvalid);
                  },
                },
              ]}
            />
          </>
        )}
        <FilterActions state={state} onAdvanced={() => setAdvancedOpen(true)} viewMenu={viewMenu} />
      </QueryFilter>
      <StockAdvancedFilters open={advancedOpen} state={state} onClose={() => setAdvancedOpen(false)} />
    </>
  );
}

/** 查询/重置/高级筛选与条件同一网格行，避免提交按钮独占一行。 */
function FilterActions({
  state,
  onAdvanced,
  viewMenu,
}: {
  state: ListState;
  onAdvanced: () => void;
  viewMenu?: ReactNode;
}) {
  const form = Form.useFormInstance<StockFilterForm>();
  return (
    <ProForm.Item label=" " colon={false}>
      <Space size={spacing[8]} wrap>
        <Button size="small" type="primary" onClick={() => form.submit()} data-testid="stock-filter-submit">
          查询
        </Button>
        <Button
          size="small"
          onClick={() => {
            form.resetFields();
            state.reset();
          }}
        >
          重置
        </Button>
        <Button size="small" onClick={onAdvanced} data-testid="stock-advanced-open">
          {copy.search.advanced}
        </Button>
        {viewMenu}
      </Space>
    </ProForm.Item>
  );
}

/** 高级筛选抽屉：条件单独应用，关闭后由 chips 显示并逐个移除。 */
export function StockAdvancedFilters({ open, state, onClose }: { open: boolean; state: ListState; onClose: () => void }) {
  const [form] = Form.useForm<StockFilterForm>();
  const initial = stockFilterFormValues(state.params);
  const apply = () => {
    const values = form.getFieldsValue();
    const patch = advancedFilterParams(values);
    const full: ListParams = { ...patch };
    for (const key of ADVANCED_KEYS) if (!(key in patch)) full[key] = '';
    state.change({ ...full, page: '1' });
    onClose();
  };
  const clear = () => {
    const full: ListParams = { page: '1' };
    for (const key of ADVANCED_KEYS) full[key] = '';
    state.change(full);
    form.resetFields();
  };
  return (
    <Drawer
      open={open}
      onClose={onClose}
      width={520}
      title={copy.search.advanced}
      destroyOnHidden
      extra={
        <Space>
          <Button onClick={clear}>重置</Button>
          <Button type="primary" onClick={apply} data-testid="stock-advanced-apply">
            应用
          </Button>
        </Space>
      }
    >
      <Form<StockFilterForm> form={form} layout="vertical" initialValues={initial} data-testid="stock-advanced-filters">
        <Form.Item label={copy.search.multiProduct} name="productCodes">
          <ProductMultiSelect />
        </Form.Item>
        <Form.Item label="业务编码" name="externalCode">
          <Input allowClear placeholder="整值匹配，如 003" />
        </Form.Item>
        <Form.Item label="型号" name="productModel">
          <Input allowClear placeholder="多个型号用逗号分隔" />
        </Form.Item>
        <CategoryField />
        <Form.Item label="包装特征" name="packagingTraits">
          <Select mode="tags" allowClear placeholder="输入后回车，可多项" open={false} tokenSeparators={[',', '，']} />
        </Form.Item>
        <Form.Item label="包装颜色" name="packageColors">
          <Select mode="tags" allowClear placeholder="输入后回车，可多项" open={false} tokenSeparators={[',', '，']} />
        </Form.Item>
        <Form.Item label="单位" name="units">
          <Select mode="tags" allowClear placeholder="输入后回车，可多项" open={false} tokenSeparators={[',', '，']} />
        </Form.Item>
        <AttributeFields />
        <Form.Item label="批号" name="batchNo">
          <Input allowClear placeholder="精确匹配" />
        </Form.Item>
        <Form.Item label="等级" name="grade">
          <Input allowClear placeholder="需同时填写批号" />
        </Form.Item>
        <Space size={spacing[16]} wrap>
          <Form.Item label="包数下限" name="packagesMin">
            <InputNumber min={0} precision={0} />
          </Form.Item>
          <Form.Item label="包数上限" name="packagesMax">
            <InputNumber min={0} precision={0} />
          </Form.Item>
        </Space>
        <Space size={spacing[16]} wrap>
          <Form.Item label="吨数下限" name="weightTonnesMin">
            <InputNumber min={0} precision={4} />
          </Form.Item>
          <Form.Item label="吨数上限" name="weightTonnesMax">
            <InputNumber min={0} precision={4} />
          </Form.Item>
        </Space>
        <Form.Item label="库龄档" name="agingBucket">
          <Select
            allowClear
            options={[
              { value: '0-30', label: '0–30 天' },
              { value: '31-60', label: '31–60 天' },
              { value: '61-90', label: '61–90 天' },
              { value: '91-180', label: '91–180 天' },
              { value: 'over180', label: '>180 天' },
            ]}
          />
        </Form.Item>
        <Form.Item label="最近变动">
          <DateRangeField />
        </Form.Item>
        <Form.Item name="hasPending" valuePropName="checked">
          <Checkbox>只看有待发</Checkbox>
        </Form.Item>
        <Form.Item name="hasStock" valuePropName="checked">
          <Checkbox>仅看有库存</Checkbox>
        </Form.Item>
        <Form.Item name="zeroStock" valuePropName="checked">
          <Checkbox>只看零余额</Checkbox>
        </Form.Item>
        <Form.Item name="negativeStock" valuePropName="checked">
          <Checkbox>只看负库存</Checkbox>
        </Form.Item>
        <Form.Item name="planGap" valuePropName="checked">
          <Checkbox>只看计划缺口</Checkbox>
        </Form.Item>
        <Form.Item name="hasUnaging" valuePropName="checked">
          <Checkbox>只看不可归龄</Checkbox>
        </Form.Item>
      </Form>
    </Drawer>
  );
}

function CategoryField() {
  const categories = useQuery({
    ...masterDataKeys.list('categories', { page: 1, pageSize: 200, status: 'active' }),
    staleTime: 60_000,
  });
  return (
    <Form.Item label="品类" name="categoryCodes">
      <Select
        mode="multiple"
        allowClear
        optionFilterProp="label"
        placeholder="可多选"
        options={(categories.data?.items ?? []).map((item: MasterItem) => ({ value: item.code, label: item.name }))}
      />
    </Form.Item>
  );
}

/** 商品属性：只呈现当前选中货主有效配置里 searchable 的自定义内容；多货主时不猜谁的配置。 */
function AttributeFields() {
  const form = Form.useFormInstance<StockFilterForm>();
  const owners = Form.useWatch('owner', form) ?? [];
  const ownerCode = owners.length === 1 ? owners[0] : undefined;
  const effective = useOwnerCapabilityEffective(ownerCode);
  const definitions = useCustomFieldDefinitions('product', true, Boolean(ownerCode));
  const labels = new Map((definitions.data?.items ?? []).map((field) => [`cf:${field.fieldKey}`, field.label]));
  const fields = (effective.data?.fields ?? []).filter((field) => field.searchable && field.fieldKey.startsWith('cf:'));
  if (!fields.length) return null;
  return (
    <>
      {fields.map((field) => (
        <Form.Item key={field.fieldKey} name={['attributes', field.fieldKey]} label={labels.get(field.fieldKey) ?? '商品属性'}>
          <Input allowClear placeholder="整值匹配" />
        </Form.Item>
      ))}
    </>
  );
}

function ProductMultiSelect({ value, onChange }: { value?: string[]; onChange?: (value: string[]) => void }) {
  const [keyword, setKeyword] = useState('');
  const [query, setQuery] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setQuery(keyword.trim()), 250);
    return () => clearTimeout(timer);
  }, [keyword]);
  const products = useQuery({
    ...masterDataKeys.list('products', { page: 1, pageSize: 30, status: 'active', q: query }),
    staleTime: 30_000,
  });
  const options = (products.data?.items ?? []).map((item: MasterItem) => ({
    value: item.code,
    label: [item.name, item.model, item.externalCode ?? displayProductCode(item.code, '')].filter(Boolean).join(' · '),
  }));
  return (
    <Select
      data-testid="stock-multi-product"
      mode="multiple"
      allowClear
      showSearch
      filterOption={false}
      maxTagCount={1}
      value={value}
      onChange={(next) => onChange?.(next)}
      onSearch={setKeyword}
      loading={products.isFetching}
      options={options}
      placeholder="输入名称、型号或业务编码后选择，可多选"
    />
  );
}

/** 最近变动区间：Form 值是 [起, 止]，提交前转成两个上海日期条件。 */
function DateRangeField({ value, onChange }: { value?: [string | null, string | null]; onChange?: (value: [string | null, string | null]) => void }) {
  const parse = (item: string | null | undefined) => item ?? null;
  return (
    <Space size={spacing[8]} wrap>
      <Input
        aria-label="最近变动开始日期"
        placeholder="开始 YYYY-MM-DD"
        value={value?.[0] ?? ''}
        onChange={(event) => onChange?.([event.target.value || null, parse(value?.[1])])}
      />
      <Input
        aria-label="最近变动结束日期"
        placeholder="结束 YYYY-MM-DD"
        value={value?.[1] ?? ''}
        onChange={(event) => onChange?.([parse(value?.[0]), event.target.value || null])}
      />
    </Space>
  );
}

export interface StockDisplayPrefs {
  view: 'rows' | 'by-product' | 'by-warehouse';
  split: '' | 'batch' | 'grade' | 'batch-grade' | 'bucket';
  show: string[];
}

/** 显示与分行：一行代表什么 + 显示项；方案只存本机浏览器。 */
export function StockDisplaySettings({
  open,
  value,
  splitReady,
  onClose,
  onApply,
  onSave,
  onReset,
}: {
  open: boolean;
  value: StockDisplayPrefs;
  splitReady: boolean;
  onClose: () => void;
  onApply: (next: StockDisplayPrefs) => void;
  onSave: (next: StockDisplayPrefs) => void;
  onReset: () => void;
}) {
  const { token } = theme.useToken();
  const [draft, setDraft] = useState<StockDisplayPrefs>(value);
  const signature = `${value.view}|${value.split}|${value.show.join(',')}`;
  useEffect(() => {
    setDraft({ view: value.view, split: value.split, show: [...value.show] });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在打开或显示条件变化时同步草稿
  }, [open, signature]);
  const splitOptions = useMemo(
    () => [
      { value: '', label: copy.view.splitNone },
      { value: 'batch', label: copy.view.splitBatch },
      { value: 'grade', label: copy.view.splitGrade },
      { value: 'batch-grade', label: copy.view.splitBatchGrade },
      { value: 'bucket', label: copy.view.splitBucket },
    ],
    [],
  );
  return (
    <Modal
      open={open}
      title={copy.display.title}
      onCancel={onClose}
      width={560}
      footer={
        <Space>
          <Button onClick={onReset}>{copy.display.reset}</Button>
          <Button onClick={() => onSave(draft)}>{copy.display.save}</Button>
          <Button
            type="primary"
            onClick={() => {
              onApply(draft);
              onClose();
            }}
          >
            应用
          </Button>
        </Space>
      }
      destroyOnHidden
    >
      <div style={{ display: 'grid', gap: spacing[16] }} data-testid="stock-display-settings">
        <section style={{ display: 'grid', gap: spacing[8] }}>
          <strong>{copy.display.rowMode}</strong>
          <Radio.Group
            value={draft.view}
            onChange={(event) => setDraft({ ...draft, view: event.target.value as StockDisplayPrefs['view'], split: '' })}
            options={[
              { value: 'rows', label: copy.view.rows },
              { value: 'by-product', label: copy.view.product },
              { value: 'by-warehouse', label: copy.view.warehouse },
            ]}
          />
          <span style={{ color: token.colorTextSecondary, fontSize: fontSize.auxiliary }}>{copy.view.splitScopeHint}</span>
          <Radio.Group
            value={draft.split}
            onChange={(event) =>
              setDraft({
                ...draft,
                split: event.target.value as StockDisplayPrefs['split'],
                view: event.target.value ? 'rows' : draft.view,
              })
            }
            options={splitOptions}
            disabled={!splitReady}
          />
        </section>
        <section style={{ display: 'grid', gap: spacing[8] }}>
          <strong>{copy.display.columns}</strong>
          <Checkbox.Group
            value={draft.show}
            onChange={(next) => setDraft({ ...draft, show: next.map(String) })}
            options={[
              { value: 'externalCode', label: copy.display.columnExternalCode },
              { value: 'aging', label: copy.display.columnAging },
              { value: 'gap', label: copy.display.columnGap },
              { value: 'lastMovement', label: copy.display.columnLastMovement },
              { value: 'rough', label: copy.display.columnRough },
            ]}
          />
          <span style={{ color: token.colorTextSecondary, fontSize: fontSize.auxiliary }}>{copy.display.localOnly}</span>
        </section>
      </div>
    </Modal>
  );
}

/** 与卡片同宽的数量文案：包/吨并列，避免把空值读成 0。 */
export function quantityText(packages: number, weightGrams: number, unit = '包'): string {
  return `${packages} ${unit} / ${tonnes(weightGrams)} 吨`;
}
