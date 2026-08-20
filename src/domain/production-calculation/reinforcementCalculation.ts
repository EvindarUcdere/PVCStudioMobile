import {
  optimizeGroupedProfileCuts,
  ProfileCutForOptimization,
  StockOptimizationResult,
} from '../inventory/profileCutOptimization';
import {
  CompanyProductionRule,
  CompanyProductionRuleOperation,
  CompanyProductionRuleVerificationStatus,
  ProductionProfileSystem,
  ProductionProfileType,
  ReinforcementQuantityRule,
  ReinforcementReferenceContext,
  ReinforcementRequirement,
} from './types';

export type ReinforcementRuleSource = 'COMPANY' | 'VERIFIED_GLOBAL' | 'LEGACY';

export type CalculatedReinforcementStatus =
  | 'SUCCESS'
  | 'NOT_REQUIRED'
  | 'REINFORCEMENT_REQUIREMENT_UNKNOWN'
  | 'MISSING_REINFORCEMENT_PROFILE'
  | 'MISSING_REINFORCEMENT_RULE'
  | 'REINFORCEMENT_QUANTITY_RULE_MISSING'
  | 'INVALID_REINFORCEMENT_LENGTH';

export type ReinforcementCalculationOverallStatus = 'COMPLETE' | 'PARTIAL' | 'BLOCKED';

export type SourcePvcCutForReinforcement = {
  cutId: string;
  profileId?: string | null | undefined;
  profileType: ProductionProfileType;
  baseCutLengthMm?: number | undefined;
  finalCutLengthMm: number;
};

export type ReinforcementRuleTrace = {
  ruleId: string;
  source: ReinforcementRuleSource;
  referenceContext: ReinforcementReferenceContext;
  operation: CompanyProductionRuleOperation;
  valueMm: number;
  quantityRule: ReinforcementQuantityRule;
  verificationStatus?: CompanyProductionRuleVerificationStatus | undefined;
};

export type ReinforcementCalculationIssue = {
  code: Exclude<CalculatedReinforcementStatus, 'SUCCESS' | 'NOT_REQUIRED'> | 'MISSING_REINFORCEMENT_STOCK_LENGTH';
  message: string;
  sourceCutResultId?: string | undefined;
  ruleId?: string | undefined;
  profileId?: string | null | undefined;
};

export type CalculatedReinforcementResult =
  | {
      status: 'SUCCESS';
      sourceCutResultId: string;
      sourceProfileId?: string | null | undefined;
      sourceProfileType: ProductionProfileType;
      reinforcementProfileId: string;
      referenceLengthMm: number;
      reinforcementLengthMm: number;
      quantity: number;
      ruleTrace: ReinforcementRuleTrace;
      snapshot: {
        sourceCutResultId: string;
        sourceProfileId?: string | null | undefined;
        sourceProfileType: ProductionProfileType;
        reinforcementProfileId: string;
        ruleId: string;
        operation: CompanyProductionRuleOperation;
        valueMm: number;
        referenceContext: ReinforcementReferenceContext;
        referenceLengthMm: number;
        reinforcementLengthMm: number;
        quantity: number;
        verificationStatus?: CompanyProductionRuleVerificationStatus | undefined;
      };
    }
  | {
      status: Exclude<CalculatedReinforcementStatus, 'SUCCESS'>;
      sourceCutResultId?: string | undefined;
      sourceProfileId?: string | null | undefined;
      sourceProfileType?: ProductionProfileType | undefined;
      reinforcementProfileId?: string | null | undefined;
      referenceLengthMm?: number | undefined;
      errors: ReinforcementCalculationIssue[];
    };

export type ReinforcementBomRow = {
  reinforcementProfileId: string;
  stockCode?: string | undefined;
  name?: string | undefined;
  cutLengthMm: number;
  quantity: number;
  sourceCutResultIds: string[];
  sourceProfileIds: string[];
  status: 'SUCCESS';
};

export type ReinforcementCalculationResult = {
  results: CalculatedReinforcementResult[];
  overallStatus: ReinforcementCalculationOverallStatus;
  bomRows: ReinforcementBomRow[];
  issues: ReinforcementCalculationIssue[];
};

