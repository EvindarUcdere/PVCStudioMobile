import { describe, expect, it } from 'vitest';

import {
  applyCutRule,
  calculateCutWithCompanyRule,
  createMissingCutRuleResult,
  getOverallCutStatus,
} from '../cutCalculation';
import { CompanyProductionRule, ProductionProfileSystem } from '../types';

describe('cutCalculation', () => {
  it('applies a subtract cut rule without rounding', () => {
    expect(applyCutRule({ referenceMeasurementMm: 1500.5, rule: companyRule({ valueMm: 64 }) })).toEqual({
      status: 'SUCCESS',
      valueMm: 1436.5,
      operation: 'SUBTRACT',
      ruleValueMm: 64,
    });
  });

  it('applies an add cut rule', () => {
    expect(applyCutRule({
      referenceMeasurementMm: 1500,
      rule: companyRule({ operation: 'ADD', valueMm: 6 }),
    })).toMatchObject({
      status: 'SUCCESS',
      valueMm: 1506,
    });
  });

  it('returns invalid result for negative cut length', () => {
    expect(applyCutRule({ referenceMeasurementMm: 50, rule: companyRule({ valueMm: 64 }) })).toMatchObject({
      status: 'INVALID_RESULT',
      reason: 'INVALID_CUT_LENGTH',
      valueMm: -14,
    });
  });

  it('returns missing cut rule without using the raw reference as result', () => {
    const result = createMissingCutRuleResult({
      profileType: 'SASH',
      referenceContext: 'OUTER_DIMENSION',
      referenceMeasurementMm: 1500,
      productionProfileSystemId: 'system-1',
    });

    expect(result.status).toBe('MISSING_RULE');
    expect('finalCutLengthMm' in result).toBe(false);
  });

  it('adds total welding allowance after base cut length', () => {
    const result = calculateCutWithCompanyRule({
      productionProfileSystem: system({
        productionOverrides: {
          weldingAllowanceMethod: 'ADD_TO_CUT',
          weldingAllowanceMm: 6,
          weldingAllowanceScope: 'PER_PIECE_TOTAL',
        },
      }),
      profileType: 'CASE',
      referenceContext: 'OUTER_DIMENSION',
      referenceMeasurementMm: 1500,
      rule: companyRule({ valueMm: 64 }),
      ruleSource: 'COMPANY',
    });

    expect(result).toMatchObject({
      status: 'SUCCESS',
      baseCutLengthMm: 1436,
      weldingAllowanceAppliedMm: 6,
      finalCutLengthMm: 1442,
    });
  });

  it('does not apply allowance when machine handles it', () => {
    const result = calculateCutWithCompanyRule({
      productionProfileSystem: system({
        productionOverrides: {
          weldingAllowanceMethod: 'MACHINE_HANDLES',
          weldingAllowanceMm: 6,
        },
      }),
      profileType: 'CASE',
      referenceContext: 'OUTER_DIMENSION',
      referenceMeasurementMm: 1500,
      rule: companyRule({ valueMm: 64 }),
      ruleSource: 'COMPANY',
    });

    expect(result).toMatchObject({
      status: 'SUCCESS',
      finalCutLengthMm: 1436,
      weldingAllowanceAppliedMm: 0,
    });
  });

  it('does not apply allowance when method is none', () => {
    const result = calculateCutWithCompanyRule({
      productionProfileSystem: system({
        productionOverrides: {
          weldingAllowanceMethod: 'NONE',
          weldingAllowanceMm: 6,
        },
      }),
      profileType: 'CASE',
      referenceContext: 'OUTER_DIMENSION',
      referenceMeasurementMm: 1500,
      rule: companyRule({ valueMm: 64 }),
      ruleSource: 'COMPANY',
    });

    expect(result).toMatchObject({
      status: 'SUCCESS',
      finalCutLengthMm: 1436,
      weldingAllowanceAppliedMm: 0,
    });
  });

  it('applies per-cut-end allowance only with explicit welded end count', () => {
    const result = calculateCutWithCompanyRule({
      productionProfileSystem: system({
        productionOverrides: {
          weldingAllowanceMethod: 'ADD_TO_CUT',
          weldingAllowanceMm: 3,
          weldingAllowanceScope: 'PER_CUT_END',
        },
      }),
      profileType: 'CASE',
      referenceContext: 'OUTER_DIMENSION',
      referenceMeasurementMm: 1500,
      rule: companyRule({ valueMm: 64 }),
      ruleSource: 'COMPANY',
      weldedEndCount: 2,
    });

    expect(result).toMatchObject({
      status: 'SUCCESS',
      finalCutLengthMm: 1442,
      weldingAllowance: {
        weldedEndCount: 2,
        appliedTotalMm: 6,
      },
    });
  });

  it('blocks per-cut-end allowance when welded end count is unknown', () => {
    const result = calculateCutWithCompanyRule({
      productionProfileSystem: system({
        productionOverrides: {
          weldingAllowanceMethod: 'ADD_TO_CUT',
          weldingAllowanceMm: 3,
          weldingAllowanceScope: 'PER_CUT_END',
        },
      }),
      profileType: 'SASH',
      referenceContext: 'OUTER_DIMENSION',
      referenceMeasurementMm: 1500,
      rule: companyRule({ valueMm: 64 }),
      ruleSource: 'COMPANY',
    });

    expect(result.status).toBe('WELDED_END_COUNT_UNKNOWN');
  });

  it('does not apply saw kerf or trimming allowance to final cut length', () => {
    const result = calculateCutWithCompanyRule({
      productionProfileSystem: system({
        productionOverrides: {
          weldingAllowanceMethod: 'MACHINE_HANDLES',
          sawKerfMm: 5,
          trimmingAllowanceMm: 0.7,
        },
      }),
      profileType: 'CASE',
      referenceContext: 'OUTER_DIMENSION',
      referenceMeasurementMm: 1500,
      rule: companyRule({ valueMm: 64 }),
      ruleSource: 'COMPANY',
    });

    expect(result).toMatchObject({
      status: 'SUCCESS',
      baseCutLengthMm: 1436,
      finalCutLengthMm: 1436,
    });
  });

  it('keeps snapshot independent from later rule changes', () => {
    const rule = companyRule({ valueMm: 64 });
    const first = calculateCutWithCompanyRule({
      productionProfileSystem: system({ productionOverrides: { weldingAllowanceMethod: 'NONE' } }),
      profileType: 'CASE',
      referenceContext: 'OUTER_DIMENSION',
      referenceMeasurementMm: 1500,
      rule,
      ruleSource: 'COMPANY',
    });

    rule.valueMm = 65;
    const second = calculateCutWithCompanyRule({
      productionProfileSystem: system({ productionOverrides: { weldingAllowanceMethod: 'NONE' } }),
      profileType: 'CASE',
      referenceContext: 'OUTER_DIMENSION',
      referenceMeasurementMm: 1500,
      rule,
      ruleSource: 'COMPANY',
    });

    expect(first.status === 'SUCCESS' ? first.snapshot.ruleValueMm : null).toBe(64);
    expect(first.status === 'SUCCESS' ? first.finalCutLengthMm : null).toBe(1436);
    expect(second.status === 'SUCCESS' ? second.snapshot.ruleValueMm : null).toBe(65);
    expect(second.status === 'SUCCESS' ? second.finalCutLengthMm : null).toBe(1435);
  });

  it('reports partial overall status when some cuts fail', () => {
    const success = calculateCutWithCompanyRule({
      productionProfileSystem: system({ productionOverrides: { weldingAllowanceMethod: 'NONE' } }),
      profileType: 'CASE',
      referenceContext: 'OUTER_DIMENSION',
      referenceMeasurementMm: 1500,
      rule: companyRule({ valueMm: 64 }),
      ruleSource: 'COMPANY',
    });
    const missing = createMissingCutRuleResult({
      profileType: 'SASH',
      referenceContext: 'OUTER_DIMENSION',
      referenceMeasurementMm: 1500,
      productionProfileSystemId: 'system-1',
    });

    expect(getOverallCutStatus([success, missing])).toBe('PARTIAL');
  });
});

