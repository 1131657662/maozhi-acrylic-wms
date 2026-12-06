import { useState } from 'react';
import { Checkbox, Select, Tag, Typography } from 'antd';
import type { MasterItem } from '@wms/contracts';
import { useOwnerDirectory } from '../../components/owner-filter/owner-select';
import { spacing } from '../../theme/design-tokens';
import { statementCopy as t } from './copy';

interface Props {
  id?: string;
  value?: string;
  onChange?: (value: string | undefined) => void;
  disabled?: boolean;
  placeholder?: string;
}

/** 月单货主筛选：默认只列启用货主，显式勾选后可查停用货主的历史月单。 */
export function StatementOwnerFilter({ id, value, onChange, disabled, placeholder }: Props) {
  const { owners, query } = useOwnerDirectory();
  const [showInactive, setShowInactive] = useState(false);
  const candidates = owners.filter((owner) => showInactive || owner.active || owner.code === value);
  return (
    <Select<string>
      id={id}
      allowClear
      showSearch
      disabled={disabled}
      value={value}
      onChange={(next) => onChange?.(next || undefined)}
      placeholder={placeholder ?? t.filters.allOwners}
      loading={query.isFetching}
      aria-label={t.filters.owner}
      filterOption={(input, option) =>
        String((option as { searchText?: string } | undefined)?.searchText ?? '')
          .toLowerCase()
          .includes(input.trim().toLowerCase())
      }
      options={candidates.map((owner) => ({
        value: owner.code,
        label: owner.name,
        searchText: [owner.name, owner.contact, owner.phone].filter(Boolean).join(' '),
      }))}
      optionRender={(option) => {
        const owner = owners.find((candidate) => candidate.code === option.value);
        return owner ? <OwnerOption owner={owner} /> : option.label;
      }}
      popupRender={(menu) => (
        <div>
          {menu}
          <div style={{ borderTop: '1px solid', padding: spacing[8] }}>
            <Checkbox checked={showInactive} onChange={(event) => setShowInactive(event.target.checked)}>
              {t.filters.showInactive}
            </Checkbox>
          </div>
        </div>
      )}
      style={{ minWidth: 220 }}
    />
  );
}

function OwnerOption({ owner }: { owner: MasterItem }) {
  return (
    <span style={{ alignItems: 'center', display: 'inline-flex', gap: spacing[4] }}>
      <span>{owner.name}</span>
      {!owner.active && <Tag>{t.filters.inactive}</Tag>}
      {owner.contact ? (
        <Typography.Text type="secondary" ellipsis>
          {owner.contact}
        </Typography.Text>
      ) : null}
    </span>
  );
}
