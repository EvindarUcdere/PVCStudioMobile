import {
  CompanyProductionRuleSourceType,
  CompanyProductionRuleStatus,
  CompanyProductionRuleVerificationStatus,
  GlazingContext,
  ProductionProfileSystem,
} from './types';

export type { GlazingContext } from './types';

export type GlazingRuleOperation = 'ADD' | 'SUBTRACT';

export type GlazingRuleSource = 'COMPANY' | 'VERIFIED_GLOBAL' | 'LEGACY';

export type CalculatedGlassStatus = 'SUCCESS' | 'MISSING_GLAZING_RULE' | 'INVALID_GLASS_SIZE';

export type GlazingCalculationOverallStatus = 'COMPLETE' | 'PARTIAL' | 'BLOCKED';

export type GlazingCompatibilityStatus =
  | 'COMPATIBLE'
  | 'GLASS_THICKNESS_INCOMPATIBLE'
  | 'UNKNOWN_COMPATIBILITY';

export type CompanyGlazingRule = {
  id: string;
  companyId: string;
  productionProfileSystemId: string;
  targetContext: GlazingContext;
  profileId?: string | null | undefined;
  glazingBeadProfileId?: string | null | undefined;
  widthOperation: GlazingRuleOperation;
  widthValueMm: number;
  heightOperation: GlazingRuleOperation;
  heightValueMm: number;
  sourceType: CompanyProductionRuleSourceType;
  verificationStatus: CompanyProductionRuleVerificationStatus;
  status: CompanyProductionRuleStatus;
  note?: string | null | undefined;
  createdAt: string;
  updatedAt: string;
};

export type GlazingOpening = {
  openingId: string;
  moduleId?: string | undefined;
  context: GlazingContext;
  widthMm: number;
  heightMm: number;
  frameProfileId?: string | null | undefined;
  sashProfileId?: string | null | undefined;
  mullionProfileIds?: string[] | undefined;
  glazingBeadProfileId?: string | null | undefined;
  glassThicknessMm?: number | undefined;
  glassType?: string | undefined;
};

export type GlazingRuleTrace = {
  ruleId: string;
  source: GlazingRuleSource;
  widthOperation: GlazingRuleOperation;
  widthValueMm: number;
  heightOperation: GlazingRuleOperation;
  heightValueMm: number;
  verificationStatus?: CompanyProductionRuleVerificationStatus | undefined;
};

export type CalculatedGlassResult =
  | {
      status: 'SUCCESS';
      openingId: string;
      moduleId?: string | undefined;
      glazingContext: GlazingContext;
      referenceWidthMm: number;
      referenceHeightMm: number;
      glassWidthMm: number;
      glassHeightMm: number;
      glassThicknessMm?: number | undefined;
      glassType?: string | undefined;
      ruleTrace: GlazingRuleTrace;
      compatibilityStatus?: GlazingCompatibilityStatus | undefined;
    }
  | {
      status: 'MISSING_GLAZING_RULE' | 'INVALID_GLASS_SIZE';
      openingId: string;
      moduleId?: string | undefined;
      glazingContext: GlazingContext;
      referenceWidthMm: number;
      referenceHeightMm: number;
      glassThicknessMm?: number | undefined;
      glassType?: string | undefined;
      errors: GlazingCalculationIssue[];
    };

export type GlazingCalculationIssue = {
  code: CalculatedGlassStatus | 'INVALID_GLAZING_RULE' | 'GLASS_THICKNESS_INCOMPATIBLE';
  message: string;
  openingId?: string | undefined;
  ruleId?: string | undefined;
};

export type GlazingCalculationResult = {
  results: CalculatedGlassResult[];
  overallStatus: GlazingCalculationOverallStatus;
  bomRows: GlassBomRow[];
  issues: GlazingCalculationIssue[];
};

export type GlassBomRow = {
  glassType?: string | undefined;
  thicknessMm?: number | undefined;
  widthMm: number;
  heightMm: number;
  quantity: number;
  sourceOpeningIds: string[];
  status: 'SUCCESS';
};

export type ApplyGlazingRuleInput = {
  openingWidthMm: number;
  openingHeightMm: number;
  rule: CompanyGlazingRule;
};

