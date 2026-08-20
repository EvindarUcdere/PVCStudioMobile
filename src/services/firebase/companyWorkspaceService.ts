import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';

import { getCompanyProfile } from '../../database/repositories/CompanyProfileRepository';
import { logger } from '../logger';
import { ensureFirebaseUser } from './firebaseAuthService';
import { getFirebaseServices } from './firebaseConfig';
import { validateAndJoinLicense } from './licenseService';

export async function getActiveCompanyId(): Promise<string | null> {
  const profile = await getCompanyProfile();
  const companyId = normalizeCompanyId(profile.companyId);
  return companyId || null;
}

export async function getCloudWorkspacePath(): Promise<
  { rootCollection: 'companies'; rootId: string; userId: string } | null
> {
  const services = getFirebaseServices();
  const user = await ensureFirebaseUser();
  const companyId = await getActiveCompanyId();

  if (!services || !user || !companyId) {
    return null;
  }

  const license = await validateAndJoinLicense(companyId);
  if (!license.ok) {
    logger.error('Company workspace license rejected', new Error(license.message), {
      action: 'company_workspace_license_check',
    });
    return null;
  }

  return {
    rootCollection: 'companies',
    rootId: companyId,
    userId: user.uid,
  };
}

export async function ensureCompanyWorkspace(): Promise<string | null> {
  const services = getFirebaseServices();
  const user = await ensureFirebaseUser();
  const companyId = await getActiveCompanyId();

  if (!services || !user || !companyId) {
    return null;
  }

  try {
    const license = await validateAndJoinLicense(companyId);
    if (!license.ok) {
      return null;
    }

    const companyRef = doc(services.firestore, 'companies', companyId);
    const companySnapshot = await getDoc(companyRef);
    const companyPatch: Record<string, unknown> = {
      companyId,
      memberUserIds: {
        [user.uid]: true,
      },
      updatedAt: serverTimestamp(),
    };

    if (!companySnapshot.exists()) {
      companyPatch.ownerUserId = user.uid;
      companyPatch.memberRoles = {
        [user.uid]: 'ADMIN',
      };
    }

    await setDoc(companyRef, companyPatch, { merge: true });
    await setDoc(
      doc(services.firestore, 'users', user.uid),
      {
        uid: user.uid,
        companyId,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
    return companyId;
  } catch (error) {
    logger.error('Company workspace ensure failed', error);
    return null;
  }
}

export function normalizeCompanyId(value: string): string {
  return value.trim().replace(/[‐‑‒–—―−]/g, '-').replace(/\s+/g, '-').toUpperCase();
}
