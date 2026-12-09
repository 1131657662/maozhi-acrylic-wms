import { useSubmitLock } from '../../components/form-protection/use-submit-lock';
import { notifyError } from '../../api/error-events';
import { RequestError } from '../../components/RequestError';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Drawer, Popconfirm, Radio, Space, Table } from 'antd';
import type { Contact, PartyOwner } from '@wms/contracts';
import { contactKeys } from './contact-keys';
import { useSetDefaultContact } from './use-set-default-contact';
import { useUpdateContact } from './use-update-contact';
import { ContactEditor } from './contact-editor';
import { masterCopy as t, MASTER_DRAWER_SIZE, MASTER_PAGE_SIZE } from './copy';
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
  const { data: contacts, isLoading: loading, error } = useQuery(contactKeys.list(owner));
  const [editor, setEditor] = useState<{ item: Contact | null } | null>(null),
    setDefault = useSetDefaultContact(),
    update = useUpdateContact();
  const lock = useSubmitLock();
  const report = (error: unknown) => notifyError(error);
  const closeEditor = () => setEditor(null);
  return (
    <Drawer
      open
      title={t.contacts}
      size={MASTER_DRAWER_SIZE}
      onClose={() => void (editor ? closeEditor() : onClose())}
      extra={
        <Button onClick={() => (editor ? closeEditor() : onClose())}>
          {editor ? t.backToList : t.complete}
        </Button>
      }
    >
      {editor ? (
        <ContactEditor
          key={editor.item?.id ?? 'new'}
          embedded
          owner={owner}
          editing={editor.item}
          onClose={closeEditor}
          onSaved={(contact) => {
            closeEditor();
            onSelect?.(contact.id);
          }}
        />
      ) : (
        <>
      {error && <RequestError type="error" error={error} />}
      <Table<Contact>
        rowKey="id"
        loading={loading}
        dataSource={contacts?.items}
        pagination={{ pageSize: MASTER_PAGE_SIZE }}
        onRow={(row) => ({
          onClick: (event) => {
            // 行内编辑/停用/默认按钮不触发「选中并关闭」。
            if (event.target instanceof Element && event.target.closest('button,a,input,label')) return;
            onSelect?.(row.id, true);
          },
          style: { cursor: onSelect ? 'pointer' : undefined },
        })}
        columns={[
          {
            title: t.defaultContact,
            render: (_, row) => (
              <Radio
                aria-label={`${t.defaultContact} ${row.name}`}
                checked={row.isDefault}
                disabled={!row.active || setDefault.isPending || lock.busy}
                onChange={() =>
                  void lock.run(() => setDefault.mutateAsync(row.id))
                    .then(() => onSelect?.(row.id, false))
                    .catch(report)
                }
              />
            ),
          },
          { title: t.contact, dataIndex: 'name' },
          { title: t.phone, dataIndex: 'phone' },
          { title: t.address, dataIndex: 'address' },
          {
            title: t.edit,
            render: (_, row) => (
              <Space>
                <Button type="link" onClick={() => setEditor({ item: row })}>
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
                  <Button type="link" disabled={update.isPending}>
                    {row.active ? t.inactive : t.active}
                  </Button>
                </Popconfirm>
              </Space>
            ),
          },
        ]}
      />
      <Button type="primary" onClick={() => setEditor({ item: null })}>
        {t.newContact}
      </Button>
        </>
      )}
    </Drawer>
  );
}
