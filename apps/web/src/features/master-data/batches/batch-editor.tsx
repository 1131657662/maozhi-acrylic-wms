import type { Dayjs } from 'dayjs';
import dayjs from 'dayjs';
import { useEffect } from 'react';
import {
  DrawerForm,
  ProForm,
  ProFormDatePicker,
  ProFormSelect,
  ProFormText,
  ProFormTextArea,
} from '@ant-design/pro-components';
import { Alert, App, Button, Form, Typography } from 'antd';
import { shanghaiToday, type BatchItem } from '@wms/contracts';
import { notifyError } from '../../../api/error-events';
import { useSubmitLock } from '../../../components/form-protection/use-submit-lock';
import { useFormDraft } from '../../../components/form-protection/use-form-draft';
import { batchDraftId, batchDraftLocked } from '../../../components/form-protection/draft-scope';
import { useFormErrors } from '../../../components/use-form-errors';
import { MasterSelect } from '../select';
import { masterCopy as t, MASTER_DRAWER_SIZE } from '../copy';
import { batchCopy } from './copy';
import { useCreateBatch, useUpdateBatch } from './use-batches';
import { useMasterItem } from '../use-master-item';
import { CustomFieldForm } from '../../custom-fields/fields';
import { CustomFieldHistory } from '../../custom-fields/values';
import { customFieldPayload } from '../../custom-fields/format';
import { useRestoreFocus } from '../use-restore-focus';

export interface BatchFormValues {
  ownerCode: string;
  productId: string;
  batchNo: string;
  productionDate?: Dayjs | null;
  originPlace?: string | null;
  memo?: string | null;
  customFields?: Record<string, unknown>;
  /** 状态用字符串表单值，保存时映射为 active 布尔。 */
  activeStatus: 'active' | 'inactive';
}

const initialOf = (item: BatchItem | null): Partial<BatchFormValues> | undefined =>
  item
    ? {
        ownerCode: item.ownerCode,
        productId: item.productId,
        batchNo: item.batchNo,
        productionDate: item.productionDate ? dayjs(item.productionDate) : null,
        originPlace: item.originPlace ?? null,
        memo: item.memo ?? null,
        customFields: item.customFields,
        activeStatus: item.active ? 'active' : 'inactive',
      }
    : { activeStatus: 'active' };

