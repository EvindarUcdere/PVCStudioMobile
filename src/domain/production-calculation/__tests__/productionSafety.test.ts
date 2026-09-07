import { describe, expect, it } from 'vitest';

import { evaluateProductionSafety } from '../productionSafety';
import { CalculatedAccessoryResult } from '../accessoryCalculation';
import { CalculatedGlassResult } from '../glazingCalculation';
import { CalculatedReinforcementResult } from '../reinforcementCalculation';
import { CalculatedCutResult, ProductionCalculationResult } from '../types';

describe('productionSafety', () => {
  it('allows production pdf when every cut rule is verified and stock plan is complete', () => {
    const safety = evaluateProductionSafety({
      productionResult: productionResult(cutResult({ verificationStatus: 'VERIFIED' })),
      stockOptimizationResults: [
        {
          status: 'COMPLETE',
          profileId: 'profile-1',
          stockLengthMm: 6000,
          sawKerfMm: 3,
          kerfStrategy: 'PER_PIECE_CUT',
          bars: [],
          totalBars: 1,
          totalCutLengthMm: 1200,
          totalKerfLossMm: 3,
          totalWasteMm: 4797,
          requiredBars: 1,
        },
      ],
    });

    expect(safety.status).toBe('SAFE');
    expect(safety.canCreateProductionPdf).toBe(true);
  });

  it('allows production pdf with a warning when a draft cut rule is used', () => {
    const safety = evaluateProductionSafety({
      productionResult: productionResult(cutResult({ verificationStatus: 'DRAFT' })),
    });

    expect(safety.status).toBe('WARNING');
    expect(safety.canCreateProductionPdf).toBe(true);
    expect(safety.issues[0]?.code).toBe('UNVERIFIED_CUT_RULE');
  });

  it('blocks production pdf when a cut rule is missing', () => {
    const safety = evaluateProductionSafety({
      productionResult: productionResult({
        status: 'MISSING_RULE',
        profileId: 'profile-1',
        profileType: 'CASE',
        referenceContext: 'OUTER_DIMENSION',
        referenceMeasurementMm: 1400,
        errors: [{ code: 'MISSING_CUT_RULE', message: 'Kesim kurali eksik.' }],
      }),
    });

    expect(safety.status).toBe('BLOCKED');
    expect(safety.issues[0]?.code).toBe('MISSING_CUT_RULE');
  });

  it('does not treat legacy rules as safe automatically', () => {
    const safety = evaluateProductionSafety({
      productionResult: productionResult(cutResult({ verificationStatus: 'LEGACY', ruleSource: 'LEGACY' })),
    });

    expect(safety.status).toBe('WARNING');
    expect(safety.canCreateProductionPdf).toBe(true);
  });

  it('allows production pdf with a warning when a draft glazing rule is used', () => {
    const safety = evaluateProductionSafety({
      productionResult: productionResult(cutResult({ verificationStatus: 'VERIFIED' })),
      glassResults: [glassResult({ verificationStatus: 'DRAFT' })],
    });

    expect(safety.status).toBe('WARNING');
    expect(safety.canCreateProductionPdf).toBe(true);
    expect(safety.issues.some((issue) => issue.code === 'UNVERIFIED_GLAZING_RULE')).toBe(true);
  });

  it('blocks production pdf when a glazing rule is missing', () => {
    const safety = evaluateProductionSafety({
      productionResult: productionResult(cutResult({ verificationStatus: 'VERIFIED' })),
      glassResults: [
        {
          status: 'MISSING_GLAZING_RULE',
          openingId: 'opening-1',
          glazingContext: 'FIXED_GLAZING_OPENING',
          referenceWidthMm: 800,
          referenceHeightMm: 1200,
          errors: [{ code: 'MISSING_GLAZING_RULE', message: 'Cam hesabi kurali eksik.' }],
        },
      ],
    });

    expect(safety.status).toBe('BLOCKED');
    expect(safety.issues.some((issue) => issue.code === 'MISSING_GLAZING_RULE')).toBe(true);
  });

  it('allows verified glazing results when cut rules are also safe', () => {
    const safety = evaluateProductionSafety({
      productionResult: productionResult(cutResult({ verificationStatus: 'VERIFIED' })),
      glassResults: [glassResult({ verificationStatus: 'VERIFIED' })],
    });

    expect(safety.status).toBe('SAFE');
    expect(safety.canCreateProductionPdf).toBe(true);
  });

  it('allows production pdf with a warning when a draft reinforcement rule is used', () => {
    const safety = evaluateProductionSafety({
      productionResult: productionResult(cutResult({ verificationStatus: 'VERIFIED' })),
      reinforcementResults: [reinforcementResult({ verificationStatus: 'DRAFT' })],
    });

    expect(safety.status).toBe('WARNING');
    expect(safety.canCreateProductionPdf).toBe(true);
    expect(safety.issues.some((issue) => issue.code === 'UNVERIFIED_REINFORCEMENT_RULE')).toBe(true);
  });

  it('allows verified reinforcement results when cut rules are also safe', () => {
    const safety = evaluateProductionSafety({
      productionResult: productionResult(cutResult({ verificationStatus: 'VERIFIED' })),
      reinforcementResults: [reinforcementResult({ verificationStatus: 'VERIFIED' })],
    });

    expect(safety.status).toBe('SAFE');
    expect(safety.canCreateProductionPdf).toBe(true);
  });

  it('does not block production pdf when reinforcement is explicitly not required', () => {
    const safety = evaluateProductionSafety({
      productionResult: productionResult(cutResult({ verificationStatus: 'VERIFIED' })),
      reinforcementResults: [{ status: 'NOT_REQUIRED', errors: [] }],
    });

    expect(safety.status).toBe('SAFE');
  });

  it('allows production pdf with a warning when a draft accessory rule is used', () => {
    const safety = evaluateProductionSafety({
      productionResult: productionResult(cutResult({ verificationStatus: 'VERIFIED' })),
      accessoryResults: [accessoryResult({ verificationStatus: 'DRAFT' })],
    });

    expect(safety.status).toBe('WARNING');
    expect(safety.canCreateProductionPdf).toBe(true);
    expect(safety.issues.some((issue) => issue.code === 'UNVERIFIED_ACCESSORY_RULE')).toBe(true);
  });

  it('blocks production pdf when an accessory rule is missing', () => {
    const safety = evaluateProductionSafety({
      productionResult: productionResult(cutResult({ verificationStatus: 'VERIFIED' })),
      accessoryResults: [
        {
          status: 'MISSING_ACCESSORY_RULE',
          targetId: 'sash-1',
          targetContext: 'TURN_SASH',
          errors: [{ code: 'MISSING_ACCESSORY_RULE', message: 'Aksesuar kurali eksik.' }],
        },
      ],
    });

    expect(safety.status).toBe('BLOCKED');
    expect(safety.issues.some((issue) => issue.code === 'MISSING_ACCESSORY_RULE')).toBe(true);
  });

  it('allows verified accessory results when cut rules are also safe', () => {
    const safety = evaluateProductionSafety({
      productionResult: productionResult(cutResult({ verificationStatus: 'VERIFIED' })),
      accessoryResults: [accessoryResult({ verificationStatus: 'VERIFIED' })],
    });

    expect(safety.status).toBe('SAFE');
    expect(safety.canCreateProductionPdf).toBe(true);
  });
});

