import { deleteField, doc, getDoc, runTransaction, serverTimestamp } from 'firebase/firestore';

import { getLegacyLocalDeviceId } from '../../database/repositories/LocalUserSettingsRepository';
import { UserRole } from '../../domain/access/userAccess';
import { logger } from '../logger';
import { ensureFirebaseUser } from './firebaseAuthService';
import { getFirebaseServices } from './firebaseConfig';
import { isFirebasePermissionError } from './firebaseErrorUtils';
import { FIRESTORE_ROOT_COLLECTIONS } from './firestoreSchema';

export type LicenseValidationResult =
  | {
      ok: true;
      companyId: string;
      companyName: string | null;
      maxUsers: number | null;
      activeUserCount: number;
      offlineEnabled: boolean;
      offlineGraceDays: number;
    }
  | {
      ok: false;
      reason:
        | 'firebase-not-configured'
        | 'not-found'
        | 'inactive'
        | 'expired'
        | 'user-limit'
        | 'permission-denied'
        | 'auth-disabled'
        | 'network'
        | 'unknown';
      message: string;
    };

export type LicenseSeat = {
  userId: string;
  isCurrentDevice: boolean;
  roles: UserRole[];
};

export type LicenseSeatSummary = {
  companyId: string;
  companyName: string | null;
  maxUsers: number | null;
  activeUserCount: number;
  seats: LicenseSeat[];
};

type LicenseDocument = {
  companyId?: string;
  companyName?: string;
  isActive?: boolean;
  maxUsers?: number;
  expiresAt?: string | null;
  activeUserIds?: Record<string, boolean>;
  offlineEnabled?: boolean;
  offlineGraceDays?: number;
  rolePasswords?: Partial<Record<UserRole, string>>;
  activeRoleSeats?: Partial<Record<UserRole, string>>;
};

type CompanyRoleDocument = {
  memberRoles?: Partial<Record<string, UserRole>>;
};

export type RolePasswordValidationResult =
  | { ok: true }
  | {
      ok: false;
      reason:
        | 'firebase-not-configured'
        | 'license-not-found'
        | 'license-inactive'
        | 'passwords-not-configured'
        | 'invalid-password'
        | 'role-in-use'
        | 'permission-denied'
        | 'network'
        | 'unknown';
      message: string;
    };

