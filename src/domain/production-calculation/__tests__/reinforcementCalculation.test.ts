import { describe, expect, it } from 'vitest';

import {
  aggregateReinforcementBom,
  applyReinforcementRule,
  calculateReinforcementsForCuts,
  optimizeReinforcementStock,
} from '../reinforcementCalculation';
import { CompanyProductionRule, ProductionProfileSystem } from '../types';

describe('reinforcementCalculation', () => {
  it('applies a basic subtract rule without hardcoded defaults', () => {
    const result = applyReinforcementRule({
      referenceLengthMm: 1500,
      rule: reinforcementRule({ valueMm: 100 }),
    });

    expect(result).toMatchObject({
      status: 'SUCCESS',
      reinforcementLengthMm: 1400,
      quantity: 1,
    });
  });

  it('does not clamp invalid reinforcement length', () => {
    expect(
      applyReinforcementRule({
        referenceLengthMm: 50,
        rule: reinforcementRule({ valueMm: 100 }),
      }).status,
    ).toBe('INVALID_REINFORCEMENT_LENGTH');
  });

  it('returns missing rule when reinforcement is required and no rule exists', () => {
    const result = calculateReinforcementsForCuts({
      companyId: 'company-1',
      productionProfileSystemId: 'system-1',
      requirement: 'REQUIRED',
      reinforcementProfileId: 'steel-1',
      sourceCuts: [sourceCut()],
    });

    expect(result.overallStatus).toBe('BLOCKED');
    expect(result.results[0]).toMatchObject({ status: 'MISSING_REINFORCEMENT_RULE' });
  });

  it('does not block when reinforcement is explicitly not required', () => {
    const result = calculateReinforcementsForCuts({
      companyId: 'company-1',
      productionProfileSystemId: 'system-1',
      requirement: 'NOT_REQUIRED',
      sourceCuts: [sourceCut()],
    });

    expect(result).toMatchObject({
      overallStatus: 'COMPLETE',
      results: [],
      bomRows: [],
    });
  });

  it('does not silently treat unknown requirement as not required', () => {
    const result = calculateReinforcementsForCuts({
      companyId: 'company-1',
      productionProfileSystemId: 'system-1',
      requirement: 'UNKNOWN',
      sourceCuts: [sourceCut()],
    });

    expect(result.overallStatus).toBe('BLOCKED');
    expect(result.results[0]).toMatchObject({ status: 'REINFORCEMENT_REQUIREMENT_UNKNOWN' });
  });

  it('does not assume one piece when quantity rule is missing', () => {
    const result = calculateReinforcementsForCuts({
      companyId: 'company-1',
      productionProfileSystemId: 'system-1',
      requirement: 'REQUIRED',
      reinforcementProfileId: 'steel-1',
      sourceCuts: [sourceCut()],
      companyRules: [reinforcementRule({ quantityRule: null })],
    });

    expect(result.results[0]).toMatchObject({ status: 'REINFORCEMENT_QUANTITY_RULE_MISSING' });
  });

  it('aggregates one-per-source-piece results into BOM quantity', () => {
    const result = calculateReinforcementsForCuts({
      companyId: 'company-1',
      productionProfileSystemId: 'system-1',
      requirement: 'REQUIRED',
      reinforcementProfileId: 'steel-1',
      sourceCuts: [sourceCut({ cutId: 'cut-1' }), sourceCut({ cutId: 'cut-2' })],
      companyRules: [reinforcementRule({ valueMm: 100 })],
      reinforcementProfiles: [reinforcementProfile()],
    });

    expect(result.overallStatus).toBe('COMPLETE');
    expect(result.bomRows).toEqual([
      {
        reinforcementProfileId: 'steel-1',
        stockCode: 'ST-01',
        name: 'Destek saci',
        cutLengthMm: 1400,
        quantity: 2,
        sourceCutResultIds: ['cut-1', 'cut-2'],
        sourceProfileIds: ['case-1'],
        status: 'SUCCESS',
      },
    ]);
  });

  it('does not merge different reinforcement profiles or lengths', () => {
    const rows = aggregateReinforcementBom([
      successResult({ sourceCutResultId: 'a', reinforcementProfileId: 'steel-1', reinforcementLengthMm: 1400 }),
      successResult({ sourceCutResultId: 'b', reinforcementProfileId: 'steel-1', reinforcementLengthMm: 1300 }),
      successResult({ sourceCutResultId: 'c', reinforcementProfileId: 'steel-2', reinforcementLengthMm: 1400 }),
    ]);

    expect(rows).toHaveLength(3);
  });

  it('preserves decimal precision', () => {
    const result = applyReinforcementRule({
      referenceLengthMm: 1500.5,
      rule: reinforcementRule({ valueMm: 100.25 }),
    });

    expect(result).toMatchObject({
      status: 'SUCCESS',
      reinforcementLengthMm: 1400.25,
    });
  });

  it('reuses stock optimizer for reinforcement without mixing it with PVC groups', () => {
    const stock = optimizeReinforcementStock({
      bomRows: [
        {
          reinforcementProfileId: 'steel-1',
          cutLengthMm: 1400,
          quantity: 2,
          sourceCutResultIds: ['a', 'b'],
          sourceProfileIds: ['case-1'],
          status: 'SUCCESS',
        },
      ],
      reinforcementProfiles: [reinforcementProfile({ productionOverrides: { stockLengthMm: 3000, sawKerfMm: 5, kerfStrategy: 'PER_PIECE_CUT' } })],
    });

    expect(stock[0]).toMatchObject({
      status: 'COMPLETE',
      profileId: 'steel-1',
      requiredBars: 1,
      totalCutLengthMm: 2800,
      totalKerfLossMm: 10,
    });
  });

  it('does not default missing reinforcement stock length', () => {
    const stock = optimizeReinforcementStock({
      bomRows: [
        {
          reinforcementProfileId: 'steel-1',
          cutLengthMm: 1400,
          quantity: 1,
          sourceCutResultIds: ['a'],
          sourceProfileIds: ['case-1'],
          status: 'SUCCESS',
        },
      ],
      reinforcementProfiles: [reinforcementProfile({ technicalValues: {} as never })],
    });

    expect(stock[0]).toMatchObject({
      status: 'BLOCKED',
      issues: expect.arrayContaining([expect.objectContaining({ code: 'MISSING_STOCK_LENGTH' })]),
    });
  });
});

