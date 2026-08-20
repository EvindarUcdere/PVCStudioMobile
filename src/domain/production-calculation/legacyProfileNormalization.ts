import { ProductionProfileSystem, ProfileSystemTechnicalValues, TechnicalValue } from './types';

type LegacyProfileWrapper = {
  updatedAt?: string | undefined;
};

export function normalizeLegacyProductionProfileSystem(
  rawValue: unknown,
  wrapper?: LegacyProfileWrapper,
): unknown {
  if (!rawValue || typeof rawValue !== 'object' || Array.isArray(rawValue)) {
    return rawValue;
  }

  const raw = rawValue as Record<string, unknown>;
  const now = new Date().toISOString();
  const stockCode = firstString(raw.stockCode, raw.frameProfileCode, raw.code, raw.profileCode, raw.manufacturerCode);
  const displayName = firstString(raw.displayName, raw.name, raw.profileName, raw.seriesName, stockCode) ?? 'Legacy Profil';
  const brand = firstString(raw.brand, raw.manufacturer, raw.sourceManufacturer) ?? 'Legacy';
  const seriesName = firstString(raw.seriesName, raw.series, raw.systemName, raw.profileSystemName) ?? 'Legacy';

  return {
    ...raw,
    id: firstString(raw.id, stockCode, displayName) ?? 'legacy-profile',
    companyId: firstString(raw.companyId) ?? 'legacy-company',
    catalogProfileId: raw.catalogProfileId ?? null,
    stockCode,
    manufacturerCode: raw.manufacturerCode ?? null,
    displayName,
    brand,
    seriesName,
    version: firstString(raw.version) ?? '1.0.0-legacy',
    profileType: normalizeProfileType(raw.profileType),
    materialType: normalizeMaterialType(raw.materialType),
    color: raw.color ?? null,
    status: normalizeStatus(raw.status),
    verificationStatus: normalizeVerificationStatus(raw.verificationStatus),
    sourceReferences: Array.isArray(raw.sourceReferences) ? raw.sourceReferences : [],
    profileCatalog: Array.isArray(raw.profileCatalog) ? raw.profileCatalog : [],
    frameProfileCode: stockCode ?? 'LEGACY-PROFILE',
    sectionImageUrl: raw.sectionImageUrl ?? null,
    technicalSourceType: normalizeTechnicalSourceType(raw.technicalSourceType),
    technicalSourceUrl: raw.technicalSourceUrl ?? null,
    technicalSourcePage: raw.technicalSourcePage ?? null,
    technicalSourceNote: raw.technicalSourceNote ?? 'Legacy read compatibility fallback',
    weldingAllowanceMode: normalizeWeldingAllowanceMode(raw.weldingAllowanceMode),
    technicalValues: normalizeLegacyTechnicalValues(raw.technicalValues),
    cuttingRules: Array.isArray(raw.cuttingRules) ? raw.cuttingRules : [],
    companyProductionRules: Array.isArray(raw.companyProductionRules)
      ? raw.companyProductionRules.map((rule) => normalizeLegacyCompanyProductionRule(rule, {
          companyId: firstString(raw.companyId) ?? 'legacy-company',
          productionProfileSystemId: firstString(raw.id, stockCode, displayName) ?? 'legacy-profile',
          now,
        }))
      : [],
    companyCompatibilities: Array.isArray(raw.companyCompatibilities) ? raw.companyCompatibilities : [],
    createdAt: firstString(raw.createdAt, wrapper?.updatedAt) ?? now,
    updatedAt: firstString(raw.updatedAt, wrapper?.updatedAt) ?? now,
  };
}

export function getStringField(value: unknown, key: string): string | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return undefined;
  }

  return firstString((value as Record<string, unknown>)[key]);
}

