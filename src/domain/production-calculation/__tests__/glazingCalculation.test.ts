import { describe, expect, it } from 'vitest';

import {
  aggregateGlassBom,
  applyGlazingRule,
  applyGlazingRuleVerificationTransition,
  calculateGlassForOpenings,
  glassAreaM2,
  resolveGlazingRule,
  validateGlassThicknessCompatibility,
  CompanyGlazingRule,
  GlazingOpening,
} from '../glazingCalculation';
import { ProductionProfileSystem } from '../types';

describe('glazingCalculation', () => {
  it('applies a basic subtract rule without using a default deduction', () => {
    const result = applyGlazingRule({
      openingWidthMm: 800,
      openingHeightMm: 1200,
      rule: glazingRule({ widthValueMm: 20, heightValueMm: 20 }),
    });

    expect(result).toMatchObject({
      status: 'SUCCESS',
      glassWidthMm: 780,
      glassHeightMm: 1180,
    });
  });

  it('keeps width and height rule values independent', () => {
    const result = applyGlazingRule({
      openingWidthMm: 800,
      openingHeightMm: 1200,
      rule: glazingRule({ widthValueMm: 20, heightValueMm: 30 }),
    });

    expect(result).toMatchObject({
      status: 'SUCCESS',
      glassWidthMm: 780,
      glassHeightMm: 1170,
    });
  });

  it('returns MISSING_GLAZING_RULE instead of using the raw opening size', () => {
    const result = calculateGlassForOpenings({
      companyId: 'company-1',
      productionProfileSystemId: 'system-1',
      openings: [opening({ widthMm: 800, heightMm: 1200 })],
    });

    expect(result.overallStatus).toBe('BLOCKED');
    expect(result.results[0]).toMatchObject({
      status: 'MISSING_GLAZING_RULE',
      referenceWidthMm: 800,
      referenceHeightMm: 1200,
    });
    expect(result.bomRows).toEqual([]);
  });

  it('does not clamp invalid glass sizes to zero', () => {
    const result = applyGlazingRule({
      openingWidthMm: 20,
      openingHeightMm: 20,
      rule: glazingRule({ widthValueMm: 30, heightValueMm: 30 }),
    });

    expect(result.status).toBe('INVALID_GLASS_SIZE');
  });

  it('uses the matching context for fixed and sash glazing', () => {
    const fixedResolved = resolveGlazingRule({
      companyId: 'company-1',
      productionProfileSystemId: 'system-1',
      opening: opening({ context: 'FIXED_GLAZING_OPENING' }),
      companyRules: [
        glazingRule({ id: 'fixed-rule', targetContext: 'FIXED_GLAZING_OPENING', widthValueMm: 20 }),
        glazingRule({ id: 'sash-rule', targetContext: 'SASH_INNER_OPENING', widthValueMm: 30 }),
      ],
    });
    const sashResolved = resolveGlazingRule({
      companyId: 'company-1',
      productionProfileSystemId: 'system-1',
      opening: opening({ context: 'SASH_INNER_OPENING' }),
      companyRules: [
        glazingRule({ id: 'fixed-rule', targetContext: 'FIXED_GLAZING_OPENING', widthValueMm: 20 }),
        glazingRule({ id: 'sash-rule', targetContext: 'SASH_INNER_OPENING', widthValueMm: 30 }),
      ],
    });

    expect(fixedResolved).toMatchObject({ status: 'FOUND', rule: { id: 'fixed-rule' } });
    expect(sashResolved).toMatchObject({ status: 'FOUND', rule: { id: 'sash-rule' } });
  });

  it('calculates multiple openings independently and reports partial status', () => {
    const result = calculateGlassForOpenings({
      companyId: 'company-1',
      productionProfileSystemId: 'system-1',
      openings: [
        opening({ openingId: 'left', context: 'FIXED_GLAZING_OPENING', widthMm: 800 }),
        opening({ openingId: 'right', context: 'SASH_INNER_OPENING', widthMm: 700 }),
      ],
      companyRules: [glazingRule({ targetContext: 'FIXED_GLAZING_OPENING', widthValueMm: 20, heightValueMm: 20 })],
    });

    expect(result.overallStatus).toBe('PARTIAL');
    expect(result.results).toHaveLength(2);
    expect(result.results[0]).toMatchObject({ status: 'SUCCESS', glassWidthMm: 780 });
    expect(result.results[1]).toMatchObject({ status: 'MISSING_GLAZING_RULE' });
  });

  it('aggregates equal glass type, thickness and dimensions into one BOM row', () => {
    const result = calculateGlassForOpenings({
      companyId: 'company-1',
      productionProfileSystemId: 'system-1',
      openings: [
        opening({ openingId: 'a', widthMm: 800, heightMm: 1200, glassThicknessMm: 24, glassType: 'low-e' }),
        opening({ openingId: 'b', widthMm: 800, heightMm: 1200, glassThicknessMm: 24, glassType: 'low-e' }),
      ],
      companyRules: [glazingRule()],
    });

    expect(result.bomRows).toEqual([
      {
        glassType: 'low-e',
        thicknessMm: 24,
        widthMm: 780,
        heightMm: 1180,
        quantity: 2,
        sourceOpeningIds: ['a', 'b'],
        status: 'SUCCESS',
      },
    ]);
  });

  it('does not merge the same size when thickness differs', () => {
    const rows = aggregateGlassBom([
      successGlass({ openingId: 'a', glassThicknessMm: 24 }),
      successGlass({ openingId: 'b', glassThicknessMm: 32 }),
    ]);

    expect(rows).toHaveLength(2);
  });

  it('allows math with draft rules but keeps verification trace', () => {
    const result = calculateGlassForOpenings({
      companyId: 'company-1',
      productionProfileSystemId: 'system-1',
      openings: [opening()],
      companyRules: [glazingRule({ verificationStatus: 'DRAFT' })],
    });

    expect(result.results[0]).toMatchObject({
      status: 'SUCCESS',
      ruleTrace: { verificationStatus: 'DRAFT' },
    });
  });

  it('keeps verified glazing rules safe from accidental edits by returning them to draft', () => {
    const previous = glazingRule({ verificationStatus: 'VERIFIED', sourceType: 'WORKSHOP_VERIFIED', widthValueMm: 20 });
    const next = applyGlazingRuleVerificationTransition({
      previous,
      next: { ...previous, widthValueMm: 22 },
    });

    expect(next).toMatchObject({
      verificationStatus: 'DRAFT',
      sourceType: 'MANUAL',
    });
  });

  it('detects incompatible selected glass thickness only when a range is known', () => {
    expect(
      validateGlassThicknessCompatibility({
        glassThicknessMm: 32,
        profileSystem: profileSystemWithGlassRange(20, 28),
      }),
    ).toBe('GLASS_THICKNESS_INCOMPATIBLE');
  });

  it('does not invent incompatibility when glass thickness range is unknown', () => {
    expect(
      validateGlassThicknessCompatibility({
        glassThicknessMm: 32,
        profileSystem: profileSystemWithGlassRange(undefined, undefined),
      }),
    ).toBe('UNKNOWN_COMPATIBILITY');
  });

  it('supports legacy fallback while tracing it as legacy', () => {
    const result = calculateGlassForOpenings({
      companyId: 'company-1',
      productionProfileSystemId: 'system-1',
      openings: [opening()],
      legacyRules: [glazingRule({ id: 'legacy-rule', verificationStatus: 'LEGACY' })],
    });

    expect(result.results[0]).toMatchObject({
      status: 'SUCCESS',
      ruleTrace: { ruleId: 'legacy-rule', source: 'LEGACY' },
    });
  });

  it('preserves decimal millimeter precision and area without rounding', () => {
    const result = applyGlazingRule({
      openingWidthMm: 800.5,
      openingHeightMm: 1200.5,
      rule: glazingRule({ widthValueMm: 20, heightValueMm: 20 }),
    });

    expect(result).toMatchObject({
      status: 'SUCCESS',
      glassWidthMm: 780.5,
      glassHeightMm: 1180.5,
    });
    expect(glassAreaM2(780.5, 1180.5)).toBe(0.92138025);
  });
});

