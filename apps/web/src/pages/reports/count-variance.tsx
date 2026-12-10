import { AuthGate } from '../AuthGate';
import { ReportCountVariance } from '../../features/reports/count-variance';
export default function Page() {
  return (
    <AuthGate>
      <ReportCountVariance />
    </AuthGate>
  );
}
