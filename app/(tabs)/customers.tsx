import { CustomersScreen } from '../../src/features/customers/screens/CustomersScreen';
import { ProtectedRoute } from '../../src/features/access/ProtectedRoute';

export default function CustomersRoute() {
  return (
    <ProtectedRoute permission="VIEW_CUSTOMERS">
      <CustomersScreen />
    </ProtectedRoute>
  );
}
