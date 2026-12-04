import { AuthGate } from '../AuthGate';
import { CycleCountDetail } from '../../features/cycle-count/detail';

export default function Page() {
  return (
    <AuthGate>
      <CycleCountDetail />
    </AuthGate>
  );
}
