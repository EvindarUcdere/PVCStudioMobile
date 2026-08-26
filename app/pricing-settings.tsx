import { PricingSettingsScreen } from '../src/features/settings/screens/PricingSettingsScreen';
import { ProtectedRoute } from '../src/features/access/ProtectedRoute';

export default function PricingSettingsRoute() {
  return (
    <ProtectedRoute permission="EDIT_PRICES">
      <PricingSettingsScreen />
    </ProtectedRoute>
  );
}
