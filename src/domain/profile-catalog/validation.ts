import {
  CutRule,
  GlazingRule,
  ProcessingRule,
  ProfileCompatibility,
  ProfileCatalogBrand,
  ProfileCatalogDimension,
  ProfileCatalogProfile,
  ProfileCatalogSource,
  ProfileCatalogSystem,
  ReinforcementRule,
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
    | 'SELF_COMPATIBILITY_NOT_ALLOWED'
    | 'COMPATIBILITY_SYSTEM_REQUIRED'
    | 'DUPLICATE_COMPATIBILITY'
    | 'RULE_SYSTEM_REQUIRED'
    | 'RULE_SOURCE_REQUIRED'
    | 'INVALID_RULE_VALUE'
    | 'INVALID_RULE_RANGE'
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

export function createCompatibilityKey(compatibility: Pick<ProfileCompatibility, 'sourceProfileId' | 'targetProfileId' | 'compatibilityType'>): string {
  return `${compatibility.sourceProfileId}::${compatibility.targetProfileId}::${compatibility.compatibilityType}`;
}

export function validateProfileCompatibilityDraft(
  compatibility: ProfileCompatibility,
  existingKeys: Set<string> = new Set(),
): ProfileCatalogValidationIssue[] {
  const issues: ProfileCatalogValidationIssue[] = [];
  if (!compatibility.systemId.trim()) {
    issues.push({ code: 'COMPATIBILITY_SYSTEM_REQUIRED', message: 'Uyumluluk kaydi sistem ile iliskili olmalidir.', field: 'systemId' });
  }
  if (compatibility.sourceProfileId === compatibility.targetProfileId) {
    issues.push({ code: 'SELF_COMPATIBILITY_NOT_ALLOWED', message: 'Bir profil kendisiyle uyumlu olarak tanimlanamaz.', field: 'targetProfileId' });
  }
  if (existingKeys.has(createCompatibilityKey(compatibility))) {
    issues.push({ code: 'DUPLICATE_COMPATIBILITY', message: 'Ayni profil uyumluluk iliskisi ikinci kez kaydedilemez.', field: 'compatibilityType' });
  }
  if (compatibility.verificationStatus === 'VERIFIED' && !compatibility.sourceId) {
    issues.push({ code: 'RULE_SOURCE_REQUIRED', message: 'Dogrulanmis uyumluluk kaydi kaynak belgesine bagli olmalidir.', field: 'sourceId' });
  }
  return issues;
}

export function validateCutRuleDraft(rule: CutRule): ProfileCatalogValidationIssue[] {
  const issues: ProfileCatalogValidationIssue[] = [];
  if (!rule.systemId.trim()) {
    issues.push({ code: 'RULE_SYSTEM_REQUIRED', message: 'Kesim kurali sistem ile iliskili olmalidir.', field: 'systemId' });
  }
  if (rule.valueMm < 0) {
    issues.push({ code: 'INVALID_RULE_VALUE', message: 'Kesim kuralinda deger negatif olamaz; islem ADD/SUBTRACT ile belirlenir.', field: 'valueMm' });
  }
  if (rule.verificationStatus === 'VERIFIED' && !rule.sourceId) {
    issues.push({ code: 'RULE_SOURCE_REQUIRED', message: 'Dogrulanmis kesim kurali kaynak belgesine bagli olmalidir.', field: 'sourceId' });
  }
  return issues;
}

export function validateReinforcementRuleDraft(rule: ReinforcementRule): ProfileCatalogValidationIssue[] {
  const issues: ProfileCatalogValidationIssue[] = [];
  if (!rule.systemId.trim()) {
    issues.push({ code: 'RULE_SYSTEM_REQUIRED', message: 'Destek saci kurali sistem ile iliskili olmalidir.', field: 'systemId' });
  }
  if (rule.offsetMm !== null && rule.offsetMm < 0) {
    issues.push({ code: 'INVALID_RULE_VALUE', message: 'Destek saci offset degeri negatif olamaz; hesap tipi ile yorumlanir.', field: 'offsetMm' });
  }
  if (rule.fixedLengthMm !== null && rule.fixedLengthMm <= 0) {
    issues.push({ code: 'INVALID_RULE_VALUE', message: 'Sabit destek saci boyu 0 veya negatif olamaz.', field: 'fixedLengthMm' });
  }
  if (rule.verificationStatus === 'VERIFIED' && !rule.sourceId) {
    issues.push({ code: 'RULE_SOURCE_REQUIRED', message: 'Dogrulanmis destek saci kurali kaynak belgesine bagli olmalidir.', field: 'sourceId' });
  }
  return issues;
}

export function validateGlazingRuleDraft(rule: GlazingRule): ProfileCatalogValidationIssue[] {
  const issues: ProfileCatalogValidationIssue[] = [];
  if (!rule.systemId.trim()) {
    issues.push({ code: 'RULE_SYSTEM_REQUIRED', message: 'Cam kuralı sistem ile iliskili olmalidir.', field: 'systemId' });
  }
  if (rule.minGlassThicknessMm !== null && rule.minGlassThicknessMm <= 0) {
    issues.push({ code: 'INVALID_RULE_VALUE', message: 'Minimum cam kalinligi bilinmiyorsa null kalmali, 0 girilmemelidir.', field: 'minGlassThicknessMm' });
  }
  if (rule.maxGlassThicknessMm !== null && rule.maxGlassThicknessMm <= 0) {
    issues.push({ code: 'INVALID_RULE_VALUE', message: 'Maksimum cam kalinligi bilinmiyorsa null kalmali, 0 girilmemelidir.', field: 'maxGlassThicknessMm' });
  }
  if (
    rule.minGlassThicknessMm !== null &&
    rule.maxGlassThicknessMm !== null &&
    rule.minGlassThicknessMm > rule.maxGlassThicknessMm
  ) {
    issues.push({ code: 'INVALID_RULE_RANGE', message: 'Minimum cam kalinligi maksimumdan buyuk olamaz.', field: 'minGlassThicknessMm' });
  }
  if (rule.verificationStatus === 'VERIFIED' && !rule.sourceId) {
    issues.push({ code: 'RULE_SOURCE_REQUIRED', message: 'Dogrulanmis cam kurali kaynak belgesine bagli olmalidir.', field: 'sourceId' });
  }
  return issues;
}

export function validateProcessingRuleDraft(rule: ProcessingRule): ProfileCatalogValidationIssue[] {
  const issues: ProfileCatalogValidationIssue[] = [];
  if (!rule.systemId.trim()) {
    issues.push({ code: 'RULE_SYSTEM_REQUIRED', message: 'Isleme kurali sistem ile iliskili olmalidir.', field: 'systemId' });
  }
  if (rule.minWidthMm !== null && rule.minWidthMm < 0) {
    issues.push({ code: 'INVALID_RULE_VALUE', message: 'Minimum genislik negatif olamaz.', field: 'minWidthMm' });
  }
  if (rule.maxWidthMm !== null && rule.maxWidthMm < 0) {
    issues.push({ code: 'INVALID_RULE_VALUE', message: 'Maksimum genislik negatif olamaz.', field: 'maxWidthMm' });
  }
  if (rule.minWidthMm !== null && rule.maxWidthMm !== null && rule.minWidthMm > rule.maxWidthMm) {
    issues.push({ code: 'INVALID_RULE_RANGE', message: 'Minimum genislik maksimumdan buyuk olamaz.', field: 'minWidthMm' });
  }
  if (rule.holeCount !== null && rule.holeCount <= 0) {
    issues.push({ code: 'INVALID_RULE_VALUE', message: 'Delik adedi bilinmiyorsa null kalmali, girildiyse 0 veya negatif olamaz.', field: 'holeCount' });
  }
  if (rule.verificationStatus === 'VERIFIED' && !rule.sourceId) {
    issues.push({ code: 'RULE_SOURCE_REQUIRED', message: 'Dogrulanmis isleme kurali kaynak belgesine bagli olmalidir.', field: 'sourceId' });
  }
  return issues;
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
