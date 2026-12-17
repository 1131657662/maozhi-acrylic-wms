import { RequestError } from '../../components/RequestError';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Form, Select, Space, Typography } from 'antd';
import { ProForm } from '@ant-design/pro-components';
import type { PartyOwner } from '@wms/contracts';
import { contactKeys } from '../master-data/contact-keys';
import { ContactDrawer } from '../master-data/contact-drawer';
import { MasterSelect } from '../master-data/select';
import { masterCopy as t } from '../master-data/copy';

/**
 * P21：往来方下拉与联系人分开渲染，供入库（货主/仓库/送货人/车号/柜号）与
 * 出库（货主/客户/仓库/收货人/车号/柜号）按确认布局分别排布。
 */
export function PartySelect({
  partyType,
  placeholder,
  dropdownCreateLabel,
}: {
  partyType: PartyOwner['partyType'];
  placeholder?: string;
  dropdownCreateLabel?: string;
}) {
  const form = Form.useFormInstance(),
    field = partyType === 'customer' ? 'customerCode' : 'ownerCode';
  return (
    <ProForm.Item name={field} label={partyType === 'customer' ? '客户' : '货主'} rules={[{ required: true }]}>
      <MasterSelect
        catalog={partyType === 'customer' ? 'customers' : 'owners'}
        placeholder={placeholder}
        dropdownCreateLabel={dropdownCreateLabel}
        onChange={() => form.setFieldValue('contactId', undefined)}
      />
    </ProForm.Item>
  );
}

export function PartyContact({
  partyType,
  awaitingContact,
  className,
}: {
  partyType: PartyOwner['partyType'];
  /** 仅当对应往来方尚未选择时渲染禁用占位，保持排布与 Tab 顺序稳定。 */
  awaitingContact?: string;
  className?: string;
}) {
  const form = Form.useFormInstance(),
    field = partyType === 'customer' ? 'customerCode' : 'ownerCode';
  const code = Form.useWatch<string | undefined>(field, form);
  const label = partyType === 'customer' ? t.receiver : t.deliverer;
  if (!code) {
    if (!awaitingContact) return null;
    return (
      <ProForm.Item label={label} className={className}>
        <Select disabled placeholder={awaitingContact} aria-label={label} />
      </ProForm.Item>
    );
  }
  return (
    <ProForm.Item name="contactId" label={label} className={className}>
      <ContactPicker key={`${partyType}:${code}`} owner={{ partyType, partyCode: code }} />
    </ProForm.Item>
  );
}

function ContactPicker({
  owner,
  value,
  onChange,
}: {
  owner: PartyOwner;
  value?: string | null;
  onChange?: (value: string | null) => void;
}) {
  const [open, setOpen] = useState(false),
    { data: contacts, isLoading: loading, error } = useQuery(contactKeys.list(owner));
  const selectedId = value === undefined ? contacts?.suggestedId : value;
  const selected = contacts?.items.find((item) => item.id === selectedId);
  return (
    <>
      <Space.Compact block>
        <Select
          style={{ width: '100%' }}
          aria-label={owner.partyType === 'customer' ? t.receiver : t.deliverer}
          value={selectedId ?? undefined}
          allowClear
          loading={loading}
          onChange={(next) => onChange?.(next ?? null)}
          placeholder={t.defaultHint}
          options={contacts?.items
            .filter((item) => item.active)
            .map((item) => ({ value: item.id, label: `${item.name} ${item.phone ?? ''}` }))}
        />
        <Button onClick={() => setOpen(true)}>{t.manage}</Button>
      </Space.Compact>
      {selected && (
        <Typography.Text type="secondary">
          {selected.phone} {selected.address}
        </Typography.Text>
      )}
      {error && <RequestError type="error" error={error} />}
      {open && (
        <ContactDrawer
          owner={owner}
          onSelect={(id, close) => {
            onChange?.(id);
            if (close) setOpen(false);
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
