import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  App,
  Button,
  Checkbox,
  Drawer,
  Form,
  Input,
  InputNumber,
  Popover,
  Radio,
  Select,
  Space,
  Tag,
  theme,
} from 'antd';
import type { FormInstance } from 'antd';
import {
  defaultStockDisplayPlan,
  ownerCapabilityConfigSchema,
  tonnes,
  type MasterItem,
  type StockDisplayPlanConfig,
  type StockDisplayPlanResponse,
  type WebStockQueryRow,
} from '@wms/contracts';
import { masterDataKeys } from '../master-data/keys';
import { useMasterItem } from '../master-data/use-master-item';
import { displayProductCode } from '../../lib/product-label';
import { fontSize, spacing } from '../../theme/design-tokens';
import type { ListParams } from '../web-lists/keys';
import type { ListState } from '../../components/BusinessList/use-list-state';
import { useOwnerDirectory } from '../../components/owner-filter/owner-select';
import { bucketCopy } from './bucket-copy';
import { bucketPieceWeightGrams } from './bucket-params';
import { useOwnerCapabilityEffective } from '../master-data/owner-capability';
import {
  useOwnerCapabilityOverview,
  useSaveOwnerCapability,
} from '../master-data/owner-capability/use-owner-capability';
import { ownerCapabilityKeys } from '../master-data/owner-capability/keys';
import { useCustomFieldDefinitions } from '../custom-fields/queries';
import { useWarehouseOptions } from './stock-master-fields';
import { stockPageCopy } from './stock-copy';
import { useIsAdmin } from '../auth/role-gate';
import { saveStockDisplayPlan, stockDisplayPlanQuery } from './keys';
import { HintTooltip } from '../../components/HintTooltip';
import { formCopy } from '../../components/form-protection/copy';
import { stockDisplayDirty } from './display-settings-dirty';

const copy = stockPageCopy;

