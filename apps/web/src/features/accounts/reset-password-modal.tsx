import { useState } from 'react';
import { Alert, App, Form, Input, Modal } from 'antd';
import { passwordRuleError, type ManagedAccount } from '@wms/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { RequestError } from '../../components/RequestError';
import { accountKeys } from './queries';
import { resetAccountPassword } from './commands';
import { accountCopy as t } from './copy';

interface Values {
  password: string;
  confirmPassword: string;
}

/** 重置密码：成功后该账号全部登录失效，需要用新密码重新登录。 */
export function ResetPasswordModal({ account, onClose }: { account: ManagedAccount; onClose: () => void }) {
  const { message } = App.useApp();
  const client = useQueryClient();
  const [form] = Form.useForm<Values>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  async function submit(values: Values) {
    setBusy(true);
    setError(undefined);
    try {
      const updated = await resetAccountPassword(account.username, values.password);
      await client.invalidateQueries({ queryKey: accountKeys._def });
      void message.success(t.resetForm.done(updated.username));
      setBusy(false);
      onClose();
    } catch (cause) {
      setBusy(false);
      setError(cause);
    }
  }
  return (
    <Modal
      title={t.resetTitle(account.username)}
      open
      okText={t.resetForm.submit}
      cancelText={t.cancel}
      confirmLoading={busy}
      okButtonProps={{ disabled: busy }}
      onCancel={() => (busy ? undefined : onClose())}
      onOk={() => form.submit()}
      destroyOnHidden
    >
      <Alert type="warning" showIcon title={t.resetForm.intro} style={{ marginBottom: 16 }} />
      <Form<Values>
        form={form}
        layout="vertical"
        preserve={false}
        clearOnDestroy
        onFinish={(values) => void submit(values)}
      >
        <Form.Item
          name="password"
          label={t.resetForm.password}
          extra={t.resetForm.passwordHint}
          rules={[
            { required: true, message: t.resetForm.required },
            {
              validator: (_, value: string | undefined) => {
                if (!value) return Promise.resolve();
                const rule = passwordRuleError(value);
                return rule ? Promise.reject(new Error(rule)) : Promise.resolve();
              },
            },
          ]}
        >
          <Input.Password autoComplete="new-password" />
        </Form.Item>
        <Form.Item
          name="confirmPassword"
          label={t.resetForm.confirmPassword}
          dependencies={['password']}
          rules={[
            { required: true, message: t.resetForm.required },
            ({ getFieldValue }) => ({
              validator: (_, value: string) =>
                value === getFieldValue('password')
                  ? Promise.resolve()
                  : Promise.reject(new Error(t.resetForm.mismatch)),
            }),
          ]}
        >
          <Input.Password autoComplete="new-password" />
        </Form.Item>
        {error != null && (
          <div data-testid="account-reset-error">
            <RequestError error={error} />
          </div>
        )}
      </Form>
    </Modal>
  );
}
