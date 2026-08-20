import { StockOptimizationResult } from '../inventory/profileCutOptimization';
import { CalculatedAccessoryResult } from './accessoryCalculation';
import { CalculatedGlassResult } from './glazingCalculation';
import { CalculatedReinforcementResult } from './reinforcementCalculation';
import { CalculatedCutResult, ProductionCalculationResult } from './types';

export type ProductionSafetyStatus = 'SAFE' | 'WARNING' | 'BLOCKED';

export type ProductionSafetyIssueCode =
  | 'CALCULATION_BLOCKED'
  | 'CALCULATION_PARTIAL'
  | 'MISSING_CUT_RULE'
  | 'UNVERIFIED_CUT_RULE'
  | 'LEGACY_CUT_RULE'
  | 'MISSING_GLAZING_RULE'
  | 'UNVERIFIED_GLAZING_RULE'
  | 'LEGACY_GLAZING_RULE'
  | 'INVALID_GLASS_SIZE'
  | 'GLASS_THICKNESS_INCOMPATIBLE'
  | 'MISSING_REINFORCEMENT_PROFILE'
  | 'MISSING_REINFORCEMENT_RULE'
  | 'MISSING_REINFORCEMENT_QUANTITY_RULE'
  | 'UNVERIFIED_REINFORCEMENT_RULE'
  | 'LEGACY_REINFORCEMENT_RULE'
  | 'INVALID_REINFORCEMENT_LENGTH'
  | 'REINFORCEMENT_REQUIREMENT_UNKNOWN'
  | 'MISSING_ACCESSORY_RULE'
  | 'UNVERIFIED_ACCESSORY_RULE'
  | 'LEGACY_ACCESSORY_RULE'
  | 'MISSING_ACCESSORY'
  | 'AMBIGUOUS_ACCESSORY_RULE'
  | 'ACCESSORY_REQUIREMENT_UNKNOWN'
  | 'MISSING_ACCESSORY_QUANTITY_RULE'
  | 'INVALID_ACCESSORY_QUANTITY'
  | 'MISSING_WELDING_ALLOWANCE'
  | 'MISSING_WELDING_ALLOWANCE_SCOPE'
  | 'WELDED_END_COUNT_UNKNOWN'
  | 'STOCK_PLAN_BLOCKED';

export type ProductionSafetyIssue = {
  code: ProductionSafetyIssueCode;
  message: string;
  severity: 'warning' | 'blocked';
  ruleId?: string | undefined;
  profileId?: string | null | undefined;
};

export type ProductionSafetyResult = {
  status: ProductionSafetyStatus;
  issues: ProductionSafetyIssue[];
  canCreateProductionPdf: boolean;
  canCreateDraftPreviewPdf: boolean;
};

export function evaluateProductionSafety({
  productionResult,
  stockOptimizationResults = [],
  glassResults = [],
  reinforcementResults = [],
  accessoryResults = [],
}: {
  productionResult: ProductionCalculationResult | null | undefined;
  stockOptimizationResults?: StockOptimizationResult[] | undefined;
  glassResults?: CalculatedGlassResult[] | undefined;
  reinforcementResults?: CalculatedReinforcementResult[] | undefined;
  accessoryResults?: CalculatedAccessoryResult[] | undefined;
}): ProductionSafetyResult {
  if (!productionResult) {
    return blocked([
      {
        code: 'CALCULATION_BLOCKED',
        message: 'Gercek uretim hesabi bulunmuyor.',
        severity: 'blocked',
      },
    ]);
  }

  if (!productionResult.ok) {
    return blocked([
      {
        code: 'CALCULATION_BLOCKED',
        message: 'Uretim hesabi tamamlanamadi.',
        severity: 'blocked',
      },
      ...productionResult.issues.map<ProductionSafetyIssue>((issue) => ({
        code: issue.code === 'MISSING_CUT_RULE' ? 'MISSING_CUT_RULE' : 'CALCULATION_BLOCKED',
        message: issue.message,
        severity: 'blocked',
      })),
    ]);
  }

  const cutIssues = (productionResult.cutResults ?? []).flatMap((result) => evaluateCutResultSafety(result));
  const glassIssues = glassResults.flatMap((result) => evaluateGlassResultSafety(result));
  const reinforcementIssues = reinforcementResults.flatMap((result) => evaluateReinforcementResultSafety(result));
  const accessoryIssues = accessoryResults.flatMap((result) => evaluateAccessoryResultSafety(result));
  const stockIssues = stockOptimizationResults.flatMap((result) => evaluateStockSafety(result));
  const calculationIssues: ProductionSafetyIssue[] =
    productionResult.overallStatus && productionResult.overallStatus !== 'COMPLETE'
      ? [
          {
            code: 'CALCULATION_PARTIAL',
            message: 'Uretim hesabi eksik bilgiyle tamamlandi.',
            severity: productionResult.overallStatus === 'BLOCKED' ? 'blocked' : 'warning',
          },
        ]
      : [];
  const issues = [
    ...calculationIssues,
    ...cutIssues,
    ...glassIssues,
    ...reinforcementIssues,
    ...accessoryIssues,
    ...stockIssues,
  ];

  if (issues.some((issue) => issue.severity === 'blocked')) {
    return blocked(issues);
  }

  return {
    status: issues.length > 0 ? 'WARNING' : 'SAFE',
    issues,
    canCreateProductionPdf: issues.length === 0,
    canCreateDraftPreviewPdf: true,
  };
}

