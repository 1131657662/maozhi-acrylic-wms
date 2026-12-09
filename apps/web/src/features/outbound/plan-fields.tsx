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
import { App, Button, Form, Popconfirm, Tooltip } from 'antd';
import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { MasterSelect } from '../master-data/select';
import { productLabel } from '../../lib/product-label';
import { CustomFieldLineFields } from '../custom-fields/fields';
import { LineMeasureFields } from '../document-lines/measure-fields';
import { planEditorCopy as text } from './editor-copy';
import { webListKeys } from '../web-lists/keys';

type Name = string | (string | number)[];
function PlanAmounts({ index, balance, editing }: { index: number; balance?: ShipmentQuantity; editing: boolean }) {
  return (
    <>
      {(['plannedPackages', 'plannedWeightTonnes'] as const).map((key) => {
        const weight = key === 'plannedWeightTonnes';
        const label = weight ? text.tonnes : text.packages;
        const shipped = balance && (weight ? balance.effectiveWeightGrams : balance.effectivePackages);
        const pending = balance && (weight ? balance.remainingWeightGrams : balance.remainingPackages);
        return (
          <div role="cell" key={key}>
            <ProFormDigit
              name={editing ? ['lines', index, key] : key}
              label={label}
              fieldProps={{
                min: weight ? 0.0001 : 1,
                max: weight ? 1000 : 1_000_000,
                precision: weight ? 4 : 0,
                step: weight ? 0.0001 : 1,
                controls: false,
              }}
              rules={[
                { required: true },
                {
                  validator: async (_, value) => {
                    if (value != null && shipped != null && (weight ? Math.round(value * 1_000_000) : value) < shipped)
                      throw new Error(text.minimum(index, label));
                  },
                },
              ]}
            />
            {shipped != null && pending != null && (
              <span className="plan-balance">
                {text.balance(weight ? tonnes(shipped) : shipped, weight ? tonnes(pending) : pending)}
              </span>
            )}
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
    <LineMeasureFields namePrefix={[]} watchPrefix={['lines', index]} ownerCode={ownerCode} productCode={productCode} />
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
  const query = useQuery({
    ...webListKeys.stock(params),
    enabled: Boolean(ownerCode && warehouseCode && productCode),
  });
  if (!ownerCode || !warehouseCode || !productCode) return null;
  const row = query.data?.items.find(
    (item) => item.warehouseCode === warehouseCode && item.productCode === productCode,
  );
  if (query.isLoading) return <span className="plan-stock-layers">可用量核对中…</span>;
  if (query.error || !row)
    return <span className="plan-stock-layers">该商品在所选仓库暂无可用库存</span>;
  return (
    <span className="plan-stock-layers" data-testid="plan-stock-layers">
      可用量 · 聚合层 {row.layers.aggregate.available.packages} 包 /{' '}
      {tonnes(row.layers.aggregate.available.weightGrams)} 吨；件重桶层{' '}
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
              <Tooltip title={text.copy}>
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
              </Tooltip>
              <Popconfirm title={text.confirmRemove} disabled={count <= 1} onConfirm={() => action.remove(index)}>
                <Button
                  type="text"
                  icon={<DeleteOutlined />}
                  aria-label={text.remove}
                  title={text.remove}
                  disabled={count <= 1}
                />
              </Popconfirm>
            </div>
          </div>
          <NewPlanMeasure index={index} ownerCode={ownerCode} />
          <PlanRowLayers index={index} ownerCode={ownerCode} warehouseCode={warehouseCode} />
        </div>
      )}
    </ProFormList>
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
                    <PlanAmounts index={index} editing balance={balances?.find((b) => b.lineId === line.id)} />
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
                />
              </div>
            ))
          ) : (
            <NewPlanLines ownerCode={owner} warehouseCode={warehouse} />
          )}
        </div>
      </div>
    </section>
  );
}
