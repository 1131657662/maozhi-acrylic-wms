import { useState } from 'react';
import { ProFormSelect } from '@ant-design/pro-components';
import { Checkbox, Space, Tag, Typography } from 'antd';
import { ownerDisplayNote, ownerFilterCopy, type MasterItem } from '@wms/contracts';
import { useOwnerDirectory } from './owner-select';
import './owner-filter.css';

type OwnerLike = Pick<MasterItem, 'name' | 'active'>;

function OwnerTag({ owner, closable, onClose }: { owner: OwnerLike; closable?: boolean; onClose?: () => void }) {
  return (
    <Tag
      className="owner-filter-tag"
      closable={closable}
      onClose={onClose}
      color={owner.active ? undefined : 'default'}
    >
      <Space size={4} wrap={false}>
        <span>{owner.name}</span>
        {!owner.active && <Tag color="default">{ownerFilterCopy.inactive}</Tag>}
      </Space>
    </Tag>
  );
}

function OwnerOption({ owner }: { owner: MasterItem }) {
  return (
    <div className="owner-filter-option">
      <div className="owner-filter-option-title">
        <Space size={4} wrap={false}>
          <span>{owner.name}</span>
          {!owner.active && <Tag color="default">{ownerFilterCopy.inactive}</Tag>}
        </Space>
      </div>
      <Typography.Text type="secondary" className="owner-filter-option-ellipsis" ellipsis>
        {ownerDisplayNote(owner)}
      </Typography.Text>
    </div>
  );
}

/** Multi-select owner filter bound to the list query `owner` parameter (comma-separated in the URL). */
export function OwnerFormField({
  label = ownerFilterCopy.label,
  placeholder,
  hidden,
}: {
  label?: string;
  placeholder?: string;
  hidden?: boolean;
}) {
  const { query, owners, byCode } = useOwnerDirectory();
  const [showInactive, setShowInactive] = useState(false);
  const candidates = owners.filter((owner) => showInactive || owner.active);
  return (
    <ProFormSelect
      name="owner"
      label={label}
      hidden={hidden}
      showSearch
      placeholder={placeholder ?? ownerFilterCopy.all}
      options={candidates.map((owner) => ({
        value: owner.code,
        label: owner.name,
        searchText: [owner.code, owner.name, owner.contact, owner.phone, owner.address].filter(Boolean).join(' '),
      }))}
      fieldProps={{
        mode: 'multiple',
        allowClear: true,
        maxTagCount: 1,
        loading: query.isFetching,
        'aria-label': label,
        filterOption: (input, option) =>
          String((option as { searchText?: string } | undefined)?.searchText ?? '')
            .toLowerCase()
            .includes(String(input).trim().toLowerCase()),
        optionRender: (option) => {
          const owner = byCode.get(String(option.value));
          return owner ? <OwnerOption owner={owner} /> : option.label;
        },
        tagRender: ({ value, closable, onClose }) => {
          const code = String(value);
          const owner = byCode.get(code);
          return owner ? (
            <OwnerTag owner={owner} closable={closable} onClose={onClose} />
          ) : (
            <Tag className="owner-filter-tag" closable={closable} onClose={onClose}>
              {ownerFilterCopy.missing}
            </Tag>
          );
        },
        popupRender: (menu) => (
          <div className="owner-filter-popup">
            {menu}
            <div className="owner-filter-popup-footer">
              <Checkbox checked={showInactive} onChange={(event) => setShowInactive(event.target.checked)}>
                {ownerFilterCopy.showInactive}
              </Checkbox>
            </div>
          </div>
        ),
        notFoundContent: query.error ? (
          <div className="owner-filter-load-error">
            <span>{ownerFilterCopy.candidateFailed}</span>
            <button type="button" className="owner-filter-retry" onClick={() => void query.refetch()}>
              {ownerFilterCopy.retry}
            </button>
          </div>
        ) : (
          ownerFilterCopy.noMatch
        ),
      }}
    />
  );
}
