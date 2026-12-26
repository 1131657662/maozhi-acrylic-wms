import { CopyOutlined, DeleteOutlined } from '@ant-design/icons';
import { ProForm, ProFormDigit, ProFormList, ProFormText } from '@ant-design/pro-components';
import {
  DOCUMENT_EXTRA_LIMITS,
  OUTBOUND_MAX_LINES,
  documentExtraCopy,
  tonnes,
  type Detail,
  type ShipmentQuantity,
} from '@wms/contracts';
import { Alert, App, Button, Form, Popconfirm } from 'antd';
import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { MasterSelect } from '../master-data/select';
import { productLabel } from '../../lib/product-label';
import { useMasterItem } from '../master-data/use-master-item';
import { CustomFieldLineFields } from '../custom-fields/fields';
import { LineMeasureFields } from '../document-lines/measure-fields';
import { HintTooltip } from '../../components/HintTooltip';
import { planEditorCopy as text } from './editor-copy';
import { webListKeys } from '../web-lists/keys';

type Name = string | (string | number)[];
type PlanRowValues = { plannedPackages?: number; plannedWeightTonnes?: number };
/** 删除行后把焦点放回表内：等确认气泡关闭后再定位，避免焦点被弹层收走。 */
const rowFocusDelayMs = 600;

export interface PartialLineNotice {
  index: number;
  plannedPackages: number;
  plannedGrams: number;
  effectivePackages: number;
  effectiveGrams: number;
  remainingPackages: number;
  remainingGrams: number;
  below: boolean;
}

/**
 * P15-C：部分发货编辑的下限与差额只用一份数据（有效已发/待发来自 /shipments，不自行相减），
 * 供明细下方的同一条跨行提示与吸底唯一主操作的禁用状态共用。
 */
export function partialLineNotices(
  order: Detail | undefined,
  balances: ShipmentQuantity[] | undefined,
  rows: readonly PlanRowValues[],
): PartialLineNotice[] {
  if (!order || order.status !== 'partially_shipped' || !balances) return [];
  return order.lines.map((line, index) => {
    const balance = balances.find((item) => item.lineId === line.id);
    const row = rows[index];
    const plannedPackages = row?.plannedPackages ?? line.plannedPackages;
    const plannedGrams = Math.round((row?.plannedWeightTonnes ?? line.plannedWeightGrams / 1_000_000) * 1_000_000);
    const effectivePackages = balance?.effectivePackages ?? 0;
    const effectiveGrams = balance?.effectiveWeightGrams ?? 0;
    return {
      index,
      plannedPackages,
      plannedGrams,
      effectivePackages,
      effectiveGrams,
      remainingPackages: balance?.remainingPackages ?? 0,
      remainingGrams: balance?.remainingWeightGrams ?? 0,
      below: plannedPackages < effectivePackages || plannedGrams < effectiveGrams,
    };
  });
}

function quantityText(packages: number, grams: number) {
  return text.quantity(packages, tonnes(grams));
}