function productionResult(cut: CalculatedCutResult): ProductionCalculationResult {
  return {
    ok: true,
    calculationMode: 'PRODUCTION',
    designId: 'design-1',
    engineVersion: 'test',
    calculatedAt: '2026-08-14T00:00:00.000Z',
    profileSystemSnapshot: {} as never,
    overallStatus: 'COMPLETE',
    frameCuts: [],
    cutResults: [cut],
  };
}

function cutResult({
  verificationStatus,
  ruleSource = 'COMPANY',
}: {
  verificationStatus: 'DRAFT' | 'VERIFIED' | 'LEGACY';
  ruleSource?: 'COMPANY' | 'VERIFIED_GLOBAL' | 'LEGACY';
}): Extract<CalculatedCutResult, { status: 'SUCCESS' }> {
  return {
    status: 'SUCCESS',
    profileId: 'profile-1',
    profileType: 'CASE',
    referenceContext: 'OUTER_DIMENSION',
    referenceMeasurementMm: 1400,
    baseCutLengthMm: 1336,
    weldingAllowanceAppliedMm: 0,
    finalCutLengthMm: 1336,
    ruleTrace: {
      ruleId: 'rule-1',
      ruleSource,
      referenceContext: 'OUTER_DIMENSION',
      operation: 'SUBTRACT',
      valueMm: 64,
    },
    weldingAllowance: {
      method: 'NONE',
      appliedTotalMm: 0,
    },
    snapshot: {
      profileId: 'profile-1',
      ruleId: 'rule-1',
      operation: 'SUBTRACT',
      ruleValueMm: 64,
      verificationStatus,
      referenceMeasurementMm: 1400,
      baseCutLengthMm: 1336,
      weldingMethod: 'NONE',
      finalCutLengthMm: 1336,
    },
  };
}