function companyRule(overrides: Partial<CompanyProductionRule> = {}): CompanyProductionRule {
  return {
    id: 'rule-1',
    companyId: 'company-1',
    productionProfileSystemId: 'system-1',
    ruleType: 'CUT',
    resultProfileType: 'CASE',
    resultProfileId: null,
    referenceContext: 'OUTER_DIMENSION',
    operation: 'SUBTRACT',
    valueMm: 64,
    sourceType: 'MANUAL',
    verificationStatus: 'VERIFIED',
    status: 'ACTIVE',
    createdAt: '2026-08-13T00:00:00.000Z',
    updatedAt: '2026-08-13T00:00:00.000Z',
    ...overrides,
  };
}

function system(overrides: Partial<ProductionProfileSystem> = {}): ProductionProfileSystem {
  return {
    id: 'system-1',
    companyId: 'company-1',
    catalogProfileId: null,
    displayName: 'Manual system',
    brand: '',
    seriesName: '',
    version: '1.0.0',
    status: 'VERIFIED',
    verificationStatus: 'measured',
    sourceReferences: [],
    profileCatalog: [],
    frameProfileCode: 'FRAME-1',
    weldingAllowanceMode: 'NOT_APPLICABLE',
    productionOverrides: {
      weldingAllowanceMethod: 'NONE',
    },
    companyProductionRules: [],
    technicalValues: {
      stockLengthMm: tv(6000, 'MM'),
      horizontalFrameAdjustmentMm: tv(0, 'MM'),
      verticalFrameAdjustmentMm: tv(0, 'MM'),
      horizontalCutAngleDeg: tv(45, 'DEGREE'),
      verticalCutAngleDeg: tv(45, 'DEGREE'),
      sawKerfMm: tv(0, 'MM'),
      startTrimMm: tv(0, 'MM'),
      endTrimMm: tv(0, 'MM'),
      weldingAllowanceMmPerEnd: tv(0, 'MM'),
    },
    cuttingRules: [],
    createdAt: '2026-08-13T00:00:00.000Z',
    updatedAt: '2026-08-13T00:00:00.000Z',
    ...overrides,
  };
}

function tv(value: number, unit: 'MM' | 'DEGREE') {
  return {
    value,
    unit,
    status: 'VERIFIED' as const,
  };
}
