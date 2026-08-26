import { ReactNode } from 'react';

import { LoadingScreen } from '../../components/ui/LoadingScreen';
import { UserPermission } from '../../domain/access/userAccess';
import { AccessDeniedScreen } from './AccessDeniedScreen';
import { useCurrentUserAccess } from './useCurrentUserAccess';

export function ProtectedRoute({
  permission,
  children,
}: {
  permission: UserPermission;
  children: ReactNode;
}) {
  const access = useCurrentUserAccess();

  if (access.isLoading) {
    return <LoadingScreen message="Yetki kontrol ediliyor..." />;
  }

  if (!access.has(permission)) {
    return <AccessDeniedScreen />;
  }

  return <>{children}</>;
}
