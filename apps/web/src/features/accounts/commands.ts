import {
  managedAccountSchema,
  type AccountCreateInput,
  type AccountRole,
  type ManagedAccount,
} from '@wms/contracts';
import { request } from '../../api/client';

// 账号命令只是薄封装：错误文案来自契约的中文提示（见 api/account-error.ts）。
function accountPath(username: string): string {
  return `/accounts/${encodeURIComponent(username)}`;
}

export function createAccount(input: AccountCreateInput): Promise<ManagedAccount> {
  return request('/accounts', managedAccountSchema, { method: 'POST', body: JSON.stringify(input) });
}

export function changeAccountRole(username: string, role: AccountRole): Promise<ManagedAccount> {
  return request(accountPath(username), managedAccountSchema, {
    method: 'PATCH',
    body: JSON.stringify({ role }),
  });
}

export function setAccountDisabled(username: string, disabled: boolean): Promise<ManagedAccount> {
  return request(`${accountPath(username)}/${disabled ? 'disable' : 'enable'}`, managedAccountSchema, {
    method: 'POST',
    body: '{}',
  });
}

export function resetAccountPassword(username: string, password: string): Promise<ManagedAccount> {
  return request(`${accountPath(username)}/reset-password`, managedAccountSchema, {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
}

/** 管理员解绑微信：只终止该账号的小程序会话，Web/PDA 会话保留。 */
export function unbindAccountWechat(username: string): Promise<ManagedAccount> {
  return request(`${accountPath(username)}/unbind-wechat`, managedAccountSchema, {
    method: 'POST',
    body: '{}',
  });
}