function evaluateAccessoryResultSafety(result: CalculatedAccessoryResult): ProductionSafetyIssue[] {
  if (result.status === 'NOT_REQUIRED') {
    return [];
  }

  if (result.status === 'ACCESSORY_REQUIREMENT_UNKNOWN') {
    return [{
      code: 'ACCESSORY_REQUIREMENT_UNKNOWN',
      message: 'Aksesuar gerekliligi belirlenmemis.',
      severity: 'blocked',
    }];
  }

  if (result.status === 'MISSING_ACCESSORY_RULE') {
    return [{
      code: 'MISSING_ACCESSORY_RULE',
      message: 'Aksesuar BOM kurali eksik.',
      severity: 'blocked',
    }];
  }

  if (result.status === 'AMBIGUOUS_ACCESSORY_RULE') {
    return [{
      code: 'AMBIGUOUS_ACCESSORY_RULE',
      message: 'Aksesuar BOM kuralinda birden fazla eslesme var.',
      severity: 'blocked',
    }];
  }

  if (result.status === 'MISSING_ACCESSORY') {
    return [{
      code: 'MISSING_ACCESSORY',
      message: 'Aksesuar stok/katalog kaydi bulunamadi.',
      severity: 'blocked',
      ruleId: result.errors[0]?.ruleId,
    }];
  }

  if (result.status === 'ACCESSORY_QUANTITY_RULE_MISSING') {
    return [{
      code: 'MISSING_ACCESSORY_QUANTITY_RULE',
      message: 'Aksesuar adet kurali eksik.',
      severity: 'blocked',
      ruleId: result.errors[0]?.ruleId,
    }];
  }

  if (result.status === 'INVALID_ACCESSORY_QUANTITY') {
    return [{
      code: 'INVALID_ACCESSORY_QUANTITY',
      message: 'Aksesuar adedi uretim icin gecersiz.',
      severity: 'blocked',
      ruleId: result.errors[0]?.ruleId,
    }];
  }

  if (result.status !== 'SUCCESS') {
    return [];
  }

  if (result.ruleTrace.source === 'LEGACY') {
    return [{
      code: 'LEGACY_ACCESSORY_RULE',
      message: 'Eski aksesuar kurali otomatik olarak guvenli kabul edilmedi.',
      severity: 'warning',
      ruleId: result.ruleTrace.ruleId,
    }];
  }

  if (result.ruleTrace.verificationStatus === 'DRAFT' || result.ruleTrace.verificationStatus === undefined) {
    return [{
      code: 'UNVERIFIED_ACCESSORY_RULE',
      message: 'Aksesuar kurali henuz atolyede dogrulanmamis.',
      severity: 'blocked',
      ruleId: result.ruleTrace.ruleId,
    }];
  }

  if (result.ruleTrace.verificationStatus === 'LEGACY') {
    return [{
      code: 'LEGACY_ACCESSORY_RULE',
      message: 'Eski aksesuar kurali icin atolyede dogrulama onerilir.',
      severity: 'warning',
      ruleId: result.ruleTrace.ruleId,
    }];
  }

  return [];
}

