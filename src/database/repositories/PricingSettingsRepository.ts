import { z } from 'zod';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';

import {
  defaultPriceEstimateRates,
  PriceEstimateRates,
} from '../../domain/designs/pricing/calculateDesignPriceEstimate';
import { productionProfilePricingPolicySchema } from '../../domain/designs/pricing/productionProfilePriceSchema';
import { getCloudWorkspacePath } from '../../services/firebase/companyWorkspaceService';
import { getFirebaseServices } from '../../services/firebase/firebaseConfig';
import { COMPANY_COLLECTIONS, SETTINGS_DOCUMENTS } from '../../services/firebase/firestoreSchema';
import { logger } from '../../services/logger';
import { maxMoneyAmount } from '../../utils/inputValidation';
import { getDatabase } from '../client';

const pricingSettingsKey = 'pricing_settings';

const priceEstimateRatesSchema: z.ZodType<PriceEstimateRates> = z.object({
  profileMeterPrice: z.number().nonnegative().max(maxMoneyAmount),
  glassSquareMeterPrice: z.number().nonnegative().max(maxMoneyAmount),
  openingPanelPrice: z.number().nonnegative().max(maxMoneyAmount),
  fixedPanelPrice: z.number().nonnegative().max(maxMoneyAmount),
  archSurcharge: z.number().nonnegative().max(maxMoneyAmount),
  serviceLaborRate: z.number().nonnegative().max(maxMoneyAmount),
  customColorMultiplier: z.number().positive().max(maxMoneyAmount),
  profileSystems: z.array(
    z.object({
      id: z.string().min(1),
      name: z.string().min(1),
      profileWidth: z.number().positive(),
      chamberCount: z.number().int().positive().nullable(),
      wallClass: z.enum(['A', 'B', 'C']).nullable(),
      meterPrice: z.number().nonnegative().max(maxMoneyAmount),
    }),
  ),
  glassTypes: z.array(
    z.object({
      id: z.string().min(1),
      name: z.string().min(1),
      squareMeterPrice: z.number().nonnegative().max(maxMoneyAmount),
      formula: z.string().nullable(),
      thickness: z.number().positive().nullable(),
      lowE: z.boolean(),
      tempered: z.boolean(),
      laminated: z.boolean(),
    }),
  ),
  colorMultipliers: z.array(
    z.object({
      id: z.string().min(1),
      name: z.string().min(1),
      multiplier: z.number().positive().max(maxMoneyAmount),
    }),
  ),
  rollerShutterColors: z.array(
    z.object({
      id: z.string().min(1),
      name: z.string().min(1),
      priceMultiplier: z.number().positive().max(maxMoneyAmount),
    }),
  ),
  rollerShutterQualities: z.array(
    z.object({
      id: z.string().min(1),
      name: z.string().min(1),
      squareMeterPrice: z.number().nonnegative().max(maxMoneyAmount),
      boxCoverMeterPrice: z.number().nonnegative().max(maxMoneyAmount),
      bottomCoverMeterPrice: z.number().nonnegative().max(maxMoneyAmount),
      kitPrice: z.number().nonnegative().max(maxMoneyAmount),
    }),
  ),
  productionProfilePricingPolicy: productionProfilePricingPolicySchema,
});

type MetadataRow = {
  value: string | null;
};

export async function getPricingSettings(): Promise<PriceEstimateRates> {
  const cloudSettings = await getCloudPricingSettings();
  if (cloudSettings) {
    await savePricingSettingsToLocal(cloudSettings);
    return cloudSettings;
  }

  return getLocalPricingSettings();
}

export async function savePricingSettings(settings: Partial<PriceEstimateRates>): Promise<PriceEstimateRates> {
  const parsed = normalizePricingSettings(settings);
  await savePricingSettingsToLocal(parsed);
  await savePricingSettingsToCloud(parsed);

  return parsed;
}

async function getLocalPricingSettings(): Promise<PriceEstimateRates> {
  const database = await getDatabase();
  const row = await database.getFirstAsync<MetadataRow>(
    'SELECT value FROM app_metadata WHERE key = ? LIMIT 1;',
    [pricingSettingsKey],
  );

  if (!row?.value) {
    return defaultPriceEstimateRates;
  }

  try {
    return normalizePricingSettings(JSON.parse(row.value));
  } catch {
    return defaultPriceEstimateRates;
  }
}