export function applyReinforcementRule({
  referenceLengthMm,
  rule,
}: {
  referenceLengthMm: number;
  rule: CompanyProductionRule;
}): CalculatedReinforcementResult {
  const valueMm = rule.valueMm;
  const referenceContext = rule.reinforcementReferenceContext;
  const quantityRule = rule.quantityRule;
  const reinforcementProfileId = rule.reinforcementProfileId;

  if (!referenceContext || !reinforcementProfileId) {
    return invalidRuleResult('MISSING_REINFORCEMENT_RULE', 'Destek saci kesim kurali eksik veya hatali.', rule);
  }

  if (!quantityRule || quantityRule === 'CUSTOM') {
    return invalidRuleResult(
      'REINFORCEMENT_QUANTITY_RULE_MISSING',
      'Destek saci adet kurali tanimli degil.',
      rule,
    );
  }

  if (!Number.isFinite(valueMm) || valueMm < 0) {
    return invalidRuleResult('MISSING_REINFORCEMENT_RULE', 'Destek saci kural degeri gecersiz.', rule);
  }

  const reinforcementLengthMm = applyOperation(referenceLengthMm, rule.operation, valueMm);
  if (reinforcementLengthMm <= 0) {
    return invalidRuleResult('INVALID_REINFORCEMENT_LENGTH', 'Destek saci boyu sifir veya negatif cikti.', rule);
  }

  const quantity = quantityRule === 'NONE' ? 0 : 1;

  return {
    status: 'SUCCESS',
    sourceCutResultId: '',
    sourceProfileType: rule.sourceProfileType ?? rule.resultProfileType ?? 'OTHER',
    reinforcementProfileId,
    referenceLengthMm,
    reinforcementLengthMm,
    quantity,
    ruleTrace: toRuleTrace(rule, 'COMPANY'),
    snapshot: {
      sourceCutResultId: '',
      sourceProfileType: rule.sourceProfileType ?? rule.resultProfileType ?? 'OTHER',
      reinforcementProfileId,
      ruleId: rule.id,
      operation: rule.operation,
      valueMm,
      referenceContext,
      referenceLengthMm,
      reinforcementLengthMm,
      quantity,
      verificationStatus: rule.verificationStatus,
    },
  };
}

export function calculateReinforcementsForCuts({
  companyId,
  productionProfileSystemId,
  sourceCuts,
  requirement,
  reinforcementProfileId,
  companyRules = [],
  legacyRules = [],
  reinforcementProfiles = [],
}: {
  companyId: string;
  productionProfileSystemId: string;
  sourceCuts: SourcePvcCutForReinforcement[];
  requirement: ReinforcementRequirement;
  reinforcementProfileId?: string | null | undefined;
  companyRules?: CompanyProductionRule[] | undefined;
  legacyRules?: CompanyProductionRule[] | undefined;
  reinforcementProfiles?: ProductionProfileSystem[] | undefined;
}): ReinforcementCalculationResult {
  if (requirement === 'NOT_REQUIRED') {
    return {
      results: [],
      overallStatus: 'COMPLETE',
      bomRows: [],
      issues: [],
    };
  }

  if (requirement === 'UNKNOWN') {
    const issue: ReinforcementCalculationIssue = {
      code: 'REINFORCEMENT_REQUIREMENT_UNKNOWN',
      message: 'Bu profil icin destek saci gerekip gerekmedigi belirlenmemis.',
    };
    return {
      results: [{ status: 'REINFORCEMENT_REQUIREMENT_UNKNOWN', errors: [issue] }],
      overallStatus: 'BLOCKED',
      bomRows: [],
      issues: [issue],
    };
  }

  if (!reinforcementProfileId) {
    const issue: ReinforcementCalculationIssue = {
      code: 'MISSING_REINFORCEMENT_PROFILE',
      message: 'Gerekli destek saci profili secilmemis.',
    };
    return {
      results: [{ status: 'MISSING_REINFORCEMENT_PROFILE', errors: [issue] }],
      overallStatus: 'BLOCKED',
      bomRows: [],
      issues: [issue],
    };
  }

  const results = sourceCuts.map((sourceCut) => {
    const resolved = resolveReinforcementRule({
      companyId,
      productionProfileSystemId,
      sourceCut,
      reinforcementProfileId,
      companyRules,
      legacyRules,
    });

    if (resolved.status === 'MISSING') {
      return missingResult(sourceCut, reinforcementProfileId, 'MISSING_REINFORCEMENT_RULE', 'Destek saci kesim kurali eksik.');
    }

    return applyResolvedRule(sourceCut, reinforcementProfileId, resolved);
  });

  return {
    results,
    overallStatus: getOverallReinforcementStatus(results),
    bomRows: aggregateReinforcementBom(results, reinforcementProfiles),
    issues: results.flatMap((result) => (result.status === 'SUCCESS' ? [] : result.errors)),
  };
}

