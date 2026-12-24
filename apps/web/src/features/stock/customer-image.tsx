import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, App, Button, Checkbox, Modal, Radio, Select, Space, theme } from 'antd';
import type { GlobalToken } from 'antd';
import {
  defaultStockDisplayPlan,
  tonnes,
  type StockDisplayPlanConfig,
  type StockDisplayPlanCatalogItem,
  type WebStockImageRow,
  type WebStockQueryRow,
} from '@wms/contracts';
import type { ListParams } from '../web-lists/keys';
import { stockDisplayPlanQuery, stockImageQuery } from './keys';
import { fontSize, spacing } from '../../theme/design-tokens';
import { customerImageLayout, stockBusinessDate, stockPageCopy } from './stock-copy';
import {
  selectionCells,
  selectionLayerOfCells,
  toSelectedRow,
  type SelectedStockRow,
} from './query-selection';
import { customerImageGuard } from './customer-image-state';

const copy = stockPageCopy.customerImage;

export type CustomerImageRange = 'selected' | 'current' | 'list';

export interface CustomerImageListScope {
  rows: SelectedStockRow[];
  excludedCount: number;
}

const IMAGE_WIDTH = customerImageLayout.width;
const IMAGE_RATIO = customerImageLayout.ratio;
const IMAGE_PADDING = customerImageLayout.inset;
const IMAGE_FONTS = customerImageLayout.fonts;
const IMAGE_LINE_STEPS = customerImageLayout.lineSteps;
const MAX_CANVAS_HEIGHT = 30_000;
/** `/web/stock/customer-image` 严格 schema 接受的筛选键（其余仅影响列表展示，不发送）。 */
const IMAGE_QUERY_KEYS = new Set([
  'warehouseCodes',
  'productCodes',
  'layer',
  'productModel',
  'keyword',
  'fragments',
  'batchNo',
  'grade',
  'searchText',
  'searchField',
  'searchExact',
  'productList',
  'listMode',
  'categoryCodes',
  'packagingTraits',
  'packageColors',
  'units',
  'attributes',
  'packagesMin',
  'packagesMax',
  'weightGramsMin',
  'weightGramsMax',
  'zeroStock',
  'negativeStock',
  'hasStock',
  'exact',
]);
const DERIVED_FILTER_KEYS = ['hasPending', 'planGap', 'agingBucket', 'hasUnaging', 'lastMovementFrom', 'lastMovementTo'];

interface DrawField {
  key: string;
  label: string;
  value: string | null;
}

interface DrawRow {
  key: string;
  name: string;
  model: string | null;
  splitLabel: string | null;
  /** F-06：跨仓同批号+等级等重复分组时展示同款同批合计，避免看似重复无合计。 */
  groupNote: string | null;
  fields: DrawField[];
  packages: number;
  weightGrams: number;
  pendingText: string | null;
  zeroStock: boolean;
  gap: boolean;
  gapDetail: string | null;
}

const FIELD_LABELS: Record<string, string> = {
  externalCode: copy.fieldLabels.externalCode,
  categoryCode: copy.fieldLabels.categoryCode,
  packageType: copy.fieldLabels.packageType,
  packageColor: copy.fieldLabels.packageColor,
  strapColor: copy.fieldLabels.strapColor,
  unit: copy.fieldLabels.unit,
};

const SPLIT_LABELS: Record<string, string> = {
  product: copy.splitProduct,
  warehouse: copy.splitWarehouse,
  batch: copy.splitBatch,
  grade: copy.splitGrade,
  'batch-grade': copy.splitBatchGrade,
  pieceWeight: copy.splitPieceWeight,
};

function catalogLabel(catalog: StockDisplayPlanCatalogItem[], key: string): string {
  return (
    catalog.find((item) => item.fieldKey === key)?.label ??
    FIELD_LABELS[key] ??
    (key.startsWith('cf:') ? copy.dynamicField : key)
  );
}

function splitTextOf(row: WebStockImageRow, split: string): string | null {
  if (split === 'product') return null;
  if (split === 'warehouse') return row.warehouseName ?? '未记录仓库';
  if (split === 'batch') return `批号 ${row.batchNo ?? copy.noBatch}`;
  if (split === 'grade') return `等级 ${row.grade ?? copy.noGrade}`;
  if (split === 'batch-grade') return `批号 ${row.batchNo ?? copy.noBatch} · 等级 ${row.grade ?? copy.noGrade}`;
  if (split === 'pieceWeight')
    return `批号 ${row.batchNo ?? copy.noBatch} · 等级 ${row.grade ?? copy.noGrade} · 件重 ${
      row.pieceWeightGrams ? (row.pieceWeightGrams / 1000).toFixed(1) : '—'
    } kg`;
  return null;
}

