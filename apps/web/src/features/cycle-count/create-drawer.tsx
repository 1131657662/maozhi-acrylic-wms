import { useEffect, useMemo, useState, type ReactNode } from 'react';
import dayjs, { type Dayjs } from 'dayjs';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@umijs/max';
import { Alert, App, AutoComplete, Button, Col, Drawer, Form, Modal, Row, Typography } from 'antd';
import {
  ProForm,
  ProFormDatePicker,
  ProFormDigit,
  ProFormSelect,
} from '@ant-design/pro-components';
import {
  cycleCountScopeLabels,
  cycleTypeLabels,
  masterItemsSchema,
  shanghaiToday,
  type CreateCycleCount,
  type CycleCountRow,
} from '@wms/contracts';
import { MasterSelect } from '../master-data/select';
import { useMasterItem } from '../master-data/use-master-item';
import { useSubmitLock } from '../../components/form-protection/use-submit-lock';
import { useFormDraft } from '../../components/form-protection/use-form-draft';
import { RequestError } from '../../components/RequestError';
import { ApiError, request } from '../../api/client';
import { spacing } from '../../theme/design-tokens';
import { stocktakeKeys } from '../stocktake/keys';
import { useRoughLocationOptions } from '../stock/rough-location/use-rough-location';
import { cycleCountKeys, useCreateCycleCount } from './keys';
import { cyclePageCopy as copy } from './copy';

type Layer = 'aggregate' | 'bucket';
type ScopeKind = 'area' | 'products' | 'sample';
interface Values {
  warehouseCode?: string;
  inventoryLayer?: Layer;
  cycleType?: 'weekly' | 'monthly' | 'quarterly';
  scopeKind?: ScopeKind;
  scopeArea?: string;
  productCodes?: string[];
  samplePercent?: number;
  businessDate?: Dayjs | string;
}

function businessDateText(value: Dayjs | string | undefined): string | undefined {
  if (!value) return undefined;
  return typeof value === 'string' ? value.slice(0, 10) : value.format('YYYY-MM-DD');
}

function Section({ title }: { title: ReactNode }) {
  return (
    <Col span={24}>
      <Typography.Text strong>{title}</Typography.Text>
    </Col>
  );
}

