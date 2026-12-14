import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, App, Button, Checkbox, Modal, Select, Space, theme } from 'antd';
import { tonnes, type WebStockQueryRow } from '@wms/contracts';
import type { GlobalToken } from 'antd';
import type { ListParams } from '../web-lists/keys';
import { stockListQuery } from './keys';
import { useOwnerCapabilityEffective } from '../master-data/owner-capability';
import { fontSize, spacing } from '../../theme/design-tokens';
import { stockPageCopy } from './stock-copy';
import type { SelectedStockRow } from './query-selection';

const copy = stockPageCopy.customerImage;

interface ImageRow {
  productCode: string;
  name: string;
  model: string | null;
  externalCode: string | null;
  packages: number;
  weightGrams: number;
  pendingPackages: number;
  pendingWeightGrams: number;
  availablePackages: number;
  availableWeightGrams: number;
  warehouses: { name: string; packages: number; weightGrams: number }[];
}

export interface CustomerImageFieldPrefs {
  externalCode: boolean;
  packages: boolean;
  tonnage: boolean;
  pending: boolean;
  available: boolean;
  warehouse: boolean;
}

const DEFAULT_FIELDS: CustomerImageFieldPrefs = {
  externalCode: true,
  packages: true,
  tonnage: true,
  pending: false,
  available: false,
  warehouse: false,
};

/**
 * 客户图（§4.2 / §5.9）：前端 Canvas 生成 PNG，一次只输出一个货主；
 * 范围取当前筛选或跨搜索已选（只含当前会话已加载的行），字段受该货主有效配置约束，
 * 不含货主编码/内部编号/UUID；不新增服务端出图，也不自动发送。
 */
