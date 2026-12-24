import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Button,
  DatePicker,
  Form,
  Input,
  InputNumber,
  Select,
  Space,
  Switch,
  Tag,
  theme,
  Typography,
} from 'antd';
import { InfoCircleOutlined, SearchOutlined } from '@ant-design/icons';
import dayjs, { type Dayjs } from 'dayjs';
import { HintTooltip } from '../../components/HintTooltip';
import {
  masterItemSchema,
  masterPageSchema,
  shanghaiToday,
  stockAsOfCopy,
  tonnes,
  type MasterItem,
  type StockAsOfModelOption,
} from '@wms/contracts';
import { request } from '../../api/client';
import { OwnerSelect, useOwnerDirectory } from '../../components/owner-filter/owner-select';
import { spacing } from '../../theme/design-tokens';
import { asOfCopy } from './as-of-copy';
import { AS_OF_PRESETS, presetDate, presetEnabled, type AsOfPreset } from './as-of-dates';
import {
  AS_OF_MODEL_PAGE_SIZE,
  ownerProductKey,
  parseOwnerProductKey,
  type AsOfBasis,
  type AsOfLayer,
  type AsOfModelOptionsInput,
  type AsOfOwnerProduct,
  type AsOfParams,
} from './as-of-keys';
import { useWarehouseOptions } from './stock-master-fields';
import { useAsOfModelOptions } from './use-as-of';