/** 计划数量单元格：部分发货可改；计划中（open）由 PlanLines 直接渲染只读文本。 */
function PlanAmounts({ index, editing }: { index: number; editing: boolean }) {
  return (
    <>
      {(['plannedPackages', 'plannedWeightTonnes'] as const).map((key) => {
        const weight = key === 'plannedWeightTonnes';
        return (
          <div role="cell" key={key}>
            <ProFormDigit
              name={editing ? ['lines', index, key] : key}
              label={weight ? text.tonnes : text.packages}
              fieldProps={{
                min: weight ? 0.0001 : 1,
                max: weight ? 1000 : 1_000_000,
                precision: weight ? 4 : 0,
                step: weight ? 0.0001 : 1,
                controls: false,
              }}
              rules={[{ required: true }]}
            />
          </div>
        );
      })}
    </>
  );
}
function Extras({ index }: { index?: number }) {
  const name = (key: string): Name => (index === undefined ? key : ['lineExtras', index, key]);
  return (
    <>
      <div role="cell">
        <ProFormText
          name={name('contractNo')}
          label={documentExtraCopy.contractNo}
          fieldProps={{ maxLength: DOCUMENT_EXTRA_LIMITS.contractNo }}
        />
      </div>
      <div role="cell">
        <ProFormText
          name={name('memo')}
          label={documentExtraCopy.lineMemo}
          fieldProps={{ maxLength: DOCUMENT_EXTRA_LIMITS.memo }}
        />
      </div>
    </>
  );
}
function NewPlanMeasure({ index, ownerCode }: { index: number; ownerCode?: string | undefined }) {
  const form = Form.useFormInstance();
  const productCode = Form.useWatch<string | undefined>(['lines', index, 'productCode'], form);
  return (
    <LineMeasureFields
      namePrefix={[]}
      watchPrefix={['lines', index]}
      ownerCode={ownerCode}
      productCode={productCode}
      allowGradeWithoutBatch
    />
  );
}
function NewPlanProduct({ index, ownerCode }: { index: number; ownerCode?: string | undefined }) {
  const form = Form.useFormInstance();
  const { modal } = App.useApp();
  const code = Form.useWatch<string | undefined>(['lines', index, 'productCode'], form);
  const previousProduct = useRef<string | undefined>(undefined);
  const skipProduct = useRef<string | undefined>(undefined);
  useEffect(() => {
    const previous = previousProduct.current;
    previousProduct.current = code;
    if (previous === undefined || previous === code) return;
    if (skipProduct.current === code) {
      skipProduct.current = undefined;
      return;
    }
    const row = (form.getFieldValue(['lines', index]) as Record<string, unknown> | undefined) ?? {};
    // 换商品后批次/等级不再属于该行商品；已有计划数量时先确认，取消不丢输入。
    const dirty = Boolean(
      row.batchId || row.grade || row.plannedPackages || row.plannedWeightTonnes,
    );
    const clearMeasure = () => {
      const rows = (form.getFieldValue('lines') as Record<string, unknown>[] | undefined) ?? [];
      form.setFieldsValue({
        lines: rows.map((item, position) =>
          position === index ? { ...item, batchId: null, grade: null } : item,
        ),
      });
    };
    if (!dirty) {
      clearMeasure();
      return;
    }
    void (async () => {
      const ok = await modal.confirm({
        title: text.productSwitchTitle,
        content: text.productSwitchContent,
        okText: text.productSwitchOk,
        cancelText: text.cancel,
        okButtonProps: { type: 'default' },
        autoFocusButton: 'cancel',
      });
      if (ok) clearMeasure();
      else {
        skipProduct.current = previous;
        previousProduct.current = previous;
        form.setFieldValue(['lines', index, 'productCode'], previous);
      }
    })();
  }, [code, form, index, modal]);
  return (
    <div role="cell">
      <ProForm.Item name="productCode" label={text.product} rules={[{ required: true }]}>
        <MasterSelect
          catalog="products"
          owner={ownerCode ? [ownerCode] : undefined}
          createOwnerCode={ownerCode}
          disabled={!ownerCode}
          placeholder={ownerCode ? undefined : text.chooseOwnerFirst}
          dropdownCreateLabel={text.createProduct}
        />
      </ProForm.Item>
    </div>
  );
}
/** P5-3：出库计划行显示聚合层与实桶层可用量，不把两层混成一列（`P5_3_SPEC` §5.2）。 */
function LineStockLayers({
  ownerCode,
  warehouseCode,
  productCode,
}: {
  ownerCode?: string | undefined;
  warehouseCode?: string | undefined;
  productCode?: string | undefined;
}) {
  const params = {
    scope: 'inventory',
    owner: ownerCode ?? '',
    productCode: productCode ?? '',
    warehouseCodes: warehouseCode ?? '',
    layer: 'all',
    page: '1',
    pageSize: '20',
  };
  // P17：库存查询响应已扩展（view/split/业务编码/缺口），统一由 webListKeys.stock 的
  // webStockQueryListSchema 解析；本组件只消费行内 layers/available，不另建基础 schema。
  const query = useQuery({
    ...webListKeys.stock(params),
    enabled: Boolean(ownerCode && warehouseCode && productCode),
  });
  if (!ownerCode || !warehouseCode || !productCode) return null;
  const row = query.data?.items.find(
    (item) => item.warehouseCode === warehouseCode && item.productCode === productCode,
  );
  if (query.isLoading) return <span className="plan-stock-layers">{text.stockChecking}</span>;
  // P15-C ⑩：读取失败不等于没有库存。失败给「暂不可核验 + 重试」，只有真实零值才说暂无可用库存。
  if (query.error)
    return (
      <span className="plan-stock-layers plan-stock-error" data-testid="plan-stock-layers-error">
        {text.stockUnverified}
        <Button type="link" size="small" onClick={() => void query.refetch()}>
          {text.retry}
        </Button>
      </span>
    );
  if (!row)
    return (
      <span className="plan-stock-layers" data-testid="plan-stock-layers-empty">
        {text.stockEmpty}
      </span>
    );
  return (
    <span className="plan-stock-layers" data-testid="plan-stock-layers">
      可用量 · 按包数和吨数登记 {row.layers.aggregate.available.packages} 包 /{' '}
      {tonnes(row.layers.aggregate.available.weightGrams)} 吨，按件重登记{' '}
      {row.layers.bucket.available.pieces} 件 / {tonnes(row.layers.bucket.available.weightGrams)} 吨；合计{' '}
      {row.available.packages} 包 / {tonnes(row.available.weightGrams)} 吨
    </span>
  );
}
function PlanRowLayers({
  index,
  ownerCode,
  warehouseCode,
}: {
  index: number;
  ownerCode?: string | undefined;
  warehouseCode?: string | undefined;
}) {
  const form = Form.useFormInstance();
  const productCode = Form.useWatch<string | undefined>(['lines', index, 'productCode'], form);
  return <LineStockLayers ownerCode={ownerCode} warehouseCode={warehouseCode} productCode={productCode} />;
}
/**
 * P15-C ⑤：删除行确认统一显示行号 + 商品（品名/型号）+ 数量；只剩 1 行时禁用删除，
 * 删除后行号重排并把焦点放回表内。
 */
