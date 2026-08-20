import { describe, expect, it } from 'vitest';

import { companyProductionRuleSchema, productionProfileSystemSchema } from '../productionProfileSystemSchema';
import { CompanyProductionRule, ProductionProfileSystem } from '../types';

describe('companyProductionRuleSchema', () => {
  it('allows a catalogProfileId null system to own a company cut rule', () => {
    const system = productionProfileSystemSchema.parse(profileSystem({ catalogProfileId: null }));
    const rule = companyProductionRuleSchema.parse(companyRule({ productionProfileSystemId: system.id }));

    expect(rule.productionProfileSystemId).toBe('TEST-SYSTEM-70');
    expect(rule.valueMm).toBe(64);
  });

  it('rejects negative valueMm', () => {
    expect(companyProductionRuleSchema.safeParse(companyRule({ valueMm: -64 })).success).toBe(false);
  });

  it('rejects missing valueMm', () => {
    const { valueMm, ...invalidRule } = companyRule();
    expect(companyProductionRuleSchema.safeParse(invalidRule).success).toBe(false);
    expect(valueMm).toBe(64);
  });

  it('keeps legacy cuttingRules parseable without requiring company rules', () => {
    const parsed = productionProfileSystemSchema.safeParse({
      ...profileSystem(),
      companyProductionRules: [],
      cuttingRules: [
        {
          id: 'legacy-cut',
          label: 'Legacy cam citasi',
          component: 'GLAZING_BEAD_HORIZONTAL',
          status: 'DRAFT',
          baseDimension: 'GLASS_WIDTH',
          operation: 'SUBTRACT_TECHNICAL_VALUE',
          technicalValueField: 'glazingBeadHorizontalDeductionMm',
          quantity: 2,
        },
      ],
    });

    expect(parsed.success).toBe(true);
  });

  it('accepts glazing payload fields separately from cut values', () => {
    expect(companyProductionRuleSchema.parse(companyRule({
      ruleType: 'GLAZING',
      referenceContext: 'GLASS_OPENING',
      targetContext: 'FIXED_GLAZING_OPENING',
      widthOperation: 'SUBTRACT',
      widthValueMm: 20,
      heightOperation: 'SUBTRACT',
      heightValueMm: 30,
      glazingBeadProfileId: 'bead-1',
    }))).toMatchObject({
      ruleType: 'GLAZING',
      widthValueMm: 20,
      heightValueMm: 30,
      glazingBeadProfileId: 'bead-1',
    });
  });

  it('rejects glazing rules without required width and height values', () => {
    expect(companyProductionRuleSchema.safeParse(companyRule({
      ruleType: 'GLAZING',
      referenceContext: 'GLASS_OPENING',
      targetContext: 'FIXED_GLAZING_OPENING',
      widthOperation: 'SUBTRACT',
      widthValueMm: undefined,
      heightOperation: 'SUBTRACT',
      heightValueMm: undefined,
    })).success).toBe(false);
  });

  it('rejects negative glazing values', () => {
    expect(companyProductionRuleSchema.safeParse(companyRule({
      ruleType: 'GLAZING',
      referenceContext: 'GLASS_OPENING',
      targetContext: 'FIXED_GLAZING_OPENING',
      widthOperation: 'SUBTRACT',
      widthValueMm: -20,
      heightOperation: 'SUBTRACT',
      heightValueMm: 20,
    })).success).toBe(false);
  });

  it('accepts reinforcement payload with explicit profile, reference and quantity rule', () => {
    expect(companyProductionRuleSchema.parse(companyRule({
      ruleType: 'REINFORCEMENT',
      resultProfileType: 'REINFORCEMENT',
      sourceProfileType: 'CASE',
      referenceContext: 'PROFILE_LENGTH',
      reinforcementProfileId: 'steel-1',
      reinforcementReferenceContext: 'PVC_FINAL_CUT_LENGTH',
      quantityRule: 'ONE_PER_SOURCE_PIECE',
      valueMm: 100,
    }))).toMatchObject({
      ruleType: 'REINFORCEMENT',
      reinforcementProfileId: 'steel-1',
      reinforcementReferenceContext: 'PVC_FINAL_CUT_LENGTH',
      quantityRule: 'ONE_PER_SOURCE_PIECE',
    });
  });

  it('rejects reinforcement rules without quantity policy', () => {
    expect(companyProductionRuleSchema.safeParse(companyRule({
      ruleType: 'REINFORCEMENT',
      resultProfileType: 'REINFORCEMENT',
      referenceContext: 'PROFILE_LENGTH',
      reinforcementProfileId: 'steel-1',
      reinforcementReferenceContext: 'PVC_FINAL_CUT_LENGTH',
      quantityRule: undefined,
    })).success).toBe(false);
  });

  it('accepts accessory payload with explicit target, accessory and quantity rule', () => {
    expect(companyProductionRuleSchema.parse(companyRule({
      ruleType: 'ACCESSORY',
      referenceContext: 'OTHER',
      accessoryTargetContext: 'TURN_SASH',
      accessoryOpeningType: 'open-left',
      accessoryId: 'handle-1',
      accessoryCategory: 'HANDLE',
      accessoryUnit: 'PIECE',
      quantityCalculationType: 'FIXED_PER_TARGET',
      quantity: 1,
    }))).toMatchObject({
      ruleType: 'ACCESSORY',
      accessoryTargetContext: 'TURN_SASH',
      accessoryId: 'handle-1',
      quantity: 1,
    });
  });

  it('rejects accessory rules without quantity policy', () => {
    expect(companyProductionRuleSchema.safeParse(companyRule({
      ruleType: 'ACCESSORY',
      referenceContext: 'OTHER',
      accessoryTargetContext: 'TURN_SASH',
      accessoryId: 'handle-1',
      accessoryCategory: 'HANDLE',
      accessoryUnit: 'PIECE',
      quantityCalculationType: undefined,
      quantity: undefined,
    })).success).toBe(false);
  });
});

