import {
  AccessoryCategory,
  AccessoryQuantityCalculationType,
  AccessoryRequirement,
  AccessoryTargetContext,
  AccessoryUnit,
  CompanyProductionRule,
  CompanyProductionRuleVerificationStatus,
} from './types';

export type AccessoryRuleSource = 'COMPANY' | 'LEGACY';

export type CalculatedAccessoryStatus =
  | 'SUCCESS'
  | 'NOT_REQUIRED'
  | 'ACCESSORY_REQUIREMENT_UNKNOWN'
  | 'MISSING_ACCESSORY_RULE'
  | 'AMBIGUOUS_ACCESSORY_RULE'
  | 'MISSING_ACCESSORY'
  | 'ACCESSORY_QUANTITY_RULE_MISSING'
  | 'INVALID_ACCESSORY_QUANTITY';

export type AccessoryCalculationOverallStatus = 'COMPLETE' | 'PARTIAL' | 'BLOCKED';

export type Accessory = {
  id: string;
  companyId?: string | undefined;
  stockCode?: string | undefined;
  manufacturerCode?: string | undefined;
  name: string;
  category: AccessoryCategory;
  unit: AccessoryUnit;
  brand?: string | undefined;
  variant?: string | undefined;
  color?: string | undefined;
  isActive?: boolean | undefined;
};

export type AccessoryBomTarget = {
  targetId: string;
  context: AccessoryTargetContext;
  openingType?: string | null | undefined;
  widthMm?: number | undefined;
  heightMm?: number | undefined;
  lengthMm?: number | undefined;
};

export type AccessoryRuleTrace = {
  ruleId: string;
  source: AccessoryRuleSource;
  targetContext: AccessoryTargetContext;
  openingType?: string | null | undefined;
  quantityCalculationType: AccessoryQuantityCalculationType;
  quantity?: number | null | undefined;
  verificationStatus?: CompanyProductionRuleVerificationStatus | undefined;
};

export type AccessoryCalculationIssue = {
  code: Exclude<CalculatedAccessoryStatus, 'SUCCESS' | 'NOT_REQUIRED'>;
  message: string;
  targetId?: string | undefined;
  ruleId?: string | undefined;
  accessoryId?: string | null | undefined;
};

export type CalculatedAccessoryResult =
  | {
      status: 'SUCCESS';
      targetId: string;
      targetContext: AccessoryTargetContext;
      accessoryId: string;
      stockCode?: string | undefined;
      name: string;
      category: AccessoryCategory;
      unit: AccessoryUnit;
      quantity: number;
      sourceTargetIds: string[];
      ruleTrace: AccessoryRuleTrace;
      verificationStatus?: CompanyProductionRuleVerificationStatus | undefined;
    }
  | {
      status: Exclude<CalculatedAccessoryStatus, 'SUCCESS'>;
      targetId?: string | undefined;
      targetContext?: AccessoryTargetContext | undefined;
      accessoryId?: string | null | undefined;
      errors: AccessoryCalculationIssue[];
    };

export type AccessoryBomRow = {
  accessoryId: string;
  stockCode?: string | undefined;
  name: string;
  category: AccessoryCategory;
  unit: AccessoryUnit;
  quantity: number;
  sourceTargetIds: string[];
  status: 'SUCCESS';
};

export type AccessoryCalculationResult = {
  results: CalculatedAccessoryResult[];
  overallStatus: AccessoryCalculationOverallStatus;
  bomRows: AccessoryBomRow[];
  issues: AccessoryCalculationIssue[];
};

