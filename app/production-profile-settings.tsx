import { ProductionProfileSettingsScreen } from '../src/features/settings/screens/ProductionProfileSettingsScreen';
import { ProtectedRoute } from '../src/features/access/ProtectedRoute';

export default function ProductionProfileSettingsRoute() {
  return (
    <ProtectedRoute permission="MANAGE_SETTINGS">
      <ProductionProfileSettingsScreen />
    </ProtectedRoute>
  );
}
