import { useCallback } from 'react';
import { App, type FormInstance } from 'antd';
import { billingCopy as t } from './copy';

/**
 * Billing 可编辑抽屉统一关闭守卫：Esc、取消、遮罩关闭均走同一 handleClose。
 * 仅当表单无变更（或额外 dirty 标记为空）才直接 close/reset；有变更必须先确认放弃。
 */
export function useBillingDirtyClose(form: FormInstance, onClose: () => void, extraDirty = false): () => void {
  const { modal } = App.useApp();
  return useCallback(() => {
    const discard = () => {
      form.resetFields();
      onClose();
    };
    if (!form.isFieldsTouched() && !extraDirty) {
      discard();
      return;
    }
    modal.confirm({
      title: t.fees.drawer.unsavedTitle,
      content: t.fees.drawer.unsavedBody,
      okText: t.fees.drawer.unsavedDiscard,
      cancelText: t.fees.drawer.unsavedKeep,
      onOk: discard,
    });
  }, [extraDirty, form, modal, onClose]);
}
