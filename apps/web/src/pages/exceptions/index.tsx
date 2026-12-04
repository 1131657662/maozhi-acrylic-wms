import { AuthGate } from '../AuthGate';
import { ExceptionPackageList } from '../../features/exception-packages/page';

export default function Page() {
  return (
    <AuthGate>
      <ExceptionPackageList />
    </AuthGate>
  );
}
