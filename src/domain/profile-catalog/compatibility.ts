import {
  ProfileCatalogProfile,
  ProfileCatalogProfileType,
  ProfileCatalogRecordStatus,
  ProfileCatalogRuleVerificationStatus,
  ProfileCompatibility,
  ProfileCompatibilityType,
} from './types';

export type ProfileCompatibilityErrorCode =
  | 'SELF_REFERENCE'
  | 'DUPLICATE_COMPATIBILITY'
  | 'PROFILE_NOT_FOUND'
  | 'SYSTEM_MISMATCH'
  | 'PROFILE_TYPE_MISMATCH'
  | 'ARCHIVED_PROFILE'
  | 'PERMISSION_DENIED'
  | 'INVALID_INPUT';

export class ProfileCompatibilityError extends Error {
  constructor(
    readonly code: ProfileCompatibilityErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'ProfileCompatibilityError';
  }
}

export type CreateProfileCompatibilityInput = {
  systemId: string;
  sourceProfileId: string;
  targetProfileId: string;
  compatibilityType: ProfileCompatibilityType;
  sourceId?: string | null | undefined;
  sourcePage?: number | null | undefined;
  verificationStatus?: ProfileCatalogRuleVerificationStatus | undefined;
  status?: ProfileCatalogRecordStatus | undefined;
  isTestData?: boolean | undefined;
};

export type ProfileCompatibilityValidationContext = {
  sourceProfile: Pick<ProfileCatalogProfile, 'id' | 'systemId' | 'profileType' | 'isActive' | 'deletedAt' | 'verificationStatus'> | null;
  targetProfile: Pick<ProfileCatalogProfile, 'id' | 'systemId' | 'profileType' | 'isActive' | 'deletedAt' | 'verificationStatus'> | null;
  existingCompatibility?: ProfileCompatibility | null | undefined;
};

export type CompatibleProfileResult = {
  compatibility: ProfileCompatibility;
  profile: ProfileCatalogProfile;
};

export const profileCompatibilityTypeLabels: Record<ProfileCompatibilityType, string> = {
  FRAME: 'Kasa',
  SASH: 'Kanat',
  DOOR_SASH: 'Kapi Kanadi',
  MULLION: 'Orta Kayit',
  GLAZING_BEAD: 'Cam Citasi',
  REINFORCEMENT: 'Destek Saci',
  TRIM: 'Pervaz',
  ADAPTER: 'Adaptor',
  CONNECTOR: 'Baglanti Profili',
  OTHER: 'Diger',
};

const targetProfileTypeMap: Record<ProfileCompatibilityType, ProfileCatalogProfileType[]> = {
  FRAME: ['FRAME'],
  SASH: ['SASH'],
  DOOR_SASH: ['DOOR_SASH'],
  MULLION: ['MULLION', 'TRANSOM'],
  GLAZING_BEAD: ['GLAZING_BEAD'],
  REINFORCEMENT: ['SUPPORT_PROFILE'],
  TRIM: ['COVER_PROFILE', 'SILL', 'DRIP_PROFILE'],
  ADAPTER: ['ADAPTER', 'EXTENSION'],
  CONNECTOR: ['CONNECTOR', 'COUPLING_PROFILE', 'CORNER_PROFILE'],
  OTHER: ['OTHER', 'AUXILIARY_PROFILE', 'DECORATIVE_PROFILE'],
};

export function createProfileCompatibilityId(input: Pick<CreateProfileCompatibilityInput, 'systemId' | 'sourceProfileId' | 'targetProfileId' | 'compatibilityType'>): string {
  return [
    input.systemId,
    input.sourceProfileId,
    input.targetProfileId,
    input.compatibilityType,
  ].map(normalizeDocumentIdSegment).join('__');
}

