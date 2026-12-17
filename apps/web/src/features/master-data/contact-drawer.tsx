import { useSubmitLock } from '../../components/form-protection/use-submit-lock';
import { notifyError } from '../../api/error-events';
import { RequestError } from '../../components/RequestError';
import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Drawer, Popconfirm, Radio, Space, Table, Tag } from 'antd';
import type { Contact, PartyOwner } from '@wms/contracts';
import { useIsAdmin } from '../auth/role-gate';
import { contactKeys } from './contact-keys';
import { useSetDefaultContact } from './use-set-default-contact';
import { useUpdateContact } from './use-update-contact';
import { ContactEditor } from './contact-editor';
import { masterCopy as t, MASTER_DRAWER_SIZE, MASTER_PAGE_SIZE } from './copy';
import { rowActionLabel } from './list-state';
import { useRestoreFocus } from './use-restore-focus';

/**
 * 收送货档案（P23 S1）：API 写联系人仅 admin；界面按角色隐藏写入口（operator 只读查看/选择）。
 * 嵌入编辑时关闭抽屉（X/Esc/遮罩/返回）走 ContactEditor 的草稿离开确认，避免直接丢弃输入。
 */
export function ContactDrawer({
  owner,
  onClose,
  onSelect,
}: {
  owner: PartyOwner;
  onClose: () => void;
  /** 选中/新建联系人后回填发起字段（P8-F 联系档案单抽屉）。 */
  onSelect?: (id: string, close?: boolean) => void;
}) {
  const admin = useIsAdmin();
  useRestoreFocus();
  const { data: contacts, isLoading: loading, error, refetch } = useQuery(contactKeys.list(owner));
  const hasContacts = Boolean(contacts?.items.length);
  const [editor, setEditor] = useState<{ item: Contact | null } | null>(null),
    setDefault = useSetDefaultContact(),
    update = useUpdateContact();
  const lock = useSubmitLock();
  const leaveEditor = useRef<(() => void) | null>(null);
  const report = (error: unknown) => notifyError(error);
  const closeEditor = () => setEditor(null);
  const close = () => {
    if (editor) leaveEditor.current?.();
    else onClose();
  };
  const columns = [
    {
      title: t.defaultContact,
      render: (_: unknown, row: Contact) =>
        admin ? (
          <Radio
            aria-label={`${t.defaultContact} ${row.name}`}
            checked={row.isDefault}
            disabled={row.active === false || setDefault.isPending || lock.busy}
            onChange={() =>
              void lock.run(() => setDefault.mutateAsync(row.id))
                .then(() => onSelect?.(row.id, false))
                .catch(report)
            }
          />
        ) : row.isDefault ? (
          <Tag color="processing">{t.defaultContact}</Tag>
        ) : (
          '—'
        ),
    },
    { title: t.contact, dataIndex: 'name' },
    { title: t.phone, dataIndex: 'phone' },
    { title: t.address, dataIndex: 'address' },
    ...(admin
      ? [
          {
            title: t.edit,
            render: (_: unknown, row: Contact) => (
              <Space>
                <Button
                  type="link"
                  aria-label={rowActionLabel(t.edit, row.name)}
                  onClick={() => setEditor({ item: row })}
                >
                  {t.edit}
                </Button>
                <Popconfirm
                  title={row.active ? t.confirmDisable : t.confirmEnable}
                  okText={lock.text(t.confirm)}
                  okButtonProps={lock.button}
                  onConfirm={() =>
                    lock.run(() => update.mutateAsync({ id: row.id, active: !row.active })).catch(report)
                  }
                >
                  <Button
                    type="link"
                    disabled={update.isPending}
                    aria-label={rowActionLabel(row.active ? t.inactive : t.active, row.name)}
                  >
                    {row.active ? t.inactive : t.active}
                  </Button>
                </Popconfirm>
              </Space>
            ),
          },
        ]
      : []),
  ];
  return (
    <Drawer
      open
      title={t.contacts}
      size={MASTER_DRAWER_SIZE}
      onClose={close}
      extra={<Button onClick={close}>{editor ? t.backToList : t.complete}</Button>}
    >
      {editor ? (
        <ContactEditor
          key={editor.item?.id ?? 'new'}
          embedded
          owner={owner}
          editing={editor.item}
          leaveRef={leaveEditor}
          onClose={closeEditor}
          onSaved={(contact) => {
            closeEditor();
            onSelect?.(contact.id);
          }}
        />
      ) : (
        <>
          {!admin && <Tag>{t.noPermission}</Tag>}
          {error && (
            <RequestError
              type="error"
              error={error}
              action={<Button onClick={() => void refetch()}>{t.retry}</Button>}
            />
          )}
          {/* P23 repair F-09：错误且无数据时只显示 RequestError+重试；加载用加载中空文案；仅成功无数据显示空态。 */}
          {!(error && !hasContacts) && (
            <Table<Contact>
              rowKey="id"
              loading={loading}
              dataSource={contacts?.items}
              pagination={{ pageSize: MASTER_PAGE_SIZE }}
              locale={{
                emptyText: loading ? (
                  <span>{t.loading}</span>
                ) : (
                  <div style={{ display: 'grid', gap: 4, justifyItems: 'center' }}>
                    <span>{t.noContacts}</span>
                    <span>{admin ? t.noContactsAdmin : t.noContactsOperator}</span>
                  </div>
                ),
              }}
              onRow={(row) => ({
                onClick: (event) => {
                  // 行内编辑/停用/默认按钮不触发「选中并关闭」。
                  if (event.target instanceof Element && event.target.closest('button,a,input,label')) return;
                  onSelect?.(row.id, true);
                },
                style: { cursor: onSelect ? 'pointer' : undefined },
              })}
              columns={columns}
            />
          )}
          {admin && (
            <Button type="primary" onClick={() => setEditor({ item: null })}>
              {t.newContact}
            </Button>
          )}
        </>
      )}
    </Drawer>
  );
}
