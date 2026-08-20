import { CutRule } from '../profile-catalog/types';
import {
  CompanyProductionRule,
  CompanyProductionRuleType,
  CutReferenceContext,
  ProductionProfileType,
} from './types';

export type ResolvedCompanyCutRule =
  | {
      status: 'FOUND';
      source: 'COMPANY' | 'VERIFIED_GLOBAL' | 'LEGACY';
      rule: CompanyProductionRule | CutRule;
    }
  | {
      status: 'MISSING';
      code: 'MISSING_RULE';
      ruleType: CompanyProductionRuleType;
      productionProfileSystemId: string;
      resultProfileType?: ProductionProfileType | null | undefined;
      resultProfileId?: string | null | undefined;
      referenceContext?: CutReferenceContext | undefined;
    };

export type ResolveCompanyCutRuleInput = {
  companyId: string;
  productionProfileSystemId: string;
  resultProfileType?: ProductionProfileType | null | undefined;
  resultProfileId?: string | null | undefined;
  referenceContext?: CutReferenceContext | undefined;
  companyRules?: CompanyProductionRule[] | undefined;
  verifiedGlobalRules?: CutRule[] | undefined;
  legacyRules?: (CompanyProductionRule | CutRule)[] | undefined;
};

export function resolveCompanyCutRule(input: ResolveCompanyCutRuleInput): ResolvedCompanyCutRule {
  const companyRule = findBestCompanyRule(input.companyRules ?? [], input);
  if (companyRule) {
    return { status: 'FOUND', source: 'COMPANY', rule: companyRule };
  }

  const globalRule = findGlobalRule(input.verifiedGlobalRules ?? [], input);
  if (globalRule) {
    return { status: 'FOUND', source: 'VERIFIED_GLOBAL', rule: globalRule };
  }

  const legacyRule = findLegacyRule(input.legacyRules ?? [], input);
  if (legacyRule) {
    return { status: 'FOUND', source: 'LEGACY', rule: legacyRule };
  }

  return {
    status: 'MISSING',
    code: 'MISSING_RULE',
    ruleType: 'CUT',
    productionProfileSystemId: input.productionProfileSystemId,
    resultProfileType: input.resultProfileType,
    resultProfileId: input.resultProfileId,
    referenceContext: input.referenceContext,
  };
}

export function getCompanyProductionRuleScope(rule: CompanyProductionRule): string {
  if (rule.ruleType === 'GLAZING') {
    return [
      rule.companyId,
      rule.productionProfileSystemId,
      rule.ruleType,
      rule.targetContext ?? '',
      rule.resultProfileId ?? '',
      rule.glazingBeadProfileId ?? '',
    ].join('|');
  }

  if (rule.ruleType === 'REINFORCEMENT') {
    return [
      rule.companyId,
      rule.productionProfileSystemId,
      rule.ruleType,
      rule.sourceProfileType ?? rule.resultProfileType ?? '',
      rule.sourceProfileId ?? '',
      rule.reinforcementProfileId ?? '',
      rule.reinforcementReferenceContext ?? '',
    ].join('|');
  }

  if (rule.ruleType === 'ACCESSORY') {
    return [
      rule.companyId,
      rule.productionProfileSystemId,
      rule.ruleType,
      rule.accessoryTargetContext ?? '',
      rule.accessoryOpeningType ?? '',
      rule.accessoryId ?? '',
      rule.minWidthMm ?? '',
      rule.maxWidthMm ?? '',
      rule.minHeightMm ?? '',
      rule.maxHeightMm ?? '',
    ].join('|');
  }

  return [
    rule.companyId,
    rule.productionProfileSystemId,
    rule.ruleType,
    rule.resultProfileType ?? '',
    rule.resultProfileId ?? '',
    rule.referenceContext,
    rule.sourceProfileId ?? '',
    rule.targetProfileId ?? '',
  ].join('|');
}

export function isSameCompanyProductionRuleScope(first: CompanyProductionRule, second: CompanyProductionRule): boolean {
  return getCompanyProductionRuleScope(first) === getCompanyProductionRuleScope(second);
}