export function buildProfileCompatibility(
  input: CreateProfileCompatibilityInput,
  now: string,
): ProfileCompatibility {
  return {
    id: createProfileCompatibilityId(input),
    systemId: input.systemId,
    sourceProfileId: input.sourceProfileId,
    targetProfileId: input.targetProfileId,
    compatibilityType: input.compatibilityType,
    sourceId: input.sourceId ?? null,
    sourcePage: input.sourcePage ?? null,
    verificationStatus: input.verificationStatus ?? 'DRAFT',
    status: input.status ?? 'ACTIVE',
    isTestData: input.isTestData ?? false,
    createdAt: now,
    updatedAt: now,
  };
}

export function assertCanCreateProfileCompatibility(
  input: CreateProfileCompatibilityInput,
  context: ProfileCompatibilityValidationContext,
): void {
  if (!input.systemId.trim() || !input.sourceProfileId.trim() || !input.targetProfileId.trim()) {
    throw new ProfileCompatibilityError('INVALID_INPUT', 'Profil uyumlulugu icin sistem, kaynak profil ve hedef profil zorunludur.');
  }

  if (input.sourceProfileId === input.targetProfileId) {
    throw new ProfileCompatibilityError('SELF_REFERENCE', 'Bir profil kendisiyle uyumlu olarak baglanamaz.');
  }

  if (!context.sourceProfile || !context.targetProfile) {
    throw new ProfileCompatibilityError('PROFILE_NOT_FOUND', 'Kaynak veya hedef profil katalogda bulunamadi.');
  }

  if (isArchivedProfile(context.sourceProfile) || isArchivedProfile(context.targetProfile)) {
    throw new ProfileCompatibilityError('ARCHIVED_PROFILE', 'Pasif veya arsivlenmis profiller icin yeni uyumluluk kurulamaz.');
  }

  if (
    context.sourceProfile.systemId !== input.systemId ||
    context.targetProfile.systemId !== input.systemId ||
    context.sourceProfile.systemId !== context.targetProfile.systemId
  ) {
    throw new ProfileCompatibilityError(
      'SYSTEM_MISMATCH',
      'Farkli profil sistemlerindeki parcalar dogrudan uyumlu olarak baglanamaz.',
    );
  }

  if (context.existingCompatibility && context.existingCompatibility.status !== 'ARCHIVED') {
    throw new ProfileCompatibilityError('DUPLICATE_COMPATIBILITY', 'Bu profil uyumluluk iliskisi zaten kayitli.');
  }

  const allowedTargetTypes = targetProfileTypeMap[input.compatibilityType];
  const targetProfileType = context.targetProfile.profileType;
  if (targetProfileType && allowedTargetTypes.length > 0 && !allowedTargetTypes.includes(targetProfileType)) {
    throw new ProfileCompatibilityError(
      'PROFILE_TYPE_MISMATCH',
      `Secilen hedef profil ${profileCompatibilityTypeLabels[input.compatibilityType]} tipiyle uyumlu degil.`,
    );
  }
}

export function getCompatibleProfileResults(
  compatibilities: ProfileCompatibility[],
  profiles: ProfileCatalogProfile[],
  input: {
    systemId: string;
    sourceProfileId: string;
    compatibilityType?: ProfileCompatibilityType | undefined;
  },
): CompatibleProfileResult[] {
  const profilesById = new Map(profiles.map((profile) => [profile.id, profile]));
  return compatibilities
    .filter((compatibility) => compatibility.status === 'ACTIVE')
    .filter((compatibility) => compatibility.systemId === input.systemId)
    .filter((compatibility) => compatibility.sourceProfileId === input.sourceProfileId)
    .filter((compatibility) => !input.compatibilityType || compatibility.compatibilityType === input.compatibilityType)
    .flatMap((compatibility) => {
      const profile = profilesById.get(compatibility.targetProfileId);
      return profile && !isArchivedProfile(profile) ? [{ compatibility, profile }] : [];
    });
}

export function isArchivedProfile(
  profile: Pick<ProfileCatalogProfile, 'isActive' | 'deletedAt' | 'verificationStatus'>,
): boolean {
  return !profile.isActive || profile.deletedAt !== null || profile.verificationStatus === 'ARCHIVED';
}

function normalizeDocumentIdSegment(value: string): string {
  return value.trim().replace(/[^A-Za-z0-9_-]+/g, '_');
}