export function calculateAccessoriesForTargets({
  companyId,
  productionProfileSystemId,
  requirement,
  targets,
  accessories = [],
  companyRules = [],
  legacyRules = [],
}: {
  companyId: string;
  productionProfileSystemId: string;
  requirement: AccessoryRequirement;
  targets: AccessoryBomTarget[];
  accessories?: Accessory[] | undefined;
  companyRules?: CompanyProductionRule[] | undefined;
  legacyRules?: CompanyProductionRule[] | undefined;
}): AccessoryCalculationResult {
  if (requirement === 'NOT_REQUIRED') {
    return { results: [], overallStatus: 'COMPLETE', bomRows: [], issues: [] };
  }

  if (requirement === 'UNKNOWN') {
    const issue: AccessoryCalculationIssue = {
      code: 'ACCESSORY_REQUIREMENT_UNKNOWN',
      message: 'Bu tasarim icin aksesuar gerekliligi belirlenmemis.',
    };
    return {
      results: [{ status: 'ACCESSORY_REQUIREMENT_UNKNOWN', errors: [issue] }],
      overallStatus: 'BLOCKED',
      bomRows: [],
      issues: [issue],
    };
  }

  const results = targets.flatMap((target) => {
    const resolved = resolveAccessoryRules({
      companyId,
      productionProfileSystemId,
      target,
      companyRules,
      legacyRules,
    });

    if (resolved.status === 'MISSING') {
      return [missingResult(target, 'MISSING_ACCESSORY_RULE', 'Bu hedef icin aksesuar kurali tanimli degil.')];
    }

    if (resolved.status === 'AMBIGUOUS') {
      return [missingResult(target, 'AMBIGUOUS_ACCESSORY_RULE', 'Bu hedef icin tekrarlayan aksesuar kurali eslesiyor.')];
    }

    return resolved.rules.map((rule) =>
      applyResolvedAccessoryRule(target, { status: 'FOUND', source: resolved.source, rule }, accessories),
    );
  });

  return {
    results,
    overallStatus: getOverallAccessoryStatus(results),
    bomRows: aggregateAccessoryBom(results),
    issues: results.flatMap((result) => (result.status === 'SUCCESS' ? [] : result.errors)),
  };
}

export function resolveAccessoryRule({
  companyId,
  productionProfileSystemId,
  target,
  companyRules = [],
  legacyRules = [],
}: {
  companyId: string;
  productionProfileSystemId: string;
  target: AccessoryBomTarget;
  companyRules?: CompanyProductionRule[] | undefined;
  legacyRules?: CompanyProductionRule[] | undefined;
}):
  | { status: 'FOUND'; source: AccessoryRuleSource; rule: CompanyProductionRule }
  | { status: 'MISSING'; code: 'MISSING_ACCESSORY_RULE' }
  | { status: 'AMBIGUOUS'; code: 'AMBIGUOUS_ACCESSORY_RULE'; rules: CompanyProductionRule[] } {
  const resolved = resolveAccessoryRules({
    companyId,
    productionProfileSystemId,
    target,
    companyRules,
    legacyRules,
  });

  if (resolved.status === 'FOUND') {
    return resolved.rules.length === 1
      ? { status: 'FOUND', source: resolved.source, rule: resolved.rules[0]! }
      : { status: 'AMBIGUOUS', code: 'AMBIGUOUS_ACCESSORY_RULE', rules: resolved.rules };
  }

  return resolved;
}

export function resolveAccessoryRules({
  companyId,
  productionProfileSystemId,
  target,
  companyRules = [],
  legacyRules = [],
}: {
  companyId: string;
  productionProfileSystemId: string;
  target: AccessoryBomTarget;
  companyRules?: CompanyProductionRule[] | undefined;
  legacyRules?: CompanyProductionRule[] | undefined;
}):
  | { status: 'FOUND'; source: AccessoryRuleSource; rules: CompanyProductionRule[] }
  | { status: 'MISSING'; code: 'MISSING_ACCESSORY_RULE' }
  | { status: 'AMBIGUOUS'; code: 'AMBIGUOUS_ACCESSORY_RULE'; rules: CompanyProductionRule[] } {
  const companyMatches = findMatchingRules(companyRules, {
    companyId,
    productionProfileSystemId,
    target,
  });

  const duplicatedCompanyRules = findDuplicateAccessoryRules(companyMatches);
  if (duplicatedCompanyRules.length > 0) {
    return { status: 'AMBIGUOUS', code: 'AMBIGUOUS_ACCESSORY_RULE', rules: duplicatedCompanyRules };
  }

  if (companyMatches.length > 0) {
    return { status: 'FOUND', source: 'COMPANY', rules: companyMatches };
  }

  const legacyMatches = findMatchingRules(legacyRules, {
    companyId,
    productionProfileSystemId,
    target,
    verificationStatus: 'LEGACY',
  });

  const duplicatedLegacyRules = findDuplicateAccessoryRules(legacyMatches);
  if (duplicatedLegacyRules.length > 0) {
    return { status: 'AMBIGUOUS', code: 'AMBIGUOUS_ACCESSORY_RULE', rules: duplicatedLegacyRules };
  }

  if (legacyMatches.length > 0) {
    return { status: 'FOUND', source: 'LEGACY', rules: legacyMatches };
  }

  return { status: 'MISSING', code: 'MISSING_ACCESSORY_RULE' };
}

