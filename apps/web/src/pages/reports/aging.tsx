import { AuthGate } from '../AuthGate';
import { ReportAging } from '../../features/reports/pages';
export default function Page() {
  return (
    <AuthGate>
      <ReportAging />
    </AuthGate>
  );
}