function normalizeLegacyTechnicalValues(value: unknown): ProfileSystemTechnicalValues {
  const input = value && typeof value === 'object' && !Array.isArray(value) ? (value as Partial<ProfileSystemTechnicalValues>) : {};

  return {
    stockLengthMm: normalizeTechnicalValue(input.stockLengthMm, 'MM'),
    horizontalFrameAdjustmentMm: normalizeTechnicalValue(input.horizontalFrameAdjustmentMm, 'MM'),
    verticalFrameAdjustmentMm: normalizeTechnicalValue(input.verticalFrameAdjustmentMm, 'MM'),
    horizontalCutAngleDeg: normalizeTechnicalValue(input.horizontalCutAngleDeg, 'DEGREE'),
    verticalCutAngleDeg: normalizeTechnicalValue(input.verticalCutAngleDeg, 'DEGREE'),
    sawKerfMm: normalizeTechnicalValue(input.sawKerfMm, 'MM'),
    startTrimMm: normalizeTechnicalValue(input.startTrimMm, 'MM'),
    endTrimMm: normalizeTechnicalValue(input.endTrimMm, 'MM'),
    weldingAllowanceMmPerEnd: normalizeTechnicalValue(input.weldingAllowanceMmPerEnd, 'MM'),
    ...(input.fixedGlassDeductionLeftMm ? { fixedGlassDeductionLeftMm: input.fixedGlassDeductionLeftMm } : {}),
    ...(input.fixedGlassDeductionRightMm ? { fixedGlassDeductionRightMm: input.fixedGlassDeductionRightMm } : {}),
    ...(input.fixedGlassDeductionTopMm ? { fixedGlassDeductionTopMm: input.fixedGlassDeductionTopMm } : {}),
    ...(input.fixedGlassDeductionBottomMm ? { fixedGlassDeductionBottomMm: input.fixedGlassDeductionBottomMm } : {}),
    ...(input.glazingBeadHorizontalDeductionMm ? { glazingBeadHorizontalDeductionMm: input.glazingBeadHorizontalDeductionMm } : {}),
    ...(input.glazingBeadVerticalDeductionMm ? { glazingBeadVerticalDeductionMm: input.glazingBeadVerticalDeductionMm } : {}),
    ...(input.steelFrameDeductionMm ? { steelFrameDeductionMm: input.steelFrameDeductionMm } : {}),
    ...(input.steelSashDeductionMm ? { steelSashDeductionMm: input.steelSashDeductionMm } : {}),
    ...(input.mullionDeductionMm ? { mullionDeductionMm: input.mullionDeductionMm } : {}),
    ...(input.transomDeductionMm ? { transomDeductionMm: input.transomDeductionMm } : {}),
    ...(input.cuttingWastePercent ? { cuttingWastePercent: input.cuttingWastePercent } : {}),
    ...(input.screwCountPerWindow ? { screwCountPerWindow: input.screwCountPerWindow } : {}),
    ...(input.sectionWidthMm ? { sectionWidthMm: input.sectionWidthMm } : {}),
    ...(input.sectionHeightMm ? { sectionHeightMm: input.sectionHeightMm } : {}),
    ...(input.wallThicknessMm ? { wallThicknessMm: input.wallThicknessMm } : {}),
    ...(input.materialThicknessMm ? { materialThicknessMm: input.materialThicknessMm } : {}),
    ...(input.weightKgPerMeter ? { weightKgPerMeter: input.weightKgPerMeter } : {}),
    ...(input.glassMinMm ? { glassMinMm: input.glassMinMm } : {}),
    ...(input.glassMaxMm ? { glassMaxMm: input.glassMaxMm } : {}),
  };
}

function normalizeTechnicalValue(value: TechnicalValue | undefined, unit: TechnicalValue['unit']): TechnicalValue {
  if (value && Number.isFinite(value.value)) {
    return value;
  }

  return {
    value: 0,
    unit,
    status: 'DRAFT',
    source: 'LEGACY_READ_COMPAT',
    note: 'Eski kayitta bu zorunlu teknik alan yoktu; uretimde kullanmadan once dogrulayin.',
  };
}