function findDuplicateAccessoryRules(rules: CompanyProductionRule[]): CompanyProductionRule[] {
  const seen = new Map<string, CompanyProductionRule>();
  const duplicates: CompanyProductionRule[] = [];

  rules.forEach((rule) => {
    const key = [
      rule.accessoryTargetContext ?? '',
      rule.accessoryOpeningType ?? '',
      rule.accessoryId ?? '',
      rule.accessoryCategory ?? '',
      rule.accessoryUnit ?? '',
      rule.quantityCalculationType ?? '',
      rule.minWidthMm ?? '',
      rule.maxWidthMm ?? '',
      rule.minHeightMm ?? '',
      rule.maxHeightMm ?? '',
    ].join('|');
    const existing = seen.get(key);
    if (existing) {
      duplicates.push(existing, rule);
      return;
    }

    seen.set(key, rule);
  });

  return duplicates;
}

export function applyAccessoryRule({
  target,
  rule,
  accessory,
  source = 'COMPANY',
}: {
  target: AccessoryBomTarget;
  rule: CompanyProductionRule;
  accessory?: Accessory | null | undefined;
  source?: AccessoryRuleSource | undefined;
}): CalculatedAccessoryResult {
  if (!rule.accessoryId || !rule.accessoryCategory || !rule.accessoryUnit || !rule.accessoryTargetContext) {
    return invalidRuleResult(target, rule, 'MISSING_ACCESSORY_RULE', 'Aksesuar kurali eksik veya hatali.');
  }

  if (!rule.quantityCalculationType || rule.quantityCalculationType === 'CUSTOM') {
    return invalidRuleResult(target, rule, 'ACCESSORY_QUANTITY_RULE_MISSING', 'Aksesuar adet hesabi tanimli degil.');
  }

  if (!accessory || accessory.isActive === false) {
    return invalidRuleResult(target, rule, 'MISSING_ACCESSORY', 'Kuraldaki aksesuar stok/katalog kaydinda bulunamadi.');
  }

  const quantity = calculateQuantity(target, rule);
  if (!Number.isFinite(quantity) || quantity < 0) {
    return invalidRuleResult(target, rule, 'INVALID_ACCESSORY_QUANTITY', 'Aksesuar adedi uretim icin gecersiz.');
  }

  return {
    status: 'SUCCESS',
    targetId: target.targetId,
    targetContext: target.context,
    accessoryId: accessory.id,
    stockCode: accessory.stockCode,
    name: accessory.name,
    category: accessory.category,
    unit: accessory.unit,
    quantity,
    sourceTargetIds: [target.targetId],
    ruleTrace: toRuleTrace(rule, source),
    verificationStatus: rule.verificationStatus,
  };
}

export function aggregateAccessoryBom(results: CalculatedAccessoryResult[]): AccessoryBomRow[] {
  const rows = new Map<string, AccessoryBomRow>();

  results.forEach((result) => {
    if (result.status !== 'SUCCESS' || result.quantity <= 0) {
      return;
    }

    const key = [result.accessoryId, result.unit].join('|');
    const existing = rows.get(key);
    if (existing) {
      existing.quantity += result.quantity;
      result.sourceTargetIds.forEach((targetId) => {
        if (!existing.sourceTargetIds.includes(targetId)) {
          existing.sourceTargetIds.push(targetId);
        }
      });
      return;
    }

    rows.set(key, {
      accessoryId: result.accessoryId,
      stockCode: result.stockCode,
      name: result.name,
      category: result.category,
      unit: result.unit,
      quantity: result.quantity,
      sourceTargetIds: [...result.sourceTargetIds],
      status: 'SUCCESS',
    });
  });

  return [...rows.values()];
}

export function mapOpeningTypeToAccessoryContext(openingType: string | null | undefined): AccessoryTargetContext {
  switch (openingType) {
    case 'fixed':
      return 'FIXED_WINDOW';
    case 'door-left':
    case 'door-right':
      return 'DOOR';
    case 'tilt-top':
    case 'tilt-bottom':
      return 'TILT_SASH';
    case 'tilt-turn-left':
    case 'tilt-turn-right':
      return 'TILT_AND_TURN_SASH';
    case 'open-left':
    case 'open-right':
      return 'TURN_SASH';
    case 'sliding-left':
    case 'sliding-right':
      return 'SLIDING_SASH';
    default:
      return 'OTHER';
  }
}

