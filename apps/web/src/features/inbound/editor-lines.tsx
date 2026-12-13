import { ProForm, ProFormDigit, ProFormList, ProFormText } from '@ant-design/pro-components';
import { DOCUMENT_EXTRA_LIMITS, documentExtraCopy, inboundLineInputSchema, type LineMeasureMode } from '@wms/contracts';
import { CopyOutlined, DeleteOutlined } from '@ant-design/icons';
import { useEffect, useRef, useState, type ClipboardEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { masterDataKeys } from '../master-data/keys';
import { useMasterItem } from '../master-data/use-master-item';
import { App, Form, Popconfirm } from 'antd';
import { gramsToTonnes, tonnesToGrams } from '../../lib/weight-input';
import { productLabel } from '../../lib/product-label';
import { HintIconButton } from '../../components/HintIconButton';
import { MasterSelect } from '../master-data/select';
import { CustomFieldLineFields } from '../custom-fields/fields';
import { LineMeasureFields } from '../document-lines/measure-fields';
import { lineMeasureCopy } from '../document-lines/copy';
import { piecesTotalGrams } from '../document-lines/measure-format';
import { receiptEditorCopy as text } from './editor-copy';

export interface ReceiptLine {
  productCode?: string;
  packages?: number;
  weightTonnes?: number;
  measureMode?: LineMeasureMode | null;
  batchId?: string | null;
  grade?: string | null;
  pieceWeightsGrams?: number[];
  memo?: string | null;
  customFields?: Record<string, unknown>;
}
const maxLines = 50;
const tonneStep = 0.0001;
const maxTonnes = 99999999.9999;
/** 删除行后把焦点放回表内：等确认气泡关闭后再定位，避免焦点被弹层收走。 */
const rowFocusDelayMs = 600;
function rejectSignedOrExponentialPaste(event: ClipboardEvent<HTMLInputElement>) {
  if (/[eE+-]/.test(event.clipboardData.getData('text/plain'))) event.preventDefault();
}
function LineFields({ index, ownerCode, onAdd }: { index: number; ownerCode?: string; onAdd: () => void }) {
  const form = Form.useFormInstance();
  const { modal } = App.useApp();
  const code = Form.useWatch(['lines', index, 'productCode'], form);
  const mode = Form.useWatch<LineMeasureMode | undefined>(['lines', index, 'measureMode'], form) ?? 'package_tonne';
  const pieceMode = mode === 'piece_weight';
  const product = useMasterItem('products', code);
  const client = useQueryClient();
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
    const row = (form.getFieldValue(['lines', index]) as ReceiptLine | undefined) ?? {};
    // 换商品后批次/等级/件重不再属于该行商品；已有数量时先确认，取消不丢输入。
    const dirty = Boolean(
      row.batchId || row.grade || row.pieceWeightsGrams?.length || row.packages || row.weightTonnes,
    );
    const clearMeasure = () => {
      const rows = (form.getFieldValue('lines') as ReceiptLine[] | undefined) ?? [];
      form.setFieldsValue({
        lines: rows.map((item, position) =>
          position === index ? { ...item, batchId: null, grade: null, pieceWeightsGrams: undefined } : item,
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
    <>
      <div
        role="cell"
        onKeyDownCapture={(event) => {
          if (event.key !== 'Tab' || event.shiftKey || !(event.target instanceof HTMLInputElement)) return;
          if (event.target.getAttribute('aria-expanded') === 'true') return;
          event.preventDefault();
          form.scrollToField(['lines', index, 'packages'], { focus: true, block: 'nearest' });
        }}
      >
        <ProForm.Item
          name="productCode"
          label={text.product}
          extra={
            product.data && !product.data.active ? (
              <strong className="receipt-inactive">{text.inactiveProduct}</strong>
            ) : undefined
          }
          rules={[
            { required: true, message: text.choose },
            {
              validator: async (_, code) => {
                if (!code) return;
                const query = {
                  ...masterDataKeys.detail('products', code),
                  networkMode: 'always' as const,
                  retry: false,
                };
                const item = navigator.onLine ? await client.fetchQuery(query) : await client.ensureQueryData(query);
                if (!item.active) throw new Error(text.inactiveProduct);
              },
            },
          ]}
        >
          <MasterSelect
            catalog="products"
            owner={ownerCode ? [ownerCode] : undefined}
            createOwnerCode={ownerCode}
            disabled={!ownerCode}
            placeholder={ownerCode ? text.searchProduct : text.chooseOwnerFirst}
            dropdownCreateLabel={text.createProduct}
          />
        </ProForm.Item>
      </div>
      <div role="cell">
        <ProFormDigit
          name="packages"
          placeholder={text.piecesHint}
          label={pieceMode ? lineMeasureCopy.packagesAuto : text.packages}
          disabled={pieceMode}
          rules={
            pieceMode
              ? []
              : [
                  { required: true, message: text.enterPackages },
                  {
                    validator: async (_, value) => {
                      if (value != null && !inboundLineInputSchema.shape.packages.safeParse(value).success)
                        throw new Error(text.packageRange);
                    },
                  },
                ]
          }
          fieldProps={{ controls: false, onPaste: rejectSignedOrExponentialPaste, min: 1, precision: 0, step: 1 }}
        />
      </div>
      <div role="cell">
        <ProFormDigit
          name="weightTonnes"
          placeholder="0.0000"
          label={text.tonnes}
          disabled={pieceMode}
          rules={
            pieceMode
              ? []
              : [
                  { required: true, message: text.enterTonnes },
                  {
                    validator: async (_, value) => {
                      if (
                        value != null &&
                        !inboundLineInputSchema.shape.weightGrams.safeParse(tonnesToGrams(value)).success
                      )
                        throw new Error(text.tonneRange);
                    },
                  },
                ]
          }
          fieldProps={{
            controls: false,
            onPaste: rejectSignedOrExponentialPaste,
            min: tonneStep,
            max: maxTonnes,
            precision: 4,
            step: tonneStep,
          }}
        />
      </div>
      <div role="cell">
        <ProFormText
          name="memo"
          placeholder={text.optional}
          label={documentExtraCopy.lineMemo}
          fieldProps={{
            maxLength: DOCUMENT_EXTRA_LIMITS.memo,
            onPressEnter: (event) => {
              if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
              event.preventDefault();
              if (!event.repeat) onAdd();
            },
          }}
        />
      </div>
    </>
  );
}

/**
 * 批次/等级/计量模式（按件重时还有件重明细）放在主行下方的第二行：
 * 主行保持原有 6 列，避免 1440/1280 出现整页横向滚动。
 * 按件重时件数与总重量由件重明细自动统计，用户不再手填。
 */
function LineMeasureRow({ index, ownerCode }: { index: number; ownerCode?: string }) {
  const form = Form.useFormInstance();
  const { modal } = App.useApp();
  const code = Form.useWatch<string | undefined>(['lines', index, 'productCode'], form);
  const mode = Form.useWatch<LineMeasureMode | undefined>(['lines', index, 'measureMode'], form) ?? 'package_tonne';
  const pieces = Form.useWatch<number[] | undefined>(['lines', index, 'pieceWeightsGrams'], form);
  const previousMode = useRef(mode);
  // 确认弹窗未决时不要先同步/清空，保证「取消不丢输入」。
  const confirming = useRef(false);
  // 只有用户主动点计量模式才确认；模板/草稿回填与复制行不算切换。
  const userToggled = useRef(false);
  useEffect(() => {
    const previous = previousMode.current;
    if (previous === mode) return;
    previousMode.current = mode;
    const byUser = userToggled.current;
    userToggled.current = false;
    const packages = form.getFieldValue(['lines', index, 'packages']) as number | undefined;
    const weight = form.getFieldValue(['lines', index, 'weightTonnes']) as number | undefined;
    const currentPieces = form.getFieldValue(['lines', index, 'pieceWeightsGrams']) as number[] | undefined;
    const lostInput = previous === 'piece_weight' ? Boolean(currentPieces?.length) : Boolean(packages || weight);
    const apply = () => {
      if (mode === 'piece_weight') {
        // 切到按件重：件数/吨数按已录件重自动统计，替代另一侧手填值。
        const next = form.getFieldValue(['lines', index, 'pieceWeightsGrams']) as number[] | undefined;
        form.setFieldValue(['lines', index, 'packages'], next?.length ?? 0);
        form.setFieldValue(['lines', index, 'weightTonnes'], next?.length ? gramsToTonnes(piecesTotalGrams(next)) : 0);
        return;
      }
      form.setFieldValue(['lines', index, 'pieceWeightsGrams'], undefined);
    };
    if (!lostInput || !byUser) {
      apply();
      return;
    }
    confirming.current = true;
    void (async () => {
      const ok = await modal.confirm({
        title: text.measureSwitchTitle,
        content: text.measureSwitchContent,
        okText: text.measureSwitchOk,
        cancelText: text.cancel,
        okButtonProps: { type: 'default' },
        autoFocusButton: 'cancel',
      });
      confirming.current = false;
      if (ok) {
        apply();
        return;
      }
      previousMode.current = previous;
      form.setFieldValue(['lines', index, 'measureMode'], previous);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在计量模式切换时同步
  }, [mode, form, index, modal]);
  useEffect(() => {
    if (confirming.current) return;
    if (mode !== 'piece_weight') return;
    form.setFieldValue(['lines', index, 'packages'], pieces?.length ?? 0);
    form.setFieldValue(['lines', index, 'weightTonnes'], pieces?.length ? gramsToTonnes(piecesTotalGrams(pieces)) : 0);
  }, [form, index, mode, pieces]);
  return (
    <div
      className="receipt-line-measure-events"
      onClickCapture={(event) => {
        if (event.target instanceof Element && event.target.closest('.ant-segmented')) userToggled.current = true;
      }}
    >
      <LineMeasureFields
        namePrefix={[]}
        watchPrefix={['lines', index]}
        ownerCode={ownerCode}
        productCode={code}
        withPieceWeights
      />
    </div>
  );
}

/**
 * P15-C ⑤：删除行确认统一显示行号 + 商品（品名/型号）+ 数量（包/吨）。
 * 行内已有输入即时反映到确认文案，避免只看行号误删。
 */
function LineDeleteButton({ index, disabled, onRemove }: { index: number; disabled: boolean; onRemove: () => void }) {
  const form = Form.useFormInstance();
  const [confirming, setConfirming] = useState(false);
  const code = Form.useWatch<string | undefined>(['lines', index, 'productCode'], form);
  const packages = Form.useWatch<number | undefined>(['lines', index, 'packages'], form);
  const weightTonnes = Form.useWatch<number | undefined>(['lines', index, 'weightTonnes'], form);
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
      title={text.confirmRemoval(index, productText, quantity)}
      okText={text.confirmDelete}
      cancelText={text.cancel}
      disabled={disabled}
      onOpenChange={setConfirming}
      onConfirm={() => {
        if (!disabled) onRemove();
      }}
    >
      <span>
        <HintIconButton
          type="text"
          className="receipt-delete"
          icon={<DeleteOutlined />}
          disabled={disabled}
          aria-label={text.remove(index)}
          hideHint={confirming}
        />
      </span>
    </Popconfirm>
  );
}

export function ReceiptLines({ busy }: { busy: boolean }) {
  const form = Form.useFormInstance();
  const { modal } = App.useApp();
  const ownerCode = Form.useWatch<string | undefined>('ownerCode', form);
  const contactId = Form.useWatch<string | undefined>('contactId', form);
  const previousOwner = useRef<string | undefined>(undefined);
  const skipOwner = useRef<string | undefined>(undefined);
  const contactByOwner = useRef<Record<string, string>>({});
  useEffect(() => {
    if (contactId && ownerCode) contactByOwner.current[ownerCode] = contactId;
  }, [contactId, ownerCode]);
  useEffect(() => {
    const previous = previousOwner.current;
    previousOwner.current = ownerCode;
    if (previous === undefined || previous === ownerCode) return;
    if (skipOwner.current === ownerCode) {
      skipOwner.current = undefined;
      return;
    }
    const rows = (form.getFieldValue('lines') as ReceiptLine[] | undefined) ?? [];
    const clearRows = () => {
      // 新单切换货主：已选商品/批次/等级/件重不再属于新货主，清空后让用户重选。
      form.setFieldsValue({
        lines: rows.map((row) => ({
          ...row,
          productCode: undefined,
          batchId: null,
          grade: null,
          // 切货主后清空计量选择，让新行按新货主有效默认重新解析（不能沿用旧货主模式）。
          measureMode: null,
          pieceWeightsGrams: undefined,
        })),
      });
    };
    // 没有已填商品行时不存在跨货主数据，直接清空。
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
      // 取消恢复原货主与送货人，行内输入保持不变。
      skipOwner.current = previous;
      previousOwner.current = previous;
      form.setFieldsValue({
        ownerCode: previous,
        ...(contactByOwner.current[previous] ? { contactId: contactByOwner.current[previous] } : {}),
      });
    })();
  }, [form, ownerCode, modal]);
  const headings = [text.sequence, text.product, text.packages, text.tonnes, documentExtraCopy.lineMemo, text.action];
  return (
    <section className="receipt-section">
      <h2>{text.detail}</h2>
      <div className="receipt-table-scroll">
        <div role="table" aria-label={text.detail} className="receipt-table">
          <div role="row" className="receipt-columns receipt-table-head">
            {headings.map((heading) => (
              <span key={heading} role="columnheader">
                {heading}
              </span>
            ))}
          </div>
          <ProFormList
            name="lines"
            initialValue={[{}]}
            min={1}
            max={maxLines}
            creatorButtonProps={{ creatorButtonText: text.add }}
            copyIconProps={false}
            actionRender={() => []}
            itemRender={({ listDom }) => listDom}
          >
            {(_field, index, actions, count) => (
              <div className="receipt-line-group">
                <div className="receipt-columns receipt-line" role="row">
                  <span role="rowheader">{index + 1}</span>
                  <LineFields
                    index={index}
                    ownerCode={ownerCode}
                    onAdd={() => {
                      if (busy || count >= maxLines) return;
                      actions.add({}, index + 1);
                      requestAnimationFrame(() =>
                        form.scrollToField(['lines', index + 1, 'productCode'], { focus: true, block: 'nearest' }),
                      );
                    }}
                  />
                  <CustomFieldLineFields objectType="inbound_line" namePrefix={['customFields']} />
                  <div role="cell" className="receipt-actions">
                    <HintIconButton
                      type="text"
                      icon={<CopyOutlined />}
                      disabled={busy || count >= maxLines}
                      aria-label={text.copyRow(index)}
                      onClick={() => {
                        if (busy || count >= maxLines) return;
                        actions.add({ ...form.getFieldValue(['lines', index]) }, index + 1);
                        requestAnimationFrame(() =>
                          form.scrollToField(['lines', index + 1, 'productCode'], { focus: true, block: 'nearest' }),
                        );
                      }}
                    />
                    <LineDeleteButton
                      index={index}
                      disabled={busy || count <= 1}
                      onRemove={() => {
                        actions.remove(index);
                        // 删除后行号重排；焦点回到表内（原位置的下一行，末行时回到新的末行）。
                        // 确认气泡关闭时会把焦点收走，因此等它关闭后再显式聚焦目标行的商品选择。
                        const nextIndex = Math.max(0, Math.min(index, count - 2));
                        window.setTimeout(() => {
                          form.scrollToField(['lines', nextIndex, 'productCode'], { focus: true, block: 'nearest' });
                          document.querySelector<HTMLInputElement>(`[id$="_lines_${nextIndex}_productCode"]`)?.focus();
                        }, rowFocusDelayMs);
                      }}
                    />
                  </div>
                </div>
                <LineMeasureRow index={index} ownerCode={ownerCode} />
              </div>
            )}
          </ProFormList>
        </div>
      </div>
    </section>
  );
}