export function StockCustomerImage({
  open,
  params,
  rows,
  selected,
  onClose,
}: {
  open: boolean;
  params: ListParams;
  rows: WebStockQueryRow[];
  selected: SelectedStockRow[];
  onClose: () => void;
}) {
  const { token } = theme.useToken();
  const { message } = App.useApp();
  const [range, setRange] = useState<'current' | 'selected'>('current');
  const [ownerCode, setOwnerCode] = useState<string | undefined>();
  const [fields, setFields] = useState<CustomerImageFieldPrefs>(DEFAULT_FIELDS);
  const sourceRows = range === 'selected' ? selected : rows;
  const owners = useMemo(() => {
    const seen = new Map<string, string>();
    for (const row of sourceRows) if (!seen.has(row.ownerCode)) seen.set(row.ownerCode, row.ownerName);
    return [...seen.entries()].map(([code, name]) => ({ value: code, label: name }));
  }, [sourceRows]);
  const effectiveOwner = ownerCode && owners.some((owner) => owner.value === ownerCode) ? ownerCode : undefined;
  const ownerSignature = owners.map((owner) => owner.value).join(',');
  useEffect(() => {
    // 只剩一个货主时自动选中；多货主必须由用户明确选择，不静默取默认。
    if (!open) return;
    if (owners.length === 1) setOwnerCode(owners[0]!.value);
    else setOwnerCode((current) => (current && owners.some((owner) => owner.value === current) ? current : undefined));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在打开或货主集合变化时对齐出图货主
  }, [open, ownerSignature]);
  const capability = useOwnerCapabilityEffective(effectiveOwner);
  const externalCodeAllowed = useMemo(() => {
    const field = capability.data?.fields.find((entry) => entry.fieldKey === 'externalCode');
    return Boolean(field ? field.visible && field.exportable : true);
  }, [capability.data]);
  const selectedProducts = useMemo(
    () => [...new Set(selected.filter((row) => !effectiveOwner || row.ownerCode === effectiveOwner).map((row) => row.productCode))],
    [selected, effectiveOwner],
  );
  const imageParams = useMemo<ListParams | null>(() => {
    if (!effectiveOwner) return null;
    const next: ListParams = {};
    for (const [key, value] of Object.entries(params)) {
      if (['page', 'pageSize', 'sortBy', 'direction', 'view', 'split', 'owner'].includes(key)) continue;
      if (!value) continue;
      next[key] = value;
    }
    next.owner = effectiveOwner;
    next.view = 'by-product';
    next.page = '1';
    next.pageSize = '200';
    if (range === 'selected') {
      if (!selectedProducts.length) return null;
      delete next.productCode;
      delete next.productCodes;
      delete next.productMode;
      delete next.product;
      next.productList = selectedProducts.slice(0, 200).join(',');
      next.listMode = 'match';
    }
    return next;
  }, [params, effectiveOwner, range, selectedProducts]);
  const detailParams = useMemo<ListParams | null>(() => {
    if (!fields.warehouse || !imageParams) return null;
    return { ...imageParams, view: 'rows' };
  }, [imageParams, fields.warehouse]);
  const result = useQuery({
    ...stockListQuery(imageParams ?? { scope: 'inventory', page: '1', pageSize: '200' }),
    enabled: open && Boolean(imageParams),
    staleTime: 0,
    retry: false,
  });
  const detail = useQuery({
    ...stockListQuery(detailParams ?? { scope: 'inventory', page: '1', pageSize: '200' }),
    enabled: open && Boolean(detailParams),
    staleTime: 0,
    retry: false,
  });
  const imageRows = useMemo<ImageRow[]>(() => {
    const base = (result.data?.items ?? []).filter((row) => row.ownerCode === effectiveOwner);
    const warehouses = new Map<string, { name: string; packages: number; weightGrams: number }[]>();
    if (fields.warehouse) {
      for (const row of detail.data?.items ?? []) {
        if (row.ownerCode !== effectiveOwner) continue;
        const list = warehouses.get(row.productCode) ?? [];
        list.push({ name: row.warehouseName, packages: row.packages, weightGrams: row.weightGrams });
        warehouses.set(row.productCode, list);
      }
    }
    return base.map((row) => ({
      productCode: row.productCode,
      name: row.productName,
      model: row.productModel,
      externalCode: row.externalCode ?? null,
      packages: row.packages,
      weightGrams: row.weightGrams,
      pendingPackages: row.pending.packages,
      pendingWeightGrams: row.pending.weightGrams,
      availablePackages: row.available.packages,
      availableWeightGrams: row.available.weightGrams,
      warehouses: warehouses.get(row.productCode) ?? [],
    }));
  }, [result.data, detail.data, effectiveOwner, fields.warehouse]);
  const ownerName = owners.find((owner) => owner.value === effectiveOwner)?.label ?? '';
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!open || !canvasRef.current) return;
    drawImage(canvasRef.current, { token, rows: imageRows, fields, ownerName, asOf: result.data?.asOf });
  }, [open, imageRows, fields, ownerName, token, result.data?.asOf]);
  const truncated = Boolean(result.data && result.data.total > imageRows.length);
  return (
    <Modal
      open={open}
      onCancel={onClose}
      width={1040}
      title={`${copy.title}${imageRows.length ? ` · ${imageRows.length} 款` : ''}`}
      footer={
        <Space>
          <span style={{ color: token.colorTextSecondary, fontSize: fontSize.auxiliary }}>
            {copy.imageNote(imageRows.length)}
          </span>
          <Button onClick={onClose}>{copy.close}</Button>
          <Button
            type="primary"
            data-testid="stock-customer-image-save"
            disabled={!imageRows.length}
            onClick={() => saveImage(canvasRef.current, ownerName, imageRows.length, message)}
          >
            {copy.save}
          </Button>
        </Space>
      }
      destroyOnHidden
    >
      <div data-testid="stock-customer-image" style={{ display: 'grid', gap: spacing[16] }}>
        <Space size={spacing[16]} wrap>
          <span>{copy.range}</span>
          <Select
            aria-label={copy.range}
            value={range}
            style={{ width: 220 }}
            onChange={(value) => setRange(value)}
            options={[
              { value: 'current', label: copy.rangeCurrent },
              { value: 'selected', label: copy.rangeSelected(selected.length) },
            ]}
          />
          <span>{copy.owner}</span>
          <Select
            aria-label={copy.owner}
            value={effectiveOwner}
            placeholder={copy.ownerPlaceholder}
            style={{ width: 220 }}
            onChange={(value) => setOwnerCode(value)}
            options={owners}
            disabled={owners.length <= 1}
          />
        </Space>
        <Space size={spacing[16]} wrap>
          <span>{copy.fields}</span>
          <span>{copy.nameModelFixed}</span>
          {externalCodeAllowed && (
            <Checkbox checked={fields.externalCode} onChange={(event) => setFields({ ...fields, externalCode: event.target.checked })}>
              {copy.fieldExternalCode}
            </Checkbox>
          )}
          <Checkbox checked={fields.packages} onChange={(event) => setFields({ ...fields, packages: event.target.checked })}>
            {copy.fieldPackages}
          </Checkbox>
          <Checkbox checked={fields.tonnage} onChange={(event) => setFields({ ...fields, tonnage: event.target.checked })}>
            {copy.fieldTonnage}
          </Checkbox>
          <Checkbox checked={fields.pending} onChange={(event) => setFields({ ...fields, pending: event.target.checked })}>
            {copy.fieldPending}
          </Checkbox>
          <Checkbox checked={fields.available} onChange={(event) => setFields({ ...fields, available: event.target.checked })}>
            {copy.fieldAvailable}
          </Checkbox>
          <Checkbox checked={fields.warehouse} onChange={(event) => setFields({ ...fields, warehouse: event.target.checked })}>
            {copy.fieldWarehouse}
          </Checkbox>
        </Space>
        {!effectiveOwner && (
          <Alert type="info" showIcon data-testid="stock-customer-image-owner-required" title={owners.length > 1 ? copy.ownerMulti : copy.ownerRequired} />
        )}
        {result.error && <Alert type="error" showIcon title={stockPageCopy.queryFailed} />}
        {truncated && (
          <Alert
            type="warning"
            showIcon
            title={copy.tooMany(imageRows.length, result.data?.total ?? imageRows.length)}
          />
        )}
        {effectiveOwner && imageRows.length === 0 && !result.isFetching && <Alert type="info" showIcon title={copy.empty} />}
        <div style={{ background: token.colorFillQuaternary, padding: spacing[16], overflowX: 'auto' }}>
          <canvas ref={canvasRef} style={{ display: 'block', margin: '0 auto', maxWidth: '100%' }} />
        </div>
        <span style={{ color: token.colorTextSecondary, fontSize: fontSize.auxiliary }}>{copy.ownerHint}</span>
      </div>
    </Modal>
  );
}