export async function validateAndJoinLicense(companyId: string): Promise<LicenseValidationResult> {
  const services = getFirebaseServices();
  const user = await ensureFirebaseUser();

  if (!services || !user) {
    return {
      ok: false,
      reason: 'firebase-not-configured',
      message: 'Firebase hazir degil. Lisans kontrolu yapilamadi.',
    };
  }

  try {
    const licenseSnapshot = await getLicenseSnapshot(companyId);

    if (!licenseSnapshot) {
      return {
        ok: false,
        reason: 'not-found',
        message: 'Bu firma kodu icin aktif lisans bulunamadi.',
      };
    }

    const license = licenseSnapshot.data as LicenseDocument;
    if (license.isActive !== true) {
      return {
        ok: false,
        reason: 'inactive',
        message: 'Bu firma kodu aktif degil.',
      };
    }

    if (isExpired(license.expiresAt)) {
      return {
        ok: false,
        reason: 'expired',
        message: 'Bu firma kodunun lisans suresi dolmus.',
      };
    }

    const activeUserIds = license.activeUserIds ?? {};
    const alreadyJoined = activeUserIds[user.uid] === true;
    const activeUserCount = Object.values(activeUserIds).filter(Boolean).length;
    const maxUsers = typeof license.maxUsers === 'number' && license.maxUsers > 0 ? Math.floor(license.maxUsers) : null;
    if (alreadyJoined) {
      const offlinePolicy = getOfflinePolicy(license);

      return {
        ok: true,
        companyId,
        companyName: license.companyName?.trim() || null,
        maxUsers,
        activeUserCount,
        offlineEnabled: offlinePolicy.offlineEnabled,
        offlineGraceDays: offlinePolicy.offlineGraceDays,
      };
    }

    if (!alreadyJoined && maxUsers !== null && activeUserCount >= maxUsers) {
      return {
        ok: false,
        reason: 'user-limit',
        message: `Bu lisans icin kullanici limiti dolu. Limit: ${maxUsers}`,
      };
    }

    const joined = await runTransaction(services.firestore, async (transaction) => {
      const latestSnapshot = await transaction.get(licenseSnapshot.ref);
      if (!latestSnapshot.exists()) {
        return null;
      }

      const latestLicense = latestSnapshot.data() as LicenseDocument;
      if (latestLicense.isActive !== true || isExpired(latestLicense.expiresAt)) {
        return null;
      }

      const latestActiveUserIds = latestLicense.activeUserIds ?? {};
      const latestAlreadyJoined = latestActiveUserIds[user.uid] === true;
      const latestActiveUserCount = Object.values(latestActiveUserIds).filter(Boolean).length;
      const latestMaxUsers =
        typeof latestLicense.maxUsers === 'number' && latestLicense.maxUsers > 0
          ? Math.floor(latestLicense.maxUsers)
          : null;

      if (!latestAlreadyJoined && latestMaxUsers !== null && latestActiveUserCount >= latestMaxUsers) {
        return {
          ok: false as const,
          reason: 'user-limit' as const,
          message: `Bu lisans icin kullanici limiti dolu. Limit: ${latestMaxUsers}`,
        };
      }

      transaction.set(
        licenseSnapshot.ref,
        {
          activeUserIds: {
            [user.uid]: true,
          },
          lastJoinedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );

      return {
        ok: true as const,
        companyName: latestLicense.companyName?.trim() || null,
        maxUsers: latestMaxUsers,
        activeUserCount: latestAlreadyJoined ? latestActiveUserCount : latestActiveUserCount + 1,
        ...getOfflinePolicy(latestLicense),
      };
    });

    if (!joined) {
      return {
        ok: false,
        reason: 'unknown',
        message: 'Lisans kontrolu sirasinda hata olustu.',
      };
    }

    if (!joined.ok) {
      return joined;
    }

    return {
      ok: true,
      companyId,
      companyName: joined.companyName,
      maxUsers: joined.maxUsers,
      activeUserCount: joined.activeUserCount,
      offlineEnabled: joined.offlineEnabled,
      offlineGraceDays: joined.offlineGraceDays,
    };
  } catch (error) {
    logger.error('License validation failed', error);
    return getLicenseFailureResult(error);
  }
}

export async function getLicenseSeatSummary(companyId: string): Promise<LicenseSeatSummary | null> {
  const services = getFirebaseServices();
  const user = await ensureFirebaseUser();

  if (!services || !user) {
    return null;
  }

  try {
    const licenseSnapshot = await getLicenseSnapshot(companyId);
    if (!licenseSnapshot) {
      return null;
    }

    const license = licenseSnapshot.data;
    const activeUserIds = license.activeUserIds ?? {};
    const activeRoleSeats = license.activeRoleSeats ?? {};
    const seats = Object.entries(activeUserIds)
      .filter(([, isActive]) => isActive === true)
      .map(([userId]) => ({
        userId,
        isCurrentDevice: userId === user.uid,
        roles: Object.entries(activeRoleSeats)
          .filter(([, roleUserId]) => roleUserId === userId)
          .map(([role]) => role as UserRole),
      }));
    const maxUsers = typeof license.maxUsers === 'number' && license.maxUsers > 0 ? Math.floor(license.maxUsers) : null;

    return {
      companyId,
      companyName: license.companyName?.trim() || null,
      maxUsers,
      activeUserCount: seats.length,
      seats,
    };
  } catch (error) {
    logger.error('License seat summary failed', error);
    return null;
  }
}

export async function getCurrentCloudUserRole(companyId: string): Promise<UserRole | null> {
  const services = getFirebaseServices();
  const user = await ensureFirebaseUser();

  if (!services || !user) {
    return null;
  }

  try {
    const licenseSnapshot = await getLicenseSnapshot(companyId);
    const roleSeats = licenseSnapshot?.data.activeRoleSeats ?? {};
    const roleSeat =
      (roleSeats.ADMIN === user.uid ? 'ADMIN' : null) ??
      (roleSeats.DESIGNER === user.uid ? 'DESIGNER' : null) ??
      (roleSeats.WORKSHOP === user.uid ? 'WORKSHOP' : null);
    if (roleSeat) {
      return roleSeat;
    }

    const companySnapshot = await getDoc(doc(services.firestore, FIRESTORE_ROOT_COLLECTIONS.companies, companyId));
    return normalizeUserRoleOrNull(
      (companySnapshot.data() as CompanyRoleDocument | undefined)?.memberRoles?.[user.uid],
    );
  } catch (error) {
    logger.error('Current cloud user role lookup failed', error);
    return null;
  }
}

function normalizeUserRoleOrNull(value: unknown): UserRole | null {
  return value === 'ADMIN' || value === 'WORKSHOP' || value === 'DESIGNER' ? value : null;
}

export async function releaseCurrentLicenseSeat(companyId: string): Promise<boolean> {
  const services = getFirebaseServices();
  const user = await ensureFirebaseUser();
  const legacySeatId = await getLegacyLocalDeviceId();

  if (!services || !user) {
    return false;
  }

  try {
    const licenseRef = doc(services.firestore, FIRESTORE_ROOT_COLLECTIONS.licenses, companyId);
    await runTransaction(services.firestore, async (transaction) => {
      const snapshot = await transaction.get(licenseRef);
      if (!snapshot.exists()) {
        return;
      }

      const license = snapshot.data() as LicenseDocument;
      const updates: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
        [`activeUserIds.${user.uid}`]: deleteField(),
      };

      if (legacySeatId) {
        updates[`activeUserIds.${legacySeatId}`] = deleteField();
      }

      Object.entries(license.activeUserIds ?? {}).forEach(([activeSeatId, isActive]) => {
        if (isActive !== true) {
          updates[`activeUserIds.${activeSeatId}`] = deleteField();
        }
      });

      Object.entries(license.activeRoleSeats ?? {}).forEach(([role, roleUserId]) => {
        if (roleUserId === user.uid || (legacySeatId && roleUserId === legacySeatId)) {
          updates[`activeRoleSeats.${role}`] = deleteField();
        }
      });

      transaction.update(licenseRef, updates);
    });
    return true;
  } catch (error) {
    logger.error('License seat release failed', error);
    return false;
  }
}

