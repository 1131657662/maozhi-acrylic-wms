import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Select } from 'antd';
import type { RefSelectProps } from 'antd/es/select';
import { batchKeys } from '../master-data/batches/use-batches';
import { BatchEditor } from '../master-data/batches/batch-editor';
import { useMasterItem } from '../master-data/use-master-item';
import { lineMeasureCopy as copy } from './copy';

interface Props {
  ownerCode?: string | undefined;
  productCode?: string | undefined;
  value?: string | null;
  onChange?: (value: string | null) => void;
  disabled?: boolean;
  /** 出库计划行可传「批次不限（选填）」；入库保持默认「未分批（选填）」。 */
  placeholder?: string | undefined;
}

/**
 * 单据行的批次选择（P3-3a）：候选按「货主 + 商品」过滤，只提供启用批次；
 * 当前已选批次即使停用也保留回显（历史单据/模板复制仍能看清批号），不展示批次 UUID。
 */
export function LineBatchSelect({ ownerCode, productCode, value, onChange, disabled, placeholder }: Props) {
  const product = useMasterItem('products', productCode);
  const productId = product.data?.id;
  const enabled = Boolean(ownerCode && productId);
  const [creating, setCreating] = useState(false);
  const select = useRef<RefSelectProps>(null);
  const query = useQuery({
    ...batchKeys.list({
      owner: ownerCode ? [ownerCode] : [],
      ...(productId ? { productId } : {}),
      status: 'all',
      pageSize: 200,
    }),
    enabled,
    staleTime: 60_000,
  });
  const context = useRef<{ ownerCode?: string | undefined; productId?: string | undefined }>({ ownerCode, productId });
  const selectedRef = useRef(value);
  selectedRef.current = value;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  useEffect(() => {
    const previous = context.current;
    // 商品详情是异步加载的：首次从「未知」变为具体商品不算换行，不能把模板/详情带入的批次清掉。
    const ownerChanged = previous.ownerCode !== undefined && previous.ownerCode !== ownerCode;
    const productChanged = previous.productId !== undefined && previous.productId !== productId;
    context.current = { ownerCode, productId };
    // 商品/货主变了，旧批次一定不再属于该行商品：清空而不是让用户提交到 422。
    if ((ownerChanged || productChanged) && selectedRef.current) onChangeRef.current?.(null);
  }, [ownerCode, productId]);

  const items = query.data?.items ?? [];
  const selectable = items.filter((batch) => batch.active || batch.id === value);
  const options = selectable.map((batch) => ({
    value: batch.id,
    label: batch.active ? batch.batchNo : `${batch.batchNo}（${copy.batchInactive}）`,
  }));
  if (value && !selectable.some((batch) => batch.id === value)) options.unshift({ value, label: copy.batchUnknown });

  const create = enabled && !disabled ? (
    <Button
      type="link"
      size="small"
      aria-label={copy.newBatch}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => setCreating(true)}
    >
      ＋ {copy.newBatch}
    </Button>
  ) : null;
  return (
    <>
      <Select<string>
        className="line-batch-select"
        ref={select}
        value={value ?? undefined}
        onChange={(next) => onChange?.(next ?? null)}
        allowClear
        showSearch
        optionFilterProp="label"
        options={options}
        disabled={disabled || !enabled}
        loading={query.isLoading}
        placeholder={placeholder ?? (enabled ? copy.batchPlaceholder : copy.batchNeedsParties)}
        aria-label={copy.batch}
        popupRender={(menu) => (
          <div className="line-batch-popup">
            {menu}
            {create && <div className="line-batch-create">{create}</div>}
          </div>
        )}
        notFoundContent={
          query.isError ? (
            <span className="line-batch-failed">
              {copy.batchFailed}
              <Button type="link" size="small" onClick={() => void query.refetch()}>
                {copy.retry}
              </Button>
            </span>
          ) : enabled ? (
            // P15-B：空态只保留页脚一个「＋新建批次」，避免同一弹层出现两个入口。
            <span className="line-batch-failed">{copy.batchEmpty}</span>
          ) : (
            copy.batchNeedsParties
          )
        }
      />
      {creating && (
        <BatchEditor
          editing={null}
          initialOwnerCode={ownerCode}
          initialProductId={productId}
          lockParties
          onClose={() => setCreating(false)}
          onSaved={(item) => {
            setCreating(false);
            onChangeRef.current?.(item.id);
            window.setTimeout(() => select.current?.focus(), 0);
          }}
        />
      )}
    </>
  );
}
