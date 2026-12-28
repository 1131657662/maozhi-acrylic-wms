import { useRef, useState } from 'react';
import { useSubmitLock } from '../../components/form-protection/use-submit-lock';
import { useFormDraft } from '../../components/form-protection/use-form-draft';
import { productDraftId, productDraftLocked } from '../../components/form-protection/draft-scope';
import { formCopy } from '../../components/form-protection/copy';
import { notifyError } from '../../api/error-events';
import { errorMessage } from '../../api/errors';
import { useFormErrors } from '../../components/use-form-errors';
import {
  DrawerForm,
  ProForm,
  ProFormDigit,
  ProFormText,
  ProFormTextArea,
} from '@ant-design/pro-components';
import { Alert, App, Form } from 'antd';
import type { MasterItem, MasterOptionType } from '@wms/contracts';
import { useCreateMasterItem } from './use-create-master-item';
import { useUpdateMasterItem } from './use-update-master-item';
import { MasterSelect } from './select';
import { masterCopy as t, MASTER_DRAWER_SIZE } from './copy';
import { CustomFieldForm, CustomFieldLoadError } from '../custom-fields/fields';
import { CustomFieldHistory } from '../custom-fields/values';
import { customFieldPayload } from '../custom-fields/format';
import { productCustomFieldFormState } from '../custom-fields/form-state';
import { useCustomFieldDefinitions } from '../custom-fields/queries';
import { useOwnerCapabilityEffective } from './owner-capability';
import { ProductOptionSelect } from './dictionaries/product-option-select';
import { dictionaryCopy } from './dictionaries/copy';
import { useCreateMasterOption } from './dictionaries/queries';
import { CategoryStepFields, OptionStepFields, StepActions } from './product-step-forms';
import { useRestoreFocus } from './use-restore-focus';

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

/** 商品抽屉内单步表单的值：分类用 code + name，字典项用 name + 排序/状态/备注。 */
interface StepValues {
  code: string;
  name: string;
  displayOrder?: number;
  active?: boolean;
  memo?: string | null;
}

/** P15-B：商品抽屉内的单步新建（分类 / 字典项），同一时刻只挂载 1 个 `.ant-drawer`。 */
type Step = { kind: 'category' } | { kind: 'option'; type: MasterOptionType };

