import { AuthGate } from '../AuthGate';
import { CatalogPage } from '../../features/catalog/page';

export default function CatalogRoute() {
  return (
    <AuthGate>
      <CatalogPage />
    </AuthGate>
  );
}
