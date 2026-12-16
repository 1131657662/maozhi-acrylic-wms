import { ProFormText } from '@ant-design/pro-components';
import { DOCUMENT_EXTRA_LIMITS } from '@wms/contracts';
import { Form } from 'antd';
import type { FocusEvent } from 'react';

/**
 * P21：入出库共享柜号字段（选填、≤64、自由输入、不校验格式/重复）。
 * 空串由提交前的 trim 归一为 null/undefined；失焦时同步去除首尾空格。
 */
export function ContainerNoField({ label, placeholder }: { label: string; placeholder: string }) {
  const form = Form.useFormInstance();
  return (
    <ProFormText
      name="containerNo"
      label={label}
      placeholder={placeholder}
      fieldProps={{
        maxLength: DOCUMENT_EXTRA_LIMITS.containerNo,
        onBlur: (event: FocusEvent<HTMLInputElement>) => {
          const raw = event.target.value;
          const trimmed = raw.trim();
          if (trimmed !== raw) form.setFieldValue('containerNo', trimmed || undefined);
        },
      }}
    />
  );
}
