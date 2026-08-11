import {
  ProfileCatalogBrand,
  ProfileCatalogDimension,
  ProfileCatalogProfile,
  ProfileCatalogSource,
  ProfileCatalogSystem,
} from './types';

export type ProfileCatalogValidationIssue = {
  code:
    | 'BRAND_NAME_REQUIRED'
    | 'SYSTEM_NAME_REQUIRED'
    | 'SYSTEM_BRAND_REQUIRED'
    | 'PROFILE_SYSTEM_REQUIRED'
    | 'PROFILE_CODE_REQUIRED'
    | 'PROFILE_NAME_REQUIRED'
    | 'INVALID_DIMENSION'
    | 'INVALID_SOURCE_COMPLETENESS'
    | 'VERIFIED_SOURCE_REQUIRED'
    | 'VERIFIED_DIMENSION_SOURCE_REQUIRED'
    | 'PRODUCTION_USAGE_NOT_ALLOWED';
  message: string;
  field?: string;
};

export function normalizeSearchText(value: string): string {
  return value
    .trim()
    .toLocaleLowerCase('tr-TR')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[ıİ]/g, 'i')
    .replace(/[ğĞ]/g, 'g')
    .replace(/[üÜ]/g, 'u')
    .replace(/[şŞ]/g, 's')
    .replace(/[öÖ]/g, 'o')
    .replace(/[çÇ]/g, 'c')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function normalizeProfileCode(value: string): string {
  return value
    .trim()
    .toLocaleUpperCase('tr-TR')
    .replace(/[İ]/g, 'I')
    .replace(/[^A-Z0-9]+/g, '');
}

export function createSlug(value: string): string {
  return normalizeSearchText(value);
}

export function validateBrandDraft(brand: ProfileCatalogBrand): ProfileCatalogValidationIssue[] {
  return brand.name.trim()
    ? []
    : [{ code: 'BRAND_NAME_REQUIRED', message: 'Marka adı zorunludur.', field: 'name' }];
}

export function validateSystemDraft(system: ProfileCatalogSystem): ProfileCatalogValidationIssue[] {
  const issues: ProfileCatalogValidationIssue[] = [];
  if (!system.brandId.trim()) {
    issues.push({ code: 'SYSTEM_BRAND_REQUIRED', message: 'Profil sistemi marka ile ilişkili olmalıdır.', field: 'brandId' });
  }
  if (!system.name.trim()) {
    issues.push({ code: 'SYSTEM_NAME_REQUIRED', message: 'Profil sistemi adı zorunludur.', field: 'name' });
  }
  return issues;
}

export function validateProfileDraft(profile: ProfileCatalogProfile): ProfileCatalogValidationIssue[] {
  const issues: ProfileCatalogValidationIssue[] = [];
  if (!profile.systemId.trim()) {
    issues.push({ code: 'PROFILE_SYSTEM_REQUIRED', message: 'Profil bir sistem/seri ile ilişkili olmalıdır.', field: 'systemId' });
  }
  if (!profile.manufacturerProfileCode.trim()) {
    issues.push({ code: 'PROFILE_CODE_REQUIRED', message: 'Profil kodu zorunludur.', field: 'manufacturerProfileCode' });
  }
  if (!profile.name.trim()) {
    issues.push({ code: 'PROFILE_NAME_REQUIRED', message: 'Profil adı zorunludur.', field: 'name' });
  }
  if (profile.sourceCompletenessPercentage < 0 || profile.sourceCompletenessPercentage > 100) {
    issues.push({
      code: 'INVALID_SOURCE_COMPLETENESS',
      message: 'Kaynak tamlık oranı 0 ile 100 arasında olmalıdır.',
      field: 'sourceCompletenessPercentage',
    });
  }
  return issues;
}

export function validateDimensionDraft(dimension: ProfileCatalogDimension): ProfileCatalogValidationIssue[] {
  const dimensionFields: (keyof ProfileCatalogDimension)[] = [
    'widthMm',
    'heightMm',
    'depthMm',
    'faceWidthMm',
    'installationDepthMm',
    'rebateDepthMm',
    'glazingRebateMm',
    'visibleWidthMm',
    'wallThicknessMinMm',
    'wallThicknessMaxMm',
    'weightKgPerMeter',
    'areaMm2',
    'perimeterMm',
    'standardBarLengthMm',
    'dimensionalToleranceMm',
  ];

  return dimensionFields.flatMap((field) => {
    const value = dimension[field];
    return typeof value === 'number' && value <= 0
      ? [{
          code: 'INVALID_DIMENSION' as const,
          message: 'Teknik ölçü bilinmiyorsa boş bırakılmalı; 0 veya negatif değer kullanılamaz.',
          field,
        }]
      : [];
  });
}

export function validateProfileForProduction(
  profile: ProfileCatalogProfile,
  dimension: ProfileCatalogDimension | null,
  source: ProfileCatalogSource | null,
): ProfileCatalogValidationIssue[] {
  const issues: ProfileCatalogValidationIssue[] = [];

  if (!profile.productionUsageAllowed || profile.verificationStatus !== 'VERIFIED') {
    issues.push({
      code: 'PRODUCTION_USAGE_NOT_ALLOWED',
      message: 'Profil doğrulanmadan üretim hesabında kullanılamaz.',
      field: 'productionUsageAllowed',
    });
  }

  if (!source || source.reliabilityLevel === 'UNVERIFIED') {
    issues.push({
      code: 'VERIFIED_SOURCE_REQUIRED',
      message: 'Üretimde kullanılacak profil güvenilir bir kaynağa bağlı olmalıdır.',
      field: 'sourceId',
    });
  }

  if (!dimension || dimension.verificationStatus !== 'VERIFIED' || !dimension.sourceId) {
    issues.push({
      code: 'VERIFIED_DIMENSION_SOURCE_REQUIRED',
      message: 'Üretimde kullanılacak profilin doğrulanmış ölçü kaydı ve kaynağı olmalıdır.',
      field: 'dimension',
    });
  }

  return issues;
}