function companyRule(overrides: Partial<CompanyProductionRule> = {}): CompanyProductionRule {
  return {
    id: 'rule-1',
    companyId: 'company-1',
    productionProfileSystemId: 'TEST-SYSTEM-70',
    ruleType: 'CUT',
    resultProfileType: 'SASH',
    resultProfileId: null,
    sourceProfileId: null,
    targetProfileId: null,
    referenceContext: 'OUTER_DIMENSION',
    operation: 'SUBTRACT',
    valueMm: 64,
    sourceType: 'MANUAL',
    verificationStatus: 'DRAFT',
    status: 'ACTIVE',
    note: null,
    createdAt: '2026-08-11T00:00:00.000Z',
    updatedAt: '2026-08-11T00:00:00.000Z',
    ...overrides,
  };
}

function profileSystem(overrides: Partial<ProductionProfileSystem> = {}): ProductionProfileSystem {
  return {
    id: 'TEST-SYSTEM-70',
    companyId: 'company-1',
    catalogProfileId: null,
    stockCode: 'TEST-KASA',
    manufacturerCode: null,
    displayName: 'Test 70',
    brand: 'TEST',
    seriesName: 'TEST-SERIES',
    version: '1.0.0',
    profileType: 'CASE',
    materialType: 'PVC',
    color: null,
    status: 'DRAFT',
    verificationStatus: 'draft',
    sourceReferences: [],
    profileCatalog: [],
    frameProfileCode: 'TEST-KASA',
    sectionImageUrl: null,
    technicalSourceType: null,
    technicalSourceUrl: null,
    technicalSourcePage: null,
    technicalSourceNote: null,
    weldingAllowanceMode: 'INCLUDED_BY_MACHINE',
    technicalValues: {
      stockLengthMm: tv(6000, 'MM'),
      horizontalFrameAdjustmentMm: tv(0, 'MM'),
      verticalFrameAdjustmentMm: tv(0, 'MM'),
      horizontalCutAngleDeg: tv(45, 'DEGREE'),
      verticalCutAngleDeg: tv(45, 'DEGREE'),
      sawKerfMm: tv(3, 'MM'),
      startTrimMm: tv(0, 'MM'),
      endTrimMm: tv(0, 'MM'),
      weldingAllowanceMmPerEnd: tv(0, 'MM'),
    },
    cuttingRules: [],
    companyProductionRules: [],
    companyCompatibilities: [],
    createdAt: '2026-08-11T00:00:00.000Z',
    updatedAt: '2026-08-11T00:00:00.000Z',
    ...overrides,
  };
}

function tv(value: number, unit: 'MM' | 'DEGREE') {
  return {
    value,
    unit,
    status: 'DRAFT' as const,
  };
}
