import { CustomerDetailsScreen } from '../../src/features/customers/screens/CustomerDetailsScreen';
import { ProtectedRoute } from '../../src/features/access/ProtectedRoute';

export default function CustomerDetailsRoute() {
  return (
    <ProtectedRoute permission="VIEW_CUSTOMERS">
      <CustomerDetailsScreen />
    </ProtectedRoute>
  );
}
