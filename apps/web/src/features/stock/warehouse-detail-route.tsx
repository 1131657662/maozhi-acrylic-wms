import { AuthGate } from '../../pages/AuthGate';
import { WarehouseDetailPage } from './warehouse-detail-page';

export default function WarehouseDetailRoute() {
  return (
    <AuthGate>
      <WarehouseDetailPage />
    </AuthGate>
  );
}
