import { AuthGate } from '../../pages/AuthGate';
import { StatementList } from './list';

export default function Page() {
  return (
    <AuthGate>
      <StatementList />
    </AuthGate>
  );
}