/** 字典类别 → 商品表单字段名（保存后自动回填并聚焦）。 */
const optionField: Record<MasterOptionType, keyof ProductFormValues> = {
  unit: 'unit',
  package_type: 'packageType',
  package_color: 'packageColor',
  strap_color: 'strapColor',
};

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
  const { message, modal } = App.useApp();
  useRestoreFocus();
  const create = useCreateMasterItem();
  const createCategory = useCreateMasterItem();
  const update = useUpdateMasterItem();
  const createOption = useCreateMasterOption();
  const [form] = Form.useForm<ProductFormValues>();
  const [categoryForm] = Form.useForm<StepValues>();
  const [optionForm] = Form.useForm<StepValues>();
  const [step, setStep] = useState<Step | null>(null);
  const closing = useRef(false);
  // R03：行内新建商品草稿按锁定货主隔离；编辑草稿绑定已建档货主；恢复时锁定字段最后覆盖。
  const draftLocked = productDraftLocked({ editingOwnerCode: editing?.ownerCode, lockOwnerCode });
  const draft = useFormDraft(
    form,
    'master-products',
    productDraftId({ editingCode: editing?.code, lockOwnerCode }),
    { locked: draftLocked },
  );
  const lock = useSubmitLock();
  const stepLock = useSubmitLock();
  useFormErrors(create.error ?? update.error, form);
  useFormErrors(
    step?.kind === 'category' ? createCategory.error : createOption.error,
    step?.kind === 'category' ? categoryForm : optionForm,
  );
  // P5-3：商品字段可见/必填按该货主当前作业设置；无能力版本时按全局默认，不阻断旧行为。
  const ownerCode = Form.useWatch<string | undefined>('ownerCode', form);
  const effective = useOwnerCapabilityEffective(ownerCode);
  const definitions = useCustomFieldDefinitions('product', false);
  const capabilityFields = new Map((effective.data?.fields ?? []).map((field) => [field.fieldKey, field]));
  const visible = (fieldKey: string, fallback = true) => capabilityFields.get(fieldKey)?.visible ?? fallback;
  const required = (fieldKey: string, fallback = false) => capabilityFields.get(fieldKey)?.required ?? fallback;
  // W1 F-03：商品定义查询失败时不能以空数组静默消失，按状态显示既有失败文案/重试读取。
  const customFieldState = productCustomFieldFormState(definitions, effective.data?.fields ?? []);
  const customDefinitions = customFieldState.kind === 'ready' ? customFieldState.definitions : [];
  const stepError = step?.kind === 'category' ? createCategory.error : createOption.error;
  async function save(values: ProductFormValues): Promise<boolean> {
    // R03 提交双检：不信任表单/草稿里的货主值，必须等于当前入口锁定值，否则不发请求。
    if (editing && values.ownerCode !== editing.ownerCode) {
      void message.error(t.ownerLockedChanged);
      return false;
    }
    if (!editing && lockOwnerCode && values.ownerCode !== lockOwnerCode) {
      void message.error(t.ownerLockedChanged);
      return false;
    }
    try {
      const body = {
        ...values,
        ownerCode: editing ? editing.ownerCode : (lockOwnerCode ?? values.ownerCode),
        customFields: customFieldPayload(values.customFields),
      };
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
  function focusField(name: string) {
    window.setTimeout(() => {
      // ProForm 的字段 id 带表单前缀，只能按后缀定位；无前缀时回退到裸 id。
      const input = document.querySelector<HTMLElement>(`.ant-drawer input[id$="_${name}"]`);
      (input ?? document.getElementById(name))?.focus();
    }, 0);
  }
  function backToProduct(field?: string) {
    setStep(null);
    if (field) focusField(field);
  }
  function openStep(next: Step) {
    if (next.kind === 'category') categoryForm.resetFields();
    else {
      optionForm.resetFields();
      optionForm.setFieldsValue({ active: true });
    }
    setStep(next);
  }
  async function saveCategory() {
    const values = await categoryForm.validateFields().catch(() => null);
    if (!values) return;
    const saved = await stepLock.run(() =>
      createCategory.mutateAsync({
        catalog: 'categories',
        code: (values.code ?? '').trim(),
        name: (values.name ?? '').trim(),
      }),
    );
    if (!saved) return;
    message.success(t.saved);
    form.setFieldsValue({ categoryCode: saved.code });
    draft.change();
    backToProduct('categoryCode');
  }
  async function saveOption() {
    if (step?.kind !== 'option') return;
    const values = await optionForm.validateFields().catch(() => null);
    if (!values) return;
    const saved = await stepLock.run(() =>
      createOption.mutateAsync({
        type: step.type,
        name: (values.name ?? '').trim(),
        displayOrder: values.displayOrder,
        active: values.active ?? true,
        memo: values.memo?.trim() || null,
      }),
    );
    if (!saved) return;
    message.success(dictionaryCopy.save);
    const field = optionField[step.type];
    form.setFieldValue(field, saved.name);
    draft.change();
    backToProduct(field);
  }
  /** 关闭前确认：步骤内有未保存内容时先确认，再交给商品草稿的离开确认。 */
  async function requestClose() {
    if (closing.current) return;
    closing.current = true;
    try {
      if (step) {
        const stepForm = step.kind === 'category' ? categoryForm : optionForm;
        if (stepForm.isFieldsTouched()) {
          const discard = await modal.confirm({
            title: t.discardStep,
            content: t.discardStepHint,
            okText: formCopy.abandon,
            cancelText: t.continueStep,
            autoFocusButton: 'cancel',
          });
          if (!discard) return;
          setStep(null);
        }
      }
      await draft.leave(onClose);
    } finally {
      closing.current = false;
    }
  }
  const title = step
    ? step.kind === 'category'
      ? t.newCategory
      : dictionaryCopy.newOptionTitle(step.type)
    : editing
      ? `${editing.name} · ${t.edit}`
      : t.newProductTitle;
  return (
    <DrawerForm<ProductFormValues>
      form={form}
      disabled={lock.busy}
      onValuesChange={draft.change}
      key={editing?.code ?? 'new'}
      title={title}
      open
      width={MASTER_DRAWER_SIZE}
      initialValues={initialOf(editing) ?? (lockOwnerCode ? { ownerCode: lockOwnerCode } : undefined)}
      onOpenChange={(next) => {
        if (!next) void requestClose();
      }}
      drawerProps={{ destroyOnHidden: true, onClose: () => void requestClose() }}
      onFinish={(values) => lock.run(() => save(values))}
      submitter={
        step
          ? { render: () => null }
          : {
              submitButtonProps: lock.button,
              searchConfig: { submitText: lock.text(t.save), resetText: t.cancel },
              onReset: () => void requestClose(),
            }
      }
    >
      {step ? (
        <Form form={step.kind === 'category' ? categoryForm : optionForm} component={false} layout="vertical">
          <div
            onKeyDown={(event) => {
              // 步骤表单没有 form 元素：回车提交交给本地保存，不再冒泡触发商品表单。
              if (event.key === 'Enter' && !(event.target instanceof HTMLTextAreaElement)) {
                event.preventDefault();
                void (step.kind === 'category' ? saveCategory() : saveOption());
              }
            }}
          >
            {step.kind === 'category' ? <CategoryStepFields /> : <OptionStepFields type={step.type} />}
            {stepError && <Alert type="error" showIcon title={errorMessage(stepError)} />}
            <StepActions
              busy={stepLock.busy}
              onBack={() => {
                const field = step.kind === 'category' ? 'categoryCode' : optionField[step.type];
                backToProduct(field);
              }}
              onSave={() => void (step.kind === 'category' ? saveCategory() : saveOption())}
            />
          </div>
        </Form>
      ) : (
        <>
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
              <MasterSelect catalog="categories" dropdownCreateLabel={t.createCategory} onRequestCreate={() => openStep({ kind: 'category' })} />
            </ProForm.Item>
          )}
          {visible('packageType') && (
            <ProForm.Item
              name="packageType"
              label={t.packageType}
              rules={required('packageType') ? [{ required: true, whitespace: true }] : undefined}
            >
              <ProductOptionSelect type="package_type" onRequestCreate={() => openStep({ kind: 'option', type: 'package_type' })} />
            </ProForm.Item>
          )}
          {visible('packageColor') && (
            <ProForm.Item
              name="packageColor"
              label={t.packageColor}
              rules={required('packageColor') ? [{ required: true, whitespace: true }] : undefined}
            >
              <ProductOptionSelect type="package_color" onRequestCreate={() => openStep({ kind: 'option', type: 'package_color' })} />
            </ProForm.Item>
          )}
          {visible('strapColor') && (
            <ProForm.Item
              name="strapColor"
              label={t.strapColor}
              rules={required('strapColor') ? [{ required: true, whitespace: true }] : undefined}
            >
              <ProductOptionSelect type="strap_color" onRequestCreate={() => openStep({ kind: 'option', type: 'strap_color' })} />
            </ProForm.Item>
          )}
          {visible('unit') && (
            <ProForm.Item
              name="unit"
              label={t.unit}
              rules={required('unit') ? [{ required: true, message: `请选择${t.unit}` }] : undefined}
            >
              <ProductOptionSelect type="unit" onRequestCreate={() => openStep({ kind: 'option', type: 'unit' })} />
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
          {customFieldState.kind === 'error' ? (
            <CustomFieldLoadError heading onRetry={() => void definitions.refetch()} />
          ) : (
            <CustomFieldForm
              objectType="product"
              namePrefix={['customFields']}
              heading
              definitions={customDefinitions}
            />
          )}
          {editing && <CustomFieldHistory objectType="product" values={editing.customFields} />}
        </>
      )}
    </DrawerForm>
  );
}
