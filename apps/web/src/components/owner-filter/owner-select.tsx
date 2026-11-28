import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Checkbox, Select, Space, Tag, Typography } from 'antd';
import { ownerFilterCopy, ownerDisplayNote, type MasterItem } from '@wms/contracts';
import { masterDataKeys } from '../../features/master-data/keys';
import { RequestError } from '../RequestError';
import './owner-filter.css';

export function useOwnerDirectory() {
  const query = useQuery({
    ...masterDataKeys.list('owners', { page: 1, pageSize: 200, status: 'all' }),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
  const owners = useMemo(() => query.data?.items ?? [], [query.data]);
  const byCode = useMemo(() => new Map(owners.map((owner) => [owner.code, owner])), [owners]);
  return { query, owners, byCode };
}

function searchText(owner: MasterItem): string {
  return [owner.code, owner.name, owner.contact, owner.phone, owner.address].filter(Boolean).join(' ');
}

function OwnerInline({ owner }: { owner: Pick<MasterItem, 'name' | 'active'> }) {
  return (
    <Space size={4} wrap={false}>
      <span>{owner.name}</span>
      {!owner.active && <Tag color="default">{ownerFilterCopy.inactive}</Tag>}
    </Space>
  );
}

function OwnerOption({ owner }: { owner: MasterItem }) {
  return (
    <div className="owner-filter-option">
      <div className="owner-filter-option-title">
        <OwnerInline owner={owner} />
      </div>
      <Typography.Text type="secondary" className="owner-filter-option-note" ellipsis>
        {ownerDisplayNote(owner)}
      </Typography.Text>
    </div>
  );
}

interface Props {
  value?: string[];
  onChange?: (codes: string[]) => void;
  'aria-label'?: string;
  placeholder?: string;
  disabled?: boolean;
  id?: string;
}

export function OwnerSelect({ value, onChange, placeholder, disabled, id, ...rest }: Props) {
  const { query, owners, byCode } = useOwnerDirectory();
  const [showInactive, setShowInactive] = useState(false);
  const selected = value ?? [];
  const selectedSet = new Set(selected);
  const candidates = owners.filter((owner) => showInactive || owner.active || selectedSet.has(owner.code));
  return (
    <Select<string[]>
      id={id}
      mode="multiple"
      allowClear
      disabled={disabled}
      value={selected}
      onChange={(codes) => onChange?.(codes)}
      aria-label={rest['aria-label'] ?? ownerFilterCopy.label}
      placeholder={placeholder ?? ownerFilterCopy.all}
      loading={query.isFetching}
      options={candidates.map((owner) => ({ value: owner.code, label: owner.name, searchText: searchText(owner) }))}
      filterOption={(input, option) =>
        String((option as { searchText?: string } | undefined)?.searchText ?? '')
          .toLowerCase()
          .includes(input.trim().toLowerCase())
      }
      optionRender={(option) => {
        const owner = byCode.get(String(option.value));
        return owner ? <OwnerOption owner={owner} /> : option.label;
      }}
      tagRender={({ value: code, closable, onClose }) => {
        const owner = byCode.get(String(code));
        return (
          <Tag
            className="owner-filter-tag"
            closable={closable}
            onClose={onClose}
            color={owner && !owner.active ? 'default' : undefined}
          >
            <OwnerInline owner={owner ?? { code: String(code), name: ownerFilterCopy.missing, active: true }} />
          </Tag>
        );
      }}
      popupRender={(menu) => (
        <div className="owner-filter-popup">
          {menu}
          <div className="owner-filter-popup-footer">
            <Checkbox checked={showInactive} onChange={(event) => setShowInactive(event.target.checked)}>
              {ownerFilterCopy.showInactive}
            </Checkbox>
          </div>
        </div>
      )}
      notFoundContent={
        query.error ? (
          <RequestError
            type="error"
            error={query.error}
            action={
              <button type="button" className="owner-filter-retry" onClick={() => void query.refetch()}>
                {ownerFilterCopy.retry}
              </button>
            }
          />
        ) : (
          <span>{ownerFilterCopy.noMatch}</span>
        )
      }
      className="owner-filter-select"
    />
  );
}