/**
 * 客户图（P19 §4.2 / §5.2）：前端 Canvas 生成 PNG；服务端 `/web/stock/customer-image`
 * 提供单货主全量分组、字段权限裁剪后的数据（不分页、不 200 截断）。
 * - 有已选默认「已选」，无已选默认当前筛选；清单出图仅本清单；
 * - 一次只输出一个货主，多货主必须显式选择；
 * - 默认隐藏货主名称、仓库、待发，默认口径在库；可切可发；
 * - 分行：按商品汇总/分仓/批号/等级/批号+等级/逐桶；
 * - 字段按有效货主显示方案（品名/型号固定）；复制图片 + 保存 PNG；
 * - 出图前再次核验范围/权限/有效性（409/版本变化不静默沿用旧图）；不自动发送。
 */
export function StockCustomerImage({
  open,
  params,
  rows,
  selected,
  listScope,
  preferredRange,
  tempPlan,
  currentOwners,
  currentOwnersLoading,
  currentOwnersError,
  onClose,
  onSwitchCompare,
}: {
  open: boolean;
  params: ListParams;
  rows: WebStockQueryRow[];
  selected: SelectedStockRow[];
  listScope?: CustomerImageListScope;
  preferredRange?: CustomerImageRange;
  /** 仓管员/管理员本页临时调整的显示方案（不落服务端）；仅用于本页客户图默认字段与分行。 */
  tempPlan?: StockDisplayPlanConfig | null;
  /** F-02：当前筛选全范围货主集合（服务端全量）；仅全范围单一货主才自动选中。 */
  currentOwners?: { code: string; name: string }[];
  currentOwnersLoading?: boolean;
  currentOwnersError?: boolean;
  onClose: () => void;
  onSwitchCompare?: () => void;
}) {
  const { token } = theme.useToken();
  const { message } = App.useApp();
  const [range, setRange] = useState<CustomerImageRange>('current');
  const [ownerCode, setOwnerCode] = useState<string | undefined>();
  const [fields, setFields] = useState<string[]>([]);
  const [split, setSplit] = useState<string>('product');
  const [basis, setBasis] = useState<'onHand' | 'available'>('onHand');
  const [showOwner, setShowOwner] = useState(false);
  const [showPending, setShowPending] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawnSignature = useRef('');
  const lastDrawSignature = useRef('');
  const [changedNotice, setChangedNotice] = useState(false);

  const selectedRows = selected;
  const scopeRows = useMemo<SelectedStockRow[]>(() => {
    if (range === 'selected') return selectedRows;
    if (range === 'list') return listScope?.rows ?? [];
    return rows.map((row) => toSelectedRow(row, 'all'));
  }, [range, selectedRows, listScope, rows]);
  const owners = useMemo(() => {
    if (range === 'current') {
      return (currentOwners ?? []).map((owner) => ({ value: owner.code, label: owner.name }));
    }
    const seen = new Map<string, string>();
    for (const row of scopeRows) if (!seen.has(row.ownerCode)) seen.set(row.ownerCode, row.ownerName);
    return [...seen.entries()].map(([code, name]) => ({ value: code, label: name }));
  }, [range, currentOwners, scopeRows]);
  const ownerSignature = owners.map((owner) => owner.value).join(',');
  const effectiveOwner = ownerCode && owners.some((owner) => owner.value === ownerCode) ? ownerCode : undefined;
  const ownerName = owners.find((owner) => owner.value === effectiveOwner)?.label ?? '';

  // 打开时：有已选默认已选，无已选默认当前筛选；清单出图默认清单。
  useEffect(() => {
    if (!open) return;
    if (preferredRange === 'list' && listScope) setRange('list');
    else if (selectedRows.length) setRange('selected');
    else setRange('current');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在打开时决定默认范围
  }, [open, preferredRange]);
  useEffect(() => {
    if (!open) return;
    if (owners.length === 1) setOwnerCode(owners[0]!.value);
    else setOwnerCode((current) => (current && owners.some((owner) => owner.value === current) ? current : undefined));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在打开或货主集合变化时对齐出图货主
  }, [open, range, ownerSignature]);

  const planQuery = useQuery({
    ...stockDisplayPlanQuery(effectiveOwner),
    enabled: open && Boolean(effectiveOwner),
    staleTime: 0,
  });
  const catalog = planQuery.data?.fieldCatalog ?? [];
  const effectivePlan = planQuery.data?.ownerEffective;
  const droppedFields = effectivePlan?.droppedFields ?? [];
  const allowedKeySet = useMemo(() => {
    const set = new Set<string>();
    for (const item of catalog) if (item.availableForShare) set.add(item.fieldKey);
    return set;
  }, [catalog]);
  const allowedShareFields = useMemo(() => {
    const planned = tempPlan
      ? tempPlan.shareFields
      : effectivePlan
        ? effectivePlan.shareFields
        : defaultStockDisplayPlan().shareFields;
    return planned.filter((key) => !allowedKeySet.size || allowedKeySet.has(key));
  }, [effectivePlan, tempPlan, allowedKeySet]);
  const fieldOptions = useMemo(
    () => allowedShareFields.map((key) => ({ value: key, label: catalogLabel(catalog, key) })),
    [allowedShareFields, catalog],
  );
  const planSignature = `${effectiveOwner ?? ''}|${allowedShareFields.join(',')}|${tempPlan?.imageSplit ?? effectivePlan?.imageSplit ?? ''}|${tempPlan?.stockBasis ?? effectivePlan?.stockBasis ?? ''}|${JSON.stringify(tempPlan ?? null)}`;
  useEffect(() => {
    if (!open || !effectiveOwner) return;
    setFields(allowedShareFields);
    setSplit(tempPlan?.imageSplit ?? effectivePlan?.imageSplit ?? 'product');
    setBasis(tempPlan?.stockBasis ?? effectivePlan?.stockBasis ?? 'onHand');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 方案/货主变化时按有效方案初始化可选字段
  }, [open, planSignature]);

  // S05：已选为空/全部失效时不自动切到当前筛选，保持「已选」并阻断提示，由用户显式切换。
  const effectiveRange: CustomerImageRange = range === 'list' && !listScope ? 'current' : range;
  const scopeCells = useMemo(() => selectionCells(scopeRows.filter((row) => !effectiveOwner || row.ownerCode === effectiveOwner)), [scopeRows, effectiveOwner]);
  const effectiveLayer =
    effectiveRange === 'selected' || effectiveRange === 'list'
      ? selectionLayerOfCells(scopeCells)
      : params.layer === 'aggregate' || params.layer === 'bucket'
        ? params.layer
        : 'all';
  /** N09：聚合层 + 批号/等级/逐桶分行不支持，阻止请求并在界面明确提示。 */
  const layerSplitConflict =
    effectiveLayer === 'aggregate' && split !== 'product' && split !== 'warehouse';
  const imageParams = useMemo<ListParams | null>(() => {
    if (!effectiveOwner) return null;
    const next: ListParams = { owner: effectiveOwner, split, stockBasis: basis };
    if (fields.length) next.fields = fields.join(',');
    if (effectiveRange === 'selected' || effectiveRange === 'list') {
      if (!scopeCells.length) return null;
      next.cells = JSON.stringify(scopeCells);
      // N09/S01：selected/list 保留精确层（每 cell 也带 inventoryLayer）；全同层时回显该层。
      const selectedLayer = selectionLayerOfCells(scopeCells);
      if (selectedLayer !== 'all') next.layer = selectedLayer;
    } else {
      const productCodes = new Set<string>();
      for (const [key, value] of Object.entries(params)) {
        if (['page', 'pageSize', 'sortBy', 'direction', 'view', 'split', 'owner', 'cells', 'show'].includes(key)) continue;
        if (!value) continue;
        if (key === 'productCode') {
          productCodes.add(value);
          continue;
        }
        if (key === 'product') {
          if (!next.keyword) next.keyword = value;
          continue;
        }
        if (key === 'warehouse') {
          if (!next.warehouseCodes) next.warehouseCodes = value;
          continue;
        }
        if (!IMAGE_QUERY_KEYS.has(key)) continue;
        next[key] = value;
      }
      if (productCodes.size) {
        const existing = next.productCodes ? next.productCodes.split(',').filter(Boolean) : [];
        next.productCodes = [...new Set([...existing, ...productCodes])].join(',');
      }
      if (next.layer === 'aggregate') {
        delete next.batchNo;
        delete next.grade;
      }
    }
    return next;
  }, [effectiveOwner, split, basis, fields, effectiveRange, scopeCells, params]);
  const result = useQuery({
    ...stockImageQuery(imageParams ?? { owner: '' }),
    enabled: open && Boolean(imageParams) && planQuery.isSuccess && !layerSplitConflict,
    staleTime: 0,
    retry: false,
  });
  const resultRows = result.data?.rows ?? [];
  const drawRows = useMemo<DrawRow[]>(() => {
    if (!result.data) return [];
    const mode = result.data.split;
    const batchish = mode === 'batch' || mode === 'grade' || mode === 'batch-grade' || mode === 'pieceWeight';
    const groupKeyOf = (row: WebStockImageRow) => {
      const base = `${row.ownerCode}\u0000${row.productCode}`;
      if (mode === 'batch') return `${base}\u0000b:${row.batchNo ?? ''}`;
      if (mode === 'grade') return `${base}\u0000g:${row.grade ?? ''}`;
      if (mode === 'batch-grade') return `${base}\u0000bg:${row.batchNo ?? ''}\u0000${row.grade ?? ''}`;
      if (mode === 'pieceWeight')
        return `${base}\u0000p:${row.batchNo ?? ''}\u0000${row.grade ?? ''}\u0000${row.pieceWeightGrams ?? ''}`;
      return `${base}\u0000w:${row.warehouseCode ?? ''}`;
    };
    const groups = new Map<
      string,
      { rows: WebStockImageRow[]; warehouses: Set<string>; packages: number; weightGrams: number }
    >();
    for (const row of result.data.rows) {
      const key = groupKeyOf(row);
      const group = groups.get(key) ?? { rows: [], warehouses: new Set<string>(), packages: 0, weightGrams: 0 };
      group.rows.push(row);
      if (row.warehouseCode) group.warehouses.add(row.warehouseCode);
      group.packages += row.packages;
      group.weightGrams += row.weightGrams;
      groups.set(key, group);
    }
    return result.data.rows.map((row) => {
      const group = groups.get(groupKeyOf(row));
      const duplicate = batchish && (group?.rows.length ?? 0) > 1;
      const baseSplit = splitTextOf(row, mode);
      // 批号/等级等分行出现跨仓同批号+等级行时，自动用仓库名称区分（通常仍默认隐藏仓库）；
      // 并附「同款同批合计」，不必手动相加就能看出跨仓合计。
      const warehousePrefix = duplicate && group && group.warehouses.size > 1 && row.warehouseName ? `${row.warehouseName} · ` : '';
      return {
        key:
          row.identityKey ??
          `${row.productCode}|${row.warehouseCode ?? ''}|${row.batchNo ?? ''}|${row.grade ?? ''}|${row.pieceWeightGrams ?? ''}|${row.inventoryLayer ?? ''}|${row.ownerCode}`,
        name: row.productName,
        model: row.productModel,
        splitLabel: baseSplit ? `${warehousePrefix}${baseSplit}` : baseSplit,
        groupNote: duplicate && group ? copy.groupTotal(mode, group.packages, tonnes(group.weightGrams)) : null,
        fields: fields.map((key) => ({ key, label: catalogLabel(catalog, key), value: row.fields[key] ?? null })),
        packages: row.packages,
        weightGrams: row.weightGrams,
        pendingText:
          showPending && row.pendingUnknown
            ? copy.pendingUnknown
            : showPending && row.pending
            ? `${row.pending.packages} 包 / ${tonnes(row.pending.weightGrams)} 吨`
            : showPending && !row.pending
              ? copy.pendingUnallocated
              : null,
        zeroStock: row.zeroStock,
        gap: row.hasGap,
        gapDetail: row.hasGap
          ? `${row.gapWarehouseCount ?? 0} 仓有缺口${
              row.gap ? ` · ${tonnes(row.gap.weightGrams)} 吨 / ${row.gap.packages} 包` : ''
            }`
          : null,
      };
    });
  }, [result.data, fields, catalog, showPending]);
  // F-06：款数按去重商品身份（货主+商品）计，不按行数；合计用于页脚与可访问摘要。
  const productCount = useMemo(
    () => new Set(resultRows.map((row) => JSON.stringify([row.ownerCode, row.productCode]))).size,
    [resultRows],
  );
  const imageTotal = useMemo(
    () =>
      resultRows.reduce(
        (sum, row) => ({ packages: sum.packages + row.packages, weightGrams: sum.weightGrams + row.weightGrams }),
        { packages: 0, weightGrams: 0 },
      ),
    [resultRows],
  );
  const groupNotes = useMemo(
    () => [...new Set(drawRows.map((row) => row.groupNote).filter((note): note is string => Boolean(note)))],
    [drawRows],
  );
  // F-05：截至日期取上海业务日（不是 UTC 截断），与保存文件名/页面日期一致。
  const businessDate = result.data ? stockBusinessDate(result.data.asOf) : '';
  const layout = useMemo(
    () =>
      typeof document === 'undefined' || drawRows.length === 0
        ? { heights: [] as number[], layouts: [] as RowLayout[], total: 0 }
        : measureRows(token, drawRows),
    [token, drawRows],
  );
  const actualHeight = layout.total * IMAGE_RATIO;
  const ambiguousCount = useMemo(() => {
    if (!result.data) return 0;
    const groups = new Map<string, Map<string, string | null>>();
    for (const row of resultRows) {
      const key = `${row.productName}\u0000${row.productModel ?? ''}`;
      const products = groups.get(key) ?? new Map<string, string | null>();
      if (!products.has(row.productCode)) products.set(row.productCode, row.fields.externalCode ?? null);
      groups.set(key, products);
    }
    return [...groups.values()].filter(
      (products) => products.size > 1 && [...products.values()].some((code) => !code || !code.trim()),
    ).length;
  }, [result.data, resultRows]);
  const cellsTooMany = (effectiveRange === 'selected' || effectiveRange === 'list') && scopeCells.length > 200;
  const derivedUnsupported = effectiveRange === 'current' && DERIVED_FILTER_KEYS.some((key) => Boolean(params[key]));
  const rangeEmpty =
    (effectiveRange === 'selected' || effectiveRange === 'list') &&
    Boolean(effectiveOwner) &&
    scopeCells.length === 0;
  const guard = useMemo(
    () =>
      customerImageGuard(result.data, {
        basis,
        layer: effectiveLayer,
        split,
        selectedMode: effectiveRange === 'selected' || effectiveRange === 'list',
        rangeEmpty,
        cellsTooMany,
        cellsCount: scopeCells.length,
        ambiguousCount,
        actualHeight,
        maxHeight: MAX_CANVAS_HEIGHT,
      }),
    [result.data, basis, effectiveLayer, split, effectiveRange, rangeEmpty, cellsTooMany, scopeCells.length, ambiguousCount, actualHeight],
  );
  const blockedReason = useMemo(() => {
    if (!effectiveOwner) return null;
    switch (guard.blockCode) {
      case 'cells-too-many':
        return copy.cellsTooMany(scopeCells.length);
      case 'range-empty':
        return effectiveRange === 'selected' ? copy.selectedEmpty : copy.empty;
      case 'layer-split':
        return copy.splitLayerBlocked;
      case 'selection':
        return copy.selectionIssue(
          guard.selectionIssue?.missing ?? 0,
          guard.selectionIssue?.outOfScope ?? 0,
        );
      case 'backend-blocked':
        if (guard.gap.hasGap)
          return copy.gapBlockedDetail(
            guard.gap.warehouseCount,
            guard.gap.packages,
            tonnes(guard.gap.weightGrams),
          );
        if (guard.pendingUnknown) return copy.unknownNotice;
        return guard.backendBlockReason ?? copy.gapBlocked;
      case 'gap':
        return copy.gapBlockedDetail(
          guard.gap.warehouseCount,
          guard.gap.packages,
          tonnes(guard.gap.weightGrams),
        );
      case 'unknown':
        return copy.unknownNotice;
      case 'batch':
        return copy.batchBlocked;
      case 'ambiguous':
        return copy.ambiguous(ambiguousCount);
      case 'too-long':
        return copy.tooLong(actualHeight, MAX_CANVAS_HEIGHT);
      default:
        return null;
    }
  }, [effectiveOwner, guard, scopeCells.length, effectiveRange, ambiguousCount, actualHeight]);
  const drawSignature = useMemo(
    () =>
      result.data
        ? JSON.stringify({
            owner: result.data.owner.ownerCode,
            split: result.data.split,
            basis: result.data.stockBasis,
            fields: result.data.fields,
            rows: result.data.rows.map((row) => [
              row.productCode,
              row.warehouseCode,
              row.batchNo,
              row.grade,
              row.pieceWeightGrams,
              row.packages,
              row.weightGrams,
            ]),
          })
        : '',
    [result.data],
  );
  useEffect(() => {
    if (!open || !canvasRef.current) return;
    if (blockedReason || !result.data || drawRows.length === 0) {
      const ctx = canvasRef.current.getContext('2d');
      if (ctx) ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
      drawnSignature.current = '';
      return;
    }
    drawImage(canvasRef.current, {
      token,
      rows: drawRows,
      productCount,
      ownerName: showOwner ? ownerName : '',
      basis,
      splitLabel: SPLIT_LABELS[result.data.split] ?? '',
      date: businessDate ? businessDate.replaceAll('-', '/') : '—',
      showPending,
    });
    if (lastDrawSignature.current && lastDrawSignature.current !== drawSignature) setChangedNotice(true);
    lastDrawSignature.current = drawSignature;
    drawnSignature.current = drawSignature;
  }, [open, blockedReason, result.data, drawRows, drawSignature, token, showOwner, ownerName, basis, showPending, productCount, businessDate]);
  const ready = Boolean(result.data) && !blockedReason && drawRows.length > 0 && !result.isFetching;
  const rangeLabel =
    effectiveRange === 'selected'
      ? copy.rangeSelectedShort
      : effectiveRange === 'list'
        ? copy.rangeListShort
        : copy.rangeCurrentShort;
  const verifyAndRun = async (action: 'save' | 'copy') => {
    if (!ready) return;
    const fresh = await result.refetch();
    if (fresh.error || !fresh.data) {
      message.error(copy.recheckFailed);
      return;
    }
    const freshSignature = JSON.stringify({
      owner: fresh.data.owner.ownerCode,
      split: fresh.data.split,
      basis: fresh.data.stockBasis,
      fields: fresh.data.fields,
      rows: fresh.data.rows.map((row) => [
        row.productCode,
        row.warehouseCode,
        row.batchNo,
        row.grade,
        row.pieceWeightGrams,
        row.packages,
        row.weightGrams,
      ]),
    });
    if (freshSignature !== drawnSignature.current) {
      message.warning(copy.recheckChanged);
      return;
    }
    // L-01：文件名日期与图头/数据同源，取同一 result.data.asOf 的上海业务日（不用本地 Date.now()）。
    if (action === 'save')
      saveImage(canvasRef.current, ownerName, basis, split, businessDate, drawRows.length, message);
    else await copyImage(canvasRef.current, message);
  };
  return (
    <Modal
      open={open}
      onCancel={onClose}
      width="min(1080px, calc(100vw - 16px))"
      styles={{ body: { maxHeight: 'calc(100vh - 300px)', overflowY: 'auto' } }}
      title={`${copy.title}${drawRows.length ? ` · ${productCount} 款 · ${drawRows.length} 行` : ''}`}
      footer={
        <Space wrap>
          <span style={{ color: token.colorTextSecondary, fontSize: fontSize.auxiliary }}>
            {copy.imageNote(productCount)}
          </span>
          {onSwitchCompare && (
            <Button
              data-testid="stock-customer-image-to-compare"
              onClick={() => onSwitchCompare()}
            >
              {stockPageCopy.compare.title}
            </Button>
          )}
          <Button onClick={onClose}>{copy.close}</Button>
          <Button
            data-testid="stock-customer-image-copy"
            disabled={!ready}
            loading={result.isFetching}
            onClick={() => void verifyAndRun('copy')}
          >
            {copy.copy}
          </Button>
          <Button
            type="primary"
            data-testid="stock-customer-image-save"
            disabled={!ready}
            loading={result.isFetching}
            onClick={() => void verifyAndRun('save')}
          >
            {copy.save}
          </Button>
        </Space>
      }
      destroyOnHidden
    >
      <div data-testid="stock-customer-image" style={{ display: 'grid', gap: spacing[8] }}>
        <Space size={spacing[8]} wrap>
          <span>{copy.range}</span>
          <Select
            aria-label={copy.range}
            value={effectiveRange}
            style={{ width: 150 }}
            onChange={(value) => setRange(value)}
            options={[
              { value: 'selected', label: copy.rangeSelected(selectedRows.length), disabled: !selectedRows.length },
              { value: 'current', label: copy.rangeCurrentShort },
              ...(listScope ? [{ value: 'list', label: copy.rangeList }] : []),
            ]}
          />
          <span>{copy.owner}</span>
          <Select
            aria-label={copy.owner}
            value={effectiveOwner}
            placeholder={copy.ownerPlaceholder}
            style={{ width: 180 }}
            onChange={(value) => setOwnerCode(value)}
            options={owners}
            disabled={owners.length <= 1}
          />
          <Radio.Group
            aria-label={copy.basis}
            value={basis}
            onChange={(event) => setBasis(event.target.value)}
            options={[
              { value: 'onHand', label: copy.basisOnHand },
              { value: 'available', label: copy.basisAvailable },
            ]}
            optionType="button"
            buttonStyle="solid"
          />
          <Select
            aria-label={copy.split}
            value={split}
            style={{ width: 140 }}
            onChange={(value) => setSplit(value)}
            options={Object.entries(SPLIT_LABELS).map(([value, label]) => ({ value, label }))}
          />
        </Space>
        <Space size={spacing[8]} wrap data-testid="stock-customer-image-fields">
          <span>{copy.fieldsTitle}</span>
          <span>{copy.nameModelFixed}</span>
          {fieldOptions.map((option) => (
            <Checkbox
              key={option.value}
              checked={fields.includes(option.value)}
              onChange={(event) =>
                setFields((current) =>
                  event.target.checked ? [...new Set([...current, option.value])] : current.filter((key) => key !== option.value),
                )
              }
            >
              {option.label}
            </Checkbox>
          ))}
          <Checkbox checked={showOwner} onChange={(event) => setShowOwner(event.target.checked)}>
            {copy.showOwner}
          </Checkbox>
          <Checkbox checked={showPending} onChange={(event) => setShowPending(event.target.checked)}>
            {copy.showPending}
          </Checkbox>
        </Space>
        <span style={{ color: token.colorTextSecondary, fontSize: fontSize.auxiliary }}>{copy.ownerHiddenNote}</span>
        {range === 'current' && currentOwnersError && (
          <Alert type="error" showIcon data-testid="stock-customer-image-owners-error" title={copy.ownersFailed} />
        )}
        {range === 'current' && currentOwnersLoading && !effectiveOwner && (
          <Alert type="info" showIcon data-testid="stock-customer-image-owners-loading" title={copy.ownerLoading} />
        )}
        {!effectiveOwner && !(range === 'current' && currentOwnersLoading) && (
          <Alert type="info" showIcon data-testid="stock-customer-image-owner-required" title={owners.length > 1 ? copy.ownerMulti : copy.ownerRequired} />
        )}
        {result.error && <Alert type="error" showIcon title={stockPageCopy.queryFailed} />}
        {planQuery.error && <Alert type="error" showIcon data-testid="stock-customer-image-plan-error" title={copy.planFailed} />}
        {derivedUnsupported && <Alert type="info" showIcon data-testid="stock-customer-image-derived-note" title={copy.derivedIgnored} />}
        {planQuery.data && droppedFields.length > 0 && (
          <Alert type="info" showIcon data-testid="stock-customer-image-dropped" title={copy.droppedFields(droppedFields.length)} />
        )}
        {cellsTooMany && <Alert type="warning" showIcon data-testid="stock-customer-image-blocked" title={blockedReason} />}
        {blockedReason && !cellsTooMany && (
          <Alert type="warning" showIcon data-testid="stock-customer-image-blocked" title={blockedReason} />
        )}
        {guard.gapNotice && basis === 'onHand' && (
          <Alert
            type="warning"
            showIcon
            data-testid="stock-customer-image-gap"
            title={copy.gapNotice(
              guard.gap.warehouseCount,
              guard.gap.cellCount,
              guard.gap.packages,
              tonnes(guard.gap.weightGrams),
            )}
          />
        )}
        {guard.unknownNotice && basis === 'onHand' && (
          <Alert type="info" showIcon data-testid="stock-customer-image-unknown" title={copy.unknownNotice} />
        )}
        {changedNotice && <Alert type="info" showIcon data-testid="stock-customer-image-changed" title={copy.selectionChanged} />}
        {listScope && listScope.excludedCount > 0 && (
          <Alert type="info" showIcon data-testid="stock-customer-image-excluded" title={copy.listExcluded(listScope.excludedCount)} />
        )}
        {effectiveOwner && !result.isFetching && result.data && drawRows.length === 0 && !blockedReason && (
          <Alert type="info" showIcon title={copy.empty} />
        )}
        <span style={{ color: token.colorTextSecondary, fontSize: fontSize.auxiliary }} data-testid="stock-customer-image-scope">
          {`${ownerName || copy.ownerRequired} · ${rangeLabel} · ${SPLIT_LABELS[split] ?? ''} · ${basis === 'available' ? copy.basisAvailable : copy.basisOnHand} · ${drawRows.length} 行 · ${copy.previewNote(drawRows.length, rangeLabel, ownerName)}`}
        </span>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: spacing[16], color: token.colorTextSecondary, fontSize: fontSize.auxiliary }}>
          <span data-testid="stock-customer-image-date">{copy.subtitle(businessDate ? businessDate.replaceAll('-', '/') : '—')}</span>
          <span data-testid="stock-customer-image-total">{copy.totalLine(imageTotal.packages, tonnes(imageTotal.weightGrams))}</span>
          {groupNotes.length > 0 && (
            <span data-testid="stock-customer-image-group-note">{groupNotes.join('；')}</span>
          )}
        </div>
        {!blockedReason && (
          <div
            data-testid="stock-customer-image-canvas"
            style={{
              background: token.colorFillQuaternary,
              overflowX: 'auto',
            }}
          >
            <canvas ref={canvasRef} style={{ display: 'block', margin: '0 auto', maxWidth: '100%' }} />
          </div>
        )}
        <span style={{ color: token.colorTextSecondary, fontSize: fontSize.auxiliary }}>{copy.ownerHint}</span>
        <span style={{ color: token.colorTextSecondary, fontSize: fontSize.auxiliary }}>{copy.planFields}</span>
      </div>
    </Modal>
  );
}