function glazingRule(overrides: Partial<CompanyGlazingRule> = {}): CompanyGlazingRule {
  return {
    id: 'glazing-rule',
    companyId: 'company-1',
    productionProfileSystemId: 'system-1',
    targetContext: 'FIXED_GLAZING_OPENING',
    profileId: null,
    glazingBeadProfileId: null,
    widthOperation: 'SUBTRACT',
    widthValueMm: 20,
    heightOperation: 'SUBTRACT',
    heightValueMm: 20,
    sourceType: 'MANUAL',
    verificationStatus: 'VERIFIED',
    status: 'ACTIVE',
    note: null,
    createdAt: '2026-08-17T00:00:00.000Z',
    updatedAt: '2026-08-17T00:00:00.000Z',
    ...overrides,
  };
}

function opening(overrides: Partial<GlazingOpening> = {}): GlazingOpening {
  return {
    openingId: 'opening-1',
    context: 'FIXED_GLAZING_OPENING',
    widthMm: 800,
    heightMm: 1200,
    ...overrides,
  };
}

function successGlass(overrides: Partial<Extract<ReturnType<typeof applyGlazingRule>, { status: 'SUCCESS' }>> = {}) {
  return {
    status: 'SUCCESS' as const,
    openingId: 'opening-1',
    glazingContext: 'FIXED_GLAZING_OPENING' as const,
    referenceWidthMm: 800,
    referenceHeightMm: 1200,
    glassWidthMm: 780,
    glassHeightMm: 1180,
    glassType: 'clear',
    glassThicknessMm: 24,
    ruleTrace: {
      ruleId: 'rule-1',
      source: 'COMPANY' as const,
      widthOperation: 'SUBTRACT' as const,
      widthValueMm: 20,
      heightOperation: 'SUBTRACT' as const,
      heightValueMm: 20,
      verificationStatus: 'VERIFIED' as const,
    },
    ...overrides,
  };
}

function profileSystemWithGlassRange(min: number | undefined, max: number | undefined): ProductionProfileSystem {
  return {
    technicalValues: {
      ...(min === undefined ? {} : { glassMinMm: { value: min, unit: 'MM', status: 'VERIFIED' } }),
      ...(max === undefined ? {} : { glassMaxMm: { value: max, unit: 'MM', status: 'VERIFIED' } }),
    },
  } as ProductionProfileSystem;
}