function normalizeLegacyCompanyProductionRule(
  value: unknown,
  context: { companyId: string; productionProfileSystemId: string; now: string },
): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return value;
  }

  const raw = value as Record<string, unknown>;
  const valueMm = typeof raw.valueMm === 'number' && Number.isFinite(raw.valueMm) && raw.valueMm >= 0 ? raw.valueMm : 0;
  return {
    ...raw,
    id: firstString(raw.id) ?? `legacy-rule-${context.productionProfileSystemId}`,
    companyId: firstString(raw.companyId) ?? context.companyId,
    productionProfileSystemId: firstString(raw.productionProfileSystemId) ?? context.productionProfileSystemId,
    ruleType: normalizeCompanyRuleType(raw.ruleType),
    resultProfileType: normalizeProfileType(raw.resultProfileType),
    resultProfileId: raw.resultProfileId ?? null,
    sourceProfileId: raw.sourceProfileId ?? null,
    targetProfileId: raw.targetProfileId ?? null,
    referenceContext: normalizeReferenceContext(raw.referenceContext),
    operation: raw.operation === 'ADD' ? 'ADD' : 'SUBTRACT',
    valueMm,
    sourceType: normalizeCompanyRuleSourceType(raw.sourceType),
    verificationStatus: normalizeCompanyRuleVerificationStatus(raw.verificationStatus),
    status: normalizeCompanyRuleStatus(raw.status),
    note: raw.note ?? null,
    createdAt: firstString(raw.createdAt) ?? context.now,
    updatedAt: firstString(raw.updatedAt) ?? context.now,
  };
}

function firstString(...values: unknown[]): string | undefined {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }

    if (typeof value === 'number' && Number.isFinite(value)) {
      return String(value);
    }
  }

  return undefined;
}

function normalizeStatus(value: unknown): ProductionProfileSystem['status'] {
  return value === 'VERIFIED' || value === 'ARCHIVED' ? value : 'DRAFT';
}

function normalizeVerificationStatus(value: unknown): ProductionProfileSystem['verificationStatus'] {
  return value === 'verified_official' ||
    value === 'verified_catalog' ||
    value === 'verified_distributor' ||
    value === 'measured'
    ? value
    : 'draft';
}

function normalizeWeldingAllowanceMode(value: unknown): ProductionProfileSystem['weldingAllowanceMode'] {
  return value === 'ADD_TO_CUT_LENGTH' || value === 'NOT_APPLICABLE' ? value : 'INCLUDED_BY_MACHINE';
}

function normalizeProfileType(value: unknown): ProductionProfileSystem['profileType'] {
  return value === 'CASE' ||
    value === 'SASH' ||
    value === 'DOOR_SASH' ||
    value === 'MULLION' ||
    value === 'GLAZING_BEAD' ||
    value === 'TRIM' ||
    value === 'REINFORCEMENT' ||
    value === 'ADAPTER' ||
    value === 'CONNECTOR' ||
    value === 'OTHER'
    ? value
    : 'CASE';
}

function normalizeMaterialType(value: unknown): ProductionProfileSystem['materialType'] {
  return value === 'PVC' || value === 'STEEL' || value === 'ALUMINUM' || value === 'OTHER' ? value : null;
}

function normalizeTechnicalSourceType(value: unknown): ProductionProfileSystem['technicalSourceType'] {
  return value === 'OFFICIAL_CATALOG' ||
    value === 'WORKSHOP_VERIFIED' ||
    value === 'MANUAL' ||
    value === 'LEGACY_CATALOG' ||
    value === 'LEGACY'
    ? value
    : 'LEGACY';
}

function normalizeCompanyRuleType(value: unknown): string {
  return value === 'CUT' ||
    value === 'REINFORCEMENT' ||
    value === 'GLAZING' ||
    value === 'ACCESSORY' ||
    value === 'PROCESSING'
    ? value
    : 'CUT';
}

function normalizeReferenceContext(value: unknown): string {
  return value === 'OUTER_DIMENSION' ||
    value === 'INNER_OPENING' ||
    value === 'FRAME' ||
    value === 'SASH' ||
    value === 'DOOR_SASH' ||
    value === 'MULLION' ||
    value === 'GLASS_OPENING' ||
    value === 'PROFILE_LENGTH' ||
    value === 'OTHER'
    ? value
    : 'OTHER';
}

function normalizeCompanyRuleSourceType(value: unknown): string {
  return value === 'MANUAL' ||
    value === 'WORKSHOP_VERIFIED' ||
    value === 'OFFICIAL_CATALOG_REFERENCE' ||
    value === 'LEGACY'
    ? value
    : 'LEGACY';
}

function normalizeCompanyRuleVerificationStatus(value: unknown): string {
  return value === 'VERIFIED' || value === 'LEGACY' ? value : 'DRAFT';
}

function normalizeCompanyRuleStatus(value: unknown): string {
  return value === 'INACTIVE' || value === 'ARCHIVED' ? value : 'ACTIVE';
}
