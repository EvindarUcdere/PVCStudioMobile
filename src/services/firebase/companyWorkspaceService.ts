import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import type { User } from '@firebase/auth';

import type { CompanyProfile } from '../../domain/company/entities/CompanyProfile';
import { getCompanyProfile } from '../../database/repositories/CompanyProfileRepository';
import { logger } from '../logger';
import { ensureFirebaseUser } from './firebaseAuthService';
import { getFirebaseServices } from './firebaseConfig';
import { FIRESTORE_ROOT_COLLECTIONS, type FirestoreRootCollection } from './firestoreSchema';
import { validateAndJoinLicense } from './licenseService';

export async function getActiveCompanyId(): Promise<string | null> {
  const profile = await getCompanyProfile();
  const companyId = normalizeCompanyId(profile.companyId);
  return companyId || null;
}

export async function getCloudWorkspacePath(): Promise<
  {
    rootCollection: Extract<FirestoreRootCollection, typeof FIRESTORE_ROOT_COLLECTIONS.companies>;
    rootId: string;
    userId: string;
  } | null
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
    rootCollection: FIRESTORE_ROOT_COLLECTIONS.companies,
    rootId: companyId,
    userId: user.uid,
  };
}

export async function ensureCompanyWorkspace(): Promise<string | null> {
  const services = getFirebaseServices();
  const user = await ensureFirebaseUser();
  const profile = await getCompanyProfile();
  const companyId = normalizeCompanyId(profile.companyId);

  if (!services || !user || !companyId) {
    return null;
  }

  try {
    const license = await validateAndJoinLicense(companyId);
    if (!license.ok) {
      return null;
    }

    const companyRef = doc(services.firestore, FIRESTORE_ROOT_COLLECTIONS.companies, companyId);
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
    } else if (companySnapshot.data().ownerUserId === user.uid) {
      companyPatch.memberRoles = {
        [user.uid]: 'ADMIN',
      };
    }

    await setDoc(companyRef, companyPatch, { merge: true });
    await setDoc(
      doc(services.firestore, FIRESTORE_ROOT_COLLECTIONS.users, createUserDocumentId(profile, user)),
      {
        uid: user.uid,
        companyId,
        displayName: getUserDisplayName(profile, user),
        email: user.email ?? null,
        isAnonymous: user.isAnonymous,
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
function createUserDocumentId(profile: CompanyProfile, user: User): string {
  const readableId = getUserDisplayName(profile, user)
    .trim()
    .replace(/[\/\\#?[\]*]/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 120);

  return readableId || user.uid;
}

function getUserDisplayName(profile: CompanyProfile, user: User): string {
  return profile.ownerName.trim() || profile.companyName.trim() || user.email?.trim() || normalizeCompanyId(profile.companyId);
}