export function resolveReinforcementRule({
  companyId,
  productionProfileSystemId,
  sourceCut,
  reinforcementProfileId,
  companyRules = [],
  legacyRules = [],
}: {
  companyId: string;
  productionProfileSystemId: string;
  sourceCut: SourcePvcCutForReinforcement;
  reinforcementProfileId: string;
  companyRules?: CompanyProductionRule[] | undefined;
  legacyRules?: CompanyProductionRule[] | undefined;
}):
  | { status: 'FOUND'; source: ReinforcementRuleSource; rule: CompanyProductionRule }
  | { status: 'MISSING'; code: 'MISSING_REINFORCEMENT_RULE' } {
  const companyRule = findBestRule(companyRules, {
    companyId,
    productionProfileSystemId,
    sourceCut,
    reinforcementProfileId,
  });
  if (companyRule) {
    return { status: 'FOUND', source: 'COMPANY', rule: companyRule };
  }

  const legacyRule = findBestRule(legacyRules, {
    companyId,
    productionProfileSystemId,
    sourceCut,
    reinforcementProfileId,
    verificationStatus: 'LEGACY',
  });
  if (legacyRule) {
    return { status: 'FOUND', source: 'LEGACY', rule: legacyRule };
  }

  return { status: 'MISSING', code: 'MISSING_REINFORCEMENT_RULE' };
}

export function aggregateReinforcementBom(
  results: CalculatedReinforcementResult[],
  reinforcementProfiles: ProductionProfileSystem[] = [],
): ReinforcementBomRow[] {
  const rows = new Map<string, ReinforcementBomRow>();

  results.forEach((result) => {
    if (result.status !== 'SUCCESS' || result.quantity <= 0) {
      return;
    }

    const profile = reinforcementProfiles.find((item) => item.id === result.reinforcementProfileId);
    const key = [result.reinforcementProfileId, result.reinforcementLengthMm].join('|');
    const existing = rows.get(key);

    if (existing) {
      existing.quantity += result.quantity;
      existing.sourceCutResultIds.push(result.sourceCutResultId);
      if (result.sourceProfileId && !existing.sourceProfileIds.includes(result.sourceProfileId)) {
        existing.sourceProfileIds.push(result.sourceProfileId);
      }
      return;
    }

    rows.set(key, {
      reinforcementProfileId: result.reinforcementProfileId,
      stockCode: profile?.stockCode ?? profile?.frameProfileCode,
      name: profile?.displayName,
      cutLengthMm: result.reinforcementLengthMm,
      quantity: result.quantity,
      sourceCutResultIds: [result.sourceCutResultId],
      sourceProfileIds: result.sourceProfileId ? [result.sourceProfileId] : [],
      status: 'SUCCESS',
    });
  });

  return [...rows.values()];
}

export function optimizeReinforcementStock({
  bomRows,
  reinforcementProfiles,
}: {
  bomRows: ReinforcementBomRow[];
  reinforcementProfiles: ProductionProfileSystem[];
}): StockOptimizationResult[] {
  const cuts = bomRows.flatMap<ProfileCutForOptimization>((row) =>
    Array.from({ length: row.quantity }, (_, index) => ({
      cutId: `${row.reinforcementProfileId}-${row.cutLengthMm}-${index}`,
      profileId: row.reinforcementProfileId,
      profileType: 'REINFORCEMENT',
      lengthMm: row.cutLengthMm,
    })),
  );
  const groups = new Map<string, ProfileCutForOptimization[]>();
  cuts.forEach((cut) => {
    groups.set(cut.profileId, [...(groups.get(cut.profileId) ?? []), cut]);
  });

  return optimizeGroupedProfileCuts(
    [...groups.entries()].map(([profileId, groupedCuts]) => {
      const profile = reinforcementProfiles.find((item) => item.id === profileId);
      return {
        profileId,
        stockLengthMm: profile?.productionOverrides?.stockLengthMm ?? profile?.technicalValues.stockLengthMm?.value,
        sawKerfMm: profile?.productionOverrides?.sawKerfMm ?? null,
        kerfStrategy: profile?.productionOverrides?.kerfStrategy ?? null,
        color: profile?.color,
        variant: profile?.seriesName,
        cuts: groupedCuts,
      };
    }),
  ).groups;
}

export function getOverallReinforcementStatus(
  results: CalculatedReinforcementResult[],
): ReinforcementCalculationOverallStatus {
  if (results.length === 0) {
    return 'COMPLETE';
  }

  const successCount = results.filter((result) => result.status === 'SUCCESS' || result.status === 'NOT_REQUIRED').length;
  if (successCount === results.length) {
    return 'COMPLETE';
  }

  return successCount > 0 ? 'PARTIAL' : 'BLOCKED';
}