function drawImage(
  canvas: HTMLCanvasElement,
  options: {
    token: GlobalToken;
    rows: ImageRow[];
    fields: CustomerImageFieldPrefs;
    ownerName: string;
    asOf?: string;
  },
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const { token, rows, fields, ownerName, asOf } = options;
  const width = 1120;
  const padding = 32;
  const rowHeights = rows.map((row) => 34 + (row.model ? 18 : 0) + (fields.warehouse ? row.warehouses.length * 18 : 0));
  const height = 120 + rowHeights.reduce((sum, value) => sum + value, 36) + 70;
  const ratio = typeof window === 'undefined' ? 1 : Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.fillStyle = token.colorBgContainer;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = token.colorText;
  ctx.font = `600 22px ${token.fontFamily}`;
  ctx.fillText(`${copy.canvasTitle} · ${copy.quantityOnHand}`, padding, 48);
  ctx.font = `13px ${token.fontFamily}`;
  ctx.fillStyle = token.colorTextSecondary;
  const date = asOf ? asOf.slice(0, 10) : '';
  ctx.fillText(`${ownerName} · ${copy.subtitle(date ? date.replaceAll('-', '/') : '—')} · ${copy.scopeNote}`, padding, 72);
  ctx.fillStyle = token.colorBorderSecondary;
  ctx.fillRect(padding, 88, width - padding * 2, 1);
  const columns = imageColumns(fields);
  ctx.font = `12px ${token.fontFamily}`;
  ctx.fillStyle = token.colorTextSecondary;
  let headerY = 112;
  for (const column of columns) drawCell(ctx, column.title, column.x, headerY, column.align, token.colorTextSecondary);
  headerY += 10;
  ctx.fillStyle = token.colorBorderSecondary;
  ctx.fillRect(padding, headerY, width - padding * 2, 1);
  let y = headerY + 18;
  for (const [index, row] of rows.entries()) {
    const rowHeight = rowHeights[index] ?? 34;
    if (index % 2 === 1) {
      ctx.fillStyle = token.colorFillQuaternary;
      ctx.fillRect(padding, y - 10, width - padding * 2, rowHeight);
    }
    ctx.font = `600 15px ${token.fontFamily}`;
    ctx.fillStyle = token.colorText;
    drawCell(ctx, row.name, padding + 8, y + 6, 'left', token.colorText);
    if (row.model) {
      ctx.font = `12px ${token.fontFamily}`;
      drawCell(ctx, row.model, padding + 8, y + 24, 'left', token.colorTextSecondary);
    }
    for (const column of columns) {
      if (column.key === 'name') continue;
      if (column.key === 'warehouse') {
        row.warehouses.forEach((warehouse, warehouseIndex) => {
          drawCell(
            ctx,
            `${warehouse.name} · ${warehouse.packages} 包 / ${tonnes(warehouse.weightGrams)} 吨`,
            column.x,
            y + 6 + warehouseIndex * 18,
            'left',
            token.colorTextSecondary,
          );
        });
        continue;
      }
      ctx.font = `14px ${token.fontFamily}`;
      ctx.fillStyle = token.colorText;
      drawCell(ctx, column.text(row), column.x, y + 6, column.align, token.colorText);
    }
    y += rowHeight;
  }
  ctx.fillStyle = token.colorBorderSecondary;
  ctx.fillRect(padding, y + 6, width - padding * 2, 1);
  ctx.font = `12px ${token.fontFamily}`;
  ctx.fillStyle = token.colorTextSecondary;
  ctx.fillText(copy.footerNote, padding, y + 30);
  ctx.fillText(copy.imageNote(rows.length), padding, y + 50);
}

