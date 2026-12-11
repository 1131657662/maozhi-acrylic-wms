import { useSubmitLock } from '../../components/form-protection/use-submit-lock';
import { useFormDraft } from '../../components/form-protection/use-form-draft';
import { notifyError } from '../../api/error-events';
import { useFormErrors } from '../../components/use-form-errors';
import {
  DrawerForm,
  ProForm,
  ProFormDigit,
  ProFormText,
  ProFormTextArea,
} from '@ant-design/pro-components';
import { App, Form } from 'antd';
import type { MasterItem } from '@wms/contracts';
import { useCreateMasterItem } from './use-create-master-item';
import { useUpdateMasterItem } from './use-update-master-item';
import { MasterSelect } from './select';
import { masterCopy as t, MASTER_DRAWER_SIZE } from './copy';
import { CustomFieldForm } from '../custom-fields/fields';
import { CustomFieldHistory } from '../custom-fields/values';
import { customFieldPayload } from '../custom-fields/format';
import { useCustomFieldDefinitions } from '../custom-fields/queries';
import { useOwnerCapabilityEffective } from './owner-capability';
import { ProductOptionSelect } from './dictionaries/product-option-select';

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
  minAlertTonnes?: number | null;
  maxAlertTonnes?: number | null;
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
        minAlertTonnes: item.minAlertTonnes ?? null,
        maxAlertTonnes: item.maxAlertTonnes ?? null,
        memo: item.memo ?? null,
        customFields: item.customFields,
      }
    : undefined;

export function ProductEditor({
  editing,
  onClose,
  onSaved,
  lockOwnerCode,
}: {
  editing: MasterItem | null;
  onClose: () => void;
  onSaved: (item: MasterItem) => void;
  /** P8-F：从单据行新建商品时预填并锁定当前货主。 */
  lockOwnerCode?: string;
}) {
  const { message } = App.useApp();
  const create = useCreateMasterItem();
  const update = useUpdateMasterItem();
  const [form] = Form.useForm<ProductFormValues>();
  const draft = useFormDraft(form, 'master-products', editing?.code ?? 'new');
  const lock = useSubmitLock();
  useFormErrors(create.error ?? update.error, form);
  // P5-3：商品字段可见/必填按该货主当前作业设置；无能力版本时按全局默认，不阻断旧行为。
  const ownerCode = Form.useWatch<string | undefined>('ownerCode', form);
  const effective = useOwnerCapabilityEffective(ownerCode);
  const definitions = useCustomFieldDefinitions('product', false);
  const capabilityFields = new Map((effective.data?.fields ?? []).map((field) => [field.fieldKey, field]));
  const visible = (fieldKey: string, fallback = true) => capabilityFields.get(fieldKey)?.visible ?? fallback;
  const required = (fieldKey: string, fallback = false) => capabilityFields.get(fieldKey)?.required ?? fallback;
  const customDefinitions = (definitions.data?.items ?? [])
    .filter((definition) => definition.active && visible(`cf:${definition.fieldKey}`))
    .map((definition) => ({
      ...definition,
      required: definition.required || required(`cf:${definition.fieldKey}`),
    }));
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
      initialValues={initialOf(editing) ?? (lockOwnerCode ? { ownerCode: lockOwnerCode } : undefined)}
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
        extra={editing ? '商品建档后所属货主不可修改' : lockOwnerCode ? '按当前单据货主建档；保存后自动选用' : undefined}
      >
        {/* 不预选默认货主：新商品必须显式选择货主（P1-3 起不再回退默认货主）。 */}
        <MasterSelect
          catalog="owners"
          disabled={Boolean(editing) || Boolean(lockOwnerCode)}
          dropdownCreateLabel="新建货主"
        />
      </ProForm.Item>
      <ProFormText name="name" label={t.productName} rules={[{ required: true, whitespace: true }]} />
      <ProFormText name="model" label={t.spec} rules={[{ required: true, whitespace: true }]} />
      {visible('externalCode') && (
        <ProFormText
          name="externalCode"
          label={t.externalCode}
          rules={required('externalCode') ? [{ required: true, whitespace: true, message: `请填写${t.externalCode}` }] : undefined}
        />
      )}
      {visible('categoryCode') && (
        <ProForm.Item
          name="categoryCode"
          label={t.category}
          rules={required('categoryCode') ? [{ required: true, message: `请选择${t.category}` }] : undefined}
          normalize={(value: string | undefined) => value ?? null}
          getValueProps={(value: string | null) => ({ value: value ?? undefined })}
        >
          <MasterSelect catalog="categories" dropdownCreateLabel="新建分类" />
        </ProForm.Item>
      )}
      {visible('packageType') && (
        <ProForm.Item
          name="packageType"
          label={t.packageType}
          rules={required('packageType') ? [{ required: true, whitespace: true }] : undefined}
        >
          <ProductOptionSelect type="package_type" />
        </ProForm.Item>
      )}
      {visible('packageColor') && (
        <ProForm.Item
          name="packageColor"
          label={t.packageColor}
          rules={required('packageColor') ? [{ required: true, whitespace: true }] : undefined}
        >
          <ProductOptionSelect type="package_color" />
        </ProForm.Item>
      )}
      {visible('strapColor') && (
        <ProForm.Item
          name="strapColor"
          label={t.strapColor}
          rules={required('strapColor') ? [{ required: true, whitespace: true }] : undefined}
        >
          <ProductOptionSelect type="strap_color" />
        </ProForm.Item>
      )}
      {visible('unit') && (
        <ProForm.Item
          name="unit"
          label={t.unit}
          rules={required('unit') ? [{ required: true, message: `请选择${t.unit}` }] : undefined}
        >
          <ProductOptionSelect type="unit" />
        </ProForm.Item>
      )}
      {visible('minAlertTonnes') && (
        <ProFormDigit
          name="minAlertTonnes"
          label={t.minAlertTonnes}
          fieldProps={{ controls: false, min: 0, precision: 4 }}
          rules={required('minAlertTonnes') ? [{ required: true }] : undefined}
        />
      )}
      {visible('maxAlertTonnes') && (
        <ProFormDigit
          name="maxAlertTonnes"
          label={t.maxAlertTonnes}
          fieldProps={{ controls: false, min: 0, precision: 4 }}
          rules={required('maxAlertTonnes') ? [{ required: true }] : undefined}
        />
      )}
      {visible('memo') && (
        <ProFormTextArea
          name="memo"
          label={t.memo}
          fieldProps={{ maxLength: 500 }}
          rules={required('memo') ? [{ required: true, whitespace: true, message: `请填写${t.memo}` }] : undefined}
        />
      )}
      <CustomFieldForm objectType="product" namePrefix={['customFields']} heading definitions={customDefinitions} />
      {editing && <CustomFieldHistory objectType="product" values={editing.customFields} />}
    </DrawerForm>
  );
}
