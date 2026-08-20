import { CutRule } from '../profile-catalog/types';
import {
  CalculatedCutResult,
  CompanyProductionRule,
  CompanyProductionRuleOperation,
  CutReferenceContext,
  ProductionCalculationIssue,
  ProductionProfileSystem,
  ProductionProfileType,
  ProductionWeldingAllowanceMethod,
} from './types';

export type ApplyCutRuleInput = {
  referenceMeasurementMm: number;
  rule: CompanyProductionRule | CutRule;
};

export type ApplyCutRuleResult =
  | {
      status: 'SUCCESS';
      valueMm: number;
      operation: CompanyProductionRuleOperation;
      ruleValueMm: number;
    }
  | {
      status: 'INVALID_RESULT';
      reason: 'INVALID_CUT_LENGTH';
      valueMm: number;
    };

export type CalculateCutWithCompanyRuleInput = {
  productionProfileSystem: ProductionProfileSystem;
  profileType: ProductionProfileType;
  profileId?: string | null | undefined;
  referenceContext: CutReferenceContext;
  referenceMeasurementMm: number;
  rule: CompanyProductionRule | CutRule;
  ruleSource: 'COMPANY' | 'VERIFIED_GLOBAL' | 'LEGACY';
  weldedEndCount?: number | undefined;
  horizontalCutAngleDeg?: number | null | undefined;
  verticalCutAngleDeg?: number | null | undefined;
};

export function applyCutRule(input: ApplyCutRuleInput): ApplyCutRuleResult {
  const operation = getRuleOperation(input.rule);
  const ruleValueMm = getRuleValue(input.rule);
  const valueMm =
    operation === 'ADD'
      ? input.referenceMeasurementMm + ruleValueMm
      : input.referenceMeasurementMm - ruleValueMm;

  if (!Number.isFinite(valueMm) || valueMm <= 0) {
    return {
      status: 'INVALID_RESULT',
      reason: 'INVALID_CUT_LENGTH',
      valueMm,
    };
  }

  return {
    status: 'SUCCESS',
    valueMm,
    operation,
    ruleValueMm,
  };
}

export function calculateCutWithCompanyRule(
  input: CalculateCutWithCompanyRuleInput,
): CalculatedCutResult {
  const base = applyCutRule({
    referenceMeasurementMm: input.referenceMeasurementMm,
    rule: input.rule,
  });

  if (base.status !== 'SUCCESS') {
    return errorResult(input, 'INVALID_CUT_LENGTH', [
      {
        code: 'INVALID_CUT_LENGTH',
        message: 'Kesim hesabi sifir veya negatif sonuc verdi.',
      },
    ]);
  }

  const welding = resolveWeldingAllowance(input.productionProfileSystem, input.weldedEndCount);
  if (welding.status !== 'SUCCESS') {
    return errorResult(input, welding.status, [
      {
        code: welding.status,
        message: welding.message,
      },
    ]);
  }

  const finalCutLengthMm = base.valueMm + welding.appliedTotalMm;
  if (!Number.isFinite(finalCutLengthMm) || finalCutLengthMm <= 0) {
    return errorResult(input, 'INVALID_CUT_LENGTH', [
      {
        code: 'INVALID_CUT_LENGTH',
        message: 'Kaynak payi sonrasi kesim olcusu gecersiz.',
      },
    ]);
  }

  const ruleId = getRuleId(input.rule);
  const verificationStatus = getRuleVerificationStatus(input.rule);
  const verifiedAt = getRuleVerifiedAt(input.rule);
  const verifiedByUserId = getRuleVerifiedByUserId(input.rule);
  return {
    status: 'SUCCESS',
    profileId: input.profileId,
    profileType: input.profileType,
    referenceContext: input.referenceContext,
    referenceMeasurementMm: input.referenceMeasurementMm,
    baseCutLengthMm: base.valueMm,
    weldingAllowanceAppliedMm: welding.appliedTotalMm,
    finalCutLengthMm,
    horizontalCutAngleDeg: input.horizontalCutAngleDeg,
    verticalCutAngleDeg: input.verticalCutAngleDeg,
    ruleTrace: {
      ruleId,
      ruleSource: input.ruleSource,
      referenceContext: input.referenceContext,
      operation: base.operation,
      valueMm: base.ruleValueMm,
    },
    weldingAllowance: {
      method: welding.method,
      scope: welding.scope,
      valueMm: welding.valueMm,
      weldedEndCount: welding.weldedEndCount,
      appliedTotalMm: welding.appliedTotalMm,
    },
    snapshot: {
      profileId: input.profileId,
      ruleId,
      operation: base.operation,
      ruleValueMm: base.ruleValueMm,
      ...(verificationStatus ? { verificationStatus } : {}),
      ...(verifiedAt !== undefined ? { verifiedAt } : {}),
      ...(verifiedByUserId !== undefined ? { verifiedByUserId } : {}),
      referenceMeasurementMm: input.referenceMeasurementMm,
      baseCutLengthMm: base.valueMm,
      weldingMethod: welding.method,
      weldingScope: welding.scope,
      weldingValueMm: welding.valueMm,
      weldedEndCount: welding.weldedEndCount,
      finalCutLengthMm,
    },
  };
}