function PlanRowRemove({ index, count, onRemove }: { index: number; count: number; onRemove: () => void }) {
  const form = Form.useFormInstance();
  const code = Form.useWatch<string | undefined>(['lines', index, 'productCode'], form);
  const packages = Form.useWatch<number | undefined>(['lines', index, 'plannedPackages'], form);
  const weightTonnes = Form.useWatch<number | undefined>(['lines', index, 'plannedWeightTonnes'], form);
  const product = useMasterItem('products', code);
  const productText = product.data
    ? product.data.model
      ? `${product.data.name} · ${product.data.model}`
      : productLabel(product.data.name, product.data.code)
    : text.unknownProduct;
  const quantity =
    packages == null && weightTonnes == null
      ? text.unknownQuantity
      : text.quantity(packages ?? 0, (weightTonnes ?? 0).toFixed(4));
  return (
    <Popconfirm
      title={text.confirmRemove(index, productText, quantity)}
      cancelText={text.cancel}
      disabled={count <= 1}
      onConfirm={() => {
        onRemove();
        // 确认气泡关闭时会把焦点收走，因此等它关闭后再显式聚焦目标行的商品选择。
        const nextIndex = Math.max(0, Math.min(index, count - 2));
        window.setTimeout(() => {
          form.scrollToField(['lines', nextIndex, 'productCode'], { focus: true, block: 'nearest' });
          document.querySelector<HTMLInputElement>(`[id$="_lines_${nextIndex}_productCode"]`)?.focus();
        }, rowFocusDelayMs);
      }}
    >
      <Button
        type="text"
        icon={<DeleteOutlined />}
        aria-label={text.remove}
        title={text.remove}
        disabled={count <= 1}
      />
    </Popconfirm>
  );
}
function NewPlanLines({ ownerCode, warehouseCode }: { ownerCode?: string | undefined; warehouseCode?: string | undefined }) {
  const form = Form.useFormInstance();
  return (
    <ProFormList
      name="lines"
      initialValue={[{}]}
      min={1}
      max={OUTBOUND_MAX_LINES}
      creatorButtonProps={{ creatorButtonText: text.add }}
      actionRender={() => []}
      itemRender={({ listDom }) => listDom}
    >
      {(_field, index, action, count) => (
        <div className="receipt-line-group">
          <div role="row" className="receipt-columns receipt-line">
            <span role="rowheader">{index + 1}</span>
            <NewPlanProduct index={index} ownerCode={ownerCode} />
            <PlanAmounts index={index} editing={false} />
            <Extras />
            <CustomFieldLineFields objectType="outbound_line" namePrefix={['customFields']} />
            <div role="cell" className="receipt-actions">
              <HintTooltip title={text.copy} wrapperLabel={text.copy}>
                <Button
                  type="text"
                  icon={<CopyOutlined />}
                  aria-label={text.copy}
                  disabled={count >= OUTBOUND_MAX_LINES}
                  onClick={() => {
                    if (count >= OUTBOUND_MAX_LINES) return;
                    action.add({ ...form.getFieldValue(['lines', index]) }, index + 1);
                    requestAnimationFrame(() =>
                      form.scrollToField(['lines', index + 1, 'productCode'], { focus: true, block: 'nearest' }),
                    );
                  }}
                />
              </HintTooltip>
              <PlanRowRemove index={index} count={count} onRemove={() => action.remove(index)} />
            </div>
          </div>
          <NewPlanMeasure index={index} ownerCode={ownerCode} />
          <PlanRowLayers index={index} ownerCode={ownerCode} warehouseCode={warehouseCode} />
        </div>
      )}
    </ProFormList>
  );
}
/**
 * 部分发货：下限与差额合并为一条跨行提示（明细表下方、随页面滚动可见）。
 * 只有低于有效已发时才是错误态；正常态显示「按新计划试算（未提交）」。
 */
