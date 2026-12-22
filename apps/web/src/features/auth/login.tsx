import { useSubmitLock } from '../../components/form-protection/use-submit-lock';
import { useState } from 'react';
import { history, useLocation } from '@umijs/max';
import { Alert } from 'antd';
import { ProForm, ProFormText } from '@ant-design/pro-components';
import { useQueryClient } from '@tanstack/react-query';
import { loginResultSchema } from '@wms/contracts';
import { request } from '../../api/client';
import { authKeys } from './keys';
import { LoginShell } from './login-shell';
import { loginCopy as t } from './copy';
import { internalDestination } from '../outbound/list-route';
import { identityCopy } from '../identity/copy';
import { loginFailureMessage } from './session-error';

interface LoginValues {
  username?: string;
  password?: string;
}

export function Login() {
  const client = useQueryClient();
  const lock = useSubmitLock();
  const location = useLocation();
  const [error, setError] = useState<string | null>(null);
  const redirect = internalDestination(new URLSearchParams(location.search).get('redirect'));

  async function submit(values: LoginValues): Promise<boolean> {
    setError(null);
    try {
      const session = await request('/auth/login', loginResultSchema, {
        method: 'POST',
        body: JSON.stringify({ username: values.username, password: values.password, channel: 'web' }),
      });
      delete window.__wmsWorkbenchRequest;
      delete window.__wmsAnalysisRequest;
      delete window.__wmsAnalysisSettled;
      client.setQueryData(authKeys.session.queryKey, session);
      history.replace(session.passwordChangeRecommended ? '/me?password=required' : redirect);
      return true;
    } catch (cause) {
      // R1/F25·F26：登录失败（账号锁定/用户名密码错误/账号停用等）按稳定业务码统一呈现，不直出原始异常。
      setError(loginFailureMessage(cause, t.failed));
      return false;
    }
  }

  return (
    <LoginShell>
      <ProForm<LoginValues>
        clearOnDestroy
        preserve={false}
        onFinish={(values) => lock.run(() => submit(values))}
        submitter={{
          searchConfig: { submitText: lock.text(t.submit) },
          resetButtonProps: false,
          submitButtonProps: { ...lock.button, size: 'large', block: true },
        }}
        initialValues={{ username: 'owner' }}
      >
        <div className="login-description">{t.description}</div>
        {new URLSearchParams(location.search).get('password') === 'changed' && (
          <Alert type="success" showIcon title={identityCopy.changed} />
        )}
        <ProFormText
          name="username"
          label={t.username}
          placeholder={t.usernameRequired}
          fieldProps={{ autoComplete: 'username', size: 'large' }}
          rules={[{ required: true, message: t.usernameRequired }]}
        />
        <ProFormText.Password
          name="password"
          label={t.password}
          placeholder={t.passwordRequired}
          fieldProps={{ autoComplete: 'current-password', size: 'large' }}
          rules={[{ required: true, message: t.passwordRequired }]}
        />
        {error && <Alert type="error" title={error} showIcon />}
        <div className="login-access-hint">{t.accessHint}</div>
      </ProForm>
    </LoginShell>
  );
}
