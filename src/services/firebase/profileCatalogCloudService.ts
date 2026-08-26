import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { z } from 'zod';

import {
  assertCanCreateProfileCompatibility,
  buildProfileCompatibility,
  CompatibleProfileResult,
  CreateProfileCompatibilityInput,
  createProfileCompatibilityId,
  getCompatibleProfileResults,
  ProfileCompatibilityError,
} from '../../domain/profile-catalog/compatibility';
import { profileCompatibilitySchema } from '../../domain/profile-catalog/ruleSchemas';
import {
  ProfileCatalogBrand,
  ProfileCatalogDimension,
  ProfileCatalogListItem,
  ProfileCatalogProfile,
  ProfileCatalogSource,
  ProfileCatalogSystem,
  ProfileCompatibility,
  ProfileCompatibilityType,
} from '../../domain/profile-catalog/types';
import {
  createSlug,
  normalizeProfileCode,
  normalizeSearchText,
  validateBrandDraft,
  validateDimensionDraft,
  validateProfileDraft,
  validateSystemDraft,
} from '../../domain/profile-catalog/validation';
import { logger } from '../logger';
import { getFirebaseServices } from './firebaseConfig';
import {
  FIRESTORE_ROOT_COLLECTIONS,
  PROFILE_CATALOG_COLLECTIONS,
  PROFILE_CATALOG_SCOPES,
} from './firestoreSchema';

export class ProfileCatalogPermissionError extends Error {
  constructor() {
    super('Profil katalogu icin Firebase yetkisi yok. Firestore Security Rules guncellenmeli.');
    this.name = 'ProfileCatalogPermissionError';
  }
}

const brandSchema: z.ZodType<ProfileCatalogBrand> = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  normalizedName: z.string().min(1),
  slug: z.string().min(1),
  legalName: z.string().nullable(),
  countryCode: z.string().nullable(),
  websiteUrl: z.string().nullable(),
  logoFileId: z.string().nullable(),
  description: z.string().nullable(),
  isActive: z.boolean(),
  isTestData: z.boolean(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
  deletedAt: z.string().nullable(),
});