export function buildCompanyProductionRuleSummary(rule: CompanyProductionRule): string {
  if (rule.ruleType === 'ACCESSORY') {
    return `${rule.accessoryTargetContext ?? 'Aksesuar'} - ${rule.accessoryCategory ?? 'OTHER'} x ${rule.quantity ?? 0} ${rule.accessoryUnit ?? ''}`.trim();
  }

  const piece = getProfileTypeLabel(rule.resultProfileType ?? 'OTHER');
  const reference = getReferenceContextLabel(rule.referenceContext);
  const operation = rule.operation === 'ADD' ? 'ekle' : 'cikar';
  const suffix = rule.operation === 'ADD' ? 'ye' : 'den';

  return `${piece} - ${reference}${suffix} ${rule.valueMm} mm ${operation}`;
}

function findBestCompanyRule(
  rules: CompanyProductionRule[],
  input: ResolveCompanyCutRuleInput,
): CompanyProductionRule | null {
  const activeRules = rules
    .filter((rule) => rule.status === 'ACTIVE')
    .filter((rule) => rule.companyId === input.companyId)
    .filter((rule) => rule.productionProfileSystemId === input.productionProfileSystemId)
    .filter((rule) => rule.ruleType === 'CUT')
    .filter((rule) => rule.valueMm >= 0 && Number.isFinite(rule.valueMm))
    .filter((rule) => !input.referenceContext || rule.referenceContext === input.referenceContext)
    .filter((rule) => !input.resultProfileType || !rule.resultProfileType || rule.resultProfileType === input.resultProfileType);

  return (
    activeRules.find((rule) => Boolean(input.resultProfileId) && rule.resultProfileId === input.resultProfileId) ??
    activeRules.find((rule) => !rule.resultProfileId && rule.resultProfileType === input.resultProfileType) ??
    activeRules[0] ??
    null
  );
}

function findGlobalRule(rules: CutRule[], input: ResolveCompanyCutRuleInput): CutRule | null {
  return (
    rules.find(
      (rule) =>
        rule.status === 'ACTIVE' &&
        rule.verificationStatus === 'VERIFIED' &&
        (!input.resultProfileType || rule.resultProfileType === input.resultProfileType),
    ) ?? null
  );
}

function findLegacyRule(
  rules: (CompanyProductionRule | CutRule)[],
  input: ResolveCompanyCutRuleInput,
): CompanyProductionRule | CutRule | null {
  return (
    rules.find((rule) => {
      if ('ruleType' in rule) {
        return (
          rule.ruleType === 'CUT' &&
          rule.verificationStatus === 'LEGACY' &&
          rule.productionProfileSystemId === input.productionProfileSystemId &&
          (!input.resultProfileType || rule.resultProfileType === input.resultProfileType)
        );
      }

      return rule.verificationStatus === 'LEGACY' && (!input.resultProfileType || rule.resultProfileType === input.resultProfileType);
    }) ?? null
  );
}

function getProfileTypeLabel(type: ProductionProfileType): string {
  const labels: Record<ProductionProfileType, string> = {
    CASE: 'Kasa',
    SASH: 'Kanat',
    DOOR_SASH: 'Kapi kanadi',
    MULLION: 'Orta kayit',
    GLAZING_BEAD: 'Cam citasi',
    TRIM: 'Pervaz',
    REINFORCEMENT: 'Destek saci',
    ADAPTER: 'Adaptor',
    CONNECTOR: 'Baglanti profili',
    OTHER: 'Parca',
  };
  return labels[type];
}

function getReferenceContextLabel(context: CutReferenceContext): string {
  const labels: Record<CutReferenceContext, string> = {
    OUTER_DIMENSION: 'Dis olcu',
    INNER_OPENING: 'Ic aciklik',
    FRAME: 'Kasa',
    SASH: 'Kanat',
    DOOR_SASH: 'Kapi kanadi',
    MULLION: 'Orta kayit',
    GLASS_OPENING: 'Cam boslugu',
    PROFILE_LENGTH: 'Profil boyu',
    OTHER: 'Diger referans',
  };
  return labels[context];
}
