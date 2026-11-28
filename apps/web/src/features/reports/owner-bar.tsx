import type { ListState } from '../../components/BusinessList/use-list-state';
import { ownerCodes, OwnerBar } from '../../components/owner-filter/owner-state';

/** Independent owner bar for reports and dashboard (Q5): default all owners, not part of quick-condition count. */
export function ReportOwnerBar({ state }: { state: ListState }) {
  return (
    <OwnerBar
      value={ownerCodes({ owner: state.params.owner })}
      onChange={(codes) => {
        const next = { ...state.params };
        if (codes.length) next.owner = codes.join(',');
        else delete next.owner;
        state.searchFor(next);
      }}
    />
  );
}