function applyResolvedRule(
  sourceCut: SourcePvcCutForReinforcement,
  reinforcementProfileId: string,
  resolved: { status: 'FOUND'; source: ReinforcementRuleSource; rule: CompanyProductionRule },
): CalculatedReinforcementResult {
  const referenceLengthMm = getReferenceLength(sourceCut, resolved.rule.reinforcementReferenceContext);
  const calculated = applyReinforcementRule({ referenceLengthMm, rule: resolved.rule });

  if (calculated.status !== 'SUCCESS') {
    return {
      ...calculated,
      sourceCutResultId: sourceCut.cutId,
      sourceProfileId: sourceCut.profileId,
      sourceProfileType: sourceCut.profileType,
      reinforcementProfileId,
      referenceLengthMm,
      errors: calculated.errors.map((error) => ({
        ...error,
        sourceCutResultId: sourceCut.cutId,
        profileId: sourceCut.profileId,
      })),
    };
  }

  return {
    ...calculated,
    sourceCutResultId: sourceCut.cutId,
    sourceProfileId: sourceCut.profileId,
    sourceProfileType: sourceCut.profileType,
    reinforcementProfileId,
    ruleTrace: toRuleTrace(resolved.rule, resolved.source),
    snapshot: {
      ...calculated.snapshot,
      sourceCutResultId: sourceCut.cutId,
      sourceProfileId: sourceCut.profileId,
      sourceProfileType: sourceCut.profileType,
      reinforcementProfileId,
    },
  };
}

function getReferenceLength(
  sourceCut: SourcePvcCutForReinforcement,
  context?: ReinforcementReferenceContext | null | undefined,
): number {
  if (context === 'PVC_BASE_CUT_LENGTH' && Number.isFinite(sourceCut.baseCutLengthMm)) {
    return sourceCut.baseCutLengthMm!;
  }

  return sourceCut.finalCutLengthMm;
}

function findBestRule(
  rules: CompanyProductionRule[],
  input: {
    companyId: string;
    productionProfileSystemId: string;
    sourceCut: SourcePvcCutForReinforcement;
    reinforcementProfileId: string;
    verificationStatus?: CompanyProductionRuleVerificationStatus | undefined;
  },
): CompanyProductionRule | null {
  const activeRules = rules
    .filter((rule) => rule.status === 'ACTIVE')
    .filter((rule) => rule.ruleType === 'REINFORCEMENT')
    .filter((rule) => rule.companyId === input.companyId)
    .filter((rule) => rule.productionProfileSystemId === input.productionProfileSystemId)
    .filter((rule) => rule.reinforcementProfileId === input.reinforcementProfileId)
    .filter((rule) => !input.verificationStatus || rule.verificationStatus === input.verificationStatus)
    .filter((rule) => Number.isFinite(rule.valueMm) && rule.valueMm >= 0);

  return (
    activeRules.find((rule) => Boolean(input.sourceCut.profileId) && rule.sourceProfileId === input.sourceCut.profileId) ??
    activeRules.find((rule) => rule.sourceProfileType === input.sourceCut.profileType) ??
    activeRules.find((rule) => !rule.sourceProfileId && !rule.sourceProfileType) ??
    null
  );
}

function missingResult(
  sourceCut: SourcePvcCutForReinforcement,
  reinforcementProfileId: string,
  code: 'MISSING_REINFORCEMENT_RULE' | 'REINFORCEMENT_QUANTITY_RULE_MISSING' | 'INVALID_REINFORCEMENT_LENGTH',
  message: string,
): CalculatedReinforcementResult {
  return {
    status: code,
    sourceCutResultId: sourceCut.cutId,
    sourceProfileId: sourceCut.profileId,
    sourceProfileType: sourceCut.profileType,
    reinforcementProfileId,
    referenceLengthMm: sourceCut.finalCutLengthMm,
    errors: [{ code, message, sourceCutResultId: sourceCut.cutId, profileId: sourceCut.profileId }],
  };
}

function invalidRuleResult(
  code: 'MISSING_REINFORCEMENT_RULE' | 'REINFORCEMENT_QUANTITY_RULE_MISSING' | 'INVALID_REINFORCEMENT_LENGTH',
  message: string,
  rule: CompanyProductionRule,
): CalculatedReinforcementResult {
  return {
    status: code,
    reinforcementProfileId: rule.reinforcementProfileId,
    errors: [{ code, message, ruleId: rule.id }],
  };
}

function applyOperation(referenceLengthMm: number, operation: CompanyProductionRuleOperation, valueMm: number): number {
  return operation === 'ADD' ? referenceLengthMm + valueMm : referenceLengthMm - valueMm;
}

function toRuleTrace(rule: CompanyProductionRule, source: ReinforcementRuleSource): ReinforcementRuleTrace {
  return {
    ruleId: rule.id,
    source,
    referenceContext: rule.reinforcementReferenceContext ?? 'OTHER',
    operation: rule.operation,
    valueMm: rule.valueMm,
    quantityRule: rule.quantityRule ?? 'CUSTOM',
    verificationStatus: rule.verificationStatus,
  };
}
