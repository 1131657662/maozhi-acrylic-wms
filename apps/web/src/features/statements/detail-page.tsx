import { AuthGate } from '../../pages/AuthGate';
import { StatementDetailPage } from './detail';

export default function Page() {
  return (
    <AuthGate>
      <StatementDetailPage />
    </AuthGate>
  );
}
