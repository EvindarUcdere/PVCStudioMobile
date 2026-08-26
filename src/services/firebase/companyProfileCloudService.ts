import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';

import { CompanyProfile } from '../../domain/company/entities/CompanyProfile';
import { logger } from '../logger';
import { ensureCompanyWorkspace, getCloudWorkspacePath } from './companyWorkspaceService';
import { getFirebaseServices } from './firebaseConfig';
import { COMPANY_COLLECTIONS, FIRESTORE_ROOT_COLLECTIONS, SETTINGS_DOCUMENTS } from './firestoreSchema';

export async function backupCompanyProfileToCloud(profile: CompanyProfile): Promise<boolean> {
  const services = getFirebaseServices();
  const workspace = await getCloudWorkspacePath();

  if (!services || !workspace) {
    return false;
  }

  try {
    await ensureCompanyWorkspace();
    await setDoc(
      doc(
        services.firestore,
        FIRESTORE_ROOT_COLLECTIONS.companies,
        workspace.rootId,
        COMPANY_COLLECTIONS.settings,
        SETTINGS_DOCUMENTS.companyProfile,
      ),
      {
        profile,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
    await setDoc(
      doc(services.firestore, FIRESTORE_ROOT_COLLECTIONS.companies, workspace.rootId),
      {
        companyId: workspace.rootId,
        companyProfile: profile,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
    return true;
  } catch (error) {
    logger.error('Company profile cloud backup failed', error);
    return false;
  }
}

export async function restoreCompanyProfileFromCloud(): Promise<CompanyProfile | null> {
  const services = getFirebaseServices();
  const workspace = await getCloudWorkspacePath();

  if (!services || !workspace) {
    return null;
  }

  try {
    await ensureCompanyWorkspace();
    const snapshot = await getDoc(
      doc(
        services.firestore,
        FIRESTORE_ROOT_COLLECTIONS.companies,
        workspace.rootId,
        COMPANY_COLLECTIONS.settings,
        SETTINGS_DOCUMENTS.companyProfile,
      ),
    );
    const data = snapshot.data();
    return snapshot.exists() && data?.profile ? (data.profile as CompanyProfile) : null;
  } catch (error) {
    logger.error('Company profile cloud restore failed', error);
    return null;
  }
}