interface RowLayout {
  nameLines: string[];
  secondaryLines: string[];
}

function secondaryEntries(row: DrawRow): string[] {
  const entries: string[] = [];
  if (row.model) entries.push(row.model);
  if (row.splitLabel) entries.push(row.splitLabel);
  if (row.groupNote) entries.push(row.groupNote);
  for (const field of row.fields) if (field.value) entries.push(`${field.label}：${field.value}`);
  if (row.pendingText) entries.push(`待发：${row.pendingText}`);
  if (row.zeroStock) entries.push('零库存');
  if (row.gap) entries.push(row.gapDetail ?? '有缺口');
  return entries;
}

function measureRows(
  token: GlobalToken,
  rows: DrawRow[],
): { layouts: RowLayout[]; heights: number[]; total: number } {
  const widths = IMAGE_WIDTH - IMAGE_PADDING * 2 - customerImageLayout.valueWidth;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const layouts: RowLayout[] = [];
  const heights: number[] = [];
  let total = customerImageLayout.rowStartY + customerImageLayout.footerSpace;
  for (const row of rows) {
    if (!ctx) {
      layouts.push({ nameLines: [row.name], secondaryLines: secondaryEntries(row) });
      const fallback = 64 + secondaryEntries(row).length * 24;
      heights.push(fallback);
      total += fallback;
      continue;
    }
    ctx.font = `600 ${IMAGE_FONTS.name}px ${token.fontFamily}`;
    const nameLines = wrapLines(ctx, row.name, widths);
    ctx.font = `${IMAGE_FONTS.secondary}px ${token.fontFamily}`;
    const secondaryLines = secondaryEntries(row).flatMap((entry) => wrapLines(ctx, entry, widths));
    const height = Math.max(
      64,
      IMAGE_LINE_STEPS.name * nameLines.length + IMAGE_LINE_STEPS.secondary * secondaryLines.length + 24,
    );
    layouts.push({ nameLines, secondaryLines });
    heights.push(height);
    total += height;
  }
  return { layouts, heights, total };
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  if (!text) return [''];
  const lines: string[] = [];
  let current = '';
  for (const char of text) {
    const next = current + char;
    if (ctx.measureText(next).width > maxWidth && current) {
      lines.push(current);
      current = char;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawImage(
  canvas: HTMLCanvasElement,
  options: {
    token: GlobalToken;
    rows: DrawRow[];
    productCount: number;
    ownerName: string;
    basis: 'onHand' | 'available';
    splitLabel: string;
    date: string;
    showPending: boolean;
  },
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const { token, rows, productCount, ownerName, basis, splitLabel, date } = options;
  const width = IMAGE_WIDTH;
  const padding = IMAGE_PADDING;
  const measured = measureRows(token, rows);
  const rowHeights = measured.heights;
  const height = measured.total;
  canvas.width = width * IMAGE_RATIO;
  canvas.height = height * IMAGE_RATIO;
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  ctx.setTransform(IMAGE_RATIO, 0, 0, IMAGE_RATIO, 0, 0);
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = token.colorBgContainer;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = token.colorText;
  ctx.font = `600 ${IMAGE_FONTS.title}px ${token.fontFamily}`;
  ctx.fillText(
    `${copy.canvasTitle} · ${basis === 'available' ? copy.quantityAvailable : copy.quantityOnHand}`,
    padding,
    38,
    width - padding * 2,
  );
  ctx.font = `${IMAGE_FONTS.subtitle}px ${token.fontFamily}`;
  ctx.fillStyle = token.colorTextSecondary;
  const subtitle = [ownerName, copy.subtitle(date), splitLabel, copy.planFields].filter(Boolean).join(' · ');
  ctx.fillText(subtitle, padding, 64, width - padding * 2);
  ctx.fillStyle = token.colorBorderSecondary;
  ctx.fillRect(padding, 78, width - padding * 2, 1);
  ctx.font = `${IMAGE_FONTS.header}px ${token.fontFamily}`;
  ctx.fillStyle = token.colorTextSecondary;
  ctx.textAlign = 'left';
  ctx.fillText('商品 / 型号 / 属性', padding + 6, 102);
  ctx.textAlign = 'right';
  ctx.fillText(basis === 'available' ? '可发数量' : '在库数量', width - padding - 6, 102);
  ctx.textAlign = 'left';
  ctx.fillStyle = token.colorBorderSecondary;
  ctx.fillRect(padding, 112, width - padding * 2, 1);
  let y = customerImageLayout.rowStartY;
  for (const [index, row] of rows.entries()) {
    const rowHeight = rowHeights[index] ?? 64;
    if (index % 2 === 1) {
      ctx.fillStyle = token.colorFillQuaternary;
      ctx.fillRect(padding, y - 24, width - padding * 2, rowHeight);
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = token.colorText;
    ctx.font = `600 ${IMAGE_FONTS.name}px ${token.fontFamily}`;
    let cursor = y;
    const rowLayout = measured.layouts[index];
    for (const line of rowLayout?.nameLines ?? [row.name]) {
      ctx.fillText(line, padding + 8, cursor);
      cursor += IMAGE_LINE_STEPS.name;
    }
    ctx.font = `${IMAGE_FONTS.secondary}px ${token.fontFamily}`;
    ctx.fillStyle = token.colorTextSecondary;
    for (const line of rowLayout?.secondaryLines ?? secondaryEntries(row)) {
      ctx.fillText(line, padding + 8, cursor);
      cursor += IMAGE_LINE_STEPS.secondary;
    }
    ctx.textAlign = 'right';
    ctx.fillStyle = token.colorText;
    ctx.font = `600 ${IMAGE_FONTS.quantity}px ${token.fontFamily}`;
    ctx.fillText(`${row.packages} 包`, width - padding - 8, y);
    ctx.font = `${IMAGE_FONTS.weight}px ${token.fontFamily}`;
    ctx.fillStyle = token.colorTextSecondary;
    ctx.fillText(`${tonnes(row.weightGrams)} 吨`, width - padding - 8, y + 28);
    ctx.textAlign = 'left';
    y += rowHeight;
  }
  ctx.fillStyle = token.colorBorderSecondary;
  ctx.fillRect(padding, y - 16, width - padding * 2, 1);
  ctx.font = `${IMAGE_FONTS.footer}px ${token.fontFamily}`;
  ctx.fillStyle = token.colorTextSecondary;
  ctx.fillText(copy.footerNote, padding, y + 18, width - padding * 2);
  const totalPackages = rows.reduce((sum, row) => sum + row.packages, 0);
  const totalWeight = rows.reduce((sum, row) => sum + row.weightGrams, 0);
  ctx.fillText(copy.totalLine(totalPackages, tonnes(totalWeight)), padding, y + 46);
  ctx.fillText(copy.imageNote(productCount), padding, y + 74);
}

function saveImage(
  canvas: HTMLCanvasElement | null,
  ownerName: string,
  basis: 'onHand' | 'available',
  split: string,
  day: string,
  count: number,
  message: { success: (text: string) => void; error: (text: string) => void },
): void {
  if (!canvas) return;
  canvas.toBlob((blob) => {
    if (!blob) {
      message.error(copy.saveFailed);
      return;
    }
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const splitLabel = SPLIT_LABELS[split] ?? '';
    const name = [ownerName || '库存', basis === 'available' ? copy.basisAvailable : copy.basisOnHand, splitLabel, day, `${count}行`]
      .filter(Boolean)
      .join('_')
      .replace(/[\\/:*?"<>|]/g, '');
    link.href = url;
    link.download = `${copy.title}_${name}.png`;
    link.click();
    URL.revokeObjectURL(url);
    message.success(copy.saved);
  }, 'image/png');
}

async function copyImage(
  canvas: HTMLCanvasElement | null,
  message: { success: (text: string) => void; warning: (text: string) => void },
): Promise<void> {
  if (!canvas) return;
  if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
    message.warning(copy.copyUnavailable);
    return;
  }
  try {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) {
      message.warning(copy.copyFailed);
      return;
    }
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    message.success(copy.copied);
  } catch {
    message.warning(copy.copyFailed);
  }
}
