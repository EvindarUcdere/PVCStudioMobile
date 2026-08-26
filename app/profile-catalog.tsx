import { ProfileCatalogScreen } from '../src/features/profile-catalog/screens/ProfileCatalogScreen';
import { ProtectedRoute } from '../src/features/access/ProtectedRoute';

export default function ProfileCatalogRoute() {
  return (
    <ProtectedRoute permission="MANAGE_SETTINGS">
      <ProfileCatalogScreen />
    </ProtectedRoute>
  );
}
