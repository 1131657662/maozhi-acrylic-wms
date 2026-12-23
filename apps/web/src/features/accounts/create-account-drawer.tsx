import { useRef, useState } from 'react';
import { App, Button, Drawer, Form, Input, Select, Space, Typography } from 'antd';
import { ACCOUNT_POLICY, passwordRuleError, type AccountRole } from '@wms/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { RequestError } from '../../components/RequestError';
import { spacing } from '../../theme/design-tokens';
import { createAccount } from './commands';
import { ACCOUNT_UI, accountCopy as t } from './copy';
import { createAccountFormDirty } from './form-dirty';
import { accountKeys } from './queries';

interface Values {
  username: string;
  displayName?: string;
  password: string;
  confirmPassword: string;
}

function usernameRule(value: string): Promise<void> {
  const username = value.trim();
  if (!username) return Promise.resolve();
  const valid =
    username.length >= ACCOUNT_UI.usernameMinLength &&
    username.length <= ACCOUNT_UI.usernameMaxLength &&
    ACCOUNT_POLICY.usernamePattern.test(username);
  return valid ? Promise.resolve() : Promise.reject(new Error(t.form.usernameHint));
}

function passwordRule(value: string): Promise<void> {
  if (!value) return Promise.resolve();
  const rule = passwordRuleError(value);
  return rule ? Promise.reject(new Error(rule)) : Promise.resolve();
}

/** 新建账号：默认角色「仓管员」，密码规则与登录共用一套（12–72 字节且含字母与数字）。 */
export function CreateAccountDrawer({ onClose }: { onClose: () => void }) {
  const { message, modal } = App.useApp();
  const client = useQueryClient();
  const [form] = Form.useForm<Values>();
  const closing = useRef(false);
  // 角色单独用受控状态：默认值不依赖表单初始值，提交时也不参与表单校验。
  const [role, setRole] = useState<AccountRole>('operator');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  async function submit(values: Values) {
    setBusy(true);
    setError(undefined);
    try {
      const account = await createAccount({
        username: values.username.trim(),
        ...(values.displayName?.trim() ? { displayName: values.displayName.trim() } : {}),
        password: values.password,
        role,
      });
      await client.invalidateQueries({ queryKey: accountKeys._def });
      void message.success(t.form.created(account.username));
      setBusy(false);
      onClose();
    } catch (cause) {
      setBusy(false);
      setError(cause);
    }
  }
  const close = () => {
    if (busy || closing.current) return;
    if (!createAccountFormDirty(form.getFieldsValue(true), role)) {
      onClose();
      return;
    }
    closing.current = true;
    modal.confirm({
      title: t.unsaved.title,
      content: t.unsaved.hint,
      okText: t.unsaved.discard,
      cancelText: t.unsaved.keep,
      focusable: { autoFocusButton: 'cancel' },
      onOk: () => {
        onClose();
      },
      onCancel: () => {
        closing.current = false;
      },
      afterClose: () => {
        closing.current = false;
      },
    });
  };
  return (
    <Drawer
      title={t.createTitle}
      open
      size={ACCOUNT_UI.drawerSize}
      destroyOnHidden
      onClose={close}
      footer={
        <Space style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <Button onClick={close} disabled={busy}>
            {t.cancel}
          </Button>
          <Button type="primary" loading={busy} disabled={busy} onClick={() => form.submit()}>
            {t.form.submit}
          </Button>
        </Space>
      }
    >
      <Typography.Paragraph type="secondary">{t.description}</Typography.Paragraph>
      <Form<Values>
        form={form}
        layout="vertical"
        preserve={false}
        clearOnDestroy
        onFinish={(values) => void submit(values)}
      >
        <Form.Item
          name="username"
          label={t.form.username}
          extra={t.form.usernameHint}
          rules={[
            { required: true, whitespace: true, message: t.form.required },
            { validator: (_, value: string | undefined) => usernameRule(value ?? '') },
          ]}
        >
          <Input autoComplete="off" maxLength={ACCOUNT_UI.usernameMaxLength} />
        </Form.Item>
        <Form.Item name="displayName" label={t.form.displayName} extra={t.form.displayNameHint}>
          <Input autoComplete="off" maxLength={80} />
        </Form.Item>
        <Form.Item
          name="password"
          label={t.form.password}
          extra={t.form.passwordHint}
          rules={[
            { required: true, message: t.form.required },
            { validator: (_, value: string | undefined) => passwordRule(value ?? '') },
          ]}
        >
          <Input.Password autoComplete="new-password" />
        </Form.Item>
        <Form.Item
          name="confirmPassword"
          label={t.form.confirmPassword}
          dependencies={['password']}
          rules={[
            { required: true, message: t.form.required },
            ({ getFieldValue }) => ({
              validator: (_, value: string) =>
                value === getFieldValue('password') ? Promise.resolve() : Promise.reject(new Error(t.form.mismatch)),
            }),
          ]}
        >
          <Input.Password autoComplete="new-password" />
        </Form.Item>
        <Form.Item label={t.form.role} extra={t.form.roleHint}>
          <Select<AccountRole>
            aria-label={t.form.role}
            value={role}
            options={t.roleOptions}
            onChange={(next) => setRole(next)}
          />
        </Form.Item>
        {error != null && (
          <div style={{ marginBottom: spacing[16] }} data-testid="account-create-error">
            <RequestError error={error} />
          </div>
        )}
      </Form>
    </Drawer>
  );
}
