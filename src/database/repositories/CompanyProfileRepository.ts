import { z } from 'zod';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';

import {
  CompanyProfile,
  defaultCompanyProfile,
} from '../../domain/company/entities/CompanyProfile';
import { ensureCompanyWorkspace } from '../../services/firebase/companyWorkspaceService';
import { getFirebaseServices } from '../../services/firebase/firebaseConfig';
import { COMPANY_COLLECTIONS, FIRESTORE_ROOT_COLLECTIONS, SETTINGS_DOCUMENTS } from '../../services/firebase/firestoreSchema';
import { logger } from '../../services/logger';
import { getDatabase } from '../client';

const companyProfileKey = 'company_profile';

const companyProfileSchema: z.ZodType<CompanyProfile> = z.object({
  companyId: z.string(),
  companyName: z.string(),
  ownerName: z.string(),
  phone: z.string(),
  address: z.string(),
  taxInfo: z.string(),
  pdfNote: z.string(),
  quoteValidityDays: z.number().int().nonnegative(),
});

type MetadataRow = {
  value: string | null;
};

export async function getCompanyProfile(): Promise<CompanyProfile> {
  const database = await getDatabase();
  const row = await database.getFirstAsync<MetadataRow>(
    'SELECT value FROM app_metadata WHERE key = ? LIMIT 1;',
    [companyProfileKey],
  );

  if (!row?.value) {
    return defaultCompanyProfile;
  }

  try {
    const parsed = companyProfileSchema.safeParse({
      ...defaultCompanyProfile,
      ...JSON.parse(row.value),
    });
    return parsed.success ? parsed.data : defaultCompanyProfile;
  } catch {
    return defaultCompanyProfile;
  }
}

export async function saveCompanyProfile(profile: CompanyProfile): Promise<CompanyProfile> {
  const parsed = companyProfileSchema.parse(profile);
  const database = await getDatabase();

  await database.runAsync(
    `
      INSERT OR REPLACE INTO app_metadata (key, value, updated_at)
      VALUES (?, ?, ?);
    `,
    [companyProfileKey, JSON.stringify(parsed), new Date().toISOString()],
  );
  await saveCompanyProfileToCloud(parsed);

  return parsed;
}

async function saveCompanyProfileToCloud(profile: CompanyProfile): Promise<void> {
  const services = getFirebaseServices();
  const companyId = profile.companyId.trim();

  if (!services || !companyId) {
    return;
  }

  try {
    const authorizedCompanyId = await ensureCompanyWorkspace();
    if (authorizedCompanyId !== companyId) {
      return;
    }

    await setDoc(
      doc(
        services.firestore,
        FIRESTORE_ROOT_COLLECTIONS.companies,
        companyId,
        COMPANY_COLLECTIONS.settings,
        SETTINGS_DOCUMENTS.companyProfile,
      ),
      {
        profile,
        syncedAt: serverTimestamp(),
      },
      { merge: true },
    );
  } catch (error) {
    logger.error('Cloud company profile save failed', error);
  }
}
