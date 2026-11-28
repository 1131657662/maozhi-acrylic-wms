import type { ReactNode } from 'react';
import { Button, Empty } from 'antd';
import { ownerFilterCopy, type MasterItem } from '@wms/contracts';
import { friendlyError } from '../../api/errors';
import type { ListState } from '../BusinessList/use-list-state';
import { LIST_EMPTY_TEXT } from '../BusinessList/config';
import { OwnerSelect, useOwnerDirectory } from './owner-select';

/** Server rejects unknown owner codes with this exact Chinese message; pages keep their own retry/clear actions. */
export function isUnknownOwnerError(error: unknown): boolean {
  return Boolean(error) && friendlyError(error).message === ownerFilterCopy.unknown;
}

export function ownerCodes(params: { owner?: string }): string[] {
  return (params.owner ?? '')
    .split(',')
    .map((code) => code.trim())
    .filter(Boolean);
}

export function clearOwnerFilter(state: ListState): void {
  const next = Object.fromEntries(Object.entries(state.params).filter(([key]) => key !== 'owner'));
  state.searchFor(next as ListState['params']);
}

/** Names must be shown instead of internal owner codes (P1_2 §1/§12). */
export function ownerLabel(codes: string[], byCode: Map<string, MasterItem>): string {
  return codes
    .map((code) => {
      const owner = byCode.get(code);
      if (!owner) return ownerFilterCopy.missing;
      return owner.active ? owner.name : `${owner.name}（${ownerFilterCopy.inactive}）`;
    })
    .join('、');
}

/** When an owner filter is active, an empty result is explained and can be cleared (P1_2 §5).
 *  P1-3 F4: a filter that only names disabled owners explains "停用且无历史" instead of the generic copy. */
export function OwnerEmpty({
  state,
  fallback,
  description,
}: {
  state: ListState;
  fallback?: ReactNode;
  description?: ReactNode;
}) {
  const { byCode } = useOwnerDirectory();
  const codes = ownerCodes({ owner: state.params.owner });
  // No owner filter: keep the page fallback, or the shared list empty copy (the table's own default
  // cannot be used because a rendered element is never nullish).
  if (!codes.length) return fallback ?? LIST_EMPTY_TEXT;
  const owners = codes.map((code) => byCode.get(code));
  const allInactive = owners.length > 0 && owners.every((owner) => owner && !owner.active);
  return (
    <Empty description={allInactive ? ownerFilterCopy.inactiveEmpty : (description ?? ownerFilterCopy.emptyForOwner)}>
      <Button onClick={() => clearOwnerFilter(state)}>{ownerFilterCopy.viewAll}</Button>
    </Empty>
  );
}

export function OwnerBar({
  value,
  onChange,
  label = ownerFilterCopy.label,
}: {
  value: string[];
  onChange: (codes: string[]) => void;
  label?: string;
}) {
  return (
    <section aria-label={label} data-testid="owner-filter-bar" className="owner-filter-bar">
      <div className="owner-filter-bar-field">
        <span>{label}</span>
        <OwnerSelect value={value} onChange={onChange} />
      </div>
    </section>
  );
}