export interface AsOfFormValues {
  date: Dayjs;
  owner?: string[];
  warehouseCodes?: string[];
  productModel?: string[];
  productCodes?: string[];
  /** P19：型号候选按「货主+商品」成对身份选择（值为 ownerProductKey 编码键）。 */
  ownerProducts?: string[];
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

/**
 * 两行栅格（F-04R）：1440/1280 都不折行、不横滚，列宽按 fr 自适应；
 * 包/吨范围各占一格，内部两个 InputNumber 有可用宽度（≥ 70px），不再出现「最…」截断。
 */
const ROW_ONE = '1.15fr auto 1.1fr 1.1fr 1.55fr 0.75fr 0.85fr auto';
const ROW_TWO = '1.4fr 1fr 0.8fr 1.5fr 1.6fr auto';
/** 包/吨范围里的单个数字框：均分可用宽度，关闭步进按钮把宽度留给输入区。 */
const NUMBER_STYLE = { flex: '1 1 0', minWidth: 0 } as const;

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

interface ModelCandidateLabels {
  ownerProducts: Record<string, string>;
  products: Record<string, string>;
}

interface ModelCandidateProps {
  value?: string[];
  onChange?: (value: string[]) => void;
  /** 已生效条件兜底；表单项挂载后以当前草稿的日期/货主/仓库/层/口径联动。 */
  fallback: {
    date: string;
    owner: string[];
    warehouseCodes: string[];
    layer: AsOfLayer;
    basis: AsOfBasis;
  };
  ownerNameFor?: (code: string) => string;
  onLabels?: (labels: ModelCandidateLabels) => void;
}

function candidateKey(option: StockAsOfModelOption): string {
  return ownerProductKey([option.ownerCode, option.productCode]);
}

function candidateProductLabel(option: StockAsOfModelOption): string {
  return [option.productName, option.productModel].filter(Boolean).join(' · ');
}

function candidateTagLabel(option: StockAsOfModelOption): string {
  return asOfCopy.modelCandidateTag(option.ownerName, option.productName, option.productModel, option.externalCode);
}

/**
 * P19（T28）截止型号候选（服务端 model-options）：按截止日/货主/仓库/层/口径联动，
 * 展示品名/型号/业务编码/货主/仓库数/包吨/仅待确认；片段搜索、多选、连续勾选、清空、应用。
 * - 身份是「货主+商品」成对键（不按 productCode 去重/取值），同款跨货主可区分，应用按 ownerProducts 精确过滤；
 * - 弹层宽于字段并允许换行，业务编码/仓库数/包吨在 1440/1280 可见，不再被 112px 容器裁切；
 * - 候选只来自服务端当前搜索结果；搜索无候选时已选只保留在已选标签，不混列为候选。
 */
function ModelCandidateSelect({ value, onChange, fallback, ownerNameFor, onLabels }: ModelCandidateProps) {
  const { token } = theme.useToken();
  const form = Form.useFormInstance();
  const [keyword, setKeyword] = useState('');
  const deferredKeyword = useDeferredValue(keyword);
  const [labels, setLabels] = useState<Record<string, string>>({});
  const [productLabels, setProductLabels] = useState<Record<string, string>>({});
  const selected = value ?? [];
  const watchedDate = Form.useWatch('date', form);
  const watchedOwner = Form.useWatch('owner', form);
  const watchedWarehouses = Form.useWatch('warehouseCodes', form);
  const watchedLayer = Form.useWatch('layer', form);
  const watchedBasis = Form.useWatch('basis', form);
  const date = (watchedDate ?? (fallback.date ? dayjs(fallback.date) : undefined))?.format('YYYY-MM-DD') ?? '';
  const owner = watchedOwner ?? fallback.owner;
  const warehouseCodes = watchedWarehouses ?? fallback.warehouseCodes;
  const layer = watchedLayer ?? fallback.layer;
  const basis = watchedBasis ?? fallback.basis;
  const input = useMemo<AsOfModelOptionsInput>(
    () => ({
      date,
      owner: owner ?? [],
      warehouseCodes: warehouseCodes ?? [],
      layer: layer ?? 'all',
      basis: basis ?? 'auto',
      keyword: deferredKeyword.trim() || undefined,
      page: 1,
      pageSize: AS_OF_MODEL_PAGE_SIZE,
    }),
    [date, owner, warehouseCodes, layer, basis, deferredKeyword],
  );
  const query = useAsOfModelOptions(input, Boolean(date) && date <= shanghaiToday());
  useEffect(() => {
    const list = query.data?.options;
    if (!list?.length) return;
    const nextOwner: Record<string, string> = {};
    const nextProduct: Record<string, string> = {};
    for (const option of list) {
      nextOwner[candidateKey(option)] = candidateTagLabel(option);
      nextProduct[option.productCode] = candidateProductLabel(option);
    }
    setLabels((previous) => {
      const next = { ...previous };
      let changed = false;
      for (const [key, label] of Object.entries(nextOwner)) {
        if (next[key] !== label) {
          next[key] = label;
          changed = true;
        }
      }
      return changed ? next : previous;
    });
    setProductLabels((previous) => {
      const next = { ...previous };
      let changed = false;
      for (const [key, label] of Object.entries(nextProduct)) {
        if (next[key] !== label) {
          next[key] = label;
          changed = true;
        }
      }
      return changed ? next : previous;
    });
  }, [query.data]);
  useEffect(() => {
    if (Object.keys(labels).length || Object.keys(productLabels).length)
      onLabels?.({ ownerProducts: labels, products: productLabels });
  }, [labels, productLabels, onLabels]);
  const candidates = useMemo(
    () => (query.data?.options ?? []).map((option) => ({ key: candidateKey(option), option })),
    [query.data],
  );
  const options = useMemo(() => {
    const list: { value: string; label: string }[] = [];
    const seen = new Set<string>();
    for (const { key, option } of candidates) {
      if (seen.has(key)) continue;
      seen.add(key);
      list.push({ value: key, label: candidateTagLabel(option) });
    }
    return list;
  }, [candidates]);
  const byKey = useMemo(() => new Map(candidates.map(({ key, option }) => [key, option])), [candidates]);
  const fallbackTag = (key: string) => {
    const pair = parseOwnerProductKey(key);
    if (!pair) return asOfCopy.modelCandidatesSelectedUnknown;
    return asOfCopy.ownerProductFallback(ownerNameFor?.(pair[0]));
  };
  const total = query.data?.total ?? 0;
  const shown = query.data?.options.length ?? 0;
  const footer = query.data
    ? total > shown
      ? asOfCopy.modelCandidateMore(shown, total)
      : asOfCopy.modelCandidateFooter(total, selected.length)
    : asOfCopy.modelCandidatesHint;
  const notFound = query.isError ? (
    <Space direction="vertical" size={4}>
      <Typography.Text type="danger">{asOfCopy.modelCandidatesFailed}</Typography.Text>
      <Button size="small" onClick={() => void query.refetch()}>
        {asOfCopy.invalidRetry}
      </Button>
    </Space>
  ) : query.isFetching ? (
    <Typography.Text type="secondary">{asOfCopy.disabledReason.loadingData}</Typography.Text>
  ) : query.data?.total === 0 ? (
    <Typography.Text type="secondary">
      {selected.length ? asOfCopy.modelCandidatesNoMatchWithSelected : asOfCopy.modelCandidatesEmpty}
    </Typography.Text>
  ) : (
    <Typography.Text type="secondary">{asOfCopy.modelCandidatesNoMatch}</Typography.Text>
  );
  return (
    <div data-testid="as-of-model-candidates" style={{ minWidth: 0, width: '100%' }}>
      <Select<string[]>
        mode="multiple"
        allowClear
        showSearch
        aria-label={asOfCopy.modelCandidates}
        placeholder={asOfCopy.modelCandidatesPlaceholder}
        value={selected}
        options={options}
        filterOption={false}
        searchValue={keyword}
        onSearch={setKeyword}
        autoClearSearchValue={false}
        // 固定最多显示 1 个真实标签（货主 · 品名/型号 · 业务编码）+ 溢出占位，避免响应式把所有真实标签折叠隐藏。
        maxTagCount={1}
        maxTagPlaceholder={(omitted) => asOfCopy.modelTagMore(omitted.length)}
        popupMatchSelectWidth={false}
        styles={{
          popup: {
            root: { minWidth: 460, maxWidth: 680 },
            listItem: { height: 'auto', whiteSpace: 'normal', paddingBlock: spacing[8] },
          },
        }}
        tagRender={({ value: itemValue, label, closable, onClose, isMaxTag }) => {
          if (isMaxTag) {
            return (
              <Tag data-testid="as-of-model-tag-rest" style={styles.modelTag}>
                <span style={styles.modelTagText}>{label}</span>
              </Tag>
            );
          }
          const key = String(itemValue);
          return (
            <Tag data-testid="as-of-model-tag" closable={closable} onClose={onClose} style={styles.modelTag}>
              <span style={styles.modelTagText}>{labels[key] ?? fallbackTag(key)}</span>
            </Tag>
          );
        }}
        loading={query.isFetching}
        onChange={(next) => onChange?.(next ?? [])}
        optionRender={(option) => {
          const key = String(option.value);
          const item = byKey.get(key);
          if (!item) return <span>{labels[key] ?? fallbackTag(key)}</span>;
          return (
            <div
              data-testid="as-of-model-option"
              style={{ ...styles.modelOption, whiteSpace: 'normal', overflowWrap: 'anywhere', lineHeight: 1.4 }}
            >
              <div style={styles.modelOptionTitle}>
                <span>{item.productName}</span>
                {item.productModel ? <span style={styles.modelOptionModel}>{item.productModel}</span> : null}
                {item.pendingOnly ? (
                  <Tag color="warning" style={styles.modelOptionTag}>
                    {asOfCopy.modelCandidatesPendingOnly}
                  </Tag>
                ) : null}
              </div>
              <span style={{ color: token.colorTextSecondary }}>
                {asOfCopy.modelCandidateMeta(
                  item.ownerName,
                  item.externalCode ?? asOfCopy.unrecordedCode,
                  item.warehouseCount,
                  item.packages,
                  tonnes(item.weightGrams),
                )}
              </span>
            </div>
          );
        }}
        popupRender={(menu) => (
          <>
            {menu}
            <div style={{ ...styles.modelFooter, borderTop: `1px solid ${token.colorBorderSecondary}` }}>
              <Typography.Text type="secondary" style={styles.modelFooterText}>
                {footer}
              </Typography.Text>
              <Space size={4}>
                <Button
                  size="small"
                  data-testid="as-of-model-clear"
                  disabled={!selected.length}
                  onClick={() => onChange?.([])}
                >
                  {asOfCopy.modelCandidateClear}
                </Button>
                <Button
                  size="small"
                  type="primary"
                  data-testid="as-of-model-apply"
                  onClick={() => form.submit()}
                >
                  {asOfCopy.modelCandidateApply}
                </Button>
              </Space>
            </div>
          </>
        )}
        notFoundContent={notFound}
        style={{ width: '100%' }}
      />
    </div>
  );
}

function HintLabel({ text, hint }: { text: string; hint: string }) {
  return (
    <span style={{ whiteSpace: 'nowrap' }}>
      {text}
      <HintTooltip title={hint} focusable wrapperLabel={hint}>
        <InfoCircleOutlined style={{ marginInlineStart: spacing[4], opacity: 0.65 }} aria-label={hint} />
      </HintTooltip>
    </span>
  );
}

function sameList(left: string[] | undefined, right: string[]): boolean {
  const a = [...new Set((left ?? []).map((item) => item.trim()).filter(Boolean))].sort();
  const b = [...new Set(right.map((item) => item.trim()).filter(Boolean))].sort();
  return a.length === b.length && a.every((item, index) => item === b[index]);
}

function sameOwnerProducts(left: string[] | undefined, right: AsOfOwnerProduct[]): boolean {
  const leftKeys = [
    ...new Set(
      (left ?? [])
        .map(parseOwnerProductKey)
        .filter((pair): pair is AsOfOwnerProduct => Boolean(pair))
        .map(ownerProductKey),
    ),
  ].sort();
  const rightKeys = [...new Set(right.map(ownerProductKey))].sort();
  return leftKeys.length === rightKeys.length && leftKeys.every((key, index) => key === rightKeys[index]);
}

/**
 * 截止页草稿守卫：任意筛选控件被修改但未点「查询」时必须识别为脏，页面据此禁用全部下载入口；
 * 恢复原值或新查询+新预览同版后才开放（比较值，不依赖是否 touched）。
 */
export function asOfDraftDirty(values: Partial<AsOfFormValues>, params: AsOfParams): boolean {
  const date = values.date?.format('YYYY-MM-DD');
  if (date !== params.date) return true;
  if (!sameList(values.owner, params.owner)) return true;
  if (!sameList(values.warehouseCodes, params.warehouseCodes)) return true;
  if (!sameList(values.productModel, params.productModel)) return true;
  if (!sameList(values.productCodes, params.productCodes)) return true;
  if (!sameOwnerProducts(values.ownerProducts, params.ownerProducts)) return true;
  if ((values.keyword?.trim() || '') !== (params.keyword ?? '')) return true;
  if ((values.layer ?? 'all') !== params.layer) return true;
  if ((values.basis ?? 'auto') !== params.basis) return true;
  if ((values.product?.trim() || '') !== (params.product ?? '')) return true;
  if ((values.packagesMin ?? undefined) !== params.packagesMin) return true;
  if ((values.packagesMax ?? undefined) !== params.packagesMax) return true;
  const grams = (value: number | undefined | null) =>
    value === undefined || value === null ? undefined : Math.round(value * 1_000_000);
  if (grams(values.weightTonnesMin) !== params.weightGramsMin) return true;
  if (grams(values.weightTonnesMax) !== params.weightGramsMax) return true;
  if ((values.negativeOnly === true) !== params.negativeOnly) return true;
  return false;
}

/**
 * 截止库存组合筛选（P17 §4.3 / T28b / T32b；P19 型号候选与精确商品）：
 * 两行内放下截止日、快捷日、货主/仓库/型号候选、层、统计方式、关键词、商品、仅负库存、包/吨范围与查询。
 * 提交即把全部条件写入 URL；重置回到今天 + 无筛选，不会扩大到别的货主。
 */
export function AsOfFilters(props: {
  today: string;
  params: AsOfParams;
  busy: boolean;
  submit: (values: AsOfFormValues) => void;
  patch: (values: Partial<AsOfParams>) => void;
  reset: () => void;
  onDraftChange?: (dirty: boolean) => void;
}) {
  // 表单按 URL 重建：条件变化（含清除单个条件）后控件永远与已生效条件一致。
  const [form] = Form.useForm<AsOfFormValues>();
  const warehouses = useWarehouseOptions();
  const owners = useOwnerDirectory();
  const productName = useProductLabel(props.params.product);
  const [labels, setLabels] = useState<ModelCandidateLabels>({ ownerProducts: {}, products: {} });
  const mergeLabels = useCallback((next: ModelCandidateLabels) => {
    setLabels((previous) => {
      const merged: ModelCandidateLabels = {
        ownerProducts: { ...previous.ownerProducts },
        products: { ...previous.products },
      };
      let changed = false;
      for (const [key, label] of Object.entries(next.ownerProducts)) {
        if (merged.ownerProducts[key] !== label) {
          merged.ownerProducts[key] = label;
          changed = true;
        }
      }
      for (const [key, label] of Object.entries(next.products)) {
        if (merged.products[key] !== label) {
          merged.products[key] = label;
          changed = true;
        }
      }
      return changed ? merged : previous;
    });
  }, []);
  // 组件按 href 重建：挂载时即代表表单与已生效条件一致（无草稿）。
  useEffect(() => {
    props.onDraftChange?.(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const initial: AsOfFormValues = {
    date: dayjs(props.params.date),
    owner: props.params.owner,
    warehouseCodes: props.params.warehouseCodes,
    productModel: props.params.productModel,
    productCodes: props.params.productCodes,
    ownerProducts: props.params.ownerProducts.map(ownerProductKey),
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
  const onValuesChange = () => {
    const values = form.getFieldsValue();
    // 旧链接的 productModel/productCodes 没有可编辑控件（已由型号候选承接）：未改动时按已生效值比较。
    if (values.productModel === undefined) values.productModel = props.params.productModel;
    if (values.productCodes === undefined) values.productCodes = props.params.productCodes;
    if (values.ownerProducts === undefined) values.ownerProducts = props.params.ownerProducts.map(ownerProductKey);
    const dirty = asOfDraftDirty(values, props.params);
    props.onDraftChange?.(dirty);
  };
  const warehouseOptions = warehouses.options;
  const ownerName = (code: string) => owners.byCode.get(code)?.name ?? stockAsOfCopy.missingOwner;
  const warehouseName = (code: string) =>
    warehouseOptions.find((option) => option.value === code)?.label ?? stockAsOfCopy.missingOwner;
  const activeChips = chips(props.params, {
    ownerName,
    warehouseName,
    productName,
    productLabels: labels.products,
    ownerProductLabels: labels.ownerProducts,
  });
  const itemStyle = { marginBottom: 0, minWidth: 0 };
  return (
    <Form<AsOfFormValues>
      data-testid="as-of-filters"
      form={form}
      layout="vertical"
      initialValues={initial}
      onValuesChange={onValuesChange}
      onFinish={(values) => {
        props.onDraftChange?.(false);
        props.submit(values);
      }}
    >
      <div data-testid="as-of-filter-row-1" style={{ ...styles.row, gridTemplateColumns: ROW_ONE }}>
        <Form.Item
          name="date"
          label={<HintLabel text={asOfCopy.date} hint={asOfCopy.dateHint} />}
          rules={[{ required: true, message: asOfCopy.dateRequired }]}
          style={itemStyle}
        >
          <DatePicker
            aria-label={asOfCopy.date}
            allowClear={false}
            format="YYYY-MM-DD"
            disabledDate={(day) => day.isAfter(dayjs(props.today), 'day')}
            style={{ width: '100%' }}
          />
        </Form.Item>
        <div data-testid="as-of-presets" style={styles.presets}>
          <Space size={4} wrap={false}>
            {AS_OF_PRESETS.map((preset) => (
              <PresetButton
                key={preset}
                preset={preset}
                enabled={presetEnabled(preset, props.today)}
                onClick={() => pick(preset)}
              />
            ))}
          </Space>
        </div>
        <Form.Item name="owner" label={asOfCopy.owner} style={itemStyle}>
          <OwnerSelect aria-label={asOfCopy.owner} placeholder={asOfCopy.ownerPlaceholder} />
        </Form.Item>
        <Form.Item name="warehouseCodes" label={asOfCopy.warehouse} style={itemStyle}>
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
          name="ownerProducts"
          label={<HintLabel text={asOfCopy.modelCandidates} hint={asOfCopy.modelCandidatesHint} />}
          style={itemStyle}
        >
          <ModelCandidateSelect
            fallback={{
              date: props.params.date,
              owner: props.params.owner,
              warehouseCodes: props.params.warehouseCodes,
              layer: props.params.layer,
              basis: props.params.basis,
            }}
            ownerNameFor={ownerName}
            onLabels={mergeLabels}
          />
        </Form.Item>
        <Form.Item name="layer" label={asOfCopy.layer} style={itemStyle}>
          <Select<AsOfLayer>
            aria-label={asOfCopy.layer}
            options={(['all', 'aggregate', 'bucket'] as AsOfLayer[]).map((layer) => ({
              value: layer,
              label: asOfCopy.layerOptions[layer],
            }))}
          />
        </Form.Item>
        <Form.Item name="basis" label={<HintLabel text={asOfCopy.basisLabel} hint={asOfCopy.basisHint} />} style={itemStyle}>
          <Select<AsOfBasis>
            aria-label={asOfCopy.basisLabel}
            options={(['auto', 'recalc', 'close'] as AsOfBasis[]).map((basis) => ({
              value: basis,
              label: asOfCopy.basisOptions[basis],
            }))}
          />
        </Form.Item>
        <div style={styles.end}>
          <Button onClick={props.reset} disabled={props.busy}>
            {asOfCopy.reset}
          </Button>
        </div>
      </div>
      <div data-testid="as-of-filter-row-2" style={{ ...styles.row, gridTemplateColumns: ROW_TWO, marginBlockStart: spacing[8] }}>
        <Form.Item name="keyword" label={asOfCopy.keyword} style={itemStyle}>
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
        <Form.Item name="product" label={asOfCopy.product} style={itemStyle}>
          <ProductField />
        </Form.Item>
        <Form.Item name="negativeOnly" label={asOfCopy.negativeOnly} valuePropName="checked" style={itemStyle}>
          <Switch aria-label={asOfCopy.negativeOnly} />
        </Form.Item>
        <Form.Item label={asOfCopy.packagesRange} style={itemStyle}>
          <div style={styles.range}>
            <Form.Item name="packagesMin" noStyle>
              <InputNumber
                aria-label={`${asOfCopy.packagesRange}${asOfCopy.rangeMin}`}
                min={0}
                precision={0}
                placeholder="≥"
                controls={false}
                style={NUMBER_STYLE}
              />
            </Form.Item>
            <span style={styles.rangeDash}>–</span>
            <Form.Item name="packagesMax" noStyle>
              <InputNumber
                aria-label={`${asOfCopy.packagesRange}${asOfCopy.rangeMax}`}
                min={0}
                precision={0}
                placeholder="≤"
                controls={false}
                style={NUMBER_STYLE}
              />
            </Form.Item>
          </div>
        </Form.Item>
        <Form.Item label={asOfCopy.tonnesRange} style={itemStyle}>
          <div style={styles.range}>
            <Form.Item name="weightTonnesMin" noStyle>
              <InputNumber
                aria-label={`${asOfCopy.tonnesRange}${asOfCopy.rangeMin}`}
                min={0}
                step={0.0001}
                placeholder="≥"
                controls={false}
                style={NUMBER_STYLE}
              />
            </Form.Item>
            <span style={styles.rangeDash}>–</span>
            <Form.Item name="weightTonnesMax" noStyle>
              <InputNumber
                aria-label={`${asOfCopy.tonnesRange}${asOfCopy.rangeMax}`}
                min={0}
                step={0.0001}
                placeholder="≤"
                controls={false}
                style={NUMBER_STYLE}
              />
            </Form.Item>
          </div>
        </Form.Item>
        <div style={styles.end}>
          <Button type="primary" htmlType="submit" loading={props.busy}>
            {asOfCopy.query}
          </Button>
        </div>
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
  names: {
    ownerName: (code: string) => string;
    warehouseName: (code: string) => string;
    productName?: string;
    productLabels: Record<string, string>;
    ownerProductLabels: Record<string, string>;
  },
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
  if (params.ownerProducts.length) {
    const resolved = params.ownerProducts
      .map((pair) => names.ownerProductLabels[ownerProductKey(pair)])
      .filter((label): label is string => Boolean(label));
    list.push({
      key: 'owner-products',
      label: asOfCopy.ownerProductsChip(resolved, params.ownerProducts.length),
      clear: { ownerProducts: [], from: params.from === 'model' ? undefined : params.from },
    });
  }
  if (params.productCodes.length) {
    const resolved = params.productCodes.map((code) => names.productLabels[code]).filter((label): label is string => Boolean(label));
    list.push({
      key: 'product-codes',
      label: asOfCopy.productCodesChip(resolved, params.productCodes.length),
      clear: { productCodes: [], from: params.from === 'model' ? undefined : params.from },
    });
  }
  if (params.cells.length) {
    list.push({
      key: 'cells',
      label: asOfCopy.cellsChip(params.cells.length),
      clear: { cells: [], from: params.from === 'selection' ? undefined : params.from },
    });
  }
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
    <Button size="small" disabled={!enabled} onClick={onClick} style={styles.presetButton}>
      {asOfCopy.preset[preset]}
    </Button>
  );
  if (enabled) return button;
  return (
    <HintTooltip title={asOfCopy.presetUnavailable} wrapperLabel={asOfCopy.preset[preset]}>
      {button}
    </HintTooltip>
  );
}

const styles = {
  row: { alignItems: 'end', columnGap: spacing[8], display: 'grid', minWidth: 0, width: '100%' },
  presets: { alignSelf: 'end', display: 'flex', minWidth: 0, paddingBlockEnd: spacing[4] },
  presetButton: { paddingInline: spacing[8] },
  end: { alignSelf: 'end', display: 'flex', justifyContent: 'flex-end', minWidth: 0 },
  range: { alignItems: 'center', display: 'flex', minWidth: 0, width: '100%' },
  rangeDash: { opacity: 0.5, paddingInline: spacing[4] },
  chips: { alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: spacing[8], marginBlockStart: spacing[16] },
  modelOption: { display: 'flex', flexDirection: 'column', gap: spacing[4], minWidth: 0 },
  modelOptionTitle: { alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: spacing[4], minWidth: 0 },
  modelOptionModel: { opacity: 0.75 },
  modelOptionTag: { marginInlineEnd: 0 },
  modelTag: {
    alignItems: 'center',
    display: 'inline-flex',
    marginInlineEnd: spacing[4],
    maxWidth: '100%',
    minWidth: 0,
    overflow: 'hidden',
  },
  modelTagText: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  modelFooter: {
    alignItems: 'center',
    display: 'flex',
    flexWrap: 'wrap',
    gap: spacing[8],
    justifyContent: 'space-between',
    padding: spacing[8],
  },
  modelFooterText: { flex: '1 1 160px', minWidth: 0 },
} as const;