export function getOverallCutStatus(
  results: CalculatedCutResult[],
): 'COMPLETE' | 'PARTIAL' | 'BLOCKED' {
  const successCount = results.filter((result) => result.status === 'SUCCESS').length;
  if (successCount === results.length && results.length > 0) {
    return 'COMPLETE';
  }

  if (successCount > 0) {
    return 'PARTIAL';
  }

  return 'BLOCKED';
}

export function createMissingCutRuleResult(input: {
  profileType: ProductionProfileType;
  profileId?: string | null | undefined;
  referenceContext: CutReferenceContext;
  referenceMeasurementMm: number;
  productionProfileSystemId: string;
}): CalculatedCutResult {
  return {
    status: 'MISSING_RULE',
    profileId: input.profileId,
    profileType: input.profileType,
    referenceContext: input.referenceContext,
    referenceMeasurementMm: input.referenceMeasurementMm,
    errors: [
      {
        code: 'MISSING_CUT_RULE',
        message: `${input.profileType} icin ${input.referenceContext} kesim hesabi tanimlanmamis.`,
      },
    ],
  };
}

function resolveWeldingAllowance(
  profileSystem: ProductionProfileSystem,
  weldedEndCount: number | undefined,
):
  | {
      status: 'SUCCESS';
      method: ProductionWeldingAllowanceMethod;
      scope: NonNullable<ProductionProfileSystem['productionOverrides']>['weldingAllowanceScope'];
      valueMm: number | null;
      weldedEndCount?: number | undefined;
      appliedTotalMm: number;
    }
  | {
      status: 'MISSING_WELDING_ALLOWANCE' | 'MISSING_WELDING_ALLOWANCE_SCOPE' | 'WELDED_END_COUNT_UNKNOWN';
      message: string;
    } {
  const overrides = profileSystem.productionOverrides;
  const method: ProductionWeldingAllowanceMethod = overrides?.weldingAllowanceMethod ?? legacyWeldingMethod(profileSystem);

  if (method === 'MACHINE_HANDLES' || method === 'NONE') {
    return {
      status: 'SUCCESS',
      method,
      scope: overrides?.weldingAllowanceScope ?? null,
      valueMm: overrides?.weldingAllowanceMm ?? null,
      appliedTotalMm: 0,
    };
  }

  const valueMm = overrides?.weldingAllowanceMm ?? null;
  if (valueMm === null || !Number.isFinite(valueMm) || valueMm < 0) {
    return {
      status: 'MISSING_WELDING_ALLOWANCE',
      message: 'Kaynak payi tanimlanmamis.',
    };
  }

  const scope = overrides?.weldingAllowanceScope ?? null;
  if (!scope) {
    return {
      status: 'MISSING_WELDING_ALLOWANCE_SCOPE',
      message: 'Kaynak payinin nasil uygulanacagi secilmemis.',
    };
  }

  if (scope === 'PER_PIECE_TOTAL') {
    return {
      status: 'SUCCESS',
      method,
      scope,
      valueMm,
      appliedTotalMm: valueMm,
    };
  }

  if (weldedEndCount === undefined || !Number.isFinite(weldedEndCount)) {
    return {
      status: 'WELDED_END_COUNT_UNKNOWN',
      message: 'Kaynak payi uc basina tanimli ancak kaynak yapilacak uc sayisi belirlenemedi.',
    };
  }

  return {
    status: 'SUCCESS',
    method,
    scope,
    valueMm,
    weldedEndCount,
    appliedTotalMm: valueMm * weldedEndCount,
  };
}

function legacyWeldingMethod(profileSystem: ProductionProfileSystem): ProductionWeldingAllowanceMethod {
  switch (profileSystem.weldingAllowanceMode) {
    case 'ADD_TO_CUT_LENGTH':
      return 'ADD_TO_CUT';
    case 'INCLUDED_BY_MACHINE':
      return 'MACHINE_HANDLES';
    case 'NOT_APPLICABLE':
      return 'NONE';
  }
}

function errorResult(
  input: CalculateCutWithCompanyRuleInput,
  status: Exclude<CalculatedCutResult['status'], 'SUCCESS' | 'MISSING_RULE'>,
  errors: ProductionCalculationIssue[],
): CalculatedCutResult {
  return {
    status,
    profileId: input.profileId,
    profileType: input.profileType,
    referenceContext: input.referenceContext,
    referenceMeasurementMm: input.referenceMeasurementMm,
    errors,
  };
}

function getRuleOperation(rule: CompanyProductionRule | CutRule): CompanyProductionRuleOperation {
  if ('ruleType' in rule) {
    return rule.operation;
  }

  return rule.operation;
}

function getRuleValue(rule: CompanyProductionRule | CutRule): number {
  if ('ruleType' in rule) {
    return rule.valueMm;
  }

  return rule.valueMm;
}

function getRuleId(rule: CompanyProductionRule | CutRule): string {
  return rule.id;
}

function getRuleVerificationStatus(
  rule: CompanyProductionRule | CutRule,
): CompanyProductionRule['verificationStatus'] | undefined {
  return 'verificationStatus' in rule ? rule.verificationStatus : undefined;
}

function getRuleVerifiedAt(rule: CompanyProductionRule | CutRule): string | null | undefined {
  return 'verifiedAt' in rule ? rule.verifiedAt : undefined;
}

function getRuleVerifiedByUserId(rule: CompanyProductionRule | CutRule): string | null | undefined {
  return 'verifiedByUserId' in rule ? rule.verifiedByUserId : undefined;
}
