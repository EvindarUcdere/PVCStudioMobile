import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { getLocalUserRole } from '../../database/repositories/LocalUserSettingsRepository';
import { getUserAccessProfile, hasPermission, UserPermission, UserRole } from '../../domain/access/userAccess';
import { logger } from '../../services/logger';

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
          if (isActive) {
            setRole(savedRole);
          }
        } catch (error) {
          logger.error('User role load failed', error);
          if (isActive) {
            setRole('ADMIN');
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
    has: (permission: UserPermission) => hasPermission(role, permission),
  };
}
