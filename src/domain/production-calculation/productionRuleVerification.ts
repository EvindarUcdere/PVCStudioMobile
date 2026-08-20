import { CompanyProductionRule } from './types';

export type RuleVerificationTransitionInput = {
  previous?: CompanyProductionRule | null | undefined;
  next: CompanyProductionRule;
  now?: string | undefined;
  userId?: string | null | undefined;
  verificationNote?: string | null | undefined;
};

const productionAffectingFields: (keyof CompanyProductionRule)[] = [
  'ruleType',
  'resultProfileType',
  'resultProfileId',
  'sourceProfileId',
  'targetProfileId',
  'referenceContext',
  'operation',
  'valueMm',
  'targetContext',
  'widthOperation',
  'widthValueMm',
  'heightOperation',
  'heightValueMm',
  'glazingBeadProfileId',
  'sourceProfileType',
  'reinforcementProfileId',
  'reinforcementReferenceContext',
  'quantityRule',
  'accessoryTargetContext',
  'accessoryOpeningType',
  'accessoryId',
  'accessoryCategory',
  'accessoryUnit',
  'quantityCalculationType',
  'quantity',
  'minWidthMm',
  'maxWidthMm',
  'minHeightMm',
  'maxHeightMm',
];

export function applyRuleVerificationTransition({
  previous,
  next,
}: RuleVerificationTransitionInput): CompanyProductionRule {
  if (!previous || previous.verificationStatus !== 'VERIFIED') {
    return next;
  }

  if (!hasProductionAffectingChange(previous, next)) {
    return next;
  }

  return {
    ...next,
    sourceType: next.sourceType === 'WORKSHOP_VERIFIED' ? 'MANUAL' : next.sourceType,
    verificationStatus: 'DRAFT',
    verifiedAt: null,
    verifiedByUserId: null,
    verificationNote: next.verificationNote ?? previous.verificationNote ?? null,
  };
}

export function verifyCompanyProductionRule({
  next,
  now = new Date().toISOString(),
  userId = null,
  verificationNote = null,
}: RuleVerificationTransitionInput): CompanyProductionRule {
  return {
    ...next,
    sourceType: 'WORKSHOP_VERIFIED',
    verificationStatus: 'VERIFIED',
    verifiedAt: now,
    verifiedByUserId: userId,
    verificationNote,
    updatedAt: now,
  };
}

export function removeCompanyProductionRuleVerification(
  rule: CompanyProductionRule,
  now = new Date().toISOString(),
): CompanyProductionRule {
  return {
    ...rule,
    sourceType: rule.sourceType === 'WORKSHOP_VERIFIED' ? 'MANUAL' : rule.sourceType,
    verificationStatus: 'DRAFT',
    verifiedAt: null,
    verifiedByUserId: null,
    updatedAt: now,
  };
}

export function hasProductionAffectingChange(previous: CompanyProductionRule, next: CompanyProductionRule): boolean {
  return productionAffectingFields.some((field) => (previous[field] ?? null) !== (next[field] ?? null));
}

export function verificationStatusLabel(status: CompanyProductionRule['verificationStatus']): string {
  switch (status) {
    case 'VERIFIED':
      return 'Atolyede Dogrulandi';
    case 'LEGACY':
      return 'Eski Kural';
    case 'DRAFT':
    default:
      return 'Taslak';
  }
}