async function savePricingSettingsToLocal(settings: PriceEstimateRates): Promise<void> {
  const database = await getDatabase();

  await database.runAsync(
    `
      INSERT OR REPLACE INTO app_metadata (key, value, updated_at)
      VALUES (?, ?, ?);
    `,
    [pricingSettingsKey, JSON.stringify(settings), new Date().toISOString()],
  );
}

async function getCloudPricingSettings(): Promise<PriceEstimateRates | null> {
  const services = getFirebaseServices();
  const workspace = await getCloudWorkspacePath();

  if (!services || !workspace) {
    return null;
  }

  try {
    const snapshot = await getDoc(
      doc(
        services.firestore,
        workspace.rootCollection,
        workspace.rootId,
        COMPANY_COLLECTIONS.settings,
        SETTINGS_DOCUMENTS.pricingSettings,
      ),
    );
    const data = snapshot.data() as { settings?: unknown } | undefined;
    return data?.settings ? normalizePricingSettings(data.settings) : null;
  } catch (error) {
    logger.error('Cloud pricing settings read failed', error);
    return null;
  }
}

async function savePricingSettingsToCloud(settings: PriceEstimateRates): Promise<void> {
  const services = getFirebaseServices();
  const workspace = await getCloudWorkspacePath();

  if (!services || !workspace) {
    return;
  }

  try {
    await setDoc(
      doc(
        services.firestore,
        workspace.rootCollection,
        workspace.rootId,
        COMPANY_COLLECTIONS.settings,
        SETTINGS_DOCUMENTS.pricingSettings,
      ),
      {
        settings,
        syncedAt: serverTimestamp(),
      },
      { merge: true },
    );
  } catch (error) {
    logger.error('Cloud pricing settings save failed', error);
  }
}

export function normalizePricingSettings(value: unknown): PriceEstimateRates {
  const parsed = priceEstimateRatesSchema.safeParse(mergeWithDefaults(value));
  return parsed.success ? parsed.data : defaultPriceEstimateRates;
}

function mergeWithDefaults(value: unknown): PriceEstimateRates {
  if (!value || typeof value !== 'object') {
    return defaultPriceEstimateRates;
  }

  const legacyPartial = value as Partial<PriceEstimateRates> & { serviceLaborPrice?: number };
  const serviceLaborRate =
    typeof legacyPartial.serviceLaborRate === 'number'
      ? legacyPartial.serviceLaborRate
      : legacyServiceLaborPriceToRate(legacyPartial.serviceLaborPrice);

  return {
    ...defaultPriceEstimateRates,
    ...legacyPartial,
    serviceLaborRate,
    profileSystems: mergeOptionList(defaultPriceEstimateRates.profileSystems, legacyPartial.profileSystems),
    glassTypes: mergeOptionList(defaultPriceEstimateRates.glassTypes, legacyPartial.glassTypes),
    colorMultipliers: mergeOptionList(defaultPriceEstimateRates.colorMultipliers, legacyPartial.colorMultipliers),
    rollerShutterColors: mergeOptionList(
      defaultPriceEstimateRates.rollerShutterColors,
      legacyPartial.rollerShutterColors,
    ),
    rollerShutterQualities: mergeOptionList(
      defaultPriceEstimateRates.rollerShutterQualities,
      legacyPartial.rollerShutterQualities,
    ),
    productionProfilePricingPolicy:
      legacyPartial.productionProfilePricingPolicy ?? defaultPriceEstimateRates.productionProfilePricingPolicy,
  };
}

function legacyServiceLaborPriceToRate(value: number | undefined): number {
  if (typeof value !== 'number' || value <= 0) {
    return defaultPriceEstimateRates.serviceLaborRate;
  }

  const approximateTypicalMaterial = 5000;
  return Math.round((value / approximateTypicalMaterial) * 100);
}

function mergeOptionList<T extends { id: string }>(defaults: T[], saved: T[] | undefined): T[] {
  if (!Array.isArray(saved)) {
    return defaults;
  }

  return defaults.map((defaultOption) => ({
    ...defaultOption,
    ...saved.find((savedOption) => savedOption.id === defaultOption.id),
  }));
}