export type ResolveGlazingRuleInput = {
  companyId: string;
  productionProfileSystemId: string;
  opening: GlazingOpening;
  companyRules?: CompanyGlazingRule[] | undefined;
  verifiedGlobalRules?: CompanyGlazingRule[] | undefined;
  legacyRules?: CompanyGlazingRule[] | undefined;
};

export type ResolvedGlazingRule =
  | {
      status: 'FOUND';
      source: GlazingRuleSource;
      rule: CompanyGlazingRule;
    }
  | {
      status: 'MISSING';
      code: 'MISSING_GLAZING_RULE';
      targetContext: GlazingContext;
      productionProfileSystemId: string;
    };

export function applyGlazingRule({
  openingWidthMm,
  openingHeightMm,
  rule,
}: ApplyGlazingRuleInput): CalculatedGlassResult {
  const invalidRuleIssue = validateGlazingRule(rule);
  if (invalidRuleIssue) {
    return invalidGlassResult({
      openingId: '',
      context: rule.targetContext,
      referenceWidthMm: openingWidthMm,
      referenceHeightMm: openingHeightMm,
      issue: invalidRuleIssue,
    });
  }

  const glassWidthMm = applyOperation(openingWidthMm, rule.widthOperation, rule.widthValueMm);
  const glassHeightMm = applyOperation(openingHeightMm, rule.heightOperation, rule.heightValueMm);

  if (glassWidthMm <= 0 || glassHeightMm <= 0) {
    return invalidGlassResult({
      openingId: '',
      context: rule.targetContext,
      referenceWidthMm: openingWidthMm,
      referenceHeightMm: openingHeightMm,
      issue: {
        code: 'INVALID_GLASS_SIZE',
        message: 'Cam olcusu sifir veya negatif cikti.',
        ruleId: rule.id,
      },
    });
  }

  return {
    status: 'SUCCESS',
    openingId: '',
    glazingContext: rule.targetContext,
    referenceWidthMm: openingWidthMm,
    referenceHeightMm: openingHeightMm,
    glassWidthMm,
    glassHeightMm,
    ruleTrace: toRuleTrace(rule, 'COMPANY'),
  };
}

export function calculateGlassForOpenings({
  companyId,
  productionProfileSystemId,
  openings,
  companyRules = [],
  verifiedGlobalRules = [],
  legacyRules = [],
  profileSystem,
}: {
  companyId: string;
  productionProfileSystemId: string;
  openings: GlazingOpening[];
  companyRules?: CompanyGlazingRule[] | undefined;
  verifiedGlobalRules?: CompanyGlazingRule[] | undefined;
  legacyRules?: CompanyGlazingRule[] | undefined;
  profileSystem?: ProductionProfileSystem | null | undefined;
}): GlazingCalculationResult {
  const results = openings.map((opening) => {
    const resolvedRule = resolveGlazingRule({
      companyId,
      productionProfileSystemId,
      opening,
      companyRules,
      verifiedGlobalRules,
      legacyRules,
    });

    if (resolvedRule.status === 'MISSING') {
      return missingRuleResult(opening);
    }

    return applyResolvedRule(opening, resolvedRule, profileSystem);
  });

  return {
    results,
    overallStatus: getOverallGlazingStatus(results),
    bomRows: aggregateGlassBom(results),
    issues: results.flatMap((result) => (result.status === 'SUCCESS' ? [] : result.errors)),
  };
}

export function resolveGlazingRule(input: ResolveGlazingRuleInput): ResolvedGlazingRule {
  const companyRule = findBestGlazingRule(input.companyRules ?? [], input, false);
  if (companyRule) {
    return { status: 'FOUND', source: 'COMPANY', rule: companyRule };
  }

  const globalRule = findBestGlazingRule(input.verifiedGlobalRules ?? [], input, true);
  if (globalRule) {
    return { status: 'FOUND', source: 'VERIFIED_GLOBAL', rule: globalRule };
  }

  const legacyRule = findBestGlazingRule(input.legacyRules ?? [], input, false, 'LEGACY');
  if (legacyRule) {
    return { status: 'FOUND', source: 'LEGACY', rule: legacyRule };
  }

  return {
    status: 'MISSING',
    code: 'MISSING_GLAZING_RULE',
    targetContext: input.opening.context,
    productionProfileSystemId: input.productionProfileSystemId,
  };
}