export function CreateCycleCountDrawer({
  onClose,
  initialWarehouseCode,
}: {
  onClose: () => void;
  initialWarehouseCode?: string;
}) {
  const [form] = Form.useForm<Values>();
  const draft = useFormDraft(form, 'cycle-count-create', 'new');
  const lock = useSubmitLock();
  const create = useCreateCycleCount();
  const navigate = useNavigate();
  const { message } = App.useApp();
  const [open, setOpen] = useState(true);
  // P19（P2-03/P2-05 相邻要求）：提交前只读核对范围，核对不建单，确认后提交。
  const [review, setReview] = useState<Values | null>(null);
  const warehouseCode = Form.useWatch('warehouseCode', form);
  const layer = (Form.useWatch('inventoryLayer', form) as Layer | undefined) ?? 'aggregate';
  const scopeKind = (Form.useWatch('scopeKind', form) as ScopeKind | undefined) ?? 'area';
  const cycleTypeValue = (Form.useWatch('cycleType', form) as keyof typeof cycleTypeLabels | undefined) ?? 'monthly';
  const scopeAreaValue = Form.useWatch('scopeArea', form) as string | undefined;
  const samplePercentValue = Form.useWatch('samplePercent', form) as number | undefined;
  const productCodesValue = (Form.useWatch('productCodes', form) as string[] | undefined) ?? [];
  const areas = useRoughLocationOptions(warehouseCode);
  const warehouse = useMasterItem('warehouses', warehouseCode);
  const activeTake = useQuery({ ...stocktakeKeys.active, refetchOnMount: 'always' });
  const activeCycle = useQuery({
    ...cycleCountKeys.list({ page: '1', pageSize: '200', status: 'counting' }),
    refetchOnMount: 'always',
  });
  const conflict = useMemo(() => {
    if (!warehouseCode) return false;
    const take = (activeTake.data?.items ?? []).some((item) => item.warehouseCode === warehouseCode);
    const cycle = (activeCycle.data?.items ?? []).some((item) => item.warehouseCode === warehouseCode);
    return take || cycle;
  }, [warehouseCode, activeTake.data, activeCycle.data]);
  const conflictRow = useMemo(() => {
    if (!warehouseCode) return undefined;
    const take = (activeTake.data?.items ?? []).find((item) => item.warehouseCode === warehouseCode);
    if (take) return { to: `/stocktakes/${take.id}`, label: copy.createForm.conflictTake(take.number) };
    const cycle = (activeCycle.data?.items ?? []).find((item) => item.warehouseCode === warehouseCode);
    if (cycle) return { to: `/cycle-counts/${cycle.id}`, label: copy.createForm.conflictCycle(cycle.number) };
    return undefined;
  }, [warehouseCode, activeTake.data, activeCycle.data]);
  const conflictName = useMemo(() => {
    if (!conflict || !warehouseCode) return '';
    return (
      warehouse.data?.name ??
      (activeTake.data?.items ?? []).find((item) => item.warehouseCode === warehouseCode)?.warehouseName ??
      (activeCycle.data?.items ?? []).find((item) => item.warehouseCode === warehouseCode)?.warehouseName ??
      '该仓库'
    );
  }, [conflict, warehouseCode, warehouse.data, activeTake.data, activeCycle.data]);
  const serverConflict =
    create.error instanceof ApiError &&
    ['CYCLE_COUNT_ACTIVE_EXISTS', 'CYCLE_COUNT_WAREHOUSE_PAUSED'].includes(create.error.code);
  useEffect(() => {
    if (!serverConflict) return;
    void activeTake.refetch();
    void activeCycle.refetch();
    // 只由服务端 409 触发一次刷新，避免依赖查询对象导致重复请求。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverConflict]);
  async function submit(values: Values) {
    try {
      const payload: CreateCycleCount = {
        warehouseCode: values.warehouseCode!,
        inventoryLayer: values.inventoryLayer ?? 'aggregate',
        cycleType: values.cycleType!,
        scopeKind: values.scopeKind!,
        scopeArea: values.scopeKind === 'area' ? (values.scopeArea?.trim() ?? null) : null,
        samplePercent: values.scopeKind === 'sample' ? Number(values.samplePercent) : null,
        ...(values.scopeKind === 'products' ? { productCodes: values.productCodes ?? [] } : {}),
        ...(businessDateText(values.businessDate)
          ? { businessDate: businessDateText(values.businessDate)! }
          : {}),
      };
      const created: CycleCountRow = await create.mutateAsync(payload);
      draft.saved();
      message.success(`循环盘点已创建：${created.number}`);
      onClose();
      navigate(`/cycle-counts/${created.id}`);
      return true;
    } catch {
      return false;
    }
  }
  function close() {
    if (lock.busy || create.isPending) return;
    // P0-5：先确认再关闭；选「继续编辑」时抽屉保持打开且草稿不丢，确认放弃后才卸载。
    void draft.leave(() => {
      setOpen(false);
      onClose();
    });
  }
  function confirmReview() {
    if (!review) return;
    const values = review;
    setReview(null);
    void lock.run(() => submit(values));
  }
  const reviewDate = review ? businessDateText(review.businessDate) : undefined;
  const reviewScope = review
    ? review.scopeKind === 'area'
      ? copy.scopeArea(review.scopeArea?.trim() || '—')
      : review.scopeKind === 'sample'
        ? copy.scopeSample(Number(review.samplePercent ?? 0))
        : copy.scopeProducts((review.productCodes ?? []).length)
    : '';
  return (
    <Drawer
      open={open}
      title={copy.createTitle}
      size={720}
      onClose={close}
      closable={{ disabled: lock.busy || create.isPending }}
      mask={{ closable: false }}
      keyboard={!lock.busy && !create.isPending}
    >
      <Alert type="info" showIcon title={copy.lockedHint} />
      {conflict && (
        <div data-testid="cycle-create-conflict" style={{ marginBlockStart: spacing[8] }}>
          <Alert
            type="warning"
            showIcon
            title={copy.createForm.conflict(conflictName)}
            action={
              conflictRow ? (
                <Link to={conflictRow.to}>
                  <Button size="small">{copy.createForm.conflictLink}</Button>
                </Link>
              ) : undefined
            }
          />
        </div>
      )}
      {create.error && (
        <RequestError type="error" error={create.error} description={copy.createForm.keepInput} />
      )}
      {serverConflict && (
        <div data-testid="cycle-create-server-conflict" style={{ marginBlockStart: spacing[8] }}>
          <Alert
            type="warning"
            showIcon
            title={copy.createForm.serverConflict(warehouse.data?.name ?? conflictName)}
            action={
              conflictRow ? (
                <Link to={conflictRow.to}>
                  <Button size="small">{copy.createForm.conflictLink}</Button>
                </Link>
              ) : undefined
            }
          />
        </div>
      )}
      <ProForm<Values>
        form={form}
        layout="vertical"
        onValuesChange={draft.change}
        onFinish={(values) => setReview(values)}
        loading={lock.busy || create.isPending}
        disabled={lock.busy || create.isPending}
        initialValues={{
          warehouseCode: initialWarehouseCode,
          inventoryLayer: 'aggregate',
          cycleType: 'monthly',
          scopeKind: 'area',
          businessDate: dayjs(shanghaiToday()),
        }}
        submitter={{
          submitButtonProps: { ...lock.button, disabled: lock.busy || create.isPending || conflict },
          resetButtonProps: false,
          searchConfig: { submitText: lock.text(copy.createForm.submit) },
        }}
      >
        <Row gutter={[spacing[16], 0]}>
          <Section title={copy.createForm.groupTarget} />
          <Col span={12}>
            <ProForm.Item
              name="warehouseCode"
              label={copy.createForm.warehouse}
              rules={[{ required: true, message: '请选择盘点仓库' }]}
            >
              <MasterSelect
                catalog="warehouses"
                onChange={() => {
                  form.setFieldsValue({ scopeArea: undefined, productCodes: undefined });
                }}
              />
            </ProForm.Item>
          </Col>
          <Col span={12}>
            <ProFormSelect
              name="inventoryLayer"
              label={copy.createForm.layer}
              rules={[{ required: true }]}
              allowClear={false}
              options={[
                { value: 'aggregate', label: copy.layerAggregate },
                { value: 'bucket', label: copy.layerBucket },
              ]}
              extra={layer === 'bucket' ? copy.createForm.layerHintBucket : copy.createForm.layerHintAggregate}
            />
          </Col>
          <Section title={copy.createForm.groupRules} />
          <Col span={12}>
            <ProFormSelect
              name="cycleType"
              label={copy.createForm.cycleType}
              rules={[{ required: true }]}
              allowClear={false}
              options={Object.entries(cycleTypeLabels).map(([value, label]) => ({ value, label }))}
            />
          </Col>
          <Col span={12}>
            <ProFormSelect
              name="scopeKind"
              label={copy.createForm.scopeKind}
              rules={[{ required: true }]}
              allowClear={false}
              options={Object.entries(cycleCountScopeLabels).map(([value, label]) => ({ value, label }))}
            />
          </Col>
          <Section title={copy.createForm.groupScope} />
          {scopeKind === 'area' && (
            <Col span={24}>
              <ProForm.Item
                name="scopeArea"
                label={copy.createForm.scopeArea}
                extra={copy.createForm.scopeAreaHint}
                rules={[{ required: true, whitespace: true, message: copy.areaRequired }]}
              >
                <AutoComplete
                  allowClear
                  disabled={!warehouseCode}
                  options={(areas.data?.areas ?? []).map((value) => ({ value }))}
                  placeholder={warehouseCode ? copy.createForm.scopeAreaPlaceholder : '先选择仓库'}
                  filterOption={(input, option) =>
                    String(option?.value ?? '')
                      .toLowerCase()
                      .includes(input.trim().toLowerCase())
                  }
                />
              </ProForm.Item>
            </Col>
          )}
          {scopeKind === 'products' && (
            <Col span={24}>
              <ProFormSelect
                name="productCodes"
                label={copy.createForm.products}
                mode="multiple"
                showSearch
                debounceTime={300}
                rules={[{ required: true, message: '请选择至少一个商品' }]}
                request={async ({ keyWords }) =>
                  (
                    await request(
                      `/stocktakes/options/products?keyword=${encodeURIComponent(keyWords ?? '')}`,
                      masterItemsSchema,
                    )
                  ).map((product) => ({
                    value: product.code,
                    label: product.model ? `${product.name} · ${product.model}` : product.name,
                  }))
                }
                fieldProps={{ maxCount: 200 }}
                extra={copy.createForm.productsHint}
              />
            </Col>
          )}
          {scopeKind === 'sample' && (
            <Col span={24}>
              <ProFormDigit
                name="samplePercent"
                label={copy.createForm.samplePercent}
                rules={[{ required: true, message: '请填写 1–100 的随机比例' }]}
                fieldProps={{ min: 1, max: 100, precision: 0 }}
                extra={copy.createForm.sampleHint}
              />
            </Col>
          )}
          <Section title={copy.createForm.groupDate} />
          <Col span={24}>
            <ProFormDatePicker
              name="businessDate"
              label={copy.createForm.businessDate}
              extra={copy.createForm.businessDateHint}
              fieldProps={{ format: 'YYYY-MM-DD', disabledDate: (current) => current.isAfter(dayjs(), 'day') }}
            />
          </Col>
        </Row>
        <div data-testid="cycle-create-check" style={{ marginBlockStart: spacing[8] }}>
          <Typography.Text strong>{copy.createForm.checkTitle}</Typography.Text>
          <dl className="cycle-impact-list">
            <dt>{copy.createForm.checkWarehouse}</dt>
            <dd>{(warehouse.data?.name ?? conflictName) || '—'}</dd>
            <dt>{copy.createForm.checkLayer}</dt>
            <dd>{layer === 'bucket' ? copy.layerBucket : copy.layerAggregate}</dd>
            <dt>{copy.createForm.checkCycleType}</dt>
            <dd>{cycleTypeLabels[cycleTypeValue]}</dd>
            <dt>{copy.createForm.checkScope}</dt>
            <dd>
              {scopeKind === 'area'
                ? copy.scopeArea(scopeAreaValue ?? '—')
                : scopeKind === 'sample'
                  ? copy.scopeSample(samplePercentValue ?? 0)
                  : copy.scopeProducts(productCodesValue.length)}
            </dd>
          </dl>
          <Typography.Text type="secondary">{copy.createForm.checkLoop}</Typography.Text>
        </div>
      </ProForm>
      <Modal
        open={review !== null}
        title={copy.createForm.reviewTitle}
        onCancel={() => setReview(null)}
        footer={[
          <Button key="cancel" onClick={() => setReview(null)} disabled={lock.busy || create.isPending}>
            {copy.createForm.reviewCancel}
          </Button>,
          <Button
            key="confirm"
            type="primary"
            loading={lock.busy || create.isPending}
            onClick={confirmReview}
          >
            {copy.createForm.reviewConfirm}
          </Button>,
        ]}
      >
        <div data-testid="cycle-create-review">
          {review && (
            <>
              <dl className="cycle-impact-list">
                <dt>{copy.createForm.checkWarehouse}</dt>
                <dd>{(warehouse.data?.name ?? conflictName) || '—'}</dd>
                <dt>{copy.createForm.checkLayer}</dt>
                <dd>{review.inventoryLayer === 'bucket' ? copy.layerBucket : copy.layerAggregate}</dd>
                <dt>{copy.createForm.checkCycleType}</dt>
                <dd>{cycleTypeLabels[review.cycleType ?? 'monthly']}</dd>
                <dt>{copy.createForm.checkScope}</dt>
                <dd>{reviewScope}</dd>
                <dt>{copy.createForm.businessDate}</dt>
                <dd>{reviewDate ?? '—'}</dd>
              </dl>
              <Typography.Text type="secondary">{copy.createForm.reviewHint}</Typography.Text>
            </>
          )}
        </div>
      </Modal>
    </Drawer>
  );
}
