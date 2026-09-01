import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { getLocalUserRole } from '../../database/repositories/LocalUserSettingsRepository';
import { getUserAccessProfile, hasPermission, UserPermission, UserRole } from '../../domain/access/userAccess';
import { getActiveCompanyId } from '../../services/firebase/companyWorkspaceService';
import { isFirebaseConfigured } from '../../services/firebase/firebaseConfig';
import { getCurrentCloudUserRole } from '../../services/firebase/licenseService';
import { logger } from '../../services/logger';

const sensitivePermissions: UserPermission[] = [
  'VIEW_PRICES',
  'EDIT_PRICES',
  'VIEW_COSTS',
  'VIEW_FINANCE',
];

export function useCurrentUserAccess() {
  const [role, setRole] = useState<UserRole>('ADMIN');
  const [isLoading, setIsLoading] = useState(true);

  useFocusEffect(
    useCallback(() => {
      let isActive = true;

      async function loadRole() {
        setIsLoading(true);
        try {
          const savedRole = await getLocalUserRole();
          const companyId = isFirebaseConfigured() ? await getActiveCompanyId() : null;
          const cloudRole = companyId ? await getCurrentCloudUserRole(companyId) : null;
          if (isActive) {
            setRole(cloudRole ?? (companyId ? 'WORKSHOP' : savedRole));
          }
        } catch (error) {
          logger.error('User role load failed', error);
          if (isActive) {
            setRole('WORKSHOP');
          }
        } finally {
          if (isActive) {
            setIsLoading(false);
          }
        }
      }

      void loadRole();

      return () => {
        isActive = false;
      };
    }, []),
  );

  const profile = getUserAccessProfile(role);

  return {
    role,
    profile,
    isLoading,
    has: (permission: UserPermission) => {
      if (isLoading && sensitivePermissions.includes(permission)) {
        return false;
      }

      return hasPermission(role, permission);
    },
  };
}