function PlanPartialNotice({ notices }: { notices: PartialLineNotice[] }) {
  if (!notices.length) return null;
  const below = notices.filter((notice) => notice.below);
  return (
    <Alert
      className="plan-partial-notice"
      type={below.length ? 'error' : 'info'}
      showIcon
      title={below.length ? text.partialBelowTitle : text.partialOkTitle}
      description={
        <ul className="plan-partial-list">
          {notices.map((notice) => (
            <li key={notice.index}>
              {notice.below
                ? text.belowMinimum(notice.index, quantityText(notice.effectivePackages, notice.effectiveGrams))
                : `${text.linePlan(
                    notice.index,
                    quantityText(notice.plannedPackages, notice.plannedGrams),
                  )} · ${text.lineBalance(
                    quantityText(notice.effectivePackages, notice.effectiveGrams),
                    quantityText(notice.remainingPackages, notice.remainingGrams),
                  )}`}
            </li>
          ))}
        </ul>
      }
    />
  );
}
export function PlanLines({
  order,
  ownerCode,
  balances,
}: {
  order?: Detail;
  ownerCode?: string;
  balances?: ShipmentQuantity[];
}) {
  const form = Form.useFormInstance();
  const { modal } = App.useApp();
  const watchedOwner = Form.useWatch<string | undefined>('ownerCode', form);
  const watchedWarehouse = Form.useWatch<string | undefined>('warehouseCode', form);
  const watchedRows = Form.useWatch<PlanRowValues[] | undefined>('lines', form);
  const owner = ownerCode ?? watchedOwner;
  const warehouse = order?.warehouseCode ?? watchedWarehouse;
  const previousOwner = useRef<string | undefined>(undefined);
  const skipOwner = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (order) return;
    const previous = previousOwner.current;
    previousOwner.current = owner;
    if (previous === undefined || previous === owner) return;
    if (skipOwner.current === owner) {
      skipOwner.current = undefined;
      return;
    }
    const rows = (form.getFieldValue('lines') as Record<string, unknown>[] | undefined) ?? [];
    const clearRows = () => {
      // 新单切换货主：已选商品/批次/等级一定不再属于新货主，清空后让用户重选。
      form.setFieldsValue({
        lines: rows.map((row) => ({
          ...row,
          productCode: undefined,
          batchId: null,
          grade: null,
          // 切货主后清空计量选择，让新行按新货主有效默认重新解析。
          measureMode: null,
          pieceWeightsGrams: undefined,
        })),
      });
    };
    if (!rows.some((row) => row?.productCode)) {
      clearRows();
      return;
    }
    void (async () => {
      const ok = await modal.confirm({
        title: text.ownerSwitchTitle,
        content: text.ownerSwitchContent,
        okText: text.ownerSwitchOk,
        cancelText: text.cancel,
        okButtonProps: { type: 'default' },
        autoFocusButton: 'cancel',
      });
      if (ok) {
        clearRows();
        return;
      }
      skipOwner.current = previous;
      previousOwner.current = previous;
      form.setFieldValue('ownerCode', previous);
    })();
  }, [form, order, owner, modal]);
  const headings: string[] = [
    text.sequence,
    text.product,
    text.packages,
    text.tonnes,
    documentExtraCopy.contractNo,
    documentExtraCopy.lineMemo,
  ];
  if (!order) headings.push(text.actions);
  const notices = partialLineNotices(order, balances, watchedRows ?? []);
  return (
    <section className="receipt-section">
      <h2>{text.detail}</h2>
      <div className="receipt-table-scroll">
        <div className={'plan-grid' + (order ? '' : ' plan-grid-new')} role="table" aria-label={text.detail}>
          <div role="row" className="receipt-columns receipt-table-head">
            {headings.map((h) => (
              <span key={h} role="columnheader">
                {h}
              </span>
            ))}
          </div>
          {order ? (
            order.lines.map((line, index) => (
              <div key={line.id} className="receipt-line-group">
                <div role="row" className="receipt-columns receipt-line">
                  <span role="rowheader">{index + 1}</span>
                  <span role="cell">{productLabel(line.productName, line.productCode)}</span>
                  {order.status === 'partially_shipped' ? (
                    <PlanAmounts index={index} editing />
                  ) : (
                    <>
                      <span role="cell">{line.plannedPackages}</span>
                      <span role="cell">{tonnes(line.plannedWeightGrams)}</span>
                    </>
                  )}
                  <Extras index={index} />
                  <CustomFieldLineFields
                    objectType="outbound_line"
                    namePrefix={['lineExtras', index, 'customFields']}
                  />
                </div>
                <LineMeasureFields
                  namePrefix={['lineExtras', index]}
                  watchPrefix={['lineExtras', index]}
                  ownerCode={owner}
                  productCode={line.productCode}
                  disabled={order.status === 'partially_shipped'}
                  applyCapability={false}
                  allowGradeWithoutBatch
                />
              </div>
            ))
          ) : (
            <NewPlanLines ownerCode={owner} warehouseCode={warehouse} />
          )}
        </div>
      </div>
      <PlanPartialNotice notices={notices} />
    </section>
  );
}
