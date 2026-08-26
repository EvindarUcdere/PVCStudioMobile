import { CreateDesignFromTemplateScreen } from '../../../src/features/designs/screens/CreateDesignFromTemplateScreen';
import { ProtectedRoute } from '../../../src/features/access/ProtectedRoute';

export default function CreateDesignFromTemplateRoute() {
  return (
    <ProtectedRoute permission="MANAGE_DESIGNS">
      <CreateDesignFromTemplateScreen />
    </ProtectedRoute>
  );
}
