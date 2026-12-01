import { useState } from 'react';
import { Alert, App, Modal, Radio, Space } from 'antd';
import { accountRoleLabels, type AccountRole, type ManagedAccount } from '@wms/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { RequestError } from '../../components/RequestError';
import { changeAccountRole } from './commands';
import { accountCopy as t } from './copy';
import { accountKeys } from './queries';

/** 调整角色：显式选择「管理员 / 仓管员」并二次确认，避免误把管理员降成仓管员。 */
export function RoleModal({ account, onClose }: { account: ManagedAccount; onClose: () => void }) {
  const { message } = App.useApp();
  const client = useQueryClient();
  const [role, setRole] = useState<AccountRole>(account.role);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  async function submit() {
    setBusy(true);
    setError(undefined);
    try {
      const updated = await changeAccountRole(account.username, role);
      await client.invalidateQueries({ queryKey: accountKeys._def });
      void message.success(t.roleDone(updated.username, updated.role));
      setBusy(false);
      onClose();
    } catch (cause) {
      setBusy(false);
      setError(cause);
    }
  }
  return (
    <Modal
      title={t.confirmRole(account.username, role)}
      open
      okText={t.confirmRoleOk}
      cancelText={t.cancel}
      confirmLoading={busy}
      okButtonProps={{ disabled: busy || role === account.role }}
      onCancel={() => (busy ? undefined : onClose())}
      onOk={() => void submit()}
      destroyOnHidden
    >
      <Space orientation="vertical" size={16} style={{ width: '100%' }}>
        <Alert type="info" showIcon title={t.roleDetail} />
        <Radio.Group
          aria-label={t.form.role}
          value={role}
          onChange={(event) => setRole(event.target.value as AccountRole)}
          options={(Object.keys(accountRoleLabels) as AccountRole[]).map((value) => ({
            value,
            label: accountRoleLabels[value],
          }))}
        />
        {error != null && (
          <div data-testid="account-role-error">
            <RequestError error={error} />
          </div>
        )}
      </Space>
    </Modal>
  );
}