function sourceCut(overrides: Partial<Parameters<typeof calculateReinforcementsForCuts>[0]['sourceCuts'][number]> = {}) {
  return {
    cutId: 'cut-1',
    profileId: 'case-1',
    profileType: 'CASE' as const,
    baseCutLengthMm: 1480,
    finalCutLengthMm: 1500,
    ...overrides,
  };
}

function reinforcementRule(overrides: Partial<CompanyProductionRule> = {}): CompanyProductionRule {
  return {
    id: 'reinforcement-rule-1',
    companyId: 'company-1',
    productionProfileSystemId: 'system-1',
    ruleType: 'REINFORCEMENT',
    resultProfileType: 'REINFORCEMENT',
    sourceProfileType: 'CASE',
    resultProfileId: null,
    sourceProfileId: null,
    targetProfileId: null,
    referenceContext: 'PROFILE_LENGTH',
    reinforcementReferenceContext: 'PVC_FINAL_CUT_LENGTH',
    reinforcementProfileId: 'steel-1',
    quantityRule: 'ONE_PER_SOURCE_PIECE',
    operation: 'SUBTRACT',
    valueMm: 100,
    sourceType: 'MANUAL',
    verificationStatus: 'VERIFIED',
    status: 'ACTIVE',
    note: null,
    createdAt: '2026-08-17T00:00:00.000Z',
    updatedAt: '2026-08-17T00:00:00.000Z',
    ...overrides,
  };
}

function successResult(overrides: Partial<Extract<ReturnType<typeof applyReinforcementRule>, { status: 'SUCCESS' }>> = {}) {
  return {
    status: 'SUCCESS' as const,
    sourceCutResultId: 'cut-1',
    sourceProfileId: 'case-1',
    sourceProfileType: 'CASE' as const,
    reinforcementProfileId: 'steel-1',
    referenceLengthMm: 1500,
    reinforcementLengthMm: 1400,
    quantity: 1,
    ruleTrace: {
      ruleId: 'rule-1',
      source: 'COMPANY' as const,
      referenceContext: 'PVC_FINAL_CUT_LENGTH' as const,
      operation: 'SUBTRACT' as const,
      valueMm: 100,
      quantityRule: 'ONE_PER_SOURCE_PIECE' as const,
      verificationStatus: 'VERIFIED' as const,
    },
    snapshot: {
      sourceCutResultId: 'cut-1',
      sourceProfileId: 'case-1',
      sourceProfileType: 'CASE' as const,
      reinforcementProfileId: 'steel-1',
      ruleId: 'rule-1',
      operation: 'SUBTRACT' as const,
      valueMm: 100,
      referenceContext: 'PVC_FINAL_CUT_LENGTH' as const,
      referenceLengthMm: 1500,
      reinforcementLengthMm: 1400,
      quantity: 1,
      verificationStatus: 'VERIFIED' as const,
    },
    ...overrides,
  };
}

function reinforcementProfile(overrides: Partial<ProductionProfileSystem> = {}): ProductionProfileSystem {
  return {
    id: 'steel-1',
    companyId: 'company-1',
    catalogProfileId: null,
    stockCode: 'ST-01',
    manufacturerCode: null,
    displayName: 'Destek saci',
    brand: 'MANUEL',
    seriesName: 'S1',
    version: '1.0.0',
    profileType: 'REINFORCEMENT',
    materialType: 'STEEL',
    color: null,
    status: 'VERIFIED',
    verificationStatus: 'measured',
    sourceReferences: [],
    profileCatalog: [],
    frameProfileCode: 'ST-01',
    productionOverrides: {},
    weldingAllowanceMode: 'NOT_APPLICABLE',
    technicalValues: {
      stockLengthMm: { value: 6000, unit: 'MM', status: 'VERIFIED' },
      horizontalFrameAdjustmentMm: { value: 0, unit: 'MM', status: 'VERIFIED' },
      verticalFrameAdjustmentMm: { value: 0, unit: 'MM', status: 'VERIFIED' },
      horizontalCutAngleDeg: { value: 90, unit: 'DEGREE', status: 'VERIFIED' },
      verticalCutAngleDeg: { value: 90, unit: 'DEGREE', status: 'VERIFIED' },
      sawKerfMm: { value: 0, unit: 'MM', status: 'VERIFIED' },
      startTrimMm: { value: 0, unit: 'MM', status: 'VERIFIED' },
      endTrimMm: { value: 0, unit: 'MM', status: 'VERIFIED' },
      weldingAllowanceMmPerEnd: { value: 0, unit: 'MM', status: 'VERIFIED' },
    },
    cuttingRules: [],
    companyProductionRules: [],
    companyCompatibilities: [],
    createdAt: '2026-08-17T00:00:00.000Z',
    updatedAt: '2026-08-17T00:00:00.000Z',
    ...overrides,
  };
}
