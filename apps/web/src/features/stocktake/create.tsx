import { AuditOutlined } from '@ant-design/icons';
import { fontSize, spacing } from '../../theme/design-tokens';
import { useSubmitLock } from '../../components/form-protection/use-submit-lock';
import { useFormErrors } from '../../components/use-form-errors';
import { useFormDraft } from '../../components/form-protection/use-form-draft';
import { businessCopy } from '../../business-copy';
import { RequestError } from '../../components/RequestError';
import { Form, Alert, Button, Card as AntCard, Typography } from 'antd';
import { PageContainer, ProForm, ProFormSelect } from '@ant-design/pro-components';
import { Link, useNavigate } from '@umijs/max';
import { useQuery } from '@tanstack/react-query';
import {
  STOCKTAKE_MAX_PRODUCTS,
  masterItemsSchema,
  stocktakeCopy,
  type CreateStocktake,
} from '@wms/contracts';
import { MasterSelect } from '../master-data/select';
import { useMasterItem } from '../master-data/use-master-item';
import { useCreateStocktake } from './use-create-stocktake';
import { request } from '../../api/client';
import { friendlyError } from '../../api/errors';
import { stocktakeKeys } from './keys';
import { cycleCountKeys } from '../cycle-count/keys';
import { stocktakePageCopy as copy } from './copy';
import { StocktakeStartConfirm, type StocktakeStartSummary } from './create-confirm';
import { useState } from 'react';
import { useFocusReturn } from '../stock/use-focus-return';
import './stocktake.css';

type InventoryLayer = 'aggregate' | 'bucket';