export function aggregateGlassBom(results: CalculatedGlassResult[]): GlassBomRow[] {
  const rows = new Map<string, GlassBomRow>();

  results.forEach((result) => {
    if (result.status !== 'SUCCESS') {
      return;
    }

    const key = [
      result.glassType ?? '',
      result.glassThicknessMm ?? '',
      result.glassWidthMm,
      result.glassHeightMm,
    ].join('|');
    const existing = rows.get(key);

    if (existing) {
      existing.quantity += 1;
      existing.sourceOpeningIds.push(result.openingId);
      return;
    }

    rows.set(key, {
      glassType: result.glassType,
      thicknessMm: result.glassThicknessMm,
      widthMm: result.glassWidthMm,
      heightMm: result.glassHeightMm,
      quantity: 1,
      sourceOpeningIds: [result.openingId],
      status: 'SUCCESS',
    });
  });

  return Array.from(rows.values());
}

export function glassAreaM2(widthMm: number, heightMm: number): number {
  return (widthMm * heightMm) / 1_000_000;
}

export function getOverallGlazingStatus(results: CalculatedGlassResult[]): GlazingCalculationOverallStatus {
  if (results.length === 0) {
    return 'COMPLETE';
  }

  const successCount = results.filter((result) => result.status === 'SUCCESS').length;

  if (successCount === results.length) {
    return 'COMPLETE';
  }

  if (successCount > 0) {
    return 'PARTIAL';
  }

  return 'BLOCKED';
}

export function validateGlassThicknessCompatibility({
  glassThicknessMm,
  profileSystem,
}: {
  glassThicknessMm?: number | undefined;
  profileSystem?: ProductionProfileSystem | null | undefined;
}): GlazingCompatibilityStatus {
  if (!Number.isFinite(glassThicknessMm)) {
    return 'UNKNOWN_COMPATIBILITY';
  }

  const min = profileSystem?.technicalValues.glassMinMm?.value;
  const max = profileSystem?.technicalValues.glassMaxMm?.value;

  if (!Number.isFinite(min) && !Number.isFinite(max)) {
    return 'UNKNOWN_COMPATIBILITY';
  }

  if ((Number.isFinite(min) && glassThicknessMm! < min!) || (Number.isFinite(max) && glassThicknessMm! > max!)) {
    return 'GLASS_THICKNESS_INCOMPATIBLE';
  }

  return 'COMPATIBLE';
}

export function applyGlazingRuleVerificationTransition({
  previous,
  next,
}: {
  previous?: CompanyGlazingRule | null | undefined;
  next: CompanyGlazingRule;
}): CompanyGlazingRule {
  if (!previous || previous.verificationStatus !== 'VERIFIED') {
    return next;
  }

  if (!hasGlazingProductionAffectingChange(previous, next)) {
    return next;
  }

  return {
    ...next,
    sourceType: next.sourceType === 'WORKSHOP_VERIFIED' ? 'MANUAL' : next.sourceType,
    verificationStatus: 'DRAFT',
  };
}

export function hasGlazingProductionAffectingChange(
  previous: CompanyGlazingRule,
  next: CompanyGlazingRule,
): boolean {
  return (
    previous.targetContext !== next.targetContext ||
    (previous.profileId ?? null) !== (next.profileId ?? null) ||
    (previous.glazingBeadProfileId ?? null) !== (next.glazingBeadProfileId ?? null) ||
    previous.widthOperation !== next.widthOperation ||
    previous.widthValueMm !== next.widthValueMm ||
    previous.heightOperation !== next.heightOperation ||
    previous.heightValueMm !== next.heightValueMm
  );
}

function applyResolvedRule(
  opening: GlazingOpening,
  resolvedRule: Extract<ResolvedGlazingRule, { status: 'FOUND' }>,
  profileSystem: ProductionProfileSystem | null | undefined,
): CalculatedGlassResult {
  const calculated = applyGlazingRule({
    openingWidthMm: opening.widthMm,
    openingHeightMm: opening.heightMm,
    rule: resolvedRule.rule,
  });

  if (calculated.status !== 'SUCCESS') {
    return {
      ...calculated,
      openingId: opening.openingId,
      moduleId: opening.moduleId,
      glazingContext: opening.context,
      glassThicknessMm: opening.glassThicknessMm,
      glassType: opening.glassType,
      errors: calculated.errors.map((error) => ({ ...error, openingId: opening.openingId })),
    };
  }

  const compatibilityStatus = validateGlassThicknessCompatibility({
    glassThicknessMm: opening.glassThicknessMm,
    profileSystem,
  });

  return {
    ...calculated,
    openingId: opening.openingId,
    moduleId: opening.moduleId,
    glazingContext: opening.context,
    glassThicknessMm: opening.glassThicknessMm,
    glassType: opening.glassType,
    ruleTrace: toRuleTrace(resolvedRule.rule, resolvedRule.source),
    compatibilityStatus,
  };
}