export async function releaseLicenseRoleSeat(companyId: string, role: UserRole): Promise<boolean> {
  const services = getFirebaseServices();
  if (!services) {
    return false;
  }

  try {
    const licenseRef = doc(services.firestore, FIRESTORE_ROOT_COLLECTIONS.licenses, companyId);
    await runTransaction(services.firestore, async (transaction) => {
      const snapshot = await transaction.get(licenseRef);
      if (!snapshot.exists()) {
        return;
      }

      transaction.update(licenseRef, {
        [`activeRoleSeats.${role}`]: deleteField(),
        updatedAt: serverTimestamp(),
      });
    });
    return true;
  } catch (error) {
    logger.error('License role seat release failed', error);
    return false;
  }
}

export async function validateLicenseRolePassword(
  companyId: string,
  role: UserRole,
  password: string,
): Promise<RolePasswordValidationResult> {
  const services = getFirebaseServices();
  const user = await ensureFirebaseUser();
  if (!services || !user) {
    return {
      ok: false,
      reason: 'firebase-not-configured',
      message: 'Firebase hazir degil. Kullanici rolu sifresi kontrol edilemedi.',
    };
  }

  try {
    const licenseRef = doc(services.firestore, FIRESTORE_ROOT_COLLECTIONS.licenses, companyId);
    return await runTransaction(services.firestore, async (transaction) => {
      const snapshot = await transaction.get(licenseRef);
      if (!snapshot.exists()) {
        return {
          ok: false as const,
          reason: 'license-not-found' as const,
          message: 'Bu firma kodu icin lisans bulunamadi.',
        };
      }

      const license = snapshot.data() as LicenseDocument;
      if (license.isActive !== true || isExpired(license.expiresAt)) {
        return {
          ok: false as const,
          reason: 'license-inactive' as const,
          message: 'Bu firma kodu aktif degil veya lisans suresi dolmus.',
        };
      }

      const configuredPassword = license.rolePasswords?.[role]?.trim();
      if (!configuredPassword) {
        return {
          ok: false as const,
          reason: 'passwords-not-configured' as const,
          message: 'Bu firma icin rol sifreleri lisans kaydinda tanimli degil.',
        };
      }

      if (configuredPassword !== password.trim()) {
        return {
          ok: false as const,
          reason: 'invalid-password' as const,
          message: 'Kullanici rolu sifresi hatali.',
        };
      }

      const activeRoleUserId = license.activeRoleSeats?.[role];
      if (activeRoleUserId && activeRoleUserId !== user.uid) {
        return {
          ok: false as const,
          reason: 'role-in-use' as const,
          message: `${getRoleLabel(role)} rolu baska bir cihazda aktif. Once o cihazdan cikis yapin veya yoneticiden koltugu bosaltin.`,
        };
      }

      const updates: Record<string, unknown> = {
        [`activeUserIds.${user.uid}`]: true,
        [`activeRoleSeats.${role}`]: user.uid,
        lastJoinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      Object.entries(license.activeRoleSeats ?? {}).forEach(([activeRole, roleUserId]) => {
        if (activeRole !== role && roleUserId === user.uid) {
          updates[`activeRoleSeats.${activeRole}`] = deleteField();
        }
      });

      transaction.update(licenseRef, updates);

      return { ok: true as const };
    });
  } catch (error) {
    logger.error('License role password validation failed', error);
    return getRolePasswordFailureResult(error);
  }
}

function getRoleLabel(role: UserRole): string {
  const labels: Record<UserRole, string> = {
    ADMIN: 'Tam Yetkili',
    WORKSHOP: 'Atolye',
    DESIGNER: 'Tasarim / Is Emri',
  };
  return labels[role];
}

function isExpired(expiresAt: string | null | undefined): boolean {
  if (!expiresAt) {
    return false;
  }

  const time = new Date(expiresAt).getTime();
  return Number.isFinite(time) && time < Date.now();
}

function getLicenseFailureResult(error: unknown): Extract<LicenseValidationResult, { ok: false }> {
  const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
  const message = error instanceof Error ? error.message : String(error ?? '');

  if (isFirebasePermissionError(error)) {
    return {
      ok: false,
      reason: 'permission-denied',
      message:
        'Firebase lisans yazma izni reddedildi. En olasi sebep Firestore rules canliya deploy edilmemis veya lisans dokuman alanlari hatali.',
    };
  }

  if (code.includes('auth/') || message.includes('auth/')) {
    return {
      ok: false,
      reason: 'auth-disabled',
      message: 'Firebase girisi baslatilamadi. Firebase Authentication icinde Anonymous oturum acma aktif olmali.',
    };
  }

  if (
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    message.toLowerCase().includes('network') ||
    message.toLowerCase().includes('offline')
  ) {
    return {
      ok: false,
      reason: 'network',
      message: 'Firebase lisans sunucusuna ulasilamadi. Internet baglantisini kontrol edip tekrar deneyin.',
    };
  }

  return {
    ok: false,
    reason: 'unknown',
    message: `Lisans kontrolu sirasinda hata olustu.${code ? ` Kod: ${code}` : ''}`,
  };
}

function getRolePasswordFailureResult(error: unknown): Extract<RolePasswordValidationResult, { ok: false }> {
  const failure = getLicenseFailureResult(error);

  if (failure.reason === 'permission-denied') {
    return {
      ok: false,
      reason: 'permission-denied',
      message:
        'Yetki sifresi dogru olsa bile Firebase yazma izni reddedildi. Firestore rules deploy edilmis mi kontrol edin.',
    };
  }

  if (failure.reason === 'network' || failure.reason === 'firebase-not-configured') {
    return {
      ok: false,
      reason: failure.reason,
      message: failure.message,
    };
  }

  return {
    ok: false,
    reason: 'unknown',
    message: failure.message,
  };
}

function getOfflinePolicy(license: LicenseDocument): {
  offlineEnabled: boolean;
  offlineGraceDays: number;
} {
  return {
    offlineEnabled: license.offlineEnabled === true,
    offlineGraceDays:
      typeof license.offlineGraceDays === 'number' && license.offlineGraceDays > 0
        ? Math.floor(license.offlineGraceDays)
        : 0,
  };
}

async function getLicenseSnapshot(companyId: string): Promise<{
  ref: ReturnType<typeof doc>;
  data: LicenseDocument;
} | null> {
  const services = getFirebaseServices();

  if (!services) {
    return null;
  }

  const licenseRef = doc(services.firestore, FIRESTORE_ROOT_COLLECTIONS.licenses, companyId);
  const snapshot = await getDoc(licenseRef);
  if (snapshot.exists()) {
    return { ref: licenseRef, data: snapshot.data() as LicenseDocument };
  }

  return null;
}