const systemSchema: z.ZodType<ProfileCatalogSystem> = z.object({
  id: z.string().min(1),
  brandId: z.string().min(1),
  name: z.string().min(1),
  normalizedName: z.string().min(1),
  systemCode: z.string().nullable(),
  slug: z.string().min(1),
  systemType: z.enum(['WINDOW_DOOR', 'SLIDING', 'LIFT_SLIDE', 'FOLDING', 'DOOR', 'SHUTTER', 'AUXILIARY', 'OTHER']),
  nominalSystemDepthMm: z.number().nullable(),
  chamberCount: z.number().int().nullable(),
  glazingMinMm: z.number().nullable(),
  glazingMaxMm: z.number().nullable(),
  gasketSystem: z.enum(['NONE', 'DOUBLE_GASKET', 'TRIPLE_GASKET', 'MIDDLE_GASKET', 'UNKNOWN']),
  description: z.string().nullable(),
  releaseYear: z.number().int().nullable(),
  discontinuedAt: z.string().nullable(),
  isActive: z.boolean(),
  verificationStatus: z.enum(['DRAFT', 'PENDING_REVIEW', 'PARTIALLY_VERIFIED', 'VERIFIED', 'REJECTED', 'ARCHIVED', 'CONFLICTED']),
  isTestData: z.boolean(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
  deletedAt: z.string().nullable(),
});

const profileSchema: z.ZodType<ProfileCatalogProfile> = z.object({
  id: z.string().min(1),
  systemId: z.string().min(1),
  manufacturerProfileCode: z.string().min(1),
  normalizedProfileCode: z.string().min(1),
  name: z.string().min(1),
  normalizedName: z.string().min(1),
  shortName: z.string().nullable(),
  description: z.string().nullable(),
  profileType: z.enum([
    'FRAME',
    'SASH',
    'DOOR_SASH',
    'MULLION',
    'TRANSOM',
    'GLAZING_BEAD',
    'ADAPTER',
    'EXTENSION',
    'CONNECTOR',
    'CORNER_PROFILE',
    'COUPLING_PROFILE',
    'SILL',
    'DRIP_PROFILE',
    'THRESHOLD',
    'SLIDING_FRAME',
    'SLIDING_SASH',
    'FLYSCREEN_FRAME',
    'SHUTTER_PROFILE',
    'COVER_PROFILE',
    'SUPPORT_PROFILE',
    'DECORATIVE_PROFILE',
    'AUXILIARY_PROFILE',
    'OTHER',
  ]),
  profileSubType: z.string().nullable(),
  materialType: z.enum(['PVC', 'ALUMINUM', 'STEEL', 'OTHER']),
  usageType: z.enum(['MAIN', 'AUXILIARY', 'ACCESSORY_PROFILE']),
  isStructural: z.boolean(),
  isVisibleAfterAssembly: z.boolean().nullable(),
  isActive: z.boolean(),
  isDiscontinued: z.boolean(),
  discontinuedAt: z.string().nullable(),
  replacementProfileId: z.string().nullable(),
  verificationStatus: z.enum(['DRAFT', 'PENDING_REVIEW', 'PARTIALLY_VERIFIED', 'VERIFIED', 'REJECTED', 'ARCHIVED', 'CONFLICTED']),
  productionUsageAllowed: z.boolean(),
  calculationUsageAllowed: z.boolean(),
  sourceCompletenessPercentage: z.number(),
  notes: z.string().nullable(),
  isTestData: z.boolean(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
  deletedAt: z.string().nullable(),
});

const dimensionSchema: z.ZodType<ProfileCatalogDimension> = z.object({
  id: z.string().min(1),
  profileId: z.string().min(1),
  widthMm: z.number().nullable(),
  heightMm: z.number().nullable(),
  depthMm: z.number().nullable(),
  faceWidthMm: z.number().nullable(),
  installationDepthMm: z.number().nullable(),
  rebateDepthMm: z.number().nullable(),
  glazingRebateMm: z.number().nullable(),
  visibleWidthMm: z.number().nullable(),
  wallThicknessMinMm: z.number().nullable(),
  wallThicknessMaxMm: z.number().nullable(),
  chamberCount: z.number().int().nullable(),
  weightKgPerMeter: z.number().nullable(),
  areaMm2: z.number().nullable(),
  perimeterMm: z.number().nullable(),
  standardBarLengthMm: z.number().int().nullable(),
  dimensionalToleranceMm: z.number().nullable(),
  measurementNotes: z.string().nullable(),
  sourceId: z.string().nullable(),
  verificationStatus: z.enum(['DRAFT', 'PENDING_REVIEW', 'PARTIALLY_VERIFIED', 'VERIFIED', 'REJECTED', 'ARCHIVED', 'CONFLICTED']),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

const sourceSchema: z.ZodType<ProfileCatalogSource> = z.object({
  id: z.string().min(1),
  sourceType: z.enum([
    'OFFICIAL_TECHNICAL_CATALOG',
    'OFFICIAL_WEBSITE',
    'OFFICIAL_CAD_FILE',
    'OFFICIAL_PRICE_LIST',
    'AUTHORIZED_DEALER_DOCUMENT',
    'PHYSICAL_CATALOG',
    'SUPPLIER_DOCUMENT',
    'USER_PROVIDED_DOCUMENT',
    'SECONDARY_SOURCE',
    'UNKNOWN',
  ]),
  brandId: z.string().nullable(),
  title: z.string().min(1),
  documentCode: z.string().nullable(),
  version: z.string().nullable(),
  publicationDate: z.string().nullable(),
  obtainedAt: z.string().min(1),
  url: z.string().nullable(),
  fileId: z.string().nullable(),
  supplierName: z.string().nullable(),
  pageNumber: z.string().nullable(),
  notes: z.string().nullable(),
  reliabilityLevel: z.enum(['PRIMARY', 'SECONDARY', 'UNVERIFIED']),
  checksumSha256: z.string().nullable(),
  isActive: z.boolean(),
  isTestData: z.boolean(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export async function listProfileCatalogItems(): Promise<ProfileCatalogListItem[]> {
  const services = getFirebaseServices();
  if (!services) {
    return [];
  }

  try {
    const [brandSnapshots, systemSnapshots, profileSnapshots, dimensionSnapshots, sourceSnapshots] = await Promise.all([
      getDocs(collection(services.firestore, FIRESTORE_ROOT_COLLECTIONS.profileCatalog, PROFILE_CATALOG_SCOPES.global, PROFILE_CATALOG_COLLECTIONS.brands)),
      getDocs(collection(services.firestore, FIRESTORE_ROOT_COLLECTIONS.profileCatalog, PROFILE_CATALOG_SCOPES.global, PROFILE_CATALOG_COLLECTIONS.systems)),
      getDocs(collection(services.firestore, FIRESTORE_ROOT_COLLECTIONS.profileCatalog, PROFILE_CATALOG_SCOPES.global, PROFILE_CATALOG_COLLECTIONS.profiles)),
      getDocs(collection(services.firestore, FIRESTORE_ROOT_COLLECTIONS.profileCatalog, PROFILE_CATALOG_SCOPES.global, PROFILE_CATALOG_COLLECTIONS.profileDimensions)),
      getDocs(collection(services.firestore, FIRESTORE_ROOT_COLLECTIONS.profileCatalog, PROFILE_CATALOG_SCOPES.global, PROFILE_CATALOG_COLLECTIONS.profileSources)),
    ]);

    const brands = parseDocs(brandSnapshots.docs.map((snapshot) => snapshot.data()), brandSchema);
    const systems = parseDocs(systemSnapshots.docs.map((snapshot) => snapshot.data()), systemSchema);
    const profiles = parseDocs(profileSnapshots.docs.map((snapshot) => snapshot.data()), profileSchema);
    const dimensions = parseDocs(dimensionSnapshots.docs.map((snapshot) => snapshot.data()), dimensionSchema);
    const sources = parseDocs(sourceSnapshots.docs.map((snapshot) => snapshot.data()), sourceSchema);

    return profiles
      .filter((profile) => !profile.deletedAt)
      .map((profile) => {
        const system = systems.find((candidate) => candidate.id === profile.systemId) ?? null;
        const brand = system ? brands.find((candidate) => candidate.id === system.brandId) ?? null : null;
        const dimension = dimensions.find((candidate) => candidate.profileId === profile.id) ?? null;
        const source = dimension?.sourceId
          ? sources.find((candidate) => candidate.id === dimension.sourceId) ?? null
          : null;
        return { profile, system, brand, dimension, source };
      })
      .sort((first, second) => first.profile.normalizedProfileCode.localeCompare(second.profile.normalizedProfileCode));
  } catch (error) {
    if (isPermissionError(error)) {
      throw new ProfileCatalogPermissionError();
    }
    logger.error('Profile catalog list failed', error);
    return [];
  }
}

export async function createProfileCompatibility(
  input: CreateProfileCompatibilityInput,
): Promise<ProfileCompatibility> {
  const services = getFirebaseServices();
  if (!services) {
    throw new ProfileCompatibilityError('PERMISSION_DENIED', 'Firebase baglantisi bulunamadi.');
  }

  const now = new Date().toISOString();
  const id = createProfileCompatibilityId(input);

  try {
    const [sourceProfile, targetProfile, existingCompatibility] = await Promise.all([
      getCatalogProfileById(input.sourceProfileId),
      getCatalogProfileById(input.targetProfileId),
      getProfileCompatibilityById(id),
    ]);

    assertCanCreateProfileCompatibility(input, {
      sourceProfile,
      targetProfile,
      existingCompatibility,
    });

    const compatibility = profileCompatibilitySchema.parse(buildProfileCompatibility(input, now));
    await setDoc(
      doc(
        services.firestore,
        FIRESTORE_ROOT_COLLECTIONS.profileCatalog,
        PROFILE_CATALOG_SCOPES.global,
        PROFILE_CATALOG_COLLECTIONS.profileCompatibilities,
        compatibility.id,
      ),
      withServerSync(compatibility),
      { merge: false },
    );
    return compatibility;
  } catch (error) {
    if (isPermissionError(error)) {
      throw new ProfileCompatibilityError('PERMISSION_DENIED', 'Profil uyumlulugu kaydi icin Firebase yetkisi yok.');
    }
    throw error;
  }
}

export async function updateProfileCompatibility(
  compatibility: ProfileCompatibility,
): Promise<ProfileCompatibility> {
  const services = getFirebaseServices();
  if (!services) {
    throw new ProfileCompatibilityError('PERMISSION_DENIED', 'Firebase baglantisi bulunamadi.');
  }

  const parsed = profileCompatibilitySchema.parse({
    ...compatibility,
    updatedAt: new Date().toISOString(),
  });

  try {
    await setDoc(
      doc(
        services.firestore,
        FIRESTORE_ROOT_COLLECTIONS.profileCatalog,
        PROFILE_CATALOG_SCOPES.global,
        PROFILE_CATALOG_COLLECTIONS.profileCompatibilities,
        parsed.id,
      ),
      withServerSync(parsed),
      { merge: true },
    );
    return parsed;
  } catch (error) {
    if (isPermissionError(error)) {
      throw new ProfileCompatibilityError('PERMISSION_DENIED', 'Profil uyumlulugu guncelleme yetkisi yok.');
    }
    throw error;
  }
}

export async function archiveProfileCompatibility(id: string): Promise<ProfileCompatibility | null> {
  const existing = await getProfileCompatibilityById(id);
  if (!existing) {
    return null;
  }

  return updateProfileCompatibility({
    ...existing,
    status: 'ARCHIVED',
  });
}

export async function getProfileCompatibilityById(id: string): Promise<ProfileCompatibility | null> {
  const services = getFirebaseServices();
  if (!services) {
    return null;
  }

  try {
    const snapshot = await getDoc(
      doc(
        services.firestore,
        FIRESTORE_ROOT_COLLECTIONS.profileCatalog,
        PROFILE_CATALOG_SCOPES.global,
        PROFILE_CATALOG_COLLECTIONS.profileCompatibilities,
        id,
      ),
    );
    if (!snapshot.exists()) {
      return null;
    }

    const parsed = profileCompatibilitySchema.safeParse(snapshot.data());
    if (!parsed.success) {
      logger.error('Profile compatibility document invalid', parsed.error);
      return null;
    }

    return parsed.data;
  } catch (error) {
    if (isPermissionError(error)) {
      throw new ProfileCompatibilityError('PERMISSION_DENIED', 'Profil uyumlulugu okuma yetkisi yok.');
    }
    logger.error('Profile compatibility get failed', error);
    return null;
  }
}

export async function listProfileCompatibilitiesBySystem(systemId: string): Promise<ProfileCompatibility[]> {
  const services = getFirebaseServices();
  if (!services) {
    return [];
  }

  try {
    const snapshots = await getDocs(
      query(
        collection(
          services.firestore,
          FIRESTORE_ROOT_COLLECTIONS.profileCatalog,
          PROFILE_CATALOG_SCOPES.global,
          PROFILE_CATALOG_COLLECTIONS.profileCompatibilities,
        ),
        where('systemId', '==', systemId),
      ),
    );
    return parseDocs(snapshots.docs.map((snapshot) => snapshot.data()), profileCompatibilitySchema)
      .filter((compatibility) => compatibility.status === 'ACTIVE')
      .sort((first, second) => first.updatedAt.localeCompare(second.updatedAt));
  } catch (error) {
    if (isPermissionError(error)) {
      throw new ProfileCompatibilityError('PERMISSION_DENIED', 'Profil uyumluluklarini listeleme yetkisi yok.');
    }
    logger.error('Profile compatibility list failed', error);
    return [];
  }
}

export async function listCompatibleProfiles(input: {
  systemId: string;
  sourceProfileId: string;
  compatibilityType?: ProfileCompatibilityType | undefined;
}): Promise<CompatibleProfileResult[]> {
  const [compatibilities, profiles] = await Promise.all([
    listProfileCompatibilitiesBySystem(input.systemId),
    listCatalogProfilesBySystem(input.systemId),
  ]);

  return getCompatibleProfileResults(compatibilities, profiles, input);
}

export async function findProfilesCompatibleWith(input: {
  systemId: string;
  targetProfileId: string;
  compatibilityType?: ProfileCompatibilityType | undefined;
}): Promise<CompatibleProfileResult[]> {
  const [compatibilities, profiles] = await Promise.all([
    listProfileCompatibilitiesBySystem(input.systemId),
    listCatalogProfilesBySystem(input.systemId),
  ]);
  const profilesById = new Map(profiles.map((profile) => [profile.id, profile]));

  return compatibilities
    .filter((compatibility) => compatibility.targetProfileId === input.targetProfileId)
    .filter((compatibility) => !input.compatibilityType || compatibility.compatibilityType === input.compatibilityType)
    .flatMap((compatibility) => {
      const profile = profilesById.get(compatibility.sourceProfileId);
      return profile ? [{ compatibility, profile }] : [];
    });
}

export async function createDemoProfileCatalogData(): Promise<boolean> {
  const services = getFirebaseServices();
  if (!services) {
    return false;
  }

  const now = new Date().toISOString();
  const brand = createDemoBrand(now);
  const system = createDemoSystem(brand.id, now);
  const source = createDemoSource(brand.id, now);
  const profiles = [
    createDemoProfile(system.id, '12561', 'Legend Art taslak kasa profili', 'FRAME', now),
    createDemoProfile(system.id, '12563', 'Legend Art taslak kanat profili', 'SASH', now),
    createDemoProfile(system.id, '12570', 'Legend Art taslak orta kayit profili', 'MULLION', now),
    createDemoProfile(system.id, '12140', 'Legend Art taslak cam citasi', 'GLAZING_BEAD', now),
  ] as const;
  const dimensions = profiles.map((profile) => createDemoDimension(profile.id, source.id, now));

  const allIssues = [
    ...validateBrandDraft(brand),
    ...validateSystemDraft(system),
    ...profiles.flatMap(validateProfileDraft),
    ...dimensions.flatMap(validateDimensionDraft),
  ];
  if (allIssues.length > 0) {
    logger.error('Demo profile catalog data invalid', new Error(allIssues.map((issue) => issue.code).join(', ')));
    return false;
  }

  try {
    const existing = await getDocs(
      query(
        collection(
          services.firestore,
          FIRESTORE_ROOT_COLLECTIONS.profileCatalog,
          PROFILE_CATALOG_SCOPES.global,
          PROFILE_CATALOG_COLLECTIONS.profiles,
        ),
        where('systemId', '==', system.id),
      ),
    );
    if (!existing.empty) {
      return true;
    }

    const batch = writeBatch(services.firestore);
    batch.set(
      doc(services.firestore, FIRESTORE_ROOT_COLLECTIONS.profileCatalog, PROFILE_CATALOG_SCOPES.global, PROFILE_CATALOG_COLLECTIONS.brands, brand.id),
      withServerSync(brand),
    );
    batch.set(
      doc(services.firestore, FIRESTORE_ROOT_COLLECTIONS.profileCatalog, PROFILE_CATALOG_SCOPES.global, PROFILE_CATALOG_COLLECTIONS.systems, system.id),
      withServerSync(system),
    );
    batch.set(
      doc(services.firestore, FIRESTORE_ROOT_COLLECTIONS.profileCatalog, PROFILE_CATALOG_SCOPES.global, PROFILE_CATALOG_COLLECTIONS.profileSources, source.id),
      withServerSync(source),
    );
    profiles.forEach((profile) => {
      batch.set(
        doc(services.firestore, FIRESTORE_ROOT_COLLECTIONS.profileCatalog, PROFILE_CATALOG_SCOPES.global, PROFILE_CATALOG_COLLECTIONS.profiles, profile.id),
        withServerSync(profile),
      );
    });
    dimensions.forEach((dimension) => {
      batch.set(
        doc(
          services.firestore,
          FIRESTORE_ROOT_COLLECTIONS.profileCatalog,
          PROFILE_CATALOG_SCOPES.global,
          PROFILE_CATALOG_COLLECTIONS.profileDimensions,
          dimension.id,
        ),
        withServerSync(dimension),
      );
    });
    await batch.commit();
    return true;
  } catch (error) {
    if (isPermissionError(error)) {
      throw new ProfileCatalogPermissionError();
    }
    logger.error('Demo profile catalog data save failed', error);
    return false;
  }
}

function createDemoBrand(now: string): ProfileCatalogBrand {
  return {
    id: 'legend-art-draft-brand',
    name: 'Legend Art Sistemi',
    normalizedName: normalizeSearchText('Legend Art Sistemi'),
    slug: createSlug('Legend Art Sistemi'),
    legalName: null,
    countryCode: null,
    websiteUrl: null,
    logoFileId: null,
    description: 'Usta malzeme listesi fotografina gore taslak kayit. Resmi katalogla dogrulanmadan uretimde kullanilmaz.',
    isActive: true,
    isTestData: true,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };
}

function createDemoSystem(brandId: string, now: string): ProfileCatalogSystem {
  return {
    id: 'legend-art-draft-system',
    brandId,
    name: 'Legend Art Taslak Seri',
    normalizedName: normalizeSearchText('Legend Art Taslak Seri'),
    systemCode: 'LEGEND-ART-DRAFT',
    slug: createSlug('Legend Art Taslak Seri'),
    systemType: 'WINDOW_DOOR',
    nominalSystemDepthMm: null,
    chamberCount: null,
    glazingMinMm: null,
    glazingMaxMm: null,
    gasketSystem: 'UNKNOWN',
    description: 'Fotoğraftaki malzeme listesine gore olusturulan taslak profil serisi.',
    releaseYear: null,
    discontinuedAt: null,
    isActive: true,
    verificationStatus: 'DRAFT',
    isTestData: true,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };
}

function createDemoSource(brandId: string, now: string): ProfileCatalogSource {
  return {
    id: 'legend-art-user-photo-source',
    sourceType: 'USER_PROVIDED_DOCUMENT',
    brandId,
    title: 'Usta malzeme listesi fotografi',
    documentCode: null,
    version: null,
    publicationDate: null,
    obtainedAt: now,
    url: null,
    fileId: null,
    supplierName: null,
    pageNumber: null,
    notes: 'Kullanici tarafindan paylasilan fotograf. Resmi katalog/föy degildir; uretimde kullanilamaz.',
    reliabilityLevel: 'UNVERIFIED',
    checksumSha256: null,
    isActive: true,
    isTestData: true,
    createdAt: now,
    updatedAt: now,
  };
}

function createDemoProfile(
  systemId: string,
  code: string,
  name: string,
  profileType: ProfileCatalogProfile['profileType'],
  now: string,
): ProfileCatalogProfile {
  return {
    id: `legend-art-draft-${normalizeProfileCode(code).toLocaleLowerCase('tr-TR')}`,
    systemId,
    manufacturerProfileCode: code,
    normalizedProfileCode: normalizeProfileCode(code),
    name,
    normalizedName: normalizeSearchText(name),
    shortName: null,
    description: 'Fotoğraftan girilen taslak profil kaydi. Teknik olcu kesinlestirilmedi.',
    profileType,
    profileSubType: null,
    materialType: 'PVC',
    usageType: 'MAIN',
    isStructural: profileType !== 'GLAZING_BEAD',
    isVisibleAfterAssembly: null,
    isActive: true,
    isDiscontinued: false,
    discontinuedAt: null,
    replacementProfileId: null,
    verificationStatus: 'DRAFT',
    productionUsageAllowed: false,
    calculationUsageAllowed: false,
    sourceCompletenessPercentage: 0,
    notes: 'Taslak kayittir; resmi katalogdan dogrulanmadan üretim hesaplarında kullanılamaz.',
    isTestData: true,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };
}

function createDemoDimension(profileId: string, sourceId: string, now: string): ProfileCatalogDimension {
  return {
    id: `${profileId}-dimension`,
    profileId,
    widthMm: null,
    heightMm: null,
    depthMm: null,
    faceWidthMm: null,
    installationDepthMm: null,
    rebateDepthMm: null,
    glazingRebateMm: null,
    visibleWidthMm: null,
    wallThicknessMinMm: null,
    wallThicknessMaxMm: null,
    chamberCount: null,
    weightKgPerMeter: null,
    areaMm2: null,
    perimeterMm: null,
    standardBarLengthMm: null,
    dimensionalToleranceMm: null,
    measurementNotes: 'Bilinmeyen teknik degerler null tutulur.',
    sourceId,
    verificationStatus: 'DRAFT',
    createdAt: now,
    updatedAt: now,
  };
}

function withServerSync<T extends object>(value: T): T & { syncedAt: unknown } {
  return {
    verificationStatus: 'verificationStatus' in value ? value.verificationStatus : 'DRAFT',
    ...value,
    syncedAt: serverTimestamp(),
  } as T & { syncedAt: unknown };
}

function parseDocs<T>(values: unknown[], schema: z.ZodType<T>): T[] {
  return values.flatMap((value) => {
    const parsed = schema.safeParse(value);
    if (!parsed.success) {
      logger.error('Profile catalog document invalid', parsed.error);
      return [];
    }
    return [parsed.data];
  });
}

async function getCatalogProfileById(profileId: string): Promise<ProfileCatalogProfile | null> {
  const services = getFirebaseServices();
  if (!services) {
    return null;
  }

  const snapshot = await getDoc(
    doc(
      services.firestore,
      FIRESTORE_ROOT_COLLECTIONS.profileCatalog,
      PROFILE_CATALOG_SCOPES.global,
      PROFILE_CATALOG_COLLECTIONS.profiles,
      profileId,
    ),
  );
  if (!snapshot.exists()) {
    return null;
  }

  const parsed = profileSchema.safeParse(snapshot.data());
  if (!parsed.success) {
    logger.error('Profile catalog profile document invalid', parsed.error);
    return null;
  }

  return parsed.data;
}

async function listCatalogProfilesBySystem(systemId: string): Promise<ProfileCatalogProfile[]> {
  const services = getFirebaseServices();
  if (!services) {
    return [];
  }

  const snapshots = await getDocs(
    query(
      collection(
        services.firestore,
        FIRESTORE_ROOT_COLLECTIONS.profileCatalog,
        PROFILE_CATALOG_SCOPES.global,
        PROFILE_CATALOG_COLLECTIONS.profiles,
      ),
      where('systemId', '==', systemId),
    ),
  );

  return parseDocs(snapshots.docs.map((snapshot) => snapshot.data()), profileSchema)
    .filter((profile) => profile.deletedAt === null && profile.isActive && profile.verificationStatus !== 'ARCHIVED');
}

function isPermissionError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: string }).code === 'permission-denied'
  );
}
