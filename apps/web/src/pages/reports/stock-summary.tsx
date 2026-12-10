import { AuthGate } from '../AuthGate';
import { ReportStockSummary } from '../../features/reports/pages';

export default function Page() {
  return (
    <AuthGate>
      <ReportStockSummary />
    </AuthGate>
  );
}