export function StocktakeCreate() {
  const navigate = useNavigate();
  const [form] = Form.useForm();
  const [pending, setPending] = useState<CreateStocktake | null>(null);
  const startReturn = useFocusReturn<HTMLElement>();
  const draft = useFormDraft(form, `stocktake`, 'new');
  const lock = useSubmitLock();
  const { mutateAsync: create, isPending: isCreating, error: createError } = useCreateStocktake();
  useFormErrors(createError, form);
  const layer = (Form.useWatch('inventoryLayer', form) as InventoryLayer | undefined) ?? 'aggregate';
  const warehouseCode = Form.useWatch('warehouseCode', form) as string | undefined;
  const productCodes = (Form.useWatch('productCodes', form) as string[] | undefined) ?? [];
  const mode = (Form.useWatch('mode', form) as 'open' | 'blind' | undefined) ?? 'open';
  const bucket = layer === 'bucket';
  const warehouse = useMasterItem('warehouses', warehouseCode);
  const activeTakes = useQuery({ ...stocktakeKeys.active, refetchOnMount: 'always' });
  const activeCycles = useQuery({
    ...cycleCountKeys.list({ page: '1', pageSize: '200', status: 'counting' }),
    refetchOnMount: 'always',
  });
  const takeConflict = (activeTakes.data?.items ?? []).find((item) => item.warehouseCode === warehouseCode);
  const cycleConflict = (activeCycles.data?.items ?? []).find((item) => item.warehouseCode === warehouseCode);
  const conflictLink = takeConflict
    ? { to: `/stocktakes/${takeConflict.id}`, label: takeConflict.number }
    : cycleConflict
      ? { to: `/cycle-counts/${cycleConflict.id}`, label: cycleConflict.number }
      : undefined;
  const conflict = Boolean(warehouseCode && (takeConflict || cycleConflict));
  const conflictName =
    warehouse.data?.name ?? takeConflict?.warehouseName ?? cycleConflict?.warehouseName ?? '该仓库';
  const conflictError =
    Boolean(createError) &&
    ['WAREHOUSE_STOCKTAKE_PAUSED', 'CYCLE_COUNT_WAREHOUSE_PAUSED', 'CYCLE_COUNT_ACTIVE_EXISTS'].includes(
      friendlyError(createError).code,
    );
  async function submit(values: CreateStocktake) {
    try {
      const valuesLayer = values.inventoryLayer ?? 'aggregate';
      const take = await create({
        ...values,
        inventoryLayer: valuesLayer,
        mode: valuesLayer === 'bucket' ? 'open' : (values.mode ?? 'open'),
        productCodes: values.productCodes?.length ? values.productCodes : undefined,
      });
      draft.saved();
      navigate(`/stocktakes/${take.id}`);
      return true;
    } catch {
      return false;
    }
  }
  const pendingBucket = pending?.inventoryLayer === 'bucket';
  const summary: StocktakeStartSummary | null = pending
    ? {
        warehouseName: warehouse.data?.name ?? conflictName,
        layerLabel: pendingBucket ? stocktakeCopy.layerBucket : stocktakeCopy.layerAggregate,
        modeLabel: pendingBucket || (pending.mode ?? 'open') === 'open' ? stocktakeCopy.open : stocktakeCopy.blind,
        scopeLabel: pending.productCodes?.length
          ? `${copy.create.scopeProducts} · ${pending.productCodes.length} 个`
          : copy.create.scopeAll,
      }
    : null;
  async function confirm() {
    if (!pending || lock.busy || isCreating) return;
    const created = await lock.run(() => submit(pending));
    setPending(null);
    if (!created) {
      // 失败/409：关闭核对抽屉，回到表单（输入保留）并重新拉取在办单以给出入口。
      void activeTakes.refetch();
      void activeCycles.refetch();
    }
  }
  return (
    <PageContainer
      title={
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: spacing[4] }}>
          <AuditOutlined style={{ fontSize: fontSize.cardTitle }} />
          {copy.create.title}
        </span>
      }
      content={businessCopy.stocktakeCreate1}
      extra={
        <Link to="/stocktakes">
          <Button>返回盘点列表</Button>
        </Link>
      }
    >
      <div className="stocktake-create-grid">
        <AntCard title={copy.create.leftTitle} extra={<Typography.Text type="secondary">{copy.create.oneLayer}</Typography.Text>}>
          {createError && <RequestError type="error" error={createError} description={copy.create.conflictKeep} />}
          <ProForm<CreateStocktake>
            initialValues={{ mode: 'open', inventoryLayer: 'aggregate' }}
            form={form}
            layout="vertical"
            onValuesChange={draft.change}
            onFinish={(values) => {
              // 唯一提交入口在「确认盘点范围」抽屉；表单只做校验并打开核对。
              startReturn.remember(
                document.getElementById('stocktake-start-review') ??
                  (document.activeElement instanceof HTMLElement ? document.activeElement : null),
              );
              setPending(values);
            }}
            loading={lock.busy || isCreating}
            disabled={lock.busy || isCreating}
            submitter={{
              submitButtonProps: { ...lock.button, id: 'stocktake-start-review', disabled: lock.busy || isCreating || conflict },
              resetButtonProps: false,
              searchConfig: { submitText: copy.create.submitReview },
            }}
          >
            <ProForm.Item name="warehouseCode" label={copy.create.warehouse} rules={[{ required: true }]}>
              <MasterSelect
                catalog="warehouses"
                onChange={() => {
                  form.setFieldsValue({ productCodes: undefined });
                }}
              />
            </ProForm.Item>
            <ProFormSelect
              name="inventoryLayer"
              label={stocktakeCopy.layer}
              rules={[{ required: true }]}
              allowClear={false}
              options={[
                { value: 'aggregate', label: stocktakeCopy.layerAggregate },
                { value: 'bucket', label: stocktakeCopy.layerBucket },
              ]}
              fieldProps={{
                onChange: (value: InventoryLayer) => {
                  if (value === 'bucket') form.setFieldValue('mode', 'open');
                },
              }}
              extra={bucket ? stocktakeCopy.bucketOnlyHint : stocktakeCopy.aggregateOnlyHint}
            />
            <ProFormSelect
              name="mode"
              label={stocktakeCopy.mode}
              rules={[{ required: true }]}
              allowClear={false}
              fieldProps={{ disabled: bucket }}
              options={[
                { value: 'open', label: stocktakeCopy.open },
                { value: 'blind', label: stocktakeCopy.blind },
              ]}
              extra={bucket ? stocktakeCopy.bucketBlindUnsupported : undefined}
            />
            <ProFormSelect
              name="productCodes"
              label={`${copy.create.scopeLabel}（${copy.create.scopeAll} / ${copy.create.scopeProducts}，选填）`}
              mode="multiple"
              showSearch
              debounceTime={300}
              request={async ({ keyWords }) =>
                (
                  await request(
                    `/stocktakes/options/products?keyword=${encodeURIComponent(keyWords ?? '')}`,
                    masterItemsSchema,
                  )
                ).map((p) => ({ value: p.code, label: `${p.name}${p.model ? ` · ${p.model}` : ''}` }))
              }
              fieldProps={{ maxCount: STOCKTAKE_MAX_PRODUCTS }}
              extra={bucket ? stocktakeCopy.bucketEmpty : copy.create.scopeAllHint}
            />
          </ProForm>
        </AntCard>
        <div className="stocktake-impact-panel">
          <Alert type="warning" showIcon title={copy.create.impactTitle} description={copy.create.impactDescription} />
          <AntCard title={copy.create.checkTitle}>
            {!warehouseCode ? (
              <Typography.Text type="secondary">{copy.create.checkEmpty}</Typography.Text>
            ) : (
              <dl className="stocktake-impact-list" data-testid="stocktake-create-check">
                <dt>{copy.create.checkWarehouse}</dt>
                <dd>{warehouse.data?.name ?? conflictName}</dd>
                <dt>{copy.create.checkLayer}</dt>
                <dd>{bucket ? stocktakeCopy.layerBucket : stocktakeCopy.layerAggregate}</dd>
                <dt>{copy.create.checkMode}</dt>
                <dd>
                  {mode === 'blind' && !bucket
                    ? stocktakeCopy.blind
                    : bucket
                      ? `${stocktakeCopy.open}（桶层强制）`
                      : stocktakeCopy.open}
                </dd>
                <dt>{copy.create.checkScope}</dt>
                <dd>
                  {productCodes.length
                    ? `${copy.create.scopeProducts} · ${productCodes.length} 个`
                    : copy.create.checkScopeAll}
                </dd>
              </dl>
            )}
            {warehouseCode && conflict ? (
              <div data-testid="stocktake-create-conflict">
                <Alert
                  type="error"
                  showIcon
                  title={copy.create.checkConflict(conflictName)}
                  action={
                    conflictLink ? (
                      <Link to={conflictLink.to}>
                        <Button size="small">{copy.create.checkConflictLink}</Button>
                      </Link>
                    ) : undefined
                  }
                />
              </div>
            ) : warehouseCode ? (
              <Typography.Text type="secondary" data-testid="stocktake-create-pending">
                {copy.create.checkPending}
              </Typography.Text>
            ) : null}
            {conflictError && (
              <Alert
                type="error"
                showIcon
                title={copy.create.checkConflict(conflictName)}
                action={
                  conflictLink ? (
                    <Link to={conflictLink.to}>
                      <Button size="small">{copy.create.checkConflictLink}</Button>
                    </Link>
                  ) : undefined
                }
              />
            )}
            {warehouseCode && (
              <Typography.Paragraph type="secondary" style={{ marginBlockEnd: 0 }}>
                {copy.create.checkSnapshot}
              </Typography.Paragraph>
            )}
          </AntCard>
        </div>
      </div>
      {summary && (
        <StocktakeStartConfirm
          summary={summary}
          busy={lock.busy || isCreating}
          onClose={() => {
            if (lock.busy || isCreating) return;
            setPending(null);
            startReturn.returnFocus();
          }}
          onConfirm={() => void confirm()}
        />
      )}
    </PageContainer>
  );
}