function glassResult({
  verificationStatus,
}: {
  verificationStatus: 'DRAFT' | 'VERIFIED' | 'LEGACY';
}): CalculatedGlassResult {
  return {
    status: 'SUCCESS',
    openingId: 'opening-1',
    glazingContext: 'FIXED_GLAZING_OPENING',
    referenceWidthMm: 800,
    referenceHeightMm: 1200,
    glassWidthMm: 780,
    glassHeightMm: 1180,
    ruleTrace: {
      ruleId: 'glazing-rule-1',
      source: verificationStatus === 'LEGACY' ? 'LEGACY' : 'COMPANY',
      widthOperation: 'SUBTRACT',
      widthValueMm: 20,
      heightOperation: 'SUBTRACT',
      heightValueMm: 20,
      verificationStatus,
    },
  };
}

function reinforcementResult({
  verificationStatus,
}: {
  verificationStatus: 'DRAFT' | 'VERIFIED' | 'LEGACY';
}): CalculatedReinforcementResult {
  return {
    status: 'SUCCESS',
    sourceCutResultId: 'cut-1',
    sourceProfileId: 'case-1',
    sourceProfileType: 'CASE',
    reinforcementProfileId: 'steel-1',
    referenceLengthMm: 1500,
    reinforcementLengthMm: 1400,
    quantity: 1,
    ruleTrace: {
      ruleId: 'reinforcement-rule-1',
      source: verificationStatus === 'LEGACY' ? 'LEGACY' : 'COMPANY',
      referenceContext: 'PVC_FINAL_CUT_LENGTH',
      operation: 'SUBTRACT',
      valueMm: 100,
      quantityRule: 'ONE_PER_SOURCE_PIECE',
      verificationStatus,
    },
    snapshot: {
      sourceCutResultId: 'cut-1',
      sourceProfileId: 'case-1',
      sourceProfileType: 'CASE',
      reinforcementProfileId: 'steel-1',
      ruleId: 'reinforcement-rule-1',
      operation: 'SUBTRACT',
      valueMm: 100,
      referenceContext: 'PVC_FINAL_CUT_LENGTH',
      referenceLengthMm: 1500,
      reinforcementLengthMm: 1400,
      quantity: 1,
      verificationStatus,
    },
  };
}

function accessoryResult({
  verificationStatus,
}: {
  verificationStatus: 'DRAFT' | 'VERIFIED' | 'LEGACY';
}): CalculatedAccessoryResult {
  return {
    status: 'SUCCESS',
    targetId: 'sash-1',
    targetContext: 'TURN_SASH',
    accessoryId: 'handle-1',
    stockCode: 'HND-001',
    name: 'Kol',
    category: 'HANDLE',
    unit: 'PIECE',
    quantity: 1,
    sourceTargetIds: ['sash-1'],
    ruleTrace: {
      ruleId: 'accessory-rule-1',
      source: verificationStatus === 'LEGACY' ? 'LEGACY' : 'COMPANY',
      targetContext: 'TURN_SASH',
      quantityCalculationType: 'FIXED_PER_TARGET',
      quantity: 1,
      verificationStatus,
    },
    verificationStatus,
  };
}