/** 批次抽屉（P2-2）：批号/生产日期/产地/备注/状态；货主与商品是身份组成，编辑态只读。 */
export function BatchEditor({
  editing,
  onClose,
  onSaved,
  initialOwnerCode,
  initialProductId,
  lockParties = false,
  lockSource = 'document',
}: {
  editing: BatchItem | null;
  onClose: () => void;
  onSaved: (item: BatchItem) => void;
  /** P8-F：从单据行新建批次时预填并锁定当前行货主/商品，保存后自动选中。 */
  initialOwnerCode?: string;
  initialProductId?: string;
  lockParties?: boolean;
  /** P23 B 方案：从商品行批次抽屉新建时文案为「按当前商品建档」；单据行沿用「按当前单据行」。 */
  lockSource?: 'document' | 'product';
}) {
  const { message } = App.useApp();
  useRestoreFocus();
  const create = useCreateBatch();
  const update = useUpdateBatch();
  const [form] = Form.useForm<BatchFormValues>();
  // R03：行内新建批次草稿按场景 + 锁定货主 + 锁定商品隔离；编辑/新建恢复时锁定字段最后覆盖。
  const draft = useFormDraft(
    form,
    'product-batches',
    batchDraftId({ editingId: editing?.id, lockParties, lockSource, ownerCode: initialOwnerCode, productId: initialProductId }),
    {
      locked: batchDraftLocked({
        editingOwnerCode: editing?.ownerCode,
        editingProductId: editing?.productId,
        lockParties,
        ownerCode: initialOwnerCode,
        productId: initialProductId,
      }),
    },
  );
  const lock = useSubmitLock();
  useFormErrors(create.error ?? update.error, form);
  const ownerCode = Form.useWatch('ownerCode', form) as string | undefined;
  const productId = Form.useWatch('productId', form) as string | undefined;
  const productionDate = Form.useWatch('productionDate', form) as Dayjs | null | undefined;
  const future = Boolean(productionDate?.isValid() && productionDate.format('YYYY-MM-DD') > shanghaiToday());
  // P15-B：表单值必须能被商品档案核实（id 与 code 不是同一标识），否则不允许保存。
  const productCheck = useMasterItem('products', productId);
  const productUnverified = Boolean(productId) && !productCheck.isSuccess;
  useEffect(() => {
    // 商品详情是异步读取的：锁定的货主/商品晚到时补进表单，避免一直停在“加载中”。
    if (!lockParties) return;
    if (initialOwnerCode) form.setFieldValue('ownerCode', initialOwnerCode);
    if (initialProductId) form.setFieldValue('productId', initialProductId);
  }, [form, lockParties, initialOwnerCode, initialProductId]);
  async function save(values: BatchFormValues): Promise<boolean> {
    // R03 提交双检：锁定入口新建批次时，货主/商品必须等于当前入口锁定值，否则不发请求。
    if (!editing && lockParties && (values.ownerCode !== initialOwnerCode || values.productId !== initialProductId)) {
      void message.error(batchCopy.lockedChanged);
      return false;
    }
    try {
      const body = {
        batchNo: values.batchNo,
        productionDate: values.productionDate ? values.productionDate.format('YYYY-MM-DD') : null,
        originPlace: values.originPlace ?? null,
        memo: values.memo ?? null,
        active: values.activeStatus === 'active',
        customFields: customFieldPayload(values.customFields),
      };
      const saved = editing
        ? await update.mutateAsync({ id: editing.id, ...body })
        : await create.mutateAsync({
            ownerCode: lockParties ? initialOwnerCode! : values.ownerCode,
            productId: lockParties ? initialProductId! : values.productId,
            ...body,
          });
      message.success(batchCopy.batchSaved);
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
    <DrawerForm<BatchFormValues>
      form={form}
      disabled={lock.busy}
      onValuesChange={draft.change}
      key={editing?.id ?? 'new'}
      title={editing ? `${editing.batchNo} · ${t.edit}` : batchCopy.newBatchTitle}
      open
      width={MASTER_DRAWER_SIZE}
      initialValues={
        editing
          ? initialOf(editing)
          : {
              activeStatus: 'active',
              ...(initialOwnerCode ? { ownerCode: initialOwnerCode } : {}),
              ...(initialProductId ? { productId: initialProductId } : {}),
            }
      }
      onOpenChange={(next) => {
        if (!next) void draft.leave(onClose);
      }}
      drawerProps={{ destroyOnHidden: true, onClose: () => void draft.leave(onClose) }}
      onFinish={(values) => lock.run(() => save(values))}
      submitter={{
        submitButtonProps: { ...lock.button, disabled: lock.busy || productUnverified },
        searchConfig: { submitText: lock.text(t.save), resetText: t.cancel },
        onReset: () => void draft.leave(onClose),
      }}
    >
      <ProForm.Item
        name="ownerCode"
        label={t.owner}
        rules={[{ required: true, message: batchCopy.ownerRequired }]}
        extra={
          editing
            ? batchCopy.ownerLocked
            : lockParties
              ? lockSource === 'product'
                ? batchCopy.lockedProductHint
                : '按当前单据行货主建档'
              : undefined
        }
      >
        {/* 不预选默认货主：批次必须显式选货主（P1-3 起不再回退默认货主）。 */}
        <MasterSelect
          catalog="owners"
          disabled={Boolean(editing) || (lockParties && Boolean(initialOwnerCode))}
          dropdownCreateLabel="新建货主"
        />
      </ProForm.Item>
      <ProForm.Item
        name="productId"
        label={batchCopy.batchName}
        rules={[{ required: true, message: batchCopy.productRequired }]}
        extra={
          editing
            ? batchCopy.productLocked
            : lockParties && initialProductId
              ? lockSource === 'product'
                ? batchCopy.lockedProductHint
                : '按当前单据行商品建档'
              : '商品候选按所选货主过滤'
        }
      >
        {/* 批次必须挂在同货主商品上：商品候选跟着货主走，服务端再校验一次。 */}
        <MasterSelect
          catalog="products"
          disabled={Boolean(editing) || (lockParties && Boolean(initialProductId)) || !ownerCode}
          owner={ownerCode ? [ownerCode] : undefined}
          createOwnerCode={ownerCode}
          valueField="id"
          dropdownCreateLabel="新建商品"
        />
      </ProForm.Item>
      {productCheck.isError && (
        <Alert
          type="error"
          showIcon
          title={t.productUnverified}
          action={
            <Button size="small" onClick={() => void productCheck.refetch()}>
              {t.retry}
            </Button>
          }
        />
      )}
      {productCheck.isSuccess && (
        <Typography.Text type="secondary">
          {t.productVerified(productCheck.data.name, productCheck.data.model ?? null)}
        </Typography.Text>
      )}
      <ProFormText
        name="batchNo"
        label={batchCopy.batchNo}
        rules={[{ required: true, whitespace: true, message: batchCopy.batchNoRequired }]}
      />
      <ProFormDatePicker
        name="productionDate"
        label={batchCopy.productionDate}
        extra={future ? batchCopy.productionFuture : undefined}
        fieldProps={{ 'aria-label': batchCopy.productionDate }}
      />
      <ProFormText name="originPlace" label={batchCopy.originPlace} fieldProps={{ maxLength: 200 }} />
      <ProFormSelect
        name="activeStatus"
        label={t.statusLabel}
        options={[
          { value: 'active', label: t.active },
          { value: 'inactive', label: t.inactive },
        ]}
      />
      <ProFormTextArea name="memo" label={t.memo} fieldProps={{ maxLength: 500 }} />
      <CustomFieldForm objectType="batch" namePrefix={['customFields']} heading />
      {editing && <CustomFieldHistory objectType="batch" values={editing.customFields} />}
      <ProForm.Item label={batchCopy.grade}>
        <Typography.Text type="secondary">{batchCopy.gradeNote}</Typography.Text>
      </ProForm.Item>
    </DrawerForm>
  );
}