export function getOverallAccessoryStatus(results: CalculatedAccessoryResult[]): AccessoryCalculationOverallStatus {
  if (results.length === 0) {
    return 'COMPLETE';
  }

  const successCount = results.filter((result) => result.status === 'SUCCESS' || result.status === 'NOT_REQUIRED').length;
  if (successCount === results.length) {
    return 'COMPLETE';
  }

  return successCount > 0 ? 'PARTIAL' : 'BLOCKED';
}

function applyResolvedAccessoryRule(
  target: AccessoryBomTarget,
  resolved: { status: 'FOUND'; source: AccessoryRuleSource; rule: CompanyProductionRule },
  accessories: Accessory[],
): CalculatedAccessoryResult {
  const accessory = accessories.find((item) => item.id === resolved.rule.accessoryId);
  return applyAccessoryRule({ target, rule: resolved.rule, accessory, source: resolved.source });
}

function findMatchingRules(
  rules: CompanyProductionRule[],
  input: {
    companyId: string;
    productionProfileSystemId: string;
    target: AccessoryBomTarget;
    verificationStatus?: CompanyProductionRuleVerificationStatus | undefined;
  },
): CompanyProductionRule[] {
  return rules
    .filter((rule) => rule.status === 'ACTIVE')
    .filter((rule) => rule.ruleType === 'ACCESSORY')
    .filter((rule) => rule.companyId === input.companyId)
    .filter((rule) => rule.productionProfileSystemId === input.productionProfileSystemId)
    .filter((rule) => !input.verificationStatus || rule.verificationStatus === input.verificationStatus)
    .filter((rule) => rule.accessoryTargetContext === input.target.context)
    .filter((rule) => !rule.accessoryOpeningType || rule.accessoryOpeningType === input.target.openingType)
    .filter((rule) => matchesDimension(input.target.widthMm, rule.minWidthMm, rule.maxWidthMm))
    .filter((rule) => matchesDimension(input.target.heightMm, rule.minHeightMm, rule.maxHeightMm));
}

function matchesDimension(
  value: number | undefined,
  min: number | null | undefined,
  max: number | null | undefined,
): boolean {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return min === null || min === undefined ? max === null || max === undefined : false;
  }

  return (min === null || min === undefined || value >= min) && (max === null || max === undefined || value <= max);
}

function calculateQuantity(target: AccessoryBomTarget, rule: CompanyProductionRule): number {
  const baseQuantity = rule.quantity;
  if (typeof baseQuantity !== 'number' || !Number.isFinite(baseQuantity)) {
    return Number.NaN;
  }

  if (rule.quantityCalculationType === 'PER_METER') {
    const lengthMm = target.lengthMm ?? target.heightMm ?? target.widthMm;
    return typeof lengthMm === 'number' && Number.isFinite(lengthMm) ? (lengthMm / 1000) * baseQuantity : Number.NaN;
  }

  return baseQuantity;
}

function missingResult(
  target: AccessoryBomTarget,
  code: 'MISSING_ACCESSORY_RULE' | 'AMBIGUOUS_ACCESSORY_RULE',
  message: string,
): CalculatedAccessoryResult {
  return {
    status: code,
    targetId: target.targetId,
    targetContext: target.context,
    errors: [{ code, message, targetId: target.targetId }],
  };
}

function invalidRuleResult(
  target: AccessoryBomTarget,
  rule: CompanyProductionRule,
  code: 'MISSING_ACCESSORY_RULE' | 'MISSING_ACCESSORY' | 'ACCESSORY_QUANTITY_RULE_MISSING' | 'INVALID_ACCESSORY_QUANTITY',
  message: string,
): CalculatedAccessoryResult {
  return {
    status: code,
    targetId: target.targetId,
    targetContext: target.context,
    accessoryId: rule.accessoryId,
    errors: [{ code, message, targetId: target.targetId, ruleId: rule.id, accessoryId: rule.accessoryId }],
  };
}

function toRuleTrace(rule: CompanyProductionRule, source: AccessoryRuleSource): AccessoryRuleTrace {
  return {
    ruleId: rule.id,
    source,
    targetContext: rule.accessoryTargetContext ?? 'OTHER',
    openingType: rule.accessoryOpeningType,
    quantityCalculationType: rule.quantityCalculationType ?? 'CUSTOM',
    quantity: rule.quantity,
    verificationStatus: rule.verificationStatus,
  };
}
