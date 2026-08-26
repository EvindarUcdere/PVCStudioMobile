import { NewDesignScreen } from '../../src/features/designs/screens/NewDesignScreen';
import { ProtectedRoute } from '../../src/features/access/ProtectedRoute';

export default function NewDesignRoute() {
  return (
    <ProtectedRoute permission="MANAGE_DESIGNS">
      <NewDesignScreen />
    </ProtectedRoute>
  );
}