interface ImageColumn {
  key: 'name' | 'externalCode' | 'packages' | 'tonnage' | 'warehouse' | 'pending' | 'available';
  title: string;
  x: number;
  align: CanvasTextAlign;
  text: (row: ImageRow) => string;
}

function imageColumns(fields: CustomerImageFieldPrefs): ImageColumn[] {
  const columns: ImageColumn[] = [];
  if (fields.externalCode)
    columns.push({ key: 'externalCode', title: copy.fieldExternalCode, x: 380, align: 'left', text: (row) => row.externalCode ?? '未记录' });
  if (fields.warehouse) columns.push({ key: 'warehouse', title: copy.fieldWarehouse, x: 480, align: 'left', text: () => '' });
  if (fields.packages) columns.push({ key: 'packages', title: copy.fieldPackages, x: 700, align: 'right', text: (row) => `${row.packages}` });
  if (fields.tonnage) columns.push({ key: 'tonnage', title: copy.fieldTonnage, x: 800, align: 'right', text: (row) => tonnes(row.weightGrams) });
  if (fields.pending)
    columns.push({
      key: 'pending',
      title: copy.fieldPending,
      x: 900,
      align: 'right',
      text: (row) => `${row.pendingPackages} 包 / ${tonnes(row.pendingWeightGrams)} 吨`,
    });
  if (fields.available)
    columns.push({
      key: 'available',
      title: copy.fieldAvailable,
      x: 1060,
      align: 'right',
      text: (row) => `${row.availablePackages} 包 / ${tonnes(row.availableWeightGrams)} 吨`,
    });
  return columns;
}

function drawCell(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  align: CanvasTextAlign,
  color: string,
): void {
  ctx.textAlign = align;
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.textAlign = 'left';
}

function saveImage(canvas: HTMLCanvasElement | null, ownerName: string, count: number, message: { success: (text: string) => void; error: (text: string) => void }): void {
  if (!canvas) return;
  canvas.toBlob((blob) => {
    if (!blob) {
      message.error(copy.saveFailed);
      return;
    }
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const day = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
    link.href = url;
    link.download = `${copy.title}_${ownerName || '货主'}_${day}_${count}款.png`;
    link.click();
    URL.revokeObjectURL(url);
    message.success(copy.saved);
  }, 'image/png');
}
