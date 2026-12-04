import { useLocation } from '@umijs/max';
import { AuthGate } from '../AuthGate';
import { CycleCountList } from '../../features/cycle-count/list';

export default function Page() {
  const location = useLocation();
  return (
    <AuthGate>
      <CycleCountList key={location.search} />
    </AuthGate>
  );
}