function evaluateReinforcementResultSafety(result: CalculatedReinforcementResult): ProductionSafetyIssue[] {
  if (result.status === 'NOT_REQUIRED') {
    return [];
  }

  if (result.status === 'REINFORCEMENT_REQUIREMENT_UNKNOWN') {
    return [
      {
        code: 'REINFORCEMENT_REQUIREMENT_UNKNOWN',
        message: 'Destek saci gerekliligi belirlenmemis.',
        severity: 'blocked',
      },
    ];
  }

  if (result.status === 'MISSING_REINFORCEMENT_PROFILE') {
    return [
      {
        code: 'MISSING_REINFORCEMENT_PROFILE',
        message: 'Gerekli destek saci profili secilmemis.',
        severity: 'blocked',
      },
    ];
  }

  if (result.status === 'MISSING_REINFORCEMENT_RULE') {
    return [
      {
        code: 'MISSING_REINFORCEMENT_RULE',
        message: 'Destek saci kesim kurali eksik.',
        severity: 'blocked',
        profileId: result.sourceProfileId,
      },
    ];
  }

  if (result.status === 'REINFORCEMENT_QUANTITY_RULE_MISSING') {
    return [
      {
        code: 'MISSING_REINFORCEMENT_QUANTITY_RULE',
        message: 'Destek saci adet kurali eksik.',
        severity: 'blocked',
        profileId: result.sourceProfileId,
      },
    ];
  }

  if (result.status === 'INVALID_REINFORCEMENT_LENGTH') {
    return [
      {
        code: 'INVALID_REINFORCEMENT_LENGTH',
        message: 'Destek saci boyu uretim icin gecersiz.',
        severity: 'blocked',
        profileId: result.sourceProfileId,
      },
    ];
  }

  if (result.status !== 'SUCCESS') {
    return [];
  }

  if (result.ruleTrace.source === 'LEGACY') {
    return [
      {
        code: 'LEGACY_REINFORCEMENT_RULE',
        message: 'Eski destek saci kurali otomatik olarak guvenli kabul edilmedi.',
        severity: 'warning',
        ruleId: result.ruleTrace.ruleId,
        profileId: result.sourceProfileId,
      },
    ];
  }

  if (result.ruleTrace.verificationStatus === 'DRAFT' || result.ruleTrace.verificationStatus === undefined) {
    return [
      {
        code: 'UNVERIFIED_REINFORCEMENT_RULE',
        message: 'Destek saci kurali henuz atolyede dogrulanmamis.',
        severity: 'blocked',
        ruleId: result.ruleTrace.ruleId,
        profileId: result.sourceProfileId,
      },
    ];
  }

  if (result.ruleTrace.verificationStatus === 'LEGACY') {
    return [
      {
        code: 'LEGACY_REINFORCEMENT_RULE',
        message: 'Eski destek saci kurali icin atolyede dogrulama onerilir.',
        severity: 'warning',
        ruleId: result.ruleTrace.ruleId,
        profileId: result.sourceProfileId,
      },
    ];
  }

  return [];
}

function evaluateGlassResultSafety(result: CalculatedGlassResult): ProductionSafetyIssue[] {
  if (result.status === 'MISSING_GLAZING_RULE') {
    return [
      {
        code: 'MISSING_GLAZING_RULE',
        message: 'Cam hesabi kurali eksik.',
        severity: 'blocked',
      },
    ];
  }

  if (result.status === 'INVALID_GLASS_SIZE') {
    return [
      {
        code: 'INVALID_GLASS_SIZE',
        message: 'Cam olcusu uretim icin gecersiz.',
        severity: 'blocked',
      },
    ];
  }

  if (result.status !== 'SUCCESS') {
    return [];
  }

  const successResult = result;

  if (successResult.compatibilityStatus === 'GLASS_THICKNESS_INCOMPATIBLE') {
    return [
      {
        code: 'GLASS_THICKNESS_INCOMPATIBLE',
        message: 'Secilen cam kalinligi profil sistemiyle uyumlu degil.',
        severity: 'blocked',
        ruleId: successResult.ruleTrace.ruleId,
      },
    ];
  }

  if (successResult.ruleTrace.source === 'LEGACY') {
    return [
      {
        code: 'LEGACY_GLAZING_RULE',
        message: 'Eski cam hesabi otomatik olarak guvenli kabul edilmedi.',
        severity: 'warning',
        ruleId: successResult.ruleTrace.ruleId,
      },
    ];
  }

  if (successResult.ruleTrace.verificationStatus === 'DRAFT' || successResult.ruleTrace.verificationStatus === undefined) {
    return [
      {
        code: 'UNVERIFIED_GLAZING_RULE',
        message: 'Cam hesabi kurali henuz atolyede dogrulanmamis.',
        severity: 'blocked',
        ruleId: successResult.ruleTrace.ruleId,
      },
    ];
  }

  if (successResult.ruleTrace.verificationStatus === 'LEGACY') {
    return [
      {
        code: 'LEGACY_GLAZING_RULE',
        message: 'Eski cam hesabi icin atolyede dogrulama onerilir.',
        severity: 'warning',
        ruleId: successResult.ruleTrace.ruleId,
      },
    ];
  }

  return [];
}

