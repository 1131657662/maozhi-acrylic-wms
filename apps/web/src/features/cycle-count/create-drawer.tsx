import { useMemo, useState } from 'react';
import dayjs, { type Dayjs } from 'dayjs';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@umijs/max';
import { Alert, App, AutoComplete, Drawer, Form } from 'antd';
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
import { useSubmitLock } from '../../components/form-protection/use-submit-lock';
import { useFormDraft } from '../../components/form-protection/use-form-draft';
import { RequestError } from '../../components/RequestError';
import { request } from '../../api/client';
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

export function CreateCycleCountDrawer({ onClose }: { onClose: () => void }) {
  const [form] = Form.useForm<Values>();
  const draft = useFormDraft(form, 'cycle-count-create', 'new');
  const lock = useSubmitLock();
  const create = useCreateCycleCount();
  const navigate = useNavigate();
  const { message } = App.useApp();
  const [open, setOpen] = useState(true);
  const warehouseCode = Form.useWatch('warehouseCode', form);
  const layer = (Form.useWatch('inventoryLayer', form) as Layer | undefined) ?? 'aggregate';
  const scopeKind = (Form.useWatch('scopeKind', form) as ScopeKind | undefined) ?? 'area';
  const areas = useRoughLocationOptions(warehouseCode);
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
  const warehouseName = useMemo(() => {
    if (!warehouseCode) return '';
    return (
      (activeTake.data?.items ?? []).find((item) => item.warehouseCode === warehouseCode)?.warehouseName ??
      warehouseCode
    );
  }, [warehouseCode, activeTake.data]);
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
    setOpen(false);
    void draft.leave(onClose);
  }
  return (
    <Drawer
      open={open}
      title={copy.createTitle}
      size={640}
      onClose={close}
      closable={{ disabled: lock.busy || create.isPending }}
      mask={{ closable: false }}
      keyboard={!lock.busy && !create.isPending}
    >
      <Alert type="info" showIcon title={copy.lockedHint} />
      {conflict && (
        <Alert type="warning" showIcon title={copy.createForm.conflict(warehouseName || '该仓库')} />
      )}
      {create.error && <RequestError type="error" error={create.error} description={copy.createForm.keepInput} />}
      <ProForm<Values>
        form={form}
        layout="vertical"
        onValuesChange={draft.change}
        onFinish={(values) => lock.run(() => submit(values))}
        loading={lock.busy || create.isPending}
        disabled={lock.busy || create.isPending}
        initialValues={{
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
        <ProFormSelect
          name="cycleType"
          label={copy.createForm.cycleType}
          rules={[{ required: true }]}
          allowClear={false}
          options={Object.entries(cycleTypeLabels).map(([value, label]) => ({ value, label }))}
        />
        <ProFormSelect
          name="scopeKind"
          label={copy.createForm.scopeKind}
          rules={[{ required: true }]}
          allowClear={false}
          options={Object.entries(cycleCountScopeLabels).map(([value, label]) => ({ value, label }))}
        />
        {scopeKind === 'area' && (
          <Form.Item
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
          </Form.Item>
        )}
        {scopeKind === 'products' && (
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
        )}
        {scopeKind === 'sample' && (
          <ProFormDigit
            name="samplePercent"
            label={copy.createForm.samplePercent}
            rules={[{ required: true, message: '请填写 1–100 的随机比例' }]}
            fieldProps={{ min: 1, max: 100, precision: 0 }}
            extra={copy.createForm.sampleHint}
          />
        )}
        <ProFormDatePicker
          name="businessDate"
          label={copy.createForm.businessDate}
          extra={copy.createForm.businessDateHint}
          fieldProps={{ format: 'YYYY-MM-DD', disabledDate: (current) => current.isAfter(dayjs(), 'day') }}
        />
      </ProForm>
    </Drawer>
  );
}