function findBestGlazingRule(
  rules: CompanyGlazingRule[],
  input: ResolveGlazingRuleInput,
  requireVerified: boolean,
  verificationStatus?: CompanyProductionRuleVerificationStatus,
): CompanyGlazingRule | null {
  const activeRules = rules
    .filter((rule) => rule.status === 'ACTIVE')
    .filter((rule) => rule.companyId === input.companyId)
    .filter((rule) => rule.productionProfileSystemId === input.productionProfileSystemId)
    .filter((rule) => rule.targetContext === input.opening.context)
    .filter((rule) => isValidGlazingRuleValue(rule.widthValueMm) && isValidGlazingRuleValue(rule.heightValueMm))
    .filter((rule) => !requireVerified || rule.verificationStatus === 'VERIFIED')
    .filter((rule) => !verificationStatus || rule.verificationStatus === verificationStatus)
    .filter((rule) => !input.opening.glazingBeadProfileId || !rule.glazingBeadProfileId || rule.glazingBeadProfileId === input.opening.glazingBeadProfileId);

  return (
    activeRules.find((rule) => Boolean(input.opening.sashProfileId) && rule.profileId === input.opening.sashProfileId) ??
    activeRules.find((rule) => Boolean(input.opening.frameProfileId) && rule.profileId === input.opening.frameProfileId) ??
    activeRules.find((rule) => Boolean(input.opening.glazingBeadProfileId) && rule.glazingBeadProfileId === input.opening.glazingBeadProfileId) ??
    activeRules.find((rule) => !rule.profileId && !rule.glazingBeadProfileId) ??
    null
  );
}

function validateGlazingRule(rule: CompanyGlazingRule): GlazingCalculationIssue | null {
  if (!isValidGlazingRuleValue(rule.widthValueMm) || !isValidGlazingRuleValue(rule.heightValueMm)) {
    return {
      code: 'INVALID_GLAZING_RULE',
      message: 'Cam hesabi kural degerleri pozitif mm olculeri olmali.',
      ruleId: rule.id,
    };
  }

  return null;
}

function isValidGlazingRuleValue(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

function applyOperation(referenceMm: number, operation: GlazingRuleOperation, valueMm: number): number {
  return operation === 'ADD' ? referenceMm + valueMm : referenceMm - valueMm;
}

function missingRuleResult(opening: GlazingOpening): CalculatedGlassResult {
  return {
    status: 'MISSING_GLAZING_RULE',
    openingId: opening.openingId,
    moduleId: opening.moduleId,
    glazingContext: opening.context,
    referenceWidthMm: opening.widthMm,
    referenceHeightMm: opening.heightMm,
    glassThicknessMm: opening.glassThicknessMm,
    glassType: opening.glassType,
    errors: [
      {
        code: 'MISSING_GLAZING_RULE',
        message: 'Bu cam boslugu icin cam hesabi kurali tanimli degil.',
        openingId: opening.openingId,
      },
    ],
  };
}

function invalidGlassResult({
  openingId,
  context,
  referenceWidthMm,
  referenceHeightMm,
  issue,
}: {
  openingId: string;
  context: GlazingContext;
  referenceWidthMm: number;
  referenceHeightMm: number;
  issue: GlazingCalculationIssue;
}): CalculatedGlassResult {
  return {
    status: 'INVALID_GLASS_SIZE',
    openingId,
    glazingContext: context,
    referenceWidthMm,
    referenceHeightMm,
    errors: [issue],
  };
}

function toRuleTrace(rule: CompanyGlazingRule, source: GlazingRuleSource): GlazingRuleTrace {
  return {
    ruleId: rule.id,
    source,
    widthOperation: rule.widthOperation,
    widthValueMm: rule.widthValueMm,
    heightOperation: rule.heightOperation,
    heightValueMm: rule.heightValueMm,
    verificationStatus: rule.verificationStatus,
  };
}