/** 快捷条件与高级筛选共用的一组值；高级筛选单独在抽屉里应用。 */
export interface StockFilterForm {
  keyword?: string;
  searchField?: string;
  match?: 'contains' | 'exact';
  owner?: string[];
  warehouseCodes?: string[];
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
  'productCode',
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
  'cells',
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
const textOf = (value: string | string[] | undefined): string | undefined => {
  if (Array.isArray(value)) {
    const joined = value.map((item) => item.trim()).filter(Boolean).join(',');
    return joined || undefined;
  }
  const text = value?.trim();
  return text || undefined;
};
const listOf = (value: string | string[] | undefined): string[] | undefined => {
  if (Array.isArray(value)) {
    const items = value.map((item) => item.trim()).filter(Boolean);
    return items.length ? items : undefined;
  }
  const items = splitCodes(value);
  return items.length ? items : undefined;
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

/** P19 搜索字段选项：综合 + 多字段；动态属性只在选中单个货主且其有效配置可搜索时提供。 */
export const SEARCH_FIELD_OPTIONS: { value: string; label: string }[] = [
  { value: 'all', label: copy.search.fieldAll },
  { value: 'ownerName', label: copy.search.fieldOwner },
  { value: 'warehouseName', label: copy.search.fieldWarehouse },
  { value: 'name', label: copy.search.fieldName },
  { value: 'model', label: copy.search.fieldModel },
  { value: 'productCode', label: copy.search.fieldProductCode },
  { value: 'externalCode', label: copy.search.fieldExternalCode },
  { value: 'categoryCode', label: copy.search.fieldCategory },
  { value: 'packageType', label: copy.search.fieldPackage },
  { value: 'packageColor', label: copy.search.fieldPackageColor },
  { value: 'strapColor', label: copy.search.fieldStrapColor },
  { value: 'unit', label: copy.search.fieldUnit },
  { value: 'batchNo', label: copy.search.fieldBatchNo },
  { value: 'grade', label: copy.search.fieldGrade },
  { value: 'packagingTrait', label: copy.search.fieldPackagingTrait },
];

export function searchFieldLabel(field: string | undefined): string {
  if (!field || field === 'all') return copy.search.fieldAll;
  const known = SEARCH_FIELD_OPTIONS.find((option) => option.value === field);
  if (known) return known.label;
  if (field.startsWith('cf:')) return copy.search.fieldAttribute;
  return copy.search.fieldUnknown;
}

/** URL → 表单回填：只映射本页管理的条件，其余条件原样保留在 URL。 */
export function stockFilterFormValues(params: ListParams): StockFilterForm {
  const range: [string | null, string | null] | undefined =
    params.lastMovementFrom || params.lastMovementTo
      ? [params.lastMovementFrom ?? null, params.lastMovementTo ?? null]
      : undefined;
  return {
    keyword: params.searchText ?? params.keyword ?? '',
    searchField: params.searchField ?? 'all',
    match: flagOn(params.searchExact) || flagOn(params.exact) ? 'exact' : 'contains',
    owner: params.owner ? splitCodes(params.owner) : undefined,
    warehouseCodes: splitCodes(params.warehouseCodes),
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

/**
 * 快捷表单 → URL（保留高级筛选、视图、层与清单条件）。
 * P19 综合搜索：写 searchText/searchField/searchExact（NFKC、空格 AND、分隔组 OR）；
 * 旧 keyword/fragments/exact/productList 语义由服务端保留，不再由本表单生成。
 */
export function quickFilterParams(values: StockFilterForm, params: ListParams, bucket = false): ListParams {
  const next: ListParams = {};
  for (const key of PRESERVED_KEYS) {
    const value = params[key];
    if (value !== undefined && value !== '') next[key] = value;
  }
  for (const key of ['keyword', 'fragments', 'exact', 'searchText', 'searchField', 'searchExact', 'owner', 'warehouseCodes', 'productCode', 'productCodes', 'productMode']) {
    delete next[key];
  }
  const put = (key: string, value: string | number | undefined) => {
    if (value === undefined) return;
    const text = String(value).trim();
    if (text === '') delete next[key];
    else next[key] = text;
  };
  put('owner', listOf(values.owner)?.join(','));
  const warehouseCodes = listOf(values.warehouseCodes)?.join(',');
  put('warehouseCodes', warehouseCodes);
  if (warehouseCodes) delete next.warehouse;
  // V03：商品单选已移入高级筛选；主表单保留隐藏 productCode 以回填/提交；若表单未携带/为空则保留 URL 现值，
  // 避免隐藏字段初始化或高级筛选清空后的异步回填期间把商品条件误清。
  const productCode = textOf(values.productCode) ?? params.productCode;
  put('productCode', productCode);
  if (productCode) delete next.product;
  const productCodes = listOf(values.productCodes);
  if (productCodes?.length) {
    next.productCodes = productCodes.join(',');
    next.productMode = 'any';
  }
  if (bucket) {
    put('batchNo', textOf(values.batchNo));
    put('grade', textOf(values.grade));
    put('pieceWeight', textOf(values.pieceWeight));
  }
  const keyword = values.keyword?.trim() ?? '';
  const field = values.searchField?.trim();
  if (keyword) {
    if (field === 'batchNo' || field === 'grade') {
      // 批号/等级是库存列表的独立筛选条件（不走综合搜索字段），保持同一查询动作。
      next[field] = keyword;
    } else {
      next.searchText = keyword;
      if (field && field !== 'all') next.searchField = field;
      if (values.match === 'exact') next.searchExact = '1';
    }
    delete next.productList;
    delete next.listMode;
  } else if (field === 'batchNo' || field === 'grade') {
    delete next[field];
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
  put('productCode', values.productCode);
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

function isTextEntry(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

/** Wave 7 V03：多选货主/仓库的折叠标记只显示数量；完整已选名称由 Tooltip 与下方已选 chips 提供。 */
function omittedTagNames(omitted: readonly { label?: unknown; value?: unknown }[]): string[] {
  return omitted
    .map((item) => {
      if (typeof item.label === 'string' || typeof item.label === 'number') return String(item.label);
      return item.value === undefined || item.value === null ? '' : String(item.value);
    })
    .filter(Boolean);
}

/** 查询条件区：一行综合搜索 + 字段/匹配 + 货主/仓库/商品 + 多选商品 + 操作；其余条件走高级筛选抽屉。 */
export function StockQueryFilter({
  state,
  bucket = false,
  viewMenu,
  onOpenList,
  uniqueResult,
  onAddUnique,
}: {
  state: ListState;
  bucket?: boolean;
  /** 保存视图/常用查询入口：与查询按钮同一行，避免额外占一行。 */
  viewMenu?: ReactNode;
  /** 粘贴多行自动打开按清单找货。 */
  onOpenList?: (text: string) => void;
  /** F-04：当前页唯一结果；Enter 在未改变查询时加入统一已选（多结果不误加）。 */
  uniqueResult?: WebStockQueryRow;
  onAddUnique?: (row: WebStockQueryRow) => void;
}) {
  const [form] = Form.useForm<StockFilterForm>();
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const composingRef = useRef(false);
  const instantTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const appliedQuery = () => ({
    keyword: (state.params.searchText ?? '').trim(),
    field: state.params.searchField ?? 'all',
    match: flagOn(state.params.searchExact) || flagOn(state.params.exact) ? 'exact' : 'contains',
  });
  const clearInstant = () => {
    if (instantTimer.current) {
      clearTimeout(instantTimer.current);
      instantTimer.current = null;
    }
  };
  // F-04：受控输入即时刷新（350ms 防抖 + 组合输入保护；显式「查询」按钮与 Enter 语义保留）。
  const scheduleInstant = () => {
    clearInstant();
    instantTimer.current = setTimeout(() => {
      instantTimer.current = null;
      if (composingRef.current) return;
      const current = form.getFieldsValue();
      const keyword = (current.keyword ?? '').trim();
      const field = current.searchField ?? 'all';
      const match = current.match ?? 'contains';
      const applied = appliedQuery();
      if (keyword === applied.keyword && field === applied.field && match === applied.match) return;
      if (!keyword && !applied.keyword) return;
      state.searchFor(quickFilterParams(current, state.params, bucket));
    }, 350);
  };
  useEffect(() => () => clearInstant(), []);
  const values = stockFilterFormValues(state.params);
  const signature = JSON.stringify({ ...values, productModel: undefined, attributes: undefined });
  useEffect(() => {
    form.setFieldsValue(values);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 仅 URL 条件变化时回填，输入中不覆盖
  }, [signature]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey || isTextEntry(event.target)) return;
      const input = document.getElementById('stock-search-input');
      if (!input) return;
      event.preventDefault();
      input.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  const owners = Form.useWatch('owner', form) ?? [];
  const ownerCode = owners.length === 1 ? owners[0] : undefined;
  const fieldOptions = useSearchFieldOptions(ownerCode);
  const { owners: ownerOptions, query: ownerQuery } = useOwnerDirectory();
  const { options: warehouseOptions, query: warehouseQuery } = useWarehouseOptions();
  const currentSearchField = Form.useWatch('searchField', form) ?? 'all';
  const fields = currentSearchField && !fieldOptions.some((option) => option.value === currentSearchField)
    ? [...fieldOptions, { value: currentSearchField, label: searchFieldLabel(currentSearchField) }]
    : fieldOptions;
  const ownerPick = (ownerOptions as MasterItem[]).filter(
    (owner) => owner.active || (owners as string[]).includes(owner.code),
  );
  return (
    <>
      <Form<StockFilterForm>
        form={form}
        layout="inline"
        className="stock-query-filter-row"
        data-testid="stock-query-filter"
        initialValues={values}
        onFinish={(formValues) => {
          state.searchFor(quickFilterParams(formValues, state.params, bucket));
        }}
      >
        {/* F-DR-02：首屏多选商品注册为主表单字段，提交/即时刷新都真正携带 productCodes。 */}
        <Form.Item name="productCodes" hidden>
          <Input />
        </Form.Item>
        {/* V03：商品单选移入高级筛选；主表单隐藏字段仅负责 URL 回填与快捷查询/提交保留。 */}
        <Form.Item name="productCode" hidden>
          <Input />
        </Form.Item>
        <Form.Item name="keyword" className="p20-search-field" style={{ margin: 0 }}>
          <Input
            id="stock-search-input"
            aria-label={copy.search.label}
            placeholder={copy.search.placeholder}
            allowClear
            maxLength={200}
            style={{ width: '100%' }}
            onChange={() => {
              if (!composingRef.current) scheduleInstant();
            }}
            onCompositionStart={() => {
              composingRef.current = true;
              clearInstant();
            }}
            onCompositionEnd={() => {
              composingRef.current = false;
              scheduleInstant();
            }}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing || composingRef.current) return;
              if (event.key === 'Enter') {
                event.preventDefault();
                const current = form.getFieldsValue();
                const keyword = (current.keyword ?? '').trim();
                const applied = appliedQuery();
                const unchanged =
                  keyword !== '' &&
                  keyword === applied.keyword &&
                  (current.searchField ?? 'all') === applied.field &&
                  (current.match ?? 'contains') === applied.match;
                if (unchanged && uniqueResult && onAddUnique) {
                  onAddUnique(uniqueResult);
                  return;
                }
                form.submit();
              }
              if (event.key === 'Escape') {
                form.setFieldValue('keyword', '');
                event.preventDefault();
              }
            }}
            onPaste={(event) => {
              const pasted = event.clipboardData.getData('text');
              if (onOpenList && /[\r\n]/.test(pasted)) {
                event.preventDefault();
                onOpenList(pasted);
              }
            }}
          />
        </Form.Item>
        {/* Wave 7 V03：非搜索筛选控件统一用稳定类名声明默认宽度/最小宽度，不依赖 css-* 生成类名。 */}
        <Form.Item name="searchField" className="p20-filter-field p20-filter-field--mode" style={{ margin: 0 }}>
          <Select aria-label={copy.search.fieldLabel} options={fields} onChange={() => scheduleInstant()} />
        </Form.Item>
        <Form.Item name="match" className="p20-filter-field p20-filter-field--match" style={{ margin: 0 }}>
          <Select
            aria-label="匹配方式"
            onChange={() => scheduleInstant()}
            options={[
              { value: 'contains', label: copy.search.contains },
              { value: 'exact', label: copy.search.exact },
            ]}
          />
        </Form.Item>
        <Form.Item name="owner" className="p20-filter-field p20-filter-field--owner" style={{ margin: 0 }}>
          <Select
            aria-label="货主"
            mode="multiple"
            allowClear
            showSearch
            maxTagCount="responsive"
            maxTagPlaceholder={(omitted) => {
              const names = omittedTagNames(omitted);
              return (
                <HintTooltip title={names.join('、') || undefined}>
                  <span aria-label={names.length ? `另有 ${omitted.length} 项：${names.join('、')}` : undefined}>
                    {`+${omitted.length}`}
                  </span>
                </HintTooltip>
              );
            }}
            loading={ownerQuery.isFetching}
            optionFilterProp="label"
            placeholder="货主"
            options={ownerPick.map((owner) => ({ value: owner.code, label: owner.name }))}
          />
        </Form.Item>
        <Form.Item name="warehouseCodes" className="p20-filter-field p20-filter-field--warehouse" style={{ margin: 0 }}>
          <Select
            aria-label="仓库"
            mode="multiple"
            allowClear
            showSearch
            maxTagCount="responsive"
            maxTagPlaceholder={(omitted) => {
              const names = omittedTagNames(omitted);
              return (
                <HintTooltip title={names.join('、') || undefined}>
                  <span aria-label={names.length ? `另有 ${omitted.length} 项：${names.join('、')}` : undefined}>
                    {`+${omitted.length}`}
                  </span>
                </HintTooltip>
              );
            }}
            loading={warehouseQuery.isFetching}
            optionFilterProp="label"
            placeholder="仓库"
            options={warehouseOptions}
          />
        </Form.Item>
        <MultiProductEntry
          form={form}
          onProductsChange={(next) =>
            state.searchFor(quickFilterParams({ ...form.getFieldsValue(true), productCodes: next }, state.params, bucket))
          }
        />
        <Form.Item className="p20-filter-item p20-filter-item--actions" style={{ margin: 0 }}>
          <Space size={spacing[4]} wrap>
            <Button type="primary" onClick={() => form.submit()} data-testid="stock-filter-submit">
              查询
            </Button>
            <Button
              onClick={() => {
                form.resetFields();
                state.reset();
              }}
            >
              重置
            </Button>
            <Button onClick={() => setAdvancedOpen(true)} data-testid="stock-advanced-open">
              {copy.search.advanced}
            </Button>
            {viewMenu}
          </Space>
        </Form.Item>
        {bucket && (
          <>
            <Form.Item name="batchNo" className="p20-filter-field p20-filter-field--batch" style={{ margin: 0 }}>
              <Input aria-label={bucketCopy.filterBatchNo} placeholder={bucketCopy.filterBatchNoPlaceholder} />
            </Form.Item>
            <Form.Item name="grade" className="p20-filter-field p20-filter-field--grade" style={{ margin: 0 }}>
              <Input aria-label={bucketCopy.filterGrade} placeholder={bucketCopy.filterGradePlaceholder} />
            </Form.Item>
            <Form.Item
              name="pieceWeight"
              className="p20-filter-field p20-filter-field--piece-weight"
              style={{ margin: 0 }}
              rules={[
                {
                  validator: async (_: unknown, value: string) => {
                    if (!value) return;
                    if (bucketPieceWeightGrams(value) === undefined) throw new Error(bucketCopy.pieceWeightInvalid);
                  },
                },
              ]}
            >
              <Input aria-label={bucketCopy.filterPieceWeight} placeholder={bucketCopy.filterPieceWeightPlaceholder} />
            </Form.Item>
          </>
        )}
      </Form>
      <StockAdvancedFilters open={advancedOpen} state={state} onClose={() => setAdvancedOpen(false)} />
    </>
  );
}

function useSearchFieldOptions(ownerCode: string | undefined): { value: string; label: string }[] {
  const effective = useOwnerCapabilityEffective(ownerCode);
  const definitions = useCustomFieldDefinitions('product', true, Boolean(ownerCode));
  return useMemo(() => {
    const labels = new Map((definitions.data?.items ?? []).map((field) => [`cf:${field.fieldKey}`, field.label]));
    const effectiveFields = new Map((effective.data?.fields ?? []).map((field) => [field.fieldKey, field]));
    const base = SEARCH_FIELD_OPTIONS.filter((option) => {
      if (option.value === 'all') return true;
      // 商品编码是库存列表固定可搜索身份项（非内部 UUID），不因货主能力配置被隐藏。
      if (option.value === 'productCode') return true;
      const field = effectiveFields.get(option.value);
      return !field || (field.visible && field.searchable);
    });
    const dynamic = (effective.data?.fields ?? [])
      .filter((field) => field.searchable && field.fieldKey.startsWith('cf:'))
      .map((field) => ({ value: field.fieldKey, label: labels.get(field.fieldKey) ?? copy.search.fieldAttribute }));
    return [...base, ...dynamic];
  }, [effective.data, definitions.data]);
}

function useProductSelectState() {
  const [input, setInput] = useState('');
  const [search, setSearch] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setSearch(input.trim()), 250);
    return () => clearTimeout(timer);
  }, [input]);
  const query = useQuery({
    ...masterDataKeys.list('products', { page: 1, pageSize: 20, status: 'active', q: search }),
    staleTime: 30_000,
  });
  const options = (query.data?.items ?? []).map((item: MasterItem) => ({
    value: item.code,
    label: [item.name, item.model, item.externalCode ?? displayProductCode(item.code, '')].filter(Boolean).join(' · '),
  }));
  return { options, isFetching: query.isFetching, onSearch: setInput };
}

/** 首屏「多选商品」入口：勾选多款按任一命中，选中后由快捷查询提交 productCodes/productMode。 */
function MultiProductEntry({
  form,
  onProductsChange,
}: {
  form: FormInstance<StockFilterForm>;
  /** F-DR-02：首屏多选商品直接进入主查询提交（即时刷新 productCodes/productMode）。 */
  onProductsChange?: (next: string[]) => void;
}) {
  const value = (Form.useWatch('productCodes', form) as string[] | undefined) ?? [];
  const { options, isFetching, onSearch } = useProductSelectState();
  const [open, setOpen] = useState(false);
  const apply = (next: string[]) => {
    form.setFieldValue('productCodes', next);
    onProductsChange?.(next);
  };
  return (
    <Form.Item className="p20-filter-item p20-filter-item--multi" style={{ margin: 0 }}>
      <Popover
        open={open}
        onOpenChange={setOpen}
        trigger="click"
        placement="bottomLeft"
        content={
          <div style={{ display: 'grid', gap: spacing[8], width: 320 }} data-testid="stock-multi-product-popover">
            <Select
              aria-label={copy.search.multiProduct}
              data-testid="stock-multi-product-quick"
              mode="multiple"
              allowClear
              showSearch
              filterOption={false}
              loading={isFetching}
              onSearch={onSearch}
              value={value}
              onChange={(next) => apply(next)}
              options={options}
              placeholder={copy.search.multiProductHint}
              style={{ width: '100%' }}
              // F-DR-02：下拉渲染在 Popover 内，避免点选项时 Popover 判定外部点击关闭导致选择无效。
              getPopupContainer={(node) => node.parentElement ?? document.body}
            />
            <div style={{ alignItems: 'center', display: 'flex', gap: spacing[8], justifyContent: 'space-between', order: -1 }}>
              <span
                data-testid="stock-multi-product-count"
                style={{ color: 'var(--wms-color-text-secondary)', fontSize: fontSize.auxiliary }}
              >
                {value.length ? copy.search.multiProductSelected(value.length) : copy.search.multiProductHint}
              </span>
              <Button
                type="link"
                data-testid="stock-multi-product-view"
                disabled={!value.length}
                onClick={() => {
                  apply(value);
                  setOpen(false);
                }}
              >
                {copy.search.viewSelected}
              </Button>
            </div>
          </div>
        }
      >
        <Button data-testid="stock-multi-product-open">
          {value.length ? `${copy.search.multiProduct} ${value.length}` : copy.search.multiProduct}
        </Button>
      </Popover>
    </Form.Item>
  );
}

/** 高级筛选抽屉：条件单独应用，关闭后由 chips 显示并逐个移除。 */
export function StockAdvancedFilters({ open, state, onClose }: { open: boolean; state: ListState; onClose: () => void }) {
  const [form] = Form.useForm<StockFilterForm>();
  const productState = useProductSelectState();
  const initial = stockFilterFormValues(state.params);
  // V03/T7-W3R2-01：已选商品可能不在默认前 20 项内；按 code 解析当前选中项，保证回填名称可见。
  // 注意 URL productCode 可能是 master_products.id 或 code（历史/站内链接均出现）；master 详情接口两者都接受，
  // options 合并保留原始 value（id 或 code），label 用详情名称/型号，不改提交参数语义。
  const watchedProductCode = Form.useWatch('productCode', form);
  const selectedProductCode = String(watchedProductCode ?? initial.productCode ?? '') || undefined;
  const selectedProduct = useMasterItem('products', selectedProductCode).data;
  const productOptions = useMemo(() => {
    const options = [...productState.options];
    if (selectedProductCode && selectedProduct && !options.some((option) => option.value === selectedProductCode)) {
      options.unshift({
        value: selectedProductCode,
        label: [selectedProduct.name, selectedProduct.model, selectedProduct.externalCode ?? displayProductCode(selectedProduct.code, '')]
          .filter(Boolean)
          .join(' · '),
      });
    }
    return options;
  }, [productState.options, selectedProductCode, selectedProduct]);
  const apply = () => {
    const values = form.getFieldsValue();
    const patch = advancedFilterParams(values);
    const full: ListParams = { ...patch };
    for (const key of ADVANCED_KEYS) if (!(key in patch)) full[key] = '';
    if (patch.productCode) full.product = '';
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
        <Form.Item label="商品" name="productCode">
          <Select
            aria-label="商品"
            allowClear
            showSearch
            filterOption={false}
            loading={productState.isFetching}
            onSearch={productState.onSearch}
            placeholder="商品"
            options={productOptions}
          />
        </Form.Item>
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
  const { options, isFetching, onSearch } = useProductSelectState();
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
      onSearch={onSearch}
      loading={isFetching}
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

const GROUP_MODE_OPTIONS = [
  { value: 'none', label: copy.display.groupNone },
  { value: 'batch', label: copy.display.groupBatch },
  { value: 'grade', label: copy.display.groupGrade },
  { value: 'batch_grade', label: copy.display.groupBatchGrade },
  { value: 'bucket', label: copy.display.groupBucket },
];

const IMAGE_SPLIT_OPTIONS = [
  { value: 'product', label: copy.customerImage.splitProduct },
  { value: 'warehouse', label: copy.customerImage.splitWarehouse },
  { value: 'batch', label: copy.customerImage.splitBatch },
  { value: 'grade', label: copy.customerImage.splitGrade },
  { value: 'batch-grade', label: copy.customerImage.splitBatchGrade },
  { value: 'pieceWeight', label: copy.customerImage.splitPieceWeight },
];

const BASIS_OPTIONS = [
  { value: 'onHand', label: copy.customerImage.basisOnHand },
  { value: 'available', label: copy.customerImage.basisAvailable },
];

function fieldLabel(fieldKey: string, label: string): string {
  if (label) return label;
  if (fieldKey.startsWith('cf:')) return copy.customerImage.dynamicField;
  return fieldKey;
}

/**
 * 显示与分行（P19 §4.3）：
 * - 通用方案（服务端 060）+ 各货主覆盖（owner capability v2 display，继承/覆盖）+ 恢复继承；
 * - 管理员可保存公共/货主方案；仓管员只能「应用（仅本页）」临时调整，不发写请求；
 * - 库存与并排核对（viewFields）一列、客户图（shareFields）一列；字段权限只收紧不放宽；
 * - 本地 row/split/show 列设置偏好保留（旧 kind=stock 保存视图/列 key 兼容）。
 */
export function StockDisplaySettings({
  open,
  value,
  splitReady,
  previewRows,
  onClose,
  onApply,
  onSave,
  onReset,
  returnFocusRef,
}: {
  open: boolean;
  value: StockDisplayPrefs;
  splitReady: boolean;
  previewRows: WebStockQueryRow[];
  onClose: () => void;
  onApply: (next: StockDisplayPrefs, plan: StockDisplayPlanConfig) => void;
  onSave: (next: StockDisplayPrefs) => void;
  onReset: () => void;
  /** A7：Drawer 关闭动画结束后的回焦目标（工作台的「显示列与分行设置」入口）。 */
  returnFocusRef?: RefObject<HTMLElement | null>;
}) {
  const { token } = theme.useToken();
  const { message, modal } = App.useApp();
  const admin = useIsAdmin();
  const client = useQueryClient();
  const { owners } = useOwnerDirectory();
  const [scopeOwner, setScopeOwner] = useState<string | undefined>();
  const [forceOverride, setForceOverride] = useState(false);
  const closing = useRef(false);
  const openRef = useRef(open);
  openRef.current = open;
  const planQuery = useQuery({
    ...stockDisplayPlanQuery(scopeOwner),
    enabled: open,
    staleTime: 0,
  });
  const plan = planQuery.data;
  const effective = plan?.ownerEffective ?? undefined;
  const inherited = scopeOwner ? (effective?.inherit ?? true) : true;
  const ownerInherited = inherited && !forceOverride;
  const serverConfig: StockDisplayPlanConfig = useMemo(() => {
    if (!plan) return defaultStockDisplayPlan();
    const base: StockDisplayPlanConfig = {
      viewFields: plan.viewFields,
      shareFields: plan.shareFields,
      groupMode: plan.groupMode,
      stockBasis: plan.stockBasis,
      imageSplit: plan.imageSplit,
    };
    if (scopeOwner && effective && effective.source === 'override') {
      return {
        viewFields: effective.viewFields,
        shareFields: effective.shareFields,
        groupMode: effective.groupMode,
        stockBasis: effective.stockBasis,
        imageSplit: effective.imageSplit,
      };
    }
    return base;
  }, [plan, scopeOwner, effective]);
  const [draft, setDraft] = useState<StockDisplayPrefs>(value);
  const [planDraft, setPlanDraft] = useState<StockDisplayPlanConfig>(serverConfig);
  const dirty = stockDisplayDirty(draft, value, planDraft, serverConfig);
  // OVR-5 L/配置：显示偏好或服务端方案草稿有未保存修改时，关闭前确认；取消留在抽屉且输入保留。
  async function requestClose() {
    if (!dirty) {
      closeAndReturnFocus();
      return;
    }
    if (closing.current) return;
    closing.current = true;
    try {
      const discard = await modal.confirm({
        title: formCopy.unsaved,
        content: copy.display.leaveHint,
        okText: formCopy.abandon,
        cancelText: formCopy.keep,
        autoFocusButton: 'cancel',
      });
      if (discard) closeAndReturnFocus();
    } finally {
      closing.current = false;
    }
  }
  const signature = `${value.view}|${value.split}|${value.show.join(',')}`;
  const planSignature = `${scopeOwner ?? ''}|${plan?.revision ?? ''}|${JSON.stringify(serverConfig)}`;
  useEffect(() => {
    setDraft({ view: value.view, split: value.split, show: [...value.show] });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在打开或显示条件变化时同步草稿
  }, [open, signature]);
  useEffect(() => {
    setPlanDraft(serverConfig);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 方案版本/货主切换时同步草稿
  }, [open, planSignature]);
  useEffect(() => {
    setForceOverride(false);
  }, [open, scopeOwner, plan?.revision]);
  // A7：Drawer 关闭动画结束后把焦点还给打开它的入口按钮（取消/放弃/应用统一；组件被卸载则跳过）。
  function returnFocusAfterClose() {
    if (openRef.current) return;
    const opener = returnFocusRef?.current;
    if (opener && opener.isConnected) opener.focus({ preventScroll: true });
  }
  /** destroyOnHidden 的 Drawer 在关闭提交后立即移除 DOM，做一次下一帧回焦（不依赖 rc-drawer 动画回调）。 */
  function closeAndReturnFocus() {
    onClose();
    window.requestAnimationFrame(() => window.requestAnimationFrame(returnFocusAfterClose));
  }
  const catalog = plan?.fieldCatalog ?? [];
  const ownerOverview = useOwnerCapabilityOverview(scopeOwner ?? '', Boolean(scopeOwner) && admin && open);
  const saveOwner = useSaveOwnerCapability(scopeOwner ?? '');
  const savePlan = useMutation({
    mutationFn: (args: { config: StockDisplayPlanConfig; baseRevision: number }) =>
      saveStockDisplayPlan({ ...args, idempotencyKey: crypto.randomUUID() }),
    onSuccess: () => {
      message.success(copy.display.savedCommon);
      void client.invalidateQueries({ queryKey: ['stock-display-plan'] });
    },
    onError: (error: Error) => {
      message.error(error.message || copy.display.saveFailed);
    },
  });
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
  const toggleField = (key: 'viewFields' | 'shareFields', field: string, checked: boolean) => {
    setPlanDraft((current) => {
      const next = new Set(current[key]);
      if (checked) next.add(field);
      else next.delete(field);
      return { ...current, [key]: [...next] };
    });
  };
  const saveCommon = () => {
    if (!admin || !plan) return;
    savePlan.mutate({ config: planDraft, baseRevision: plan.revision });
  };
  const saveOwnerOverride = () => {
    if (!admin || !scopeOwner) return;
    const overview = ownerOverview.data;
    if (!overview) {
      message.error(copy.display.saveFailed);
      return;
    }
    // F-06：未配置货主（current=null）也要能保存 display 覆盖：按后端默认构造 v2 基础配置，
    // baseRevision=0（未配置即无版本）；不强制先保存整份货主能力。
    const config = {
      ...(overview.current?.config ?? ownerCapabilityConfigSchema.parse({ schemaVersion: 2 })),
      schemaVersion: 2 as const,
      display: {
        inherit: false as const,
        viewFields: planDraft.viewFields,
        shareFields: planDraft.shareFields,
        groupMode: planDraft.groupMode,
        stockBasis: planDraft.stockBasis,
        imageSplit: planDraft.imageSplit,
      },
    };
    saveOwner.mutate(
      { config, baseRevision: overview.revision },
      {
        onSuccess: () => {
          message.success(copy.display.savedOwner);
          void client.invalidateQueries({ queryKey: ['stock-display-plan'] });
          void client.invalidateQueries({ queryKey: ownerCapabilityKeys._def });
        },
        onError: (error: Error) => message.error(error.message || copy.display.saveFailed),
      },
    );
  };
  const restoreInherit = () => {
    if (!admin || !scopeOwner) return;
    const overview = ownerOverview.data;
    if (!overview) return;
    const config = {
      ...(overview.current?.config ?? ownerCapabilityConfigSchema.parse({ schemaVersion: 2 })),
      schemaVersion: 2 as const,
      display: { inherit: true as const },
    };
    saveOwner.mutate(
      { config, baseRevision: overview.revision },
      {
        onSuccess: () => {
          message.success(copy.display.restoredInherit);
          void client.invalidateQueries({ queryKey: ['stock-display-plan'] });
          void client.invalidateQueries({ queryKey: ownerCapabilityKeys._def });
        },
        onError: (error: Error) => message.error(error.message || copy.display.saveFailed),
      },
    );
  };
  const dropped = effective?.droppedFields ?? [];
  const preview = previewRows.slice(0, 3);
  return (
    <Drawer
      open={open}
      title={copy.display.title}
      onClose={() => void requestClose()}
      size={880}
      afterOpenChange={(next) => {
        // rc-drawer 自身在 afterOpenChange 同步阶段会再执行一次入口回焦；用下一帧确保最终焦点落在可见入口上。
        if (!next) window.requestAnimationFrame(returnFocusAfterClose);
      }}
      footer={
        <Space wrap>
          <Button onClick={() => { onReset(); setDraft({ view: 'rows', split: '', show: [] }); setPlanDraft(defaultStockDisplayPlan()); }}>
            {copy.display.reset}
          </Button>
          <Button onClick={() => onSave(draft)}>保存本机偏好</Button>
          {admin && !scopeOwner && (
            <Button loading={savePlan.isPending} disabled={!plan} onClick={saveCommon} data-testid="stock-display-save-common">
              {copy.display.saveCommon}
            </Button>
          )}
          {admin && scopeOwner && ownerInherited && (
            <Button data-testid="stock-display-force-override" onClick={() => setForceOverride(true)}>
              {copy.display.override}
            </Button>
          )}
          {admin && scopeOwner && !ownerInherited && (
            <Button type="primary" loading={saveOwner.isPending} onClick={saveOwnerOverride} data-testid="stock-display-save-owner">
              {copy.display.saveOwner}
            </Button>
          )}
          {admin && scopeOwner && !inherited && (
            <Button loading={saveOwner.isPending} onClick={restoreInherit} data-testid="stock-display-restore-inherit">
              {copy.display.restoreInherit}
            </Button>
          )}
          <Button
            type="primary"
            data-testid="stock-display-apply-temp"
            onClick={() => {
              onApply(draft, planDraft);
              closeAndReturnFocus();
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
          <strong>{copy.display.plan}</strong>
          <Space wrap>
            <Radio.Group
              value={scopeOwner ? 'owner' : 'common'}
              onChange={(event) =>
                setScopeOwner(
                  event.target.value === 'common'
                    ? undefined
                    : scopeOwner || (owners as MasterItem[]).find((owner) => owner.active)?.code,
                )
              }
              options={[
                { value: 'common', label: copy.display.commonScope },
                { value: 'owner', label: copy.display.ownerScope },
              ]}
            />
            {scopeOwner !== undefined && (
              <Select
                aria-label={copy.display.ownerScope}
                value={scopeOwner}
                style={{ width: 220 }}
                onChange={(next) => setScopeOwner(next)}
                options={(owners as MasterItem[]).filter((owner) => owner.active).map((owner) => ({ value: owner.code, label: owner.name }))}
              />
            )}
            {scopeOwner && (
              <Tag color={ownerInherited ? 'default' : 'processing'}>
                {ownerInherited ? copy.display.inherit : copy.display.override}
              </Tag>
            )}
          </Space>
          <span style={{ color: token.colorTextSecondary, fontSize: fontSize.auxiliary }}>{copy.display.planHint}</span>
          {!admin && (
            <span style={{ color: token.colorWarningText, fontSize: fontSize.auxiliary }}>{copy.display.adminOnly}</span>
          )}
          {dropped.length > 0 && (
            <span data-testid="stock-display-dropped" style={{ color: token.colorWarningText, fontSize: fontSize.auxiliary }}>
              {copy.display.dropped(dropped.map((key) => fieldLabel(key, catalog.find((item) => item.fieldKey === key)?.label ?? '')).join('、'))}
            </span>
          )}
        </section>
        <section style={{ display: 'grid', gap: spacing[8], gridTemplateColumns: '1fr 1fr' }}>
          <div style={{ display: 'grid', gap: spacing[4] }}>
            <strong>{copy.display.viewColumn}</strong>
            {catalog.map((item) => (
              <Checkbox
                key={`view-${item.fieldKey}`}
                checked={planDraft.viewFields.includes(item.fieldKey)}
                disabled={!item.availableForView}
                onChange={(event) => toggleField('viewFields', item.fieldKey, event.target.checked)}
              >
                {fieldLabel(item.fieldKey, item.label)}
                {!item.availableForView ? `（${copy.display.fieldUnavailable}）` : ''}
              </Checkbox>
            ))}
            {!catalog.length && <span style={{ color: token.colorTextSecondary }}>{copy.search.multiProductEmpty}</span>}
          </div>
          <div style={{ display: 'grid', gap: spacing[4] }}>
            <strong>{copy.display.shareColumn}</strong>
            {catalog.map((item) => (
              <Checkbox
                key={`share-${item.fieldKey}`}
                checked={planDraft.shareFields.includes(item.fieldKey)}
                disabled={!item.availableForShare}
                onChange={(event) => toggleField('shareFields', item.fieldKey, event.target.checked)}
              >
                {fieldLabel(item.fieldKey, item.label)}
                {!item.availableForShare ? `（${copy.display.fieldUnavailable}）` : ''}
              </Checkbox>
            ))}
          </div>
        </section>
        <section style={{ display: 'grid', gap: spacing[8], gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
          <label style={{ display: 'grid', gap: 4 }}>
            <span>{copy.display.groupMode}</span>
            <Select value={planDraft.groupMode} options={GROUP_MODE_OPTIONS} onChange={(value) => setPlanDraft({ ...planDraft, groupMode: value })} />
          </label>
          <label style={{ display: 'grid', gap: 4 }}>
            <span>{copy.display.stockBasis}</span>
            <Select value={planDraft.stockBasis} options={BASIS_OPTIONS} onChange={(value) => setPlanDraft({ ...planDraft, stockBasis: value })} />
          </label>
          <label style={{ display: 'grid', gap: 4 }}>
            <span>{copy.display.imageSplit}</span>
            <Select value={planDraft.imageSplit} options={IMAGE_SPLIT_OPTIONS} onChange={(value) => setPlanDraft({ ...planDraft, imageSplit: value })} />
          </label>
        </section>
        <section style={{ display: 'grid', gap: spacing[8] }} data-testid="stock-display-preview">
          <strong>{copy.display.preview}</strong>
          {preview.length === 0 ? (
            <span style={{ color: token.colorTextSecondary }}>{copy.display.previewEmpty}</span>
          ) : (
            <div style={{ display: 'grid', gap: 4 }}>
              {preview.map((row) => (
                <div key={row.id} style={{ display: 'grid', gap: 4 }} data-testid="stock-display-preview-row">
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: spacing[8], color: token.colorText }}>
                    <span>{row.productName}</span>
                    {row.productModel && <span style={{ color: token.colorTextSecondary }}>{row.productModel}</span>}
                    {planDraft.viewFields.map((field) => {
                      const text = displayFieldValue(row, field);
                      return text ? (
                        <Tag key={field} style={{ marginInlineEnd: 0 }}>
                          {fieldLabel(field, catalog.find((item) => item.fieldKey === field)?.label ?? '')}：{text}
                        </Tag>
                      ) : null;
                    })}
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: spacing[8], color: token.colorTextSecondary }}>
                    <span>{copy.display.shareColumn}</span>
                    {planDraft.shareFields.length === 0 ? (
                      <span>{copy.customerImage.nameModelFixed}</span>
                    ) : (
                      planDraft.shareFields.map((field) => {
                        const text = displayFieldValue(row, field);
                        return text ? (
                          <Tag key={`share-${field}`} style={{ marginInlineEnd: 0 }}>
                            {fieldLabel(field, catalog.find((item) => item.fieldKey === field)?.label ?? '')}：{text}
                          </Tag>
                        ) : null;
                      })
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
          <span style={{ color: token.colorTextSecondary, fontSize: fontSize.auxiliary }}>{copy.display.tempOnly}</span>
        </section>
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
    </Drawer>
  );
}

/** 列表/预览字段取值：只用服务端返回的已裁剪字段，按可见名称展示。 */
export function displayFieldValue(row: WebStockQueryRow, field: string): string | null {
  if (field === 'externalCode') return row.externalCode ?? null;
  if (field === 'categoryCode') return row.categoryName ?? null;
  if (field === 'packageType') return row.packageType ?? null;
  if (field === 'packageColor') return row.packageColor ?? null;
  if (field === 'strapColor') return row.strapColor ?? null;
  if (field === 'unit') return row.unit ?? null;
  if (field.startsWith('cf:')) {
    const value = row.customFields?.[field.slice(3)];
    return value === null || value === undefined ? null : String(value);
  }
  return null;
}

/** 与卡片同宽的数量文案：包/吨并列，避免把空值读成 0。 */
export function quantityText(packages: number, weightGrams: number, unit = '包'): string {
  return `${packages} ${unit} / ${tonnes(weightGrams)} 吨`;
}

export type { StockDisplayPlanResponse };