function evaluateCutResultSafety(result: CalculatedCutResult): ProductionSafetyIssue[] {
  if (result.status === 'MISSING_RULE') {
    return [
      {
        code: 'MISSING_CUT_RULE',
        message: 'Kesim kurali eksik.',
        severity: 'blocked',
        profileId: result.profileId,
      },
    ];
  }

  if (result.status === 'MISSING_WELDING_ALLOWANCE') {
    return [
      {
        code: 'MISSING_WELDING_ALLOWANCE',
        message: 'Kaynak payi eksik.',
        severity: 'blocked',
        profileId: result.profileId,
      },
    ];
  }

  if (result.status === 'MISSING_WELDING_ALLOWANCE_SCOPE') {
    return [
      {
        code: 'MISSING_WELDING_ALLOWANCE_SCOPE',
        message: 'Kaynak payinin uygulama sekli eksik.',
        severity: 'blocked',
        profileId: result.profileId,
      },
    ];
  }

  if (result.status === 'WELDED_END_COUNT_UNKNOWN') {
    return [
      {
        code: 'WELDED_END_COUNT_UNKNOWN',
        message: 'Kaynak uygulanacak uc sayisi bilinmiyor.',
        severity: 'blocked',
        profileId: result.profileId,
      },
    ];
  }

  if (result.status !== 'SUCCESS') {
    return [
      {
        code: 'CALCULATION_BLOCKED',
        message: 'Kesim sonucu uretim icin kullanilamaz.',
        severity: 'blocked',
        profileId: result.profileId,
      },
    ];
  }

  if (result.ruleTrace.ruleSource === 'LEGACY') {
    return [
      {
        code: 'LEGACY_CUT_RULE',
        message: 'Eski kural otomatik olarak guvenli kabul edilmedi.',
        severity: 'warning',
        ruleId: result.ruleTrace.ruleId,
        profileId: result.profileId,
      },
    ];
  }

  const snapshot = result.snapshot as typeof result.snapshot & {
    verificationStatus?: 'DRAFT' | 'VERIFIED' | 'LEGACY' | undefined;
  };

  if (snapshot.verificationStatus === 'DRAFT' || snapshot.verificationStatus === undefined) {
    return [
      {
        code: 'UNVERIFIED_CUT_RULE',
        message: 'Kesim kurali henuz atolyede dogrulanmamis.',
        severity: 'blocked',
        ruleId: result.ruleTrace.ruleId,
        profileId: result.profileId,
      },
    ];
  }

  if (snapshot.verificationStatus === 'LEGACY') {
    return [
      {
        code: 'LEGACY_CUT_RULE',
        message: 'Eski kural icin atolyede dogrulama onerilir.',
        severity: 'warning',
        ruleId: result.ruleTrace.ruleId,
        profileId: result.profileId,
      },
    ];
  }

  return [];
}

function evaluateStockSafety(result: StockOptimizationResult): ProductionSafetyIssue[] {
  if (result.status !== 'BLOCKED') {
    return [];
  }

  return result.issues.map((issue) => ({
    code: 'STOCK_PLAN_BLOCKED',
    message: issue.message,
    severity: 'blocked',
    profileId: result.profileId,
  }));
}

function blocked(issues: ProductionSafetyIssue[]): ProductionSafetyResult {
  return {
    status: 'BLOCKED',
    issues,
    canCreateProductionPdf: false,
    canCreateDraftPreviewPdf: true,
  };
}
