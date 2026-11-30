import { useSubmitLock } from '../../components/form-protection/use-submit-lock';
import { useFormDraft } from '../../components/form-protection/use-form-draft';
import { notifyError } from '../../api/error-events';
import { useFormErrors } from '../../components/use-form-errors';
import { DrawerForm, ProForm, ProFormSelect, ProFormText, ProFormTextArea } from '@ant-design/pro-components';
import { App, Form } from 'antd';
import { productUnitOptions, type MasterItem } from '@wms/contracts';
import { useCreateMasterItem } from './use-create-master-item';
import { useUpdateMasterItem } from './use-update-master-item';
import { MasterSelect } from './select';
import { masterCopy as t, MASTER_DRAWER_SIZE } from './copy';
import { CustomFieldForm } from '../custom-fields/fields';
import { CustomFieldHistory } from '../custom-fields/values';
import { customFieldPayload } from '../custom-fields/format';

/** 商品抽屉字段（P2-1）：货主 + 品名 + 规格是 SKU 身份；外部编码是货主内可空可改的别名。 */
export interface ProductFormValues {
  ownerCode: string;
  name: string;
  model: string;
  externalCode?: string | null;
  categoryCode?: string | null;
  packageType?: string | null;
  packageColor?: string | null;
  strapColor?: string | null;
  unit?: string | null;
  memo?: string | null;
  customFields?: Record<string, unknown>;
}

const initialOf = (item: MasterItem | null): Partial<ProductFormValues> | undefined =>
  item
    ? {
        ownerCode: item.ownerCode,
        name: item.name,
        model: item.model ?? '',
        externalCode: item.externalCode ?? null,
        categoryCode: item.categoryCode ?? null,
        packageType: item.packageType ?? null,
        packageColor: item.packageColor ?? null,
        strapColor: item.strapColor ?? null,
        unit: item.unit ?? null,
        memo: item.memo ?? null,
        customFields: item.customFields,
      }
    : undefined;

export function ProductEditor({
  editing,
  onClose,
  onSaved,
}: {
  editing: MasterItem | null;
  onClose: () => void;
  onSaved: (item: MasterItem) => void;
}) {
  const { message } = App.useApp();
  const create = useCreateMasterItem();
  const update = useUpdateMasterItem();
  const [form] = Form.useForm<ProductFormValues>();
  const draft = useFormDraft(form, 'master-products', editing?.code ?? 'new');
  const lock = useSubmitLock();
  useFormErrors(create.error ?? update.error, form);
  async function save(values: ProductFormValues): Promise<boolean> {
    try {
      const body = { ...values, customFields: customFieldPayload(values.customFields) };
      const saved = editing
        ? await update.mutateAsync({ catalog: 'products', code: editing.code, ...body })
        : await create.mutateAsync({ catalog: 'products', ...body });
      message.success(t.productSaved);
      draft.saved();
      onSaved(saved);
      // Controlled close already ran; a delayed ProForm close can dismiss the next editor.
      return false;
    } catch (error) {
      notifyError(error);
      return false;
    }
  }
  return (
    <DrawerForm<ProductFormValues>
      form={form}
      disabled={lock.busy}
      onValuesChange={draft.change}
      key={editing?.code ?? 'new'}
      title={editing ? `${editing.name} · ${t.edit}` : t.newProductTitle}
      open
      width={MASTER_DRAWER_SIZE}
      initialValues={initialOf(editing)}
      onOpenChange={(next) => {
        if (!next) void draft.leave(onClose);
      }}
      drawerProps={{ destroyOnHidden: true, onClose: () => void draft.leave(onClose) }}
      onFinish={(values) => lock.run(() => save(values))}
      submitter={{
        submitButtonProps: lock.button,
        searchConfig: { submitText: lock.text(t.save), resetText: t.cancel },
        onReset: () => void draft.leave(onClose),
      }}
    >
      <ProForm.Item
        name="ownerCode"
        label={t.owner}
        rules={[{ required: true, message: t.ownerRequired }]}
        extra={editing ? '商品建档后所属货主不可修改' : undefined}
      >
        {/* 不预选默认货主：新商品必须显式选择货主（P1-3 起不再回退默认货主）。 */}
        <MasterSelect catalog="owners" disabled={Boolean(editing)} dropdownCreateLabel="新建货主" />
      </ProForm.Item>
      <ProFormText name="name" label={t.productName} rules={[{ required: true, whitespace: true }]} />
      <ProFormText name="model" label={t.spec} rules={[{ required: true, whitespace: true }]} />
      <ProFormText name="externalCode" label={t.externalCode} />
      <ProForm.Item
        name="categoryCode"
        label={t.category}
        normalize={(value: string | undefined) => value ?? null}
        getValueProps={(value: string | null) => ({ value: value ?? undefined })}
      >
        <MasterSelect catalog="categories" dropdownCreateLabel="新建分类" />
      </ProForm.Item>
      <ProFormText name="packageType" label={t.packageType} />
      <ProFormText name="packageColor" label={t.packageColor} />
      <ProFormText name="strapColor" label={t.strapColor} />
      <ProFormSelect name="unit" label={t.unit} options={[...productUnitOptions]} allowClear />
      <ProFormTextArea name="memo" label={t.memo} fieldProps={{ maxLength: 500 }} />
      <CustomFieldForm objectType="product" namePrefix={['customFields']} heading />
      {editing && <CustomFieldHistory objectType="product" values={editing.customFields} />}
    </DrawerForm>
  );
}
